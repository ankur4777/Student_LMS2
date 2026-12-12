import logging
import re

from django.conf import settings
from django.utils import timezone
from django.db import IntegrityError, transaction
from django.db.models import Count, Q

from rest_framework.views import APIView
from rest_framework.response import Response
from rest_framework.permissions import IsAuthenticated
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from django.forms import ImageField, ValidationError
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import validate_email
from django.core.mail import send_mail
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode

from .admissions import create_student_profile_with_admission
from .role_integrity import student_enrollment_conflict, flagged_enrollments
from .qa_validators import (
    valid_phone,
    institution_contact_review_fields,
    valid_person_name,
    valid_qualification,
    valid_admission_number,
    valid_new_account_password,
    valid_postal_code,
    valid_student_address,
    valid_identity_name, valid_identity_username, valid_identity_email,
    valid_identity_phone, valid_guardian_occupation, identity_review_fields, is_placeholder,
)
from .models import (
    StudentProfile,
    User,
    generate_available_employee_id,
)

from attendance.models import AttendanceSession, StudentAttendance
from assignments.models import Assignment, AssignmentSubmission
from documents.models import Document
from fees.models import FeePayment
from institutions.models import Organization
from institutions.regions import organization_region, REGIONS
from liveclasses.models import LiveClass, LiveClassRecording
from liveclasses.serializers import LiveClassSerializer
from notifications.models import Notification
from studentresults.models import Exam, StudentResult

from django.contrib.auth import authenticate, password_validation
from django.contrib.auth.tokens import default_token_generator
from rest_framework_simplejwt.tokens import RefreshToken

from accounts.models import TeacherProfile, ParentProfile
from academics.feature_access import get_student_feature_map
from academics.reporting import active_reporting_enrollments
from academics.duplicate_checks import lock_college, student_duplicate_candidates
from accounts.student_dates import validate_student_dates, student_date_warning, student_minimum_age
from academics.expiry import live_effective_status, expired_live_classes
from academics.subject_access import eligible_enrollments_for_subject, subject_access_filter
from academics.models import (
    AcademicSession,
    ClassRoom,
    Section,
    Subject,
    TeacherAssignment,
    StudentEnrollment,
    ParentStudent,
    RollNumberSequence,
)

LOGGER = logging.getLogger(__name__)

PORTAL_PASSWORD_RESET_PATHS = {
    "student": "student",
    "parent": "parent",
    "teacher": "teacher",
    "college_admin": "college-admin",
}


def uploaded_file_url(request, file_field):
    if not file_field:
        return ""

    try:
        url = file_field.url
    except (ValueError, AttributeError):
        return ""

    return request.build_absolute_uri(url) if request else url


def authenticate_portal_user(identifier, password, role):
    identifier = str(identifier or "").strip()

    if not identifier or not password:
        return None, "Email/username and password are required."

    email_matches = User.objects.filter(
        email__iexact=identifier,
        role=role,
        is_active=True,
    ).order_by("id")

    email_match_count = email_matches.count()

    if email_match_count > 1:
        return (
            None,
            (
                "More than one account uses this email for this portal. "
                "Please sign in with your username or contact the college admin."
            ),
        )

    login_username = (
        email_matches.first().username
        if email_match_count == 1
        else identifier
    )

    user = authenticate(
        username=login_username,
        password=password,
    )

    if not user or user.role != role:
        return None, "Invalid email/username or password."

    return user, None


def email_in_use_for_role(email, role, exclude_user_id=None):
    email = str(email or "").strip()

    if not email:
        return False

    users = User.objects.filter(
        email__iexact=email,
        role=role,
    )

    if exclude_user_id:
        users = users.exclude(id=exclude_user_id)

    return users.exists()


def valid_parent_email(email):
    """Require a deliverable-looking email for parent notifications/reset links."""
    if not isinstance(email, str) or not email.strip():
        return False
    try:
        validate_email(email.strip())
    except DjangoValidationError:
        return False
    domain = email.strip().rsplit("@", 1)[-1]
    return "." in domain and not domain.startswith(".") and not domain.endswith(".")


class ChangePasswordAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request):
        current_password = request.data.get("current_password", "")
        new_password = request.data.get("new_password", "")
        confirm_password = request.data.get("confirm_password", "")

        if not current_password or not new_password or not confirm_password:
            return Response(
                {"detail": "Current password, new password and confirmation are required."},
                status=400,
            )

        if not isinstance(new_password, str) or not isinstance(confirm_password, str) or new_password != confirm_password:
            return Response(
                {"detail": "New password and confirmation do not match."},
                status=400,
            )

        user = request.user

        if not isinstance(current_password, str) or not user.check_password(current_password):
            return Response(
                {"detail": "Current password is incorrect."},
                status=400,
            )

        if not valid_new_account_password(new_password):
            return Response({"detail": "Use 8–128 characters, including a letter and a digit, without spaces."}, status=400)

        try:
            password_validation.validate_password(new_password, user=user)
        except DjangoValidationError as exc:
            return Response(
                {
                    "detail": "Please choose a stronger password.",
                    "errors": list(exc.messages),
                },
                status=400,
            )

        user.set_password(new_password)
        user.save(update_fields=["password"])

        return Response({
            "message": "Password changed successfully. Please sign in again."
        })


class PasswordResetRequestAPIView(APIView):
    authentication_classes = []
    permission_classes = []

    def post(self, request):
        email = str(request.data.get("email", "")).strip()
        role = str(request.data.get("role", "")).strip()

        if role not in PORTAL_PASSWORD_RESET_PATHS:
            return Response(
                {"detail": "Invalid portal."},
                status=400,
            )

        generic_message = (
            "If an active account exists for this email, "
            "a password reset link has been sent."
        )

        if not email:
            return Response(
                {"detail": "Email address is required."},
                status=400,
            )

        users = User.objects.filter(
            email__iexact=email,
            role=role,
            is_active=True,
        ).order_by("id")[:5]

        frontend_base = settings.PASSWORD_RESET_FRONTEND_URL.rstrip("/")
        portal_path = PORTAL_PASSWORD_RESET_PATHS[role]

        for user in users:
            uid = urlsafe_base64_encode(force_bytes(user.pk))
            token = default_token_generator.make_token(user)
            reset_url = (
                f"{frontend_base}/{portal_path}/reset-password"
                f"?uid={uid}&token={token}"
            )

            try:
                send_mail(
                    subject="Reset your MySLS password",
                    message=(
                        f"Hello {user.get_full_name().strip() or user.username},\n\n"
                        "We received a request to reset your MySLS password.\n"
                        f"Open this link to set a new password:\n{reset_url}\n\n"
                        "If you did not request this change, you can ignore this email."
                    ),
                    from_email=settings.DEFAULT_FROM_EMAIL,
                    recipient_list=[user.email],
                    fail_silently=False,
                )
            except Exception:
                LOGGER.exception(
                    "Unable to send password reset email for user id %s",
                    user.pk,
                )

        return Response({"message": generic_message})


class PasswordResetConfirmAPIView(APIView):
    authentication_classes = []
    permission_classes = []

    def post(self, request):
        uid = str(request.data.get("uid", "")).strip()
        token = str(request.data.get("token", "")).strip()
        role = str(request.data.get("role", "")).strip()
        new_password = request.data.get("new_password", "")
        confirm_password = request.data.get("confirm_password", "")

        if role not in PORTAL_PASSWORD_RESET_PATHS:
            return Response({"detail": "Invalid portal."}, status=400)

        if not uid or not token or not new_password or not confirm_password:
            return Response(
                {"detail": "Reset link and new password are required."},
                status=400,
            )

        if new_password != confirm_password:
            return Response(
                {"detail": "New password and confirmation do not match."},
                status=400,
            )

        try:
            user_id = force_str(urlsafe_base64_decode(uid))
            user = User.objects.get(
                pk=user_id,
                role=role,
                is_active=True,
            )
        except (TypeError, ValueError, OverflowError, User.DoesNotExist):
            return Response(
                {"detail": "This password reset link is invalid or has expired."},
                status=400,
            )

        if not default_token_generator.check_token(user, token):
            return Response(
                {"detail": "This password reset link is invalid or has expired."},
                status=400,
            )

        if not valid_new_account_password(new_password):
            return Response({"detail": "Use 8–128 characters, including a letter and a digit, without spaces."}, status=400)

        try:
            password_validation.validate_password(new_password, user=user)
        except DjangoValidationError as exc:
            return Response(
                {
                    "detail": "Please choose a stronger password.",
                    "errors": list(exc.messages),
                },
                status=400,
            )

        user.set_password(new_password)
        user.save(update_fields=["password"])

        return Response({
            "message": "Password reset successfully. You can now sign in."
        })



def _college_admin_activity_url(related_url):
    if related_url and related_url.startswith("/college-admin/"):
        return related_url
    return None


def _notification_activity_label(notification):
    text = f"{notification.title} {notification.message}"
    quoted = re.search(r'"([^"]+)"', text)
    if quoted:
        return quoted.group(1).strip().lower()
    return notification.message.strip().lower()


def _college_admin_activity_description(notification):
    message = notification.message
    quoted = re.search(r'"([^"]+)"', message)
    item_name = quoted.group(1).strip() if quoted else None

    if notification.notification_type == Notification.Type.RESULT and item_name:
        return f'Result "{item_name}" was published.'

    if notification.notification_type == Notification.Type.ASSIGNMENT and item_name:
        if "graded" in message.lower():
            return f'Assignment "{item_name}" was graded.'
        return f'Assignment "{item_name}" was published.'

    if (
        notification.notification_type == Notification.Type.GENERAL
        and item_name
        and "document" in notification.title.lower()
    ):
        subject_match = re.search(
            r"published for (.+?)[.]?$",
            message,
            flags=re.IGNORECASE,
        )
        if subject_match:
            subject = subject_match.group(1).strip()
            if subject.lower() != "your child":
                return f'Document "{item_name}" was published for {subject}.'
        return f'Document "{item_name}" was published.'

    return message


class StudentDashboardAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        # Only students
        if user.role != 'student':
            return Response(
                {'detail': 'Only students can access this dashboard.'},
                status=403
            )

        student_profile = StudentProfile.objects.filter(
            user=user
        ).first()

        if not student_profile:
            return Response(
                {'detail': 'Student profile not found.'},
                status=404
            )

        enrollment = student_profile.enrollments.filter(
            is_active=True
        ).select_related(
            'section',
            'section__classroom'
        ).first()

        if not enrollment:
            return Response(
                {'detail': 'No active enrollment found.'},
                status=404
            )

        section = enrollment.section
        active_sections = student_profile.enrollments.filter(
            is_active=True
        ).values('section_id')
        today = timezone.localdate()

        feature_access, _ = get_student_feature_map(user)
        classes_enabled = feature_access.get("classes", True)
        recorded_classes_enabled = feature_access.get(
            "recorded_classes",
            True,
        )
        attendance_enabled = feature_access.get("attendance", True)

        # Today's classes
        today_classes = LiveClass.objects.filter(
            organization=user.organization,
            teacher_assignment__section_id__in=active_sections,
            class_date=today
        ).filter(
            subject_access_filter(
                "teacher_assignment__subject",
                student_profile,
            )
        ).select_related(
            'teacher_assignment__teacher__user',
            'teacher_assignment__subject',
            'teacher_assignment__section'
        ).order_by('start_time')

        if not classes_enabled:
            today_classes = LiveClass.objects.none()

        # Upcoming classes
        upcoming_classes = LiveClass.objects.filter(
            organization=user.organization,
            teacher_assignment__section_id__in=active_sections,
            class_date__gt=today,
            status=LiveClass.Status.SCHEDULED
        ).filter(
            subject_access_filter(
                "teacher_assignment__subject",
                student_profile,
            )
        ).select_related(
            'teacher_assignment__teacher__user',
            'teacher_assignment__subject',
            'teacher_assignment__section'
        ).order_by(
            'class_date',
            'start_time'
        )[:5]

        if not classes_enabled:
            upcoming_classes = LiveClass.objects.none()

        # Available recorded classes
        recorded_classes = LiveClass.objects.filter(
            organization=user.organization,
            teacher_assignment__section_id__in=active_sections,
            status=LiveClass.Status.COMPLETED,
            recording__is_available=True
        ).filter(
            subject_access_filter(
                "teacher_assignment__subject",
                student_profile,
            )
        ).filter(~Q(recording__video='') | ~Q(recording__video_url='')).select_related(
            'teacher_assignment__teacher__user',
            'teacher_assignment__subject',
            'teacher_assignment__section',
            'recording'
        ).order_by('-class_date')[:5]

        if not recorded_classes_enabled:
            recorded_classes = LiveClass.objects.none()

        # Attendance
        attendance_records = StudentAttendance.objects.filter(
            student=student_profile,
            attendance_session__organization=user.organization
        ).filter(
            subject_access_filter(
                "attendance_session__subject",
                student_profile,
            )
        )

        if not attendance_enabled:
            attendance_records = StudentAttendance.objects.none()

        total_classes = attendance_records.count()

        present = attendance_records.filter(
            status=StudentAttendance.Status.PRESENT
        ).count()

        absent = attendance_records.filter(
            status=StudentAttendance.Status.ABSENT
        ).count()

        late = attendance_records.filter(
            status=StudentAttendance.Status.LATE
        ).count()

        excused = attendance_records.filter(
            status=StudentAttendance.Status.EXCUSED
        ).count()

        attended_classes = present + late
        counted_classes = present + late + absent

        attendance_percentage = None

        if counted_classes > 0:
            attendance_percentage = round(
                (attended_classes / counted_classes) * 100,
                2
            )

        full_name = user.get_full_name().strip() or user.username

        return Response({
            'student': {
                'username': user.username,
                'name': full_name,
                'admission_number': student_profile.admission_number,
                'organization': (
                    user.organization.name
                    if user.organization
                    else None
                ),
                'classroom': section.classroom.name,
                'section': section.name,
                'roll_number': enrollment.roll_number,
            },

            'attendance': {
                'total_classes': total_classes,
                'present': present,
                'absent': absent,
                'late': late,
                'excused': excused,
                'attended_classes': attended_classes,
                'attendance_percentage': attendance_percentage,
            },

            'today_classes': LiveClassSerializer(
                today_classes,
                many=True,
                context={'student_profile': student_profile},
            ).data,

            'upcoming_classes': LiveClassSerializer(
                upcoming_classes,
                many=True,
                context={'student_profile': student_profile},
            ).data,

            'recorded_classes': LiveClassSerializer(
                recorded_classes,
                many=True,
                context={'student_profile': student_profile},
            ).data,

            'feature_access': feature_access,
        })


class StudentProfileAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get(self, request):
        user = request.user

        if user.role != "student":
            return Response(
                {"detail": "Only students can access profile details."},
                status=403
            )

        student_profile = StudentProfile.objects.filter(
            user=user
        ).first()

        if not student_profile:
            return Response(
                {"detail": "Student profile not found."},
                status=404
            )

        if student_profile.user.organization_id != user.organization_id:
            return Response(
                {"detail": "Profile organization mismatch."},
                status=403
            )

        enrollment = StudentEnrollment.objects.filter(
            student=student_profile,
            is_active=True,
            section__organization=user.organization,
        ).select_related(
            "section",
            "section__classroom",
        ).first()

        parent_links = ParentStudent.objects.filter(
            student=student_profile,
            parent__user__role="parent",
            parent__user__organization=user.organization,
        ).select_related(
            "parent",
            "parent__user",
        ).order_by("id")

        parents = [
            {
                "name": (
                    link.parent.user.get_full_name().strip()
                    or link.parent.user.username
                ),
                "relationship": link.relationship,
                "relationship_label": link.get_relationship_display(),
                "email": link.parent.user.email,
                "phone": link.parent.phone,
                "occupation": link.parent.occupation,
                "identity_review_fields": identity_review_fields(link.parent.user, link.parent),
            }
            for link in parent_links
        ]

        return Response({
            "profile": {
                "student_profile_id": student_profile.id,
                "name": (
                    user.get_full_name().strip()
                    or user.username
                ),
                "username": user.username,
                "email": user.email,
                "organization": (
                    user.organization.name
                    if user.organization
                    else None
                ),
                "admission_number": (
                    student_profile.admission_number
                ),
                "phone": student_profile.phone,
                "address": student_profile.address,
                "postal_code": student_profile.postal_code,
                "date_of_birth": student_profile.date_of_birth,
                "admission_date": student_profile.admission_date,
                "institution_region": organization_region(user.organization),
                "identity_review_fields": identity_review_fields(user, student_profile),
                "date_review_warning": student_date_warning(student_profile, student_profile.enrollments.order_by("enrolled_at").values_list("enrolled_at", flat=True).first()),
                "minimum_admission_age": student_minimum_age(),
                "profile_picture": uploaded_file_url(
                    request,
                    student_profile.profile_picture,
                ),
            },
            "parents": parents,
            "enrollment": (
                {
                    "roll_number": enrollment.roll_number,
                    "classroom_name": (
                        enrollment.section.classroom.name
                    ),
                    "section_name": enrollment.section.name,
                    "is_active": enrollment.is_active,
                    "enrolled_at": enrollment.enrolled_at,
                }
                if enrollment
                else None
            ),
        })

    def patch(self, request):
        user = request.user

        if user.role != "student":
            return Response(
                {"detail": "Only students can update profile pictures."},
                status=403,
            )

        student_profile = StudentProfile.objects.filter(
            user=user,
            user__organization=user.organization,
        ).first()

        if not student_profile:
            return Response(
                {"detail": "Student profile not found."},
                status=404,
            )

        profile_picture = request.FILES.get("profile_picture")

        if not profile_picture:
            return Response(
                {"detail": "Please choose a profile picture to upload."},
                status=400,
            )

        if profile_picture.size > 5 * 1024 * 1024:
            return Response(
                {"detail": "Profile picture must be 5 MB or smaller."},
                status=400,
            )

        try:
            cleaned_picture = ImageField().clean(profile_picture)
        except ValidationError:
            return Response(
                {
                    "detail": (
                        "Upload a valid JPG, PNG, or WebP image "
                        "for your profile picture."
                    )
                },
                status=400,
            )

        allowed_types = {
            "image/jpeg",
            "image/png",
            "image/webp",
        }

        if (
            cleaned_picture.content_type
            and cleaned_picture.content_type.lower() not in allowed_types
        ):
            return Response(
                {
                    "detail": (
                        "Profile pictures must be JPG, PNG, or WebP."
                    )
                },
                status=400,
            )

        old_picture_name = (
            student_profile.profile_picture.name
            if student_profile.profile_picture
            else ""
        )
        old_storage = (
            student_profile.profile_picture.storage
            if student_profile.profile_picture
            else None
        )

        student_profile.profile_picture = cleaned_picture
        student_profile.save(update_fields=["profile_picture"])

        if (
            old_storage
            and old_picture_name
            and old_picture_name != student_profile.profile_picture.name
        ):
            try:
                old_storage.delete(old_picture_name)
            except Exception:
                LOGGER.exception(
                    "Unable to remove replaced profile picture for student %s",
                    user.id,
                )

        return Response(
            {
                "message": "Profile picture updated successfully.",
                "profile_picture": uploaded_file_url(
                    request,
                    student_profile.profile_picture,
                ),
            }
        )


class StudentLoginAPIView(APIView):

    def post(self, request):
        identifier = request.data.get("identifier")
        if identifier is None:
            identifier = request.data.get("username")

        password = request.data.get("password")

        user, auth_error = authenticate_portal_user(
            identifier,
            password,
            "student",
        )

        if not user:
            return Response(
                {"detail": auth_error},
                status=401,
            )


        if not user.is_active:
            return Response(
                {'detail': 'This account is inactive.'},
                status=403
            )

        refresh = RefreshToken.for_user(user)
        student_profile = StudentProfile.objects.filter(user=user).first()

        return Response({
            'access': str(refresh.access_token),
            'refresh': str(refresh),
            'user': {
                'username': user.username,
                'name': (
                    user.get_full_name().strip()
                    or user.username
                ),
                'profile_picture': (
                    uploaded_file_url(
                        request,
                        student_profile.profile_picture,
                    )
                    if student_profile
                    else ""
                ),
                'role': user.role,
                'organization': (
                    user.organization.name
                    if user.organization
                    else None
                ),
                'organization_code': (
                    user.organization.code
                    if user.organization
                    else None
                ),
                'organization_logo': (
                    request.build_absolute_uri(user.organization.logo.url)
                    if user.organization and user.organization.logo
                    else ""
                ),
            }
        })
class TeacherDashboardView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        # Only teachers can access this dashboard
        if user.role != "teacher":
            return Response(
                {"detail": "Teacher access only."},
                status=403
            )

        try:
            teacher = TeacherProfile.objects.get(user=user)
        except TeacherProfile.DoesNotExist:
            return Response(
                {"detail": "Teacher profile not found."},
                status=404
            )

        organization = user.organization

        if not organization:
            return Response(
                {"detail": "Teacher organization not found."},
                status=400
            )

        today = timezone.localdate()

        # Teacher assignments
        assignments = TeacherAssignment.objects.filter(
            teacher=teacher,
            is_active=True,
            section__organization=organization
        ).select_related(
            "subject",
            "section"
        )

        assignment_ids = assignments.values_list(
            "id",
            flat=True
        )

        # Classes belonging to this teacher
        classes = LiveClass.objects.filter(
            organization=organization,
            teacher_assignment_id__in=assignment_ids
        ).select_related(
            "teacher_assignment__subject",
            "teacher_assignment__section"
        )

        today_classes = classes.filter(
            class_date=today
        ).order_by(
            "start_time"
        )

        upcoming_classes = classes.filter(
            class_date__gt=today,
            status=LiveClass.Status.SCHEDULED
        ).order_by(
            "class_date",
            "start_time"
        )

        # Recordings uploaded by this teacher
        recordings = LiveClassRecording.objects.filter(
            uploaded_by=teacher,
            live_class__organization=organization
        ).select_related(
            "live_class",
            "live_class__teacher_assignment__subject",
            "live_class__teacher_assignment__section"
        ).order_by(
            "-uploaded_at"
        )

        assignment_data = []
        assigned_classes_map = {}

        for assignment in assignments:
            classroom = assignment.section.classroom
            academic_session = classroom.academic_session

            assignment_data.append({
                "id": assignment.id,
                "subject_name": assignment.subject.name,
                "section_name": str(assignment.section),
            })

            class_item = assigned_classes_map.setdefault(
                classroom.id,
                {
                    "classroom_id": classroom.id,
                    "classroom_name": classroom.name,
                    "academic_session": (
                        academic_session.name
                        if academic_session
                        else ""
                    ),
                    "sections": set(),
                    "subjects": set(),
                    "student_ids": set(),
                },
            )

            class_item["sections"].add(assignment.section.name)
            class_item["subjects"].add(assignment.subject.name)

            eligible_student_ids = eligible_enrollments_for_subject(
                assignment.subject,
                section=assignment.section,
                organization=organization,
            ).values_list(
                "student_id",
                flat=True,
            )

            class_item["student_ids"].update(
                eligible_student_ids
            )

        assigned_class_data = [
            {
                "classroom_id": item["classroom_id"],
                "classroom_name": item["classroom_name"],
                "academic_session": item["academic_session"],
                "sections": sorted(item["sections"]),
                "subjects": sorted(item["subjects"]),
                "total_students": len(item["student_ids"]),
            }
            for item in sorted(
                assigned_classes_map.values(),
                key=lambda value: (
                    value["classroom_name"].lower(),
                    value["academic_session"].lower(),
                ),
            )
        ]

        def serialize_class(live_class):
            return {
                "id": live_class.id,
                "title": live_class.title,
                "description": live_class.description,
                "class_date": live_class.class_date,
                "start_time": live_class.start_time,
                "end_time": live_class.end_time,
                "meeting_link": live_class.meeting_link,
                "status": live_effective_status(live_class),
                "subject_name": (
                    live_class.teacher_assignment.subject.name
                ),
                "section_name": str(
                    live_class.teacher_assignment.section
                ),
            }

        recording_data = []

        for recording in recordings:
            recording_data.append({
                "public_id": str(recording.public_id),
                "title": recording.title,
                "class_title": recording.live_class.title,
                "class_date": recording.live_class.class_date,
                "subject_name": (
                    recording.live_class
                    .teacher_assignment
                    .subject
                    .name
                ),
                "section_name": str(
                    recording.live_class
                    .teacher_assignment
                    .section
                ),
                "is_available": recording.is_available,
                "uploaded_at": recording.uploaded_at,
            })

        teacher_name = (
            user.get_full_name().strip()
            or user.username
        )

        return Response({
            "teacher": {
                "username": user.username,
                "name": teacher_name,
                "organization": organization.name,
            },

            "summary": {
                "assigned_classes": assignments.count(),
                "today_classes": today_classes.count(),
                "upcoming_classes": upcoming_classes.count(),
                "recordings": recordings.count(),
            },

            "assignments": assignment_data,
            "assigned_classes": assigned_class_data,

            "today_classes": [
                serialize_class(item)
                for item in today_classes
            ],

            "upcoming_classes": [
                serialize_class(item)
                for item in upcoming_classes
            ],

            "recordings": recording_data,
        })


class TeacherProfileAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        if user.role != "teacher":
            return Response(
                {"detail": "Only teachers can access profile details."},
                status=403
            )

        teacher_profile = TeacherProfile.objects.filter(
            user=user
        ).first()

        if not teacher_profile:
            return Response(
                {"detail": "Teacher profile not found."},
                status=404
            )

        if teacher_profile.user.organization_id != user.organization_id:
            return Response(
                {"detail": "Profile organization mismatch."},
                status=403
            )

        assignments = TeacherAssignment.objects.filter(
            teacher=teacher_profile,
            is_active=True,
            section__organization=user.organization,
        ).select_related(
            "subject",
            "subject__classroom",
            "subject__classroom__academic_session",
            "section",
            "section__classroom",
            "section__classroom__academic_session",
        ).order_by(
            "section__classroom__name",
            "section__name",
            "subject__name",
        )

        assignment_data = []

        for assignment in assignments:
            classroom = assignment.section.classroom
            academic_session = classroom.academic_session

            assignment_data.append({
                "teacher_assignment_id": assignment.id,
                "subject_name": assignment.subject.name,
                "subject_code": assignment.subject.code,
                "classroom_name": classroom.name,
                "section_name": assignment.section.name,
                "academic_session": (
                    academic_session.name
                    if academic_session
                    else ""
                ),
            })

        return Response({
            "profile": {
                "teacher_profile_id": teacher_profile.id,
                "name": (
                    user.get_full_name().strip()
                    or user.username
                ),
                "username": user.username,
                "email": user.email,
                "organization": (
                    user.organization.name
                    if user.organization
                    else None
                ),
                "employee_id": teacher_profile.employee_id,
                "phone": teacher_profile.phone,
                "qualification": teacher_profile.qualification,
                "joining_date": teacher_profile.joining_date,
            },
            "assignments": assignment_data,
            "summary": {
                "active_assignments": len(assignment_data),
            },
        })


class TeacherStudentsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        if user.role != "teacher":
            return Response(
                {"detail": "Only teachers can view assigned students."},
                status=403,
            )

        organization = user.organization
        teacher = TeacherProfile.objects.filter(
            user=user,
            user__organization=organization,
        ).first()

        if not organization or not teacher:
            return Response(
                {"detail": "Teacher profile or organization not found."},
                status=404,
            )

        assignments = TeacherAssignment.objects.filter(
            teacher=teacher,
            is_active=True,
            subject__organization=organization,
            section__organization=organization,
            section__classroom__organization=organization,
        ).select_related(
            "subject",
            "subject__classroom",
            "subject__classroom__academic_session",
            "section",
            "section__classroom",
            "section__classroom__academic_session",
        ).order_by(
            "section__classroom__name",
            "section__name",
            "subject__name",
        )

        students_by_id = {}

        for assignment in assignments:
            enrollments = eligible_enrollments_for_subject(
                assignment.subject,
                section=assignment.section,
                organization=organization,
            ).select_related(
                "student",
                "student__user",
                "section",
                "section__classroom",
                "section__classroom__academic_session",
            )

            for enrollment in enrollments:
                student = enrollment.student
                student_user = student.user
                classroom = enrollment.section.classroom
                academic_session = classroom.academic_session

                item = students_by_id.setdefault(
                    student.id,
                    {
                        "student_profile_id": student.id,
                        "student_user_id": student_user.id,
                        "name": (
                            student_user.get_full_name().strip()
                            or student_user.username
                        ),
                        "username": student_user.username,
                        "email": student_user.email,
                        "phone": student.phone,
                        "address": student.address,
                        "admission_number": student.admission_number,
                        "roll_number": enrollment.roll_number,
                        "classroom_name": classroom.name,
                        "section_name": enrollment.section.name,
                        "academic_session": (
                            academic_session.name
                            if academic_session
                            else ""
                        ),
                        "subjects": [],
                    },
                )

                if assignment.subject.name not in item["subjects"]:
                    item["subjects"].append(assignment.subject.name)

        students = sorted(
            students_by_id.values(),
            key=lambda item: (
                item["classroom_name"].lower(),
                item["section_name"].lower(),
                item["name"].lower(),
            ),
        )

        search = str(
            request.query_params.get("search", "") or ""
        ).strip().lower()

        if search:
            students = [
                item
                for item in students
                if search in " ".join(
                    [
                        item["name"],
                        item["username"],
                        item["email"],
                        item["address"],
                        item["admission_number"],
                        item["roll_number"],
                        item["classroom_name"],
                        item["section_name"],
                        " ".join(item["subjects"]),
                    ]
                ).lower()
            ]

        return Response(
            {
                "count": len(students),
                "students": students,
            }
        )


class TeacherStudentDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, student_profile_id):
        user = request.user

        if user.role != "teacher":
            return Response(
                {"detail": "Only teachers can view student details."},
                status=403,
            )

        organization = user.organization
        teacher = TeacherProfile.objects.filter(
            user=user,
            user__organization=organization,
        ).first()

        if not organization or not teacher:
            return Response(
                {"detail": "Teacher profile or organization not found."},
                status=404,
            )

        student = StudentProfile.objects.filter(
            id=student_profile_id,
            user__role="student",
            user__organization=organization,
            user__is_active=True,
        ).select_related(
            "user",
        ).first()

        if not student:
            return Response(
                {"detail": "Student not found."},
                status=404,
            )

        enrollment = StudentEnrollment.objects.filter(
            student=student,
            is_active=True,
            section__organization=organization,
            section__classroom__organization=organization,
            section__classroom__academic_session__organization=organization,
        ).select_related(
            "section",
            "section__classroom",
            "section__classroom__academic_session",
        ).first()

        if not enrollment:
            return Response(
                {"detail": "Active student enrollment not found."},
                status=404,
            )

        assignments = TeacherAssignment.objects.filter(
            teacher=teacher,
            section=enrollment.section,
            is_active=True,
            subject__organization=organization,
            subject__classroom=enrollment.section.classroom,
        ).select_related(
            "subject",
            "section",
            "section__classroom",
        ).order_by(
            "subject__name",
        )

        eligible_assignments = []

        for assignment in assignments:
            is_eligible = eligible_enrollments_for_subject(
                assignment.subject,
                section=enrollment.section,
                organization=organization,
            ).filter(
                student=student,
            ).exists()

            if is_eligible:
                eligible_assignments.append(assignment)

        if not eligible_assignments:
            return Response(
                {
                    "detail": (
                        "You do not currently teach this student in "
                        "an assigned subject."
                    )
                },
                status=403,
            )

        subject_ids = [
            assignment.subject_id
            for assignment in eligible_assignments
        ]
        teacher_assignment_ids = [
            assignment.id
            for assignment in eligible_assignments
        ]

        attendance_records = StudentAttendance.objects.filter(
            student=student,
            attendance_session__organization=organization,
            attendance_session__teacher=teacher,
            attendance_session__section=enrollment.section,
            attendance_session__subject_id__in=subject_ids,
        ).select_related(
            "attendance_session",
            "attendance_session__subject",
        )

        attendance_counts = {
            status_value: 0
            for status_value, _label in StudentAttendance.Status.choices
        }

        for record in attendance_records:
            attendance_counts[record.status] = (
                attendance_counts.get(record.status, 0) + 1
            )

        total_attendance = sum(attendance_counts.values())
        attended_count = (
            attendance_counts.get(StudentAttendance.Status.PRESENT, 0)
            + attendance_counts.get(StudentAttendance.Status.LATE, 0)
        )
        counted_attendance = total_attendance - attendance_counts.get(StudentAttendance.Status.EXCUSED, 0)
        attendance_percentage = (
            round((attended_count / counted_attendance) * 100, 2)
            if counted_attendance
            else None
        )

        results = StudentResult.objects.filter(
            student=student,
            teacher=teacher,
            subject_id__in=subject_ids,
            exam__organization=organization,
            exam__section=enrollment.section,
        ).select_related(
            "exam",
            "subject",
        ).order_by(
            "-exam__exam_date",
            "subject__name",
        )[:20]

        assignment_queryset = Assignment.objects.filter(
            organization=organization,
            teacher_assignment_id__in=teacher_assignment_ids,
            teacher_assignment__section=enrollment.section,
            is_published=True,
        )

        assignment_count = assignment_queryset.count()
        submitted_assignment_count = AssignmentSubmission.objects.filter(
            assignment__in=assignment_queryset,
            student=student,
        ).count()

        student_user = student.user
        classroom = enrollment.section.classroom
        academic_session = classroom.academic_session

        return Response(
            {
                "student": {
                    "student_profile_id": student.id,
                    "student_user_id": student_user.id,
                    "name": (
                        student_user.get_full_name().strip()
                        or student_user.username
                    ),
                    "first_name": student_user.first_name,
                    "last_name": student_user.last_name,
                    "username": student_user.username,
                    "email": student_user.email,
                    "phone": student.phone,
                    "address": student.address,
                    "date_of_birth": student.date_of_birth,
                    "admission_date": student.admission_date,
                },
                "academic": {
                    "admission_number": student.admission_number,
                    "roll_number": enrollment.roll_number,
                    "classroom_name": classroom.name,
                    "section_name": enrollment.section.name,
                    "academic_session": (
                        academic_session.name
                        if academic_session
                        else ""
                    ),
                    "subjects_i_teach": [
                        {
                            "id": assignment.subject_id,
                            "name": assignment.subject.name,
                            "code": assignment.subject.code,
                        }
                        for assignment in eligible_assignments
                    ],
                },
                "attendance": {
                    "total": total_attendance,
                    "present": attendance_counts.get(
                        StudentAttendance.Status.PRESENT,
                        0,
                    ),
                    "late": attendance_counts.get(
                        StudentAttendance.Status.LATE,
                        0,
                    ),
                    "absent": attendance_counts.get(
                        StudentAttendance.Status.ABSENT,
                        0,
                    ),
                    "excused": attendance_counts.get(
                        StudentAttendance.Status.EXCUSED,
                        0,
                    ),
                    "percentage": attendance_percentage,
                },
                "assignments": {
                    "published": assignment_count,
                    "submitted": submitted_assignment_count,
                    "pending": max(
                        assignment_count - submitted_assignment_count,
                        0,
                    ),
                },
                "results": [
                    {
                        "id": result.id,
                        "exam_name": result.exam.name,
                        "exam_date": result.exam.exam_date,
                        "subject_name": result.subject.name,
                        "marks_obtained": str(result.marks_obtained),
                        "maximum_marks": str(result.maximum_marks),
                        "percentage": float(result.percentage),
                        "remarks": result.remarks,
                    }
                    for result in results
                ],
            }
        )


class TeacherLoginAPIView(APIView):

    def post(self, request):
        identifier = request.data.get("identifier")
        if identifier is None:
            identifier = request.data.get("username")

        password = request.data.get("password")

        user, auth_error = authenticate_portal_user(
            identifier,
            password,
            "teacher",
        )

        if not user:
            return Response(
                {"detail": auth_error},
                status=401,
            )


        if not user.is_active:
            return Response(
                {'detail': 'This account is inactive.'},
                status=403
            )

        refresh = RefreshToken.for_user(user)

        return Response({
            'access': str(refresh.access_token),
            'refresh': str(refresh),
            'user': {
                'username': user.username,
                'name': (
                    user.get_full_name().strip()
                    or user.username
                ),
                'role': user.role,
                'organization': (
                    user.organization.name
                    if user.organization
                    else None
                ),
                'organization_code': (
                    user.organization.code
                    if user.organization
                    else None
                ),
                'organization_logo': (
                    request.build_absolute_uri(user.organization.logo.url)
                    if user.organization and user.organization.logo
                    else ""
                ),
            }
        })


class CollegeAdminLoginAPIView(APIView):

    def post(self, request):
        identifier = request.data.get("identifier")
        if identifier is None:
            identifier = request.data.get("username")

        password = request.data.get("password")

        user, auth_error = authenticate_portal_user(
            identifier,
            password,
            "college_admin",
        )

        if not user:
            return Response(
                {"detail": auth_error},
                status=401,
            )


        if not user.is_active:
            return Response(
                {"detail": "This account is inactive."},
                status=403
            )

        if not user.organization:
            return Response(
                {"detail": "College admin organization not found."},
                status=403
            )

        if not user.organization.is_active:
            return Response(
                {"detail": "This organization is inactive."},
                status=403
            )

        refresh = RefreshToken.for_user(user)

        return Response({
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": {
                "username": user.username,
                "name": (
                    user.get_full_name().strip()
                    or user.username
                ),
                "role": user.role,
                "organization": user.organization.name,
                "organization_code": user.organization.code,
                "organization_logo": (
                    request.build_absolute_uri(user.organization.logo.url)
                    if user.organization.logo
                    else ""
                ),
            }
        })


class CollegeAdminDashboardAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        if user.role != "college_admin":
            return Response(
                {"detail": "Only college admins can access this dashboard."},
                status=403
            )

        organization = user.organization

        if not organization:
            return Response(
                {"detail": "College admin organization not found."},
                status=403
            )

        if not organization.is_active:
            return Response(
                {"detail": "This organization is inactive."},
                status=403
            )

        users = User.objects.filter(
            organization=organization
        )
        today = timezone.localdate()
        attendance_start = today - timezone.timedelta(days=29)

        attendance_sessions = AttendanceSession.objects.filter(
            organization=organization,
            date__gte=attendance_start,
            date__lte=today,
        )
        attendance_records = StudentAttendance.objects.filter(
            attendance_session__organization=organization,
            attendance_session__date__gte=attendance_start,
            attendance_session__date__lte=today,
            student__user__organization=organization,
        )
        attendance_counts = attendance_records.values(
            "status"
        ).annotate(
            total=Count("id")
        )
        attendance_by_status = {
            item["status"]: item["total"]
            for item in attendance_counts
        }
        present_count = attendance_by_status.get(
            StudentAttendance.Status.PRESENT,
            0,
        )
        late_count = attendance_by_status.get(
            StudentAttendance.Status.LATE,
            0,
        )
        absent_count = attendance_by_status.get(
            StudentAttendance.Status.ABSENT,
            0,
        )
        excused_count = attendance_by_status.get(
            StudentAttendance.Status.EXCUSED,
            0,
        )
        counted_attendance = present_count + late_count + absent_count
        attendance_percentage = (
            round(((present_count + late_count) / counted_attendance) * 100, 2)
            if counted_attendance
            else None
        )

        assignments = Assignment.objects.filter(
            organization=organization,
            teacher_assignment__teacher__user__organization=organization,
            teacher_assignment__subject__organization=organization,
            teacher_assignment__section__organization=organization,
            teacher_assignment__section__classroom__organization=organization,
        ).select_related(
            "teacher_assignment__teacher__user",
            "teacher_assignment__subject",
            "teacher_assignment__section",
            "teacher_assignment__section__classroom",
        )
        assignment_ids = assignments.values_list("id", flat=True)
        eligible_assignments = 0

        for assignment in assignments:
            eligible_assignments += StudentEnrollment.objects.filter(
                section=assignment.teacher_assignment.section,
                is_active=True,
                student__user__organization=organization,
            ).count()

        assignment_submissions = AssignmentSubmission.objects.filter(
            assignment_id__in=assignment_ids,
            assignment__organization=organization,
            student__user__organization=organization,
        )
        submitted_assignments = assignment_submissions.values(
            "assignment_id",
            "student_id",
        ).distinct().count()
        graded_assignments = assignment_submissions.filter(
            status=AssignmentSubmission.Status.GRADED
        ).values(
            "assignment_id",
            "student_id",
        ).distinct().count()

        exams = Exam.objects.filter(
            organization=organization,
            section__organization=organization,
            section__classroom__organization=organization,
        ).select_related(
            "section",
            "section__classroom",
        )
        results_entered = StudentResult.objects.filter(
            exam__organization=organization,
            student__user__organization=organization,
        ).count()

        live_classes = LiveClass.objects.filter(
            organization=organization,
            teacher_assignment__teacher__user__organization=organization,
            teacher_assignment__subject__organization=organization,
            teacher_assignment__section__organization=organization,
            teacher_assignment__section__classroom__organization=organization,
        ).select_related(
            "teacher_assignment__teacher__user",
            "teacher_assignment__subject",
            "teacher_assignment__section",
            "teacher_assignment__section__classroom",
        )
        recordings = LiveClassRecording.objects.filter(
            live_class__organization=organization,
            live_class__teacher_assignment__section__organization=organization,
        )
        documents = Document.objects.filter(
            organization=organization,
            teacher_assignment__teacher__user__organization=organization,
            teacher_assignment__subject__organization=organization,
            teacher_assignment__section__organization=organization,
            teacher_assignment__section__classroom__organization=organization,
        ).select_related(
            "teacher_assignment__teacher__user",
            "teacher_assignment__subject",
            "teacher_assignment__section",
            "teacher_assignment__section__classroom",
        )
        active_enrollments = active_reporting_enrollments(organization)
        active_teacher_assignments = TeacherAssignment.objects.filter(
            is_active=True,
            teacher__user__organization=organization,
            subject__organization=organization,
            section__organization=organization,
            section__classroom__organization=organization,
        )

        recent_notifications = Notification.objects.filter(
            organization=organization,
            user__organization=organization,
        ).order_by("-created_at", "-id")[:50]

        safe_activity_labels = {
            (
                notification.notification_type,
                _notification_activity_label(notification),
                notification.created_at.strftime("%Y-%m-%d %H:%M"),
            )
            for notification in recent_notifications
            if _college_admin_activity_url(notification.related_url)
        }
        seen_activity = set()
        recent_activity = []
        for notification in recent_notifications:
            related_url = _college_admin_activity_url(notification.related_url)
            activity_label = _notification_activity_label(notification)
            timestamp_bucket = notification.created_at.strftime("%Y-%m-%d %H:%M")

            if related_url:
                activity_key = (
                    "college-admin-url",
                    notification.notification_type,
                    related_url,
                )
            else:
                activity_key = (
                    "notification-event",
                    notification.notification_type,
                    notification.title.strip().lower(),
                    activity_label,
                    timestamp_bucket,
                )
                if (
                    notification.notification_type,
                    activity_label,
                    timestamp_bucket,
                ) in safe_activity_labels:
                    continue

            if activity_key in seen_activity:
                continue

            seen_activity.add(activity_key)
            recent_activity.append({
                "id": notification.id,
                "title": notification.title,
                "description": _college_admin_activity_description(notification),
                "timestamp": notification.created_at,
                "related_url": related_url,
                "notification_type": notification.notification_type,
            })
            if len(recent_activity) == 10:
                break

        def assignment_context(teacher_assignment):
            teacher_user = teacher_assignment.teacher.user
            section = teacher_assignment.section
            classroom = section.classroom

            return {
                "teacher_name": (
                    teacher_user.get_full_name().strip()
                    or teacher_user.username
                ),
                "subject_name": teacher_assignment.subject.name,
                "classroom_name": classroom.name,
                "section_name": section.name,
            }

        recent_live_classes = [
            {
                "title": live_class.title,
                "class_date": live_class.class_date,
                "start_time": live_class.start_time,
                "end_time": live_class.end_time,
                "status": live_effective_status(live_class),
                **assignment_context(live_class.teacher_assignment),
            }
            for live_class in live_classes.order_by(
                "-class_date",
                "-start_time",
            )[:5]
        ]
        recent_assignments = [
            {
                "title": assignment.title,
                "due_date": assignment.due_date,
                "due_time": assignment.due_time,
                "status": (
                    "published"
                    if assignment.is_published
                    else "draft"
                ),
                "created_at": assignment.created_at,
                **assignment_context(assignment.teacher_assignment),
            }
            for assignment in assignments.order_by("-created_at")[:5]
        ]
        recent_payments = [
            {
                "id": payment.id,
                "student_name": (
                    payment.student_fee.student.user.get_full_name().strip()
                    or payment.student_fee.student.user.username
                ),
                "amount": str(payment.amount),
                "payment_date": payment.payment_date,
                "payment_method": payment.get_payment_method_display(),
            }
            for payment in FeePayment.objects.filter(
                organization=organization,
                student_fee__organization=organization,
                student_fee__student__user__organization=organization,
            ).select_related(
                "student_fee__student__user",
            ).order_by("-payment_date", "-created_at")[:5]
        ]
        recent_documents = [
            {
                "title": document.title,
                "document_type": document.document_type,
                "status": (
                    "published"
                    if document.is_published
                    else "draft"
                ),
                "created_at": document.created_at,
                "published_at": document.published_at,
                **assignment_context(document.teacher_assignment),
            }
            for document in documents.order_by("-created_at")[:5]
        ]
        recent_exams = [
            {
                "name": exam.name,
                "exam_date": exam.exam_date,
                "status": (
                    "published"
                    if exam.is_published
                    else "draft"
                ),
                "classroom_name": exam.section.classroom.name,
                "section_name": exam.section.name,
                "results_entered": StudentResult.objects.filter(
                    exam=exam,
                    student__user__organization=organization,
                ).count(),
            }
            for exam in exams.order_by("-exam_date", "-created_at")[:5]
        ]

        return Response({
            "organization": {
                "name": organization.name,
                "code": organization.code,
                "is_active": organization.is_active,
            },
            "summary": {
                "total_students": users.filter(
                    role="student"
                ).count(),
                "total_teachers": users.filter(
                    role="teacher"
                ).count(),
                "total_parents": users.filter(
                    role="parent"
                ).count(),
                "academic_sessions": AcademicSession.objects.filter(
                    organization=organization
                ).count(),
                "total_classes": ClassRoom.objects.filter(
                    organization=organization
                ).count(),
                "total_sections": Section.objects.filter(
                    organization=organization
                ).count(),
                "total_subjects": Subject.objects.filter(
                    organization=organization
                ).count(),
                "classrooms": ClassRoom.objects.filter(
                    organization=organization
                ).count(),
                "sections": Section.objects.filter(
                    organization=organization
                ).count(),
                "subjects": Subject.objects.filter(
                    organization=organization
                ).count(),
                "active_enrollments": active_enrollments.count(),
                "unique_enrolled_students": active_enrollments.values("student_id").distinct().count(),
                "total_teacher_assignments": (
                    active_teacher_assignments.count()
                ),
                "active_student_enrollments": active_enrollments.count(),
                "active_teacher_assignments": active_teacher_assignments.count(),
                "total_live_classes": live_classes.count(),
                "upcoming_live_classes": live_classes.filter(
                    class_date__gte=today,
                    status=LiveClass.Status.SCHEDULED,
                ).exclude(expired_live_classes()).count(),
                "total_assignments": assignments.count(),
                "total_documents": documents.count(),
                "total_exams": exams.count(),
                "attendance_percentage": attendance_percentage,
                "live_classes": live_classes.count(),
                "assignments": assignments.count(),
                "exams": exams.count(),
                "documents": documents.count(),
            },
            "attendance": {
                "period_label": "Last 30 Days",
                "session_count": attendance_sessions.count(),
                "record_count": attendance_records.count(),
                "present": present_count,
                "absent": absent_count,
                "late": late_count,
                "excused": excused_count,
                "attendance_percentage": attendance_percentage,
            },
            "assignments": {
                "total": assignments.count(),
                "published": assignments.filter(
                    is_published=True
                ).count(),
                "eligible_submissions": eligible_assignments,
                "submitted": submitted_assignments,
                "pending": max(
                    eligible_assignments - submitted_assignments,
                    0,
                ),
                "graded": graded_assignments,
            },
            "results": {
                "total_exams": exams.count(),
                "published_exams": exams.filter(
                    is_published=True
                ).count(),
                "unpublished_exams": exams.filter(
                    is_published=False
                ).count(),
                "results_entered": results_entered,
            },
            "live_classes": {
                "today": live_classes.filter(
                    class_date=today
                ).count(),
                "upcoming": live_classes.filter(
                    class_date__gt=today,
                    status=LiveClass.Status.SCHEDULED,
                ).count(),
                "completed": live_classes.filter(
                    status=LiveClass.Status.COMPLETED
                ).count(),
                "recorded": recordings.count(),
            },
            "recent_activity": recent_activity,
            "recent_live_classes": recent_live_classes,
            "recent_payments": recent_payments,
            "recent_assignments": recent_assignments,
            "recent_documents": recent_documents,
            "recent_exams": recent_exams,
        })


def serialize_college_admin_profile(user, request):
    organization = user.organization

    return {
        "account": {
            "id": user.id,
            "name": (
                user.get_full_name().strip()
                or user.username
            ),
            "first_name": user.first_name,
            "last_name": user.last_name,
            "username": user.username,
            "email": user.email,
            "role": user.role,
            "is_active": user.is_active,
        },
        "organization": (
            {
                **organization_region(organization),
                "contact_review_fields": institution_contact_review_fields(organization),
                "name": organization.name,
                "code": organization.code,
                "primary_color": organization.primary_color,
                "secondary_color": organization.secondary_color,
                "email": organization.email,
                "phone": organization.phone,
                "address": organization.address,
                "website": organization.website,
                "domain": organization.domain,
                "roll_number_prefix": (
                    organization.roll_number_prefix
                    or organization.code.upper()
                ),
                "roll_number_digits": organization.roll_number_digits,
                "roll_number_start": organization.roll_number_start,
                "is_active": organization.is_active,
                "status": "active" if organization.is_active else "inactive",
                "logo": (
                    request.build_absolute_uri(organization.logo.url)
                    if organization.logo
                    else ""
                ),
            }
            if organization
            else None
        ),
    }


class CollegeAdminProfileAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get_organization(self, user):
        if user.role != "college_admin" or not user.is_active:
            return None

        if not user.organization:
            return None

        return user.organization

    def get(self, request):
        organization = self.get_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can access profile details."},
                status=403
            )

        return Response(
            serialize_college_admin_profile(
                request.user,
                request,
            )
        )

    def patch(self, request):
        organization = self.get_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can update profile details."},
                status=403
            )

        user = request.user

        if "first_name" in request.data:
            user.first_name = request.data.get(
                "first_name",
                ""
            ).strip()

        if "last_name" in request.data:
            user.last_name = request.data.get(
                "last_name",
                ""
            ).strip()

        if "email" in request.data:
            email = request.data.get("email", "").strip()

            if not email:
                return Response(
                    {"detail": "Email cannot be empty."},
                    status=400,
                )

            if email_in_use_for_role(
                email,
                "college_admin",
                exclude_user_id=user.id,
            ):
                return Response(
                    {"detail": "This email is already used by another college admin account."},
                    status=400,
                )

            if User.objects.filter(organization=organization, role="student", email__iexact=email).exists():
                return Response({"detail": "This email already belongs to a student account in this institution."}, status=400)

            user.email = email

        user.save(
            update_fields=[
                "first_name",
                "last_name",
                "email",
            ]
        )

        return Response({
            "message": "Profile updated successfully.",
            **serialize_college_admin_profile(user, request),
        })


def serialize_college_admin_institution(organization, request):
    return {
        "contact_review_fields": institution_contact_review_fields(organization),
        **organization_region(organization),
        "name": organization.name,
        "code": organization.code,
        "logo": (
            request.build_absolute_uri(organization.logo.url)
            if organization.logo
            else ""
        ),
        "primary_color": organization.primary_color,
        "secondary_color": organization.secondary_color,
        "email": organization.email,
        "phone": organization.phone,
        "address": organization.address,
        "website": organization.website,
        "domain": organization.domain,
        "roll_number_prefix": (
            organization.roll_number_prefix
            or organization.code.upper()
        ),
        "roll_number_digits": organization.roll_number_digits,
        "roll_number_start": organization.roll_number_start,
        "is_active": organization.is_active,
        "status": "active" if organization.is_active else "inactive",
    }


class OrganizationBrandingAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user
        organization = user.organization

        if not organization:
            return Response(
                {"detail": "Organization not found for this account."},
                status=404,
            )

        if not organization.is_active:
            return Response(
                {"detail": "This organization is inactive."},
                status=403,
            )

        return Response(
            {
                "name": organization.name,
                "code": organization.code,
                "logo": (
                    request.build_absolute_uri(organization.logo.url)
                    if organization.logo
                    else ""
                ),
                "primary_color": organization.primary_color,
                "secondary_color": organization.secondary_color,
            }
        )


class CollegeAdminInstitutionSettingsAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_organization(self, user):
        if user.role != "college_admin" or not user.is_active:
            return None

        if not user.organization:
            return None

        return user.organization

    def get(self, request):
        organization = self.get_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can access institution settings."},
                status=403
            )

        return Response(
            serialize_college_admin_institution(organization, request)
        )

    def patch(self, request):
        organization = self.get_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can update institution settings."},
                status=403
            )

        if "roll_number_prefix" in request.data:
            requested_prefix = str(
                request.data.get("roll_number_prefix") or ""
            ).strip()

            if len(requested_prefix) > 20:
                return Response(
                    {"detail": "Roll number prefix cannot exceed 20 characters."},
                    status=400,
                )

        if "roll_number_digits" in request.data:
            try:
                roll_number_digits = int(request.data.get("roll_number_digits"))
            except (TypeError, ValueError):
                return Response(
                    {"detail": "Roll number digits must be a number."},
                    status=400,
                )

            if roll_number_digits < 1 or roll_number_digits > 10:
                return Response(
                    {"detail": "Roll number digits must be between 1 and 10."},
                    status=400,
                )
        else:
            roll_number_digits = organization.roll_number_digits

        if "roll_number_start" in request.data:
            try:
                roll_number_start = int(request.data.get("roll_number_start"))
            except (TypeError, ValueError):
                return Response(
                    {"detail": "Roll number starting value must be a number."},
                    status=400,
                )

            if roll_number_start < 1:
                return Response(
                    {"detail": "Roll number starting value must be at least 1."},
                    status=400,
                )
        else:
            roll_number_start = organization.roll_number_start

        if "name" in request.data:
            next_name = str(request.data.get("name") or "").strip()
            if len(next_name) < 3 or len(next_name) > 150:
                return Response({"detail": "Institution name must contain 3–150 characters."}, status=400)
        if "code" in request.data:
            next_code = str(request.data.get("code") or "").strip()
            if next_code != organization.code and not re.fullmatch(r"[A-Za-z][A-Za-z0-9_-]{1,49}", next_code):
                return Response({"detail": "Institution code must begin with a letter and contain 2–50 letters, numbers, hyphens or underscores."}, status=400)
            if Organization.objects.filter(code__iexact=next_code).exclude(pk=organization.pk).exists():
                return Response({"detail": "Institution code is already in use."}, status=400)

        if "phone" in request.data and not valid_phone(request.data.get("phone")):
            return Response({"detail": "Enter 10 local digits or a supported India (91), Canada/US (1), or Australia (61) country-code number."}, status=400)
        if request.data.get("email") and not valid_identity_email(request.data.get("email")):
            return Response({"detail": "Enter a valid institution email address with a domain suffix."}, status=400)

        for field in ("primary_color", "secondary_color"):
            if field in request.data and not re.fullmatch(r"#[0-9a-fA-F]{6}", str(request.data.get(field) or "").strip()):
                return Response({"detail": f"{field.replace(chr(95), chr(32)).capitalize()} must be a six-digit hexadecimal color (for example #FF3B30)."}, status=400)

        if "region" in request.data and str(request.data.get("region") or "") not in REGIONS:
            return Response({"detail": "Choose a supported institution region."}, status=400)

        editable_fields = [
            "region",
            "name",
            "code",
            "primary_color",
            "secondary_color",
            "email",
            "phone",
            "address",
            "website",
            "roll_number_prefix",
        ]
        update_fields = []

        for field in editable_fields:
            if field in request.data:
                setattr(
                    organization,
                    field,
                    str(request.data.get(field) or "").strip(),
                )
                update_fields.append(field)

        if "roll_number_digits" in request.data:
            organization.roll_number_digits = roll_number_digits
            update_fields.append("roll_number_digits")

        if "roll_number_start" in request.data:
            organization.roll_number_start = roll_number_start
            update_fields.append("roll_number_start")

        if "logo" in request.FILES:
            logo = request.FILES["logo"]
            try:
                ImageField().clean(logo)
            except ValidationError:
                return Response(
                    {"detail": "Upload a valid image file for the logo."},
                    status=400,
                )

            logo.seek(0)
            old_logo_name = organization.logo.name if organization.logo else ""
            organization.logo = logo
            update_fields.append("logo")
        else:
            old_logo_name = ""

        if update_fields:
            organization.save(update_fields=update_fields)
            if (
                old_logo_name
                and "logo" in update_fields
                and old_logo_name != organization.logo.name
                and organization.logo.storage.exists(old_logo_name)
            ):
                organization.logo.storage.delete(old_logo_name)

        return Response({
            "message": "Institution settings updated successfully.",
            "institution": serialize_college_admin_institution(
                organization,
                request,
            ),
        })


def college_admin_organization(user):
    if user.role != "college_admin" or not user.is_active:
        return None

    if not user.organization or not user.organization.is_active:
        return None

    return user.organization


def request_boolean(value):
    if isinstance(value, str):
        return value.lower() in ["true", "1", "yes", "on"]
    return bool(value)


def roll_number_prefix(organization, classroom=None):
    if classroom:
        class_prefix = str(
            classroom.roll_number_prefix or ""
        ).strip()

        if class_prefix:
            return class_prefix

    return (
        str(organization.roll_number_prefix or "").strip()
        or str(organization.code or "").strip().upper()
        or "ROLL"
    )


def roll_number_digits(organization, classroom=None):
    value = (
        classroom.roll_number_digits
        if classroom
        else organization.roll_number_digits
    )
    return max(1, min(int(value or 4), 10))


def roll_number_start(organization, classroom=None):
    value = (
        classroom.roll_number_start
        if classroom
        else organization.roll_number_start
    )
    return max(1, int(value or 1))


def format_roll_number(organization, classroom, number):
    digits = roll_number_digits(organization, classroom)
    return (
        f"{roll_number_prefix(organization, classroom)}-"
        f"{int(number):0{digits}d}"
    )


def manual_roll_matches_class_prefix(organization, classroom, roll_number):
    """Require the class-specific prefix when one is explicitly configured.

    Organization-wide default prefixes remain optional for legacy manual
    overrides, preserving historical roll numbers.
    """
    configured = str(classroom.roll_number_prefix or "").strip()
    if not configured:
        return True
    digits = roll_number_digits(organization, classroom)
    pattern = rf"{re.escape(configured)}-[0-9]{{{digits},}}"
    return re.fullmatch(pattern, str(roll_number or "").strip(), re.IGNORECASE) is not None


def get_roll_number_preview(organization, classroom):
    sequence = RollNumberSequence.objects.filter(
        organization=organization,
        classroom=classroom,
    ).first()

    next_number = (
        sequence.next_number
        if sequence
        else roll_number_start(organization, classroom)
    )

    return format_roll_number(
        organization,
        classroom,
        next_number,
    )


def generate_roll_number(organization, classroom):
    academic_session = classroom.academic_session

    sequence, _created = (
        RollNumberSequence.objects.select_for_update().get_or_create(
            organization=organization,
            academic_session=academic_session,
            classroom=classroom,
            defaults={
                "next_number": roll_number_start(
                    organization,
                    classroom,
                )
            },
        )
    )

    number = max(sequence.next_number, 1)

    while True:
        candidate = format_roll_number(
            organization,
            classroom,
            number,
        )
        duplicate = StudentEnrollment.objects.filter(
            section__organization=organization,
            section__classroom=classroom,
            roll_number__iexact=candidate,
        ).exists()

        if not duplicate:
            break

        number += 1

    sequence.next_number = number + 1
    sequence.save(update_fields=["next_number"])

    return candidate


def roll_number_exists(
    organization,
    classroom,
    roll_number,
    exclude_enrollment_id=None,
):
    query = StudentEnrollment.objects.filter(
        section__organization=organization,
        section__classroom=classroom,
        roll_number__iexact=roll_number,
    )

    if exclude_enrollment_id:
        query = query.exclude(id=exclude_enrollment_id)

    return query.exists()


def serialize_college_student(user):
    student_profile = getattr(user, "student_profile", None)

    return {
        "id": user.id,
        "name": (
            user.get_full_name().strip()
            or user.username
        ),
        "first_name": user.first_name,
        "last_name": user.last_name,
        "username": user.username,
        "email": user.email,
        "is_active": user.is_active,
        "date_joined": user.date_joined,
        "profile": (
            {
                "student_profile_id": student_profile.id,
                "admission_number": (
                    student_profile.admission_number
                ),
                "phone": student_profile.phone,
                "address": student_profile.address,
                "postal_code": student_profile.postal_code,
                "address_review_required": bool(student_profile.address and (not valid_student_address(student_profile.address) or not valid_postal_code(student_profile.postal_code))),
                "date_of_birth": student_profile.date_of_birth,
                "admission_date": student_profile.admission_date,
                "date_review_warning": student_date_warning(student_profile),
                "minimum_admission_age": student_minimum_age(),
                "profile_picture": (
                    student_profile.profile_picture.url
                    if student_profile.profile_picture
                    else ""
                ),
            }
            if student_profile
            else None
        ),
    }


def college_student_queryset(organization):
    return User.objects.filter(
        role="student",
        organization=organization,
    ).select_related(
        "student_profile"
    )


def serialize_parent_student_link(link):
    student = link.student
    student_user = student.user
    enrollment = StudentEnrollment.objects.filter(
        student=student,
        is_active=True,
        section__organization=student_user.organization,
    ).select_related(
        "section",
        "section__classroom",
    ).first()

    return {
        "link_id": link.id,
        "student_id": student_user.id,
        "student_profile_id": student.id,
        "name": (
            student_user.get_full_name().strip()
            or student_user.username
        ),
        "username": student_user.username,
        "address": student.address,
        "admission_number": student.admission_number,
        "roll_number": (
            enrollment.roll_number
            if enrollment
            else ""
        ),
        "enrollment_id": (
            enrollment.id
            if enrollment
            else None
        ),
        "class_id": (
            enrollment.section.classroom_id
            if enrollment
            else None
        ),
        "section_id": (
            enrollment.section_id
            if enrollment
            else None
        ),
        "academic_session_id": (
            enrollment.section.classroom.academic_session_id
            if enrollment
            else None
        ),
        "relationship": link.relationship,
        "classroom_name": (
            enrollment.section.classroom.name
            if enrollment
            else ""
        ),
        "section_name": (
            enrollment.section.name
            if enrollment
            else ""
        ),
        "academic_session_name": (
            enrollment.section.classroom.academic_session.name
            if enrollment and enrollment.section.classroom.academic_session
            else ""
        ),
    }


def serialize_college_parent_student_link(link):
    parent_profile = link.parent
    parent_user = parent_profile.user
    student_data = serialize_parent_student_link(link)

    return {
        "link_id": link.id,
        "relationship": link.relationship,
        "parent": {
            "id": parent_user.id,
            "parent_profile_id": parent_profile.id,
            "name": (
                parent_user.get_full_name().strip()
                or parent_user.username
            ),
            "username": parent_user.username,
            "email": parent_user.email,
        },
        "student": student_data,
    }


def college_parent_student_link_queryset(organization):
    return ParentStudent.objects.filter(
        parent__user__role="parent",
        parent__user__organization=organization,
        student__user__role="student",
        student__user__organization=organization,
    ).select_related(
        "parent",
        "parent__user",
        "student",
        "student__user",
    )


def serialize_college_parent(user, include_links=False):
    parent_profile = getattr(user, "parent_profile", None)
    linked_students = []

    if include_links and parent_profile:
        links = ParentStudent.objects.filter(
            parent=parent_profile,
            student__user__organization=user.organization,
        ).select_related(
            "student",
            "student__user",
        ).order_by(
            "student__user__first_name",
            "student__user__last_name",
            "student__user__username",
        )
        linked_students = [
            serialize_parent_student_link(link)
            for link in links
        ]

    return {
        "id": user.id,
        "review_fields": identity_review_fields(user, parent_profile) if parent_profile else ["Missing parent profile"],
        "name": (
            user.get_full_name().strip()
            or user.username
        ),
        "first_name": user.first_name,
        "last_name": user.last_name,
        "username": user.username,
        "email": user.email,
        "is_active": user.is_active,
        "date_joined": user.date_joined,
        "profile": (
            {
                "parent_profile_id": parent_profile.id,
                "phone": parent_profile.phone,
                "occupation": parent_profile.occupation,
            }
            if parent_profile
            else None
        ),
        "linked_students_count": (
            getattr(user, "linked_students_count", None)
            if not include_links
            else len(linked_students)
        ) or 0,
        "linked_students": linked_students,
    }


def college_parent_queryset(organization):
    return User.objects.filter(
        role="parent",
        organization=organization,
    ).select_related(
        "parent_profile",
    )


def serialize_college_teacher(user):
    teacher_profile = getattr(user, "teacher_profile", None)
    assignments = []

    if teacher_profile:
        assignments = [
            {
                "id": assignment.id,
                "subject_id": assignment.subject_id,
                "class_id": assignment.section.classroom_id,
                "section_id": assignment.section_id,
                "subject_name": assignment.subject.name,
                "classroom_name": assignment.section.classroom.name,
                "section_name": assignment.section.name,
            }
            for assignment in teacher_profile.teaching_assignments.filter(
                is_active=True,
                subject__organization=user.organization,
                section__organization=user.organization,
            ).select_related(
                "subject",
                "section",
                "section__classroom",
            )
        ]

    return {
        "id": user.id,
        "name": (
            user.get_full_name().strip()
            or user.username
        ),
        "first_name": user.first_name,
        "last_name": user.last_name,
        "username": user.username,
        "email": user.email,
        "is_active": user.is_active,
        "date_joined": user.date_joined,
        "organization": (
            user.organization.name
            if user.organization
            else ""
        ),
        "profile": (
            {
                "teacher_profile_id": teacher_profile.id,
                "employee_id": teacher_profile.employee_id,
                "phone": teacher_profile.phone,
                "qualification": teacher_profile.qualification,
                "joining_date": teacher_profile.joining_date,
            }
            if teacher_profile
            else None
        ),
        "assignment_count": len(assignments),
        "assignments": assignments,
    }


def college_teacher_queryset(organization):
    return User.objects.filter(
        role="teacher",
        organization=organization,
    ).select_related(
        "organization",
        "teacher_profile",
    )


class CollegeAdminTeachersAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can manage teachers."},
                status=403
            )

        teachers = college_teacher_queryset(
            organization
        ).order_by(
            "-date_joined"
        )

        search = request.query_params.get("search", "").strip()

        if search:
            teachers = teachers.filter(
                Q(username__icontains=search)
                | Q(first_name__icontains=search)
                | Q(last_name__icontains=search)
                | Q(email__icontains=search)
            )

        return Response({
            "teachers": [
                serialize_college_teacher(teacher)
                for teacher in teachers
            ]
        })

    def post(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can create teachers."},
                status=403
            )

        requested_username = str(
            request.data.get("username", "") or ""
        ).strip()
        username_auto = request_boolean(
            request.data.get(
                "username_auto",
                not requested_username,
            )
        )
        username = (
            None
            if username_auto or not requested_username
            else requested_username
        )
        password = request.data.get("password", "")
        first_name = request.data.get("first_name", "").strip()
        last_name = request.data.get("last_name", "").strip()
        email = request.data.get("email", "").strip()

        if not email:
            return Response(
                {"detail": "Email is required for teacher accounts."},
                status=400,
            )

        if email_in_use_for_role(email, "teacher"):
            return Response(
                {"detail": "This email is already used by another teacher account."},
                status=400,
            )
        requested_employee_id = str(
            request.data.get("employee_id", "") or ""
        ).strip()
        employee_id_auto = request_boolean(
            request.data.get(
                "employee_id_auto",
                not requested_employee_id,
            )
        )
        employee_id = (
            None
            if employee_id_auto or not requested_employee_id
            else requested_employee_id
        )
        phone = request.data.get("phone", "").strip()
        qualification = request.data.get("qualification", "").strip()
        joining_date = request.data.get("joining_date") or None

        if not valid_person_name(first_name, required=True) or not valid_person_name(last_name):
            return Response({"detail": "Enter valid teacher first and last names."}, status=400)
        if not valid_phone(phone, required=True):
            return Response({"detail": "Active teachers require a valid phone number (10 local digits or a supported India, Canada/US or Australia country-code number)."}, status=400)
        if not valid_qualification(qualification):
            return Response({"detail": "Enter a valid qualification."}, status=400)

        if not password:
            return Response(
                {"detail": "Password is required."},
                status=400
            )
        if not valid_new_account_password(password):
            return Response({"detail": "Password must contain 8+ characters, including letters and numbers, without spaces."}, status=400)

        if username and User.objects.filter(
            username__iexact=username
        ).exists():
            return Response(
                {"detail": "Username already exists."},
                status=400
            )

        if employee_id and TeacherProfile.objects.filter(
            employee_id__iexact=employee_id
        ).exists():
            return Response(
                {"detail": "Employee ID already exists."},
                status=400
            )

        with transaction.atomic():
            teacher = User.objects.create_user(
                username=username,
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name,
                role="teacher",
                organization=organization,
            )

            resolved_employee_id = (
                employee_id
                or generate_available_employee_id(
                    TeacherProfile,
                    first_name,
                    last_name,
                )
            )

            TeacherProfile.objects.create(
                user=teacher,
                employee_id=resolved_employee_id,
                phone=phone,
                qualification=qualification,
                joining_date=joining_date,
            )

        return Response(
            {
                "message": "Teacher created successfully.",
                "teacher": serialize_college_teacher(teacher),
            },
            status=201
        )


class CollegeAdminTeacherDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get_teacher(self, user, teacher_id):
        organization = college_admin_organization(user)

        if not organization:
            return None

        return college_teacher_queryset(organization).filter(
            id=teacher_id
        ).first()

    def get(self, request, teacher_id):
        if request.user.role != "college_admin":
            return Response(
                {"detail": "Only college admins can view teachers."},
                status=403
            )

        teacher = self.get_teacher(request.user, teacher_id)

        if not teacher:
            return Response(
                {"detail": "Teacher not found."},
                status=404
            )

        return Response({
            "teacher": serialize_college_teacher(teacher)
        })

    def patch(self, request, teacher_id):
        if request.user.role != "college_admin":
            return Response(
                {"detail": "Only college admins can update teachers."},
                status=403
            )

        teacher = self.get_teacher(request.user, teacher_id)

        if not teacher:
            return Response(
                {"detail": "Teacher not found."},
                status=404
            )

        profile = getattr(teacher, "teacher_profile", None)

        if not profile:
            return Response(
                {"detail": "Teacher profile not found."},
                status=404
            )

        if "username" in request.data:
            username = request.data.get("username", "").strip()

            if not username:
                return Response(
                    {"detail": "Username cannot be empty."},
                    status=400
                )

            if User.objects.filter(
                username=username
            ).exclude(id=teacher.id).exists():
                return Response(
                    {"detail": "Username already exists."},
                    status=400
                )

            teacher.username = username

        if "first_name" in request.data:
            teacher.first_name = request.data.get(
                "first_name",
                ""
            ).strip()

        if "last_name" in request.data:
            teacher.last_name = request.data.get(
                "last_name",
                ""
            ).strip()

        if "email" in request.data:
            email = request.data.get("email", "").strip()

            if not email:
                return Response(
                    {"detail": "Email cannot be empty."},
                    status=400,
                )

            if email_in_use_for_role(
                email,
                "teacher",
                exclude_user_id=teacher.id,
            ):
                return Response(
                    {"detail": "This email is already used by another teacher account."},
                    status=400,
                )

            teacher.email = email

        if "is_active" in request.data:
            value = request.data.get("is_active")
            teacher.is_active = (
                value.lower() in ["true", "1", "yes", "on"]
                if isinstance(value, str)
                else bool(value)
            )

        if "employee_id" in request.data:
            employee_id = request.data.get(
                "employee_id",
                ""
            ).strip()

            if not employee_id:
                return Response(
                    {"detail": "Employee ID cannot be empty."},
                    status=400
                )

            if TeacherProfile.objects.filter(
                employee_id=employee_id
            ).exclude(id=profile.id).exists():
                return Response(
                    {"detail": "Employee ID already exists."},
                    status=400
                )

            profile.employee_id = employee_id

        if "phone" in request.data:
            profile.phone = request.data.get("phone", "").strip()

        if "qualification" in request.data:
            profile.qualification = request.data.get(
                "qualification",
                ""
            ).strip()

        if "joining_date" in request.data:
            profile.joining_date = (
                request.data.get("joining_date") or None
            )

        if ("first_name" in request.data or "last_name" in request.data) and (
            not valid_person_name(teacher.first_name, required=True)
            or not valid_person_name(teacher.last_name)
        ):
            return Response({"detail": "Enter valid teacher first and last names."}, status=400)
        if ("phone" in request.data or ("is_active" in request.data and teacher.is_active)) and not valid_phone(profile.phone, required=teacher.is_active):
            return Response({"detail": "Active teachers require a valid phone number; deactivated teachers may leave it blank."}, status=400)
        if "qualification" in request.data and not valid_qualification(profile.qualification):
            return Response({"detail": "Enter a valid qualification."}, status=400)

        with transaction.atomic():
            teacher.save(
                update_fields=[
                    "username",
                    "first_name",
                    "last_name",
                    "email",
                    "is_active",
                ]
            )
            profile.save(
                update_fields=[
                    "employee_id",
                    "phone",
                    "qualification",
                    "joining_date",
                ]
            )

        return Response({
            "message": "Teacher updated successfully.",
            "teacher": serialize_college_teacher(teacher),
        })


class CollegeAdminStudentsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can manage students."},
                status=403
            )

        students = college_student_queryset(
            organization
        ).order_by(
            "-date_joined"
        )

        search = request.query_params.get("search", "").strip()

        if search:
            students = students.filter(
                Q(username__icontains=search)
                | Q(first_name__icontains=search)
                | Q(last_name__icontains=search)
                | Q(email__icontains=search)
                | Q(student_profile__address__icontains=search)
            )

        return Response({
            "students": [
                serialize_college_student(student)
                for student in students
            ]
        })

    @transaction.atomic
    def post(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can create students."},
                status=403
            )

        def invalid(detail, *fields, status=400):
            return Response({"detail": detail, "errors": {field: detail for field in fields}}, status=status)

        lock_college(organization.pk)
        requested_username = str(
            request.data.get("username", "") or ""
        ).strip()
        username_auto = request_boolean(
            request.data.get(
                "username_auto",
                not requested_username,
            )
        )
        username = (
            None
            if username_auto or not requested_username
            else requested_username
        )
        password = request.data.get("password", "")
        first_name = request.data.get("first_name", "").strip()
        last_name = request.data.get("last_name", "").strip()
        email = request.data.get("email", "").strip()

        if not email:
            return invalid("Email is required for student accounts.", 'email')

        if not valid_identity_email(email):
            return invalid("Enter a valid student email address with a domain.", 'email')
        if username and not valid_identity_username(username):
            return invalid("Enter a valid non-placeholder student username.", 'username')

        if email_in_use_for_role(email, "student"):
            return invalid("This email is already used by another student account.", 'email')
        admission_number = request.data.get(
            "admission_number",
            ""
        ).strip()
        admission_auto = request_boolean(request.data.get("admission_number_auto", not admission_number))
        phone = request.data.get("phone", "").strip()
        address = request.data.get("address", "").strip()
        postal_code = str(request.data.get("postal_code") or "").strip()
        try:
            date_of_birth, admission_date = validate_student_dates(request.data.get("date_of_birth"), request.data.get("admission_date"))
        except ValueError as exc:
            return invalid(str(exc), 'date_of_birth', 'admission_date')
        parents_payload = request.data.get("parents", [])

        if parents_payload is None:
            parents_payload = []

        if not isinstance(parents_payload, list):
            return invalid("Parents must be provided as a list.", 'parents')

        valid_relationships = {
            choice[0]
            for choice in ParentStudent.Relationship.choices
        }
        prepared_parents = []
        seen_existing_parent_ids = set()
        seen_new_parent_emails = set()

        for index, parent_data in enumerate(parents_payload, start=1):
            if not isinstance(parent_data, dict):
                return invalid(f"Parent {index} details are invalid.", 'parents')

            mode = str(
                parent_data.get("mode", "new") or "new"
            ).strip().lower()
            relationship = str(
                parent_data.get(
                    "relationship",
                    ParentStudent.Relationship.GUARDIAN,
                )
            ).strip()

            if relationship not in valid_relationships:
                return invalid(f"Parent {index} relationship is invalid.", f'parents.{index - 1}.relationship')

            if mode == "existing":
                parent_profile_id = parent_data.get(
                    "parent_profile_id"
                )

                parent_profile = ParentProfile.objects.filter(
                    id=parent_profile_id,
                    user__role="parent",
                    user__organization=organization,
                    user__is_active=True,
                ).select_related("user").first()

                if not parent_profile:
                    return invalid(f"Parent {index} was not found in "
                                "this institution.", f'parents.{index - 1}.parent_profile_id')

                if parent_profile.id in seen_existing_parent_ids:
                    return invalid("The same existing parent cannot be "
                                "selected more than once.", f'parents.{index - 1}.parent_profile_id')

                seen_existing_parent_ids.add(parent_profile.id)
                prepared_parents.append(
                    {
                        "mode": "existing",
                        "relationship": relationship,
                        "profile": parent_profile,
                    }
                )
                continue

            if mode != "new":
                return invalid(f"Parent {index} mode is invalid.", 'parents')

            parent_first_name = str(
                parent_data.get("first_name", "") or ""
            ).strip()
            parent_last_name = str(
                parent_data.get("last_name", "") or ""
            ).strip()
            parent_email = str(
                parent_data.get("email", "") or ""
            ).strip()
            parent_phone = str(
                parent_data.get("phone", "") or ""
            ).strip()
            parent_occupation = str(
                parent_data.get("occupation", "") or ""
            ).strip()
            parent_password = str(
                parent_data.get("password", "") or ""
            )
            parent_requested_username = str(
                parent_data.get("username", "") or ""
            ).strip()
            parent_username_auto = request_boolean(
                parent_data.get(
                    "username_auto",
                    not parent_requested_username,
                )
            )
            parent_username = (
                None
                if parent_username_auto or not parent_requested_username
                else parent_requested_username
            )

            if not parent_first_name:
                return invalid(f"Parent {index} first name is required.", f'parents.{index - 1}.first_name')

            if not parent_email:
                return invalid(f"Parent {index} email is required.", f'parents.{index - 1}.email')
            if not valid_identity_email(parent_email):
                return invalid(f"Parent {index} email address is invalid.", f'parents.{index - 1}.email')

            if not valid_identity_name(parent_first_name, required=True) or not valid_identity_name(parent_last_name):
                return invalid(f"Parent {index} has an invalid name.", f'parents.{index - 1}.first_name', f'parents.{index - 1}.last_name')
            if not valid_identity_phone(parent_phone):
                return invalid(f"Parent {index} has an invalid phone number.", f'parents.{index - 1}.phone')

            if not valid_guardian_occupation(parent_occupation):
                return invalid(f"Parent {index}: enter a valid occupation or leave it blank.", f'parents.{index - 1}.occupation')
            if parent_username and not valid_identity_username(parent_username):
                return invalid(f"Parent {index}: enter a valid non-placeholder username.", f'parents.{index - 1}.username')

            normalized_parent_email = parent_email.lower()

            if normalized_parent_email in seen_new_parent_emails:
                return invalid("The same new parent email cannot be "
                            "used more than once.", f'parents.{index - 1}.email')

            if email_in_use_for_role(parent_email, "parent"):
                return invalid(f'A parent account already uses "{parent_email}". '
                            "Select Existing Parent instead.", f'parents.{index - 1}.email')

            if not parent_password:
                return invalid(f"Parent {index} password is required.", f'parents.{index - 1}.password')
            if not valid_new_account_password(parent_password):
                return invalid(f"Parent {index} password must contain 8+ characters with letters and numbers.", f'parents.{index - 1}.password')

            if parent_username and User.objects.filter(
                username__iexact=parent_username
            ).exists():
                return invalid(f'Parent username "{parent_username}" '
                            "already exists.", f'parents.{index - 1}.username')

            seen_new_parent_emails.add(normalized_parent_email)
            prepared_parents.append(
                {
                    "mode": "new",
                    "relationship": relationship,
                    "username": parent_username,
                    "email": parent_email,
                    "password": parent_password,
                    "first_name": parent_first_name,
                    "last_name": parent_last_name,
                    "phone": parent_phone,
                    "occupation": parent_occupation,
                }
            )

        if not password:
            return invalid("Password is required.", 'password')
        if not valid_new_account_password(password):
            return invalid("Password must contain 8+ characters, including letters and numbers, without spaces.", 'password')

        if not admission_auto and not admission_number:
            return invalid("Admission number is required.", 'admission_number')
        if not admission_auto and (not valid_admission_number(admission_number) or is_placeholder(admission_number)):
            return invalid("Admission number may contain only letters, numbers, hyphens, underscores or slashes (minimum 3 characters).", 'admission_number')
        if not valid_identity_name(first_name, required=True) or not valid_identity_name(last_name):
            return invalid("Enter valid student first and last names.", 'first_name', 'last_name')
        if not valid_identity_phone(phone):
            return invalid("Enter a valid student phone number (10 local digits or a supported India, Canada/US or Australia country-code number).", 'phone')
        if not valid_student_address(address):
            return invalid("Enter a complete address (5–1000 characters) or leave it blank.", 'address')
        if postal_code and not valid_postal_code(postal_code):
            return invalid("Enter a valid postal or PIN code.", 'postal_code')
        if address and not postal_code:
            return invalid("A postal or PIN code is required when providing a student address.", 'postal_code')
        if User.objects.filter(organization=organization, email__iexact=email).exclude(role="student").exists():
            return invalid("This email already belongs to an account with another portal role.", 'email')


        if username and User.objects.filter(
            username__iexact=username
        ).exists():
            return invalid("Username already exists.", 'username')

        if student_duplicate_candidates(organization, first_name, last_name, address, date_of_birth):
            return invalid("A student with the same name and address already exists. Review the existing account or provide a distinguishing date of birth.", 'first_name', 'address', 'date_of_birth', status=409)

        if not admission_auto and StudentProfile.objects.filter(
            admission_number__iexact=admission_number
        ).exists():
            return invalid("Admission number already exists.", 'admission_number')

        with transaction.atomic():
            student = User.objects.create_user(
                username=username,
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name,
                role="student",
                organization=organization,
            )

            profile_fields = dict(
                phone=phone, address=address, postal_code=postal_code,
                date_of_birth=date_of_birth, admission_date=admission_date,
            )
            if admission_auto:
                student_profile = create_student_profile_with_admission(student, **profile_fields)
            else:
                student_profile = StudentProfile.objects.create(
                    user=student, admission_number=admission_number, **profile_fields
                )

            linked_parents = []

            for parent_data in prepared_parents:
                if parent_data["mode"] == "existing":
                    parent_profile = parent_data["profile"]
                else:
                    parent_user = User.objects.create_user(
                        username=parent_data["username"],
                        email=parent_data["email"],
                        password=parent_data["password"],
                        first_name=parent_data["first_name"],
                        last_name=parent_data["last_name"],
                        role="parent",
                        organization=organization,
                    )

                    parent_profile = ParentProfile.objects.create(
                        user=parent_user,
                        phone=parent_data["phone"],
                        occupation=parent_data["occupation"],
                    )

                link = ParentStudent.objects.create(
                    parent=parent_profile,
                    student=student_profile,
                    relationship=parent_data["relationship"],
                )

                linked_parents.append(
                    {
                        "link_id": link.id,
                        "relationship": link.relationship,
                        "parent_profile_id": parent_profile.id,
                        "parent_id": parent_profile.user_id,
                        "name": (
                            parent_profile.user.get_full_name().strip()
                            or parent_profile.user.username
                        ),
                        "username": parent_profile.user.username,
                        "email": parent_profile.user.email,
                    }
                )

        return Response(
            {
                "message": (
                    "Student created successfully"
                    + (
                        " and parent account(s) linked."
                        if linked_parents
                        else "."
                    )
                ),
                "student": serialize_college_student(student),
                "parents": linked_parents,
            },
            status=201
        )


class CollegeAdminStudentDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get_student(self, user, student_id):
        organization = college_admin_organization(user)

        if not organization:
            return None

        return college_student_queryset(organization).filter(
            id=student_id
        ).first()

    def get(self, request, student_id):
        if request.user.role != "college_admin":
            return Response(
                {"detail": "Only college admins can view students."},
                status=403
            )

        student = self.get_student(request.user, student_id)

        if not student:
            return Response(
                {"detail": "Student not found."},
                status=404
            )

        return Response({
            "student": serialize_college_student(student)
        })

    @transaction.atomic
    def patch(self, request, student_id):
        if request.user.role != "college_admin":
            return Response(
                {"detail": "Only college admins can update students."},
                status=403
            )

        student = self.get_student(request.user, student_id)

        if not student:
            return Response(
                {"detail": "Student not found."},
                status=404
            )

        lock_college(student.organization_id)
        student.refresh_from_db()
        profile = getattr(student, "student_profile", None)

        if not profile:
            return Response(
                {"detail": "Student profile not found."},
                status=404
            )

        if "username" in request.data:
            username = request.data.get("username", "").strip()

            if not valid_identity_username(username):
                return Response(
                    {"detail": "Enter a valid non-placeholder username."},
                    status=400
                )

            if User.objects.filter(
                username__iexact=username
            ).exclude(id=student.id).exists():
                return Response(
                    {"detail": "Username already exists."},
                    status=400
                )

            student.username = username

        if "first_name" in request.data:
            student.first_name = request.data.get(
                "first_name",
                ""
            ).strip()

        if "last_name" in request.data:
            student.last_name = request.data.get(
                "last_name",
                ""
            ).strip()

        if "email" in request.data:
            email = request.data.get("email", "").strip()

            if not email:
                return Response(
                    {"detail": "Email cannot be empty."},
                    status=400,
                )

            if email_in_use_for_role(
                email,
                "student",
                exclude_user_id=student.id,
            ):
                return Response(
                    {"detail": "This email is already used by another student account."},
                    status=400,
                )

            if not valid_identity_email(email):
                return Response({"detail": "Enter a valid student email address."}, status=400)
            student.email = email

        if "is_active" in request.data:
            student.is_active = request_boolean(request.data.get("is_active"))

        if "admission_number" in request.data:
            admission_number = request.data.get(
                "admission_number",
                ""
            ).strip()

            if not admission_number:
                return Response(
                    {"detail": "Admission number cannot be empty."},
                    status=400
                )

            if StudentProfile.objects.filter(
                admission_number__iexact=admission_number
            ).exclude(id=profile.id).exists():
                return Response(
                    {"detail": "Admission number already exists."},
                    status=400
                )

            profile.admission_number = admission_number

        if "phone" in request.data:
            profile.phone = request.data.get("phone", "").strip()

        if "address" in request.data:
            profile.address = request.data.get("address", "").strip()
        if "postal_code" in request.data:
            profile.postal_code = str(request.data.get("postal_code") or "").strip()
        if ("address" in request.data or "postal_code" in request.data):
            if not valid_student_address(profile.address):
                return Response({"detail": "Enter a complete address (5–1000 characters) or leave it blank."}, status=400)
            if profile.postal_code and not valid_postal_code(profile.postal_code):
                return Response({"detail": "Enter a valid postal or PIN code."}, status=400)
            if profile.address and not profile.postal_code:
                return Response({"detail": "Enter a postal or PIN code when changing a student's address."}, status=400)

        if "date_of_birth" in request.data:
            profile.date_of_birth = (
                request.data.get("date_of_birth") or None
            )

        if "admission_date" in request.data:
            profile.admission_date = (
                request.data.get("admission_date") or None
            )

        if {"date_of_birth", "admission_date"} & set(request.data):
            first_enrolled = profile.enrollments.order_by("enrolled_at").values_list("enrolled_at", flat=True).first()
            try:
                profile.date_of_birth, profile.admission_date = validate_student_dates(profile.date_of_birth, profile.admission_date, first_enrolled=first_enrolled)
            except ValueError as exc:
                return Response({"detail": str(exc)}, status=400)

        if ("first_name" in request.data or "last_name" in request.data) and (
            not valid_identity_name(student.first_name, required=True)
            or not valid_identity_name(student.last_name)
        ):
            return Response({"detail": "Enter valid student first and last names."}, status=400)
        if "phone" in request.data and not valid_identity_phone(profile.phone):
            return Response({"detail": "Enter a valid student phone number."}, status=400)
        if "admission_number" in request.data and (not valid_admission_number(profile.admission_number) or is_placeholder(profile.admission_number)):
            return Response({"detail": "Admission number contains invalid characters."}, status=400)
        if "email" in request.data and User.objects.filter(organization=student.organization, email__iexact=student.email).exclude(pk=student.pk).exclude(role="student").exists():
            return Response({"detail": "This email belongs to a different portal role."}, status=400)

        if {"first_name", "last_name", "address", "date_of_birth"} & set(request.data) and student_duplicate_candidates(
            student.organization, student.first_name, student.last_name, profile.address, profile.date_of_birth, exclude_user_id=student.pk,
        ):
            return Response({"detail": "A student with the same name and address already exists. Review the existing account before saving."}, status=409)

        if "is_active" in request.data and student.is_active and identity_review_fields(student, profile):
            return Response({"detail": "Review these fields before activating the account: " + ", ".join(identity_review_fields(student, profile))}, status=400)

        with transaction.atomic():
            student.save(
                update_fields=[
                    "username",
                    "first_name",
                    "last_name",
                    "email",
                    "is_active",
                ]
            )
            profile.save(
                update_fields=[
                    "admission_number",
                    "phone",
                    "address",
                    "postal_code",
                    "date_of_birth",
                    "admission_date",
                ]
            )

        return Response({
            "message": "Student updated successfully.",
            "student": serialize_college_student(student),
        })


    @transaction.atomic
    def delete(self, request, student_id):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response({"detail": "Only college admins can delete students."}, status=403)

        student = User.objects.select_for_update().filter(
            pk=student_id, role="student", organization=organization,
        ).first()
        if not student:
            return Response({"detail": "Student not found."}, status=404)
        if student.is_staff or student.is_superuser:
            return Response({"detail": "This account has elevated permissions and cannot be deleted here."}, status=409)

        profile = StudentProfile.objects.select_for_update().filter(user=student).first()

        # Fail closed on related data, including future modules and hidden
        # through tables. Only account-local notifications, tokens and guardian
        # links may be removed with an otherwise unused student account.
        allowed_user_relations = {
            ("accounts.studentprofile", "user"),
            ("notifications.notification", "user"),
            ("token_blacklist.outstandingtoken", "user"),
        }
        allowed_profile_relations = {("academics.parentstudent", "student")}

        def has_protected_history(instance, allowed):
            for relation in instance._meta.get_fields(include_hidden=True):
                if not relation.auto_created or relation.concrete or not relation.is_relation:
                    continue
                if not (relation.one_to_many or relation.one_to_one or relation.many_to_many):
                    continue
                field = relation.field
                model = relation.related_model
                if (model._meta.label_lower, field.name) in allowed:
                    continue
                if model._base_manager.filter(**{field.name: instance}).exists():
                    return True
            return False

        if has_protected_history(student, allowed_user_relations) or (
            profile and has_protected_history(profile, allowed_profile_relations)
        ):
            return Response({
                "detail": "This student has linked academic, financial or other protected records. Deactivate the account instead to preserve its history."
            }, status=409)

        try:
            with transaction.atomic():
                student.delete()
        except IntegrityError:
            return Response({"detail": "This student has protected records and cannot be deleted. Deactivate the account instead."}, status=409)
        return Response({"message": "Student deleted successfully."})


class CollegeAdminParentsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can manage parents."},
                status=403
            )

        parents = college_parent_queryset(
            organization
        ).annotate(
            linked_students_count=Count(
                "parent_profile__student_links",
                distinct=True,
            )
        ).order_by(
            "-date_joined"
        )

        search = request.query_params.get("search", "").strip()

        status_filter = request.query_params.get("status", "").strip()
        if status_filter in ("active", "inactive"):
            parents = parents.filter(is_active=status_filter == "active")

        if search:
            from django.db.models import Value
            from django.db.models.functions import Concat, Replace
            phone = re.sub(r"[+\s().-]", "", search)
            parents = parents.annotate(full_search_name=Concat("first_name", Value(" "), "last_name"))
            phone_condition = Q(parent_profile__phone__icontains=search)
            if phone.isascii() and phone.isdigit():
                normalized = "parent_profile__phone"
                for char in ("+", " ", "-", "(", ")", "."):
                    normalized = Replace(normalized, Value(char), Value(""))
                parents = parents.annotate(search_phone=normalized)
                phone_condition |= Q(search_phone__icontains=phone)
            parents = parents.filter(
                Q(username__icontains=search)
                | Q(first_name__icontains=search)
                | Q(last_name__icontains=search)
                | Q(email__icontains=search)
                | Q(full_search_name__icontains=search)
                | phone_condition
            )

        return Response({
            "parents": [
                serialize_college_parent(parent)
                for parent in parents
            ]
        })

    def post(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can create parents."},
                status=403
            )

        requested_username = str(
            request.data.get("username", "") or ""
        ).strip()
        username_auto = request_boolean(
            request.data.get(
                "username_auto",
                not requested_username,
            )
        )
        username = (
            None
            if username_auto or not requested_username
            else requested_username
        )
        password = request.data.get("password", "")
        first_name = request.data.get("first_name", "").strip()
        last_name = request.data.get("last_name", "").strip()
        email = request.data.get("email", "").strip()

        if not email:
            return Response(
                {"detail": "Email is required for parent accounts."},
                status=400,
            )
        if not valid_identity_email(email):
            return Response(
                {"detail": "Enter a valid parent email address with a domain (example@domain.com)."},
                status=400,
            )

        if email_in_use_for_role(email, "parent"):
            return Response(
                {"detail": "This email is already used by another parent account."},
                status=400,
            )
        phone = request.data.get("phone", "").strip()
        occupation = request.data.get("occupation", "").strip()
        if not valid_guardian_occupation(occupation):
            return Response({"detail": "Enter a valid occupation or leave it blank."}, status=400)
        if username and not valid_identity_username(username):
            return Response({"detail": "Enter a valid non-placeholder parent username."}, status=400)
        if not valid_identity_name(first_name, required=True) or not valid_identity_name(last_name):
            return Response({"detail": "Enter valid parent first and last names."}, status=400)
        if not valid_identity_phone(phone):
            return Response({"detail": "Enter a valid parent phone number."}, status=400)


        if not password:
            return Response(
                {"detail": "Password is required."},
                status=400
            )
        if not valid_new_account_password(password):
            return Response({"detail": "Password must contain 8+ characters, including letters and numbers, without spaces."}, status=400)

        if username and User.objects.filter(
            username__iexact=username
        ).exists():
            return Response(
                {"detail": "Username already exists."},
                status=400
            )

        with transaction.atomic():
            parent = User.objects.create_user(
                username=username,
                email=email,
                password=password,
                first_name=first_name,
                last_name=last_name,
                role="parent",
                organization=organization,
            )

            ParentProfile.objects.create(
                user=parent,
                phone=phone,
                occupation=occupation,
            )

        return Response(
            {
                "message": "Parent created successfully.",
                "parent": serialize_college_parent(parent),
            },
            status=201
        )


class CollegeAdminParentDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get_parent(self, user, parent_id):
        organization = college_admin_organization(user)

        if not organization:
            return None

        return college_parent_queryset(organization).filter(
            id=parent_id
        ).first()

    def get(self, request, parent_id):
        if request.user.role != "college_admin":
            return Response(
                {"detail": "Only college admins can view parents."},
                status=403
            )

        parent = self.get_parent(request.user, parent_id)

        if not parent:
            return Response(
                {"detail": "Parent not found."},
                status=404
            )

        return Response({
            "parent": serialize_college_parent(
                parent,
                include_links=True,
            )
        })

    def patch(self, request, parent_id):
        if request.user.role != "college_admin":
            return Response(
                {"detail": "Only college admins can update parents."},
                status=403
            )

        parent = self.get_parent(request.user, parent_id)

        if not parent:
            return Response(
                {"detail": "Parent not found."},
                status=404
            )

        profile = getattr(parent, "parent_profile", None)

        if not profile:
            return Response(
                {"detail": "Parent profile not found."},
                status=404
            )

        if "username" in request.data:
            username = request.data.get("username", "").strip()

            if not valid_identity_username(username):
                return Response(
                    {"detail": "Enter a valid non-placeholder username."},
                    status=400
                )

            if User.objects.filter(
                username__iexact=username
            ).exclude(id=parent.id).exists():
                return Response(
                    {"detail": "Username already exists."},
                    status=400
                )

            parent.username = username

        if "first_name" in request.data:
            parent.first_name = request.data.get(
                "first_name",
                ""
            ).strip()

        if "last_name" in request.data:
            parent.last_name = request.data.get(
                "last_name",
                ""
            ).strip()

        if "email" in request.data:
            email = request.data.get("email", "").strip()

            if not email:
                return Response(
                    {"detail": "Email cannot be empty."},
                    status=400,
                )

            if not valid_identity_email(email):
                return Response(
                    {"detail": "Enter a valid parent email address with a domain."},
                    status=400,
                )

            if email_in_use_for_role(
                email,
                "parent",
                exclude_user_id=parent.id,
            ):
                return Response(
                    {"detail": "This email is already used by another parent account."},
                    status=400,
                )

            parent.email = email

        if "is_active" in request.data:
            value = request.data.get("is_active")
            parent.is_active = (
                value.lower() in ["true", "1", "yes", "on"]
                if isinstance(value, str)
                else bool(value)
            )

        if "phone" in request.data:
            profile.phone = request.data.get("phone", "").strip()

        if "occupation" in request.data:
            profile.occupation = request.data.get(
                "occupation",
                ""
            ).strip()

        if "occupation" in request.data and not valid_guardian_occupation(profile.occupation):
            return Response({"detail": "Enter a valid occupation or leave it blank."}, status=400)
        if ("first_name" in request.data or "last_name" in request.data) and (
            not valid_identity_name(parent.first_name, required=True)
            or not valid_identity_name(parent.last_name)
        ):
            return Response({"detail": "Enter valid parent first and last names."}, status=400)
        if "phone" in request.data and not valid_identity_phone(profile.phone):
            return Response({"detail": "Enter a valid parent phone number."}, status=400)

        if "is_active" in request.data and parent.is_active and identity_review_fields(parent, profile):
            return Response({"detail": "Review these fields before activating the account: " + ", ".join(identity_review_fields(parent, profile))}, status=400)

        with transaction.atomic():
            parent.save(
                update_fields=[
                    "username",
                    "first_name",
                    "last_name",
                    "email",
                    "is_active",
                ]
            )
            profile.save(
                update_fields=[
                    "phone",
                    "occupation",
                ]
            )

        return Response({
            "message": "Parent updated successfully.",
            "parent": serialize_college_parent(
                parent,
                include_links=True,
            ),
        })


class CollegeAdminParentLinkOptionsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, parent_id):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can manage parent links."},
                status=403
            )

        parent = college_parent_queryset(organization).filter(
            id=parent_id
        ).first()

        if not parent:
            return Response(
                {"detail": "Parent not found."},
                status=404
            )

        parent_profile = getattr(parent, "parent_profile", None)

        if not parent_profile:
            return Response(
                {"detail": "Parent profile not found."},
                status=404
            )

        linked_student_ids = ParentStudent.objects.filter(
            parent=parent_profile,
            student__user__organization=organization,
        ).values_list(
            "student_id",
            flat=True,
        )

        students = StudentProfile.objects.filter(
            user__role="student",
            user__organization=organization,
        ).exclude(
            id__in=linked_student_ids,
        ).select_related(
            "user",
        ).order_by(
            "user__first_name",
            "user__last_name",
            "user__username",
        )

        return Response({
            "students": [
                {
                    "student_profile_id": student.id,
                    "student_id": student.user_id,
                    "name": (
                        student.user.get_full_name().strip()
                        or student.user.username
                    ),
                    "username": student.user.username,
                    "admission_number": student.admission_number,
                }
                for student in students
            ],
            "relationships": [
                {
                    "value": value,
                    "label": label,
                }
                for value, label in ParentStudent.Relationship.choices
            ],
        })


class CollegeAdminParentStudentLinkSetupAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can manage parent links."},
                status=403
            )

        parents = ParentProfile.objects.filter(
            user__role="parent",
            user__organization=organization,
            user__is_active=True,
        ).select_related(
            "user",
        ).order_by(
            "user__first_name",
            "user__last_name",
            "user__username",
        )
        students = StudentProfile.objects.filter(
            user__role="student",
            user__organization=organization,
            user__is_active=True,
        ).select_related(
            "user",
        ).order_by(
            "user__first_name",
            "user__last_name",
            "user__username",
        )

        return Response({
            "parents": [
                {
                    "parent_profile_id": parent.id,
                    "parent_id": parent.user_id,
                    "name": (
                        parent.user.get_full_name().strip()
                        or parent.user.username
                    ),
                    "username": parent.user.username,
                    "email": parent.user.email,
                }
                for parent in parents
            ],
            "students": [
                {
                    "student_profile_id": student.id,
                    "student_id": student.user_id,
                    "name": (
                        student.user.get_full_name().strip()
                        or student.user.username
                    ),
                    "username": student.user.username,
                    "admission_number": student.admission_number,
                }
                for student in students
            ],
            "relationships": [
                {
                    "value": value,
                    "label": label,
                }
                for value, label in ParentStudent.Relationship.choices
            ],
        })


class CollegeAdminParentStudentLinkManagementAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can manage parent links."},
                status=403
            )

        links = college_parent_student_link_queryset(
            organization
        ).order_by(
            "parent__user__first_name",
            "parent__user__last_name",
            "student__user__first_name",
            "student__user__last_name",
        )
        search = request.query_params.get("search", "").strip()

        if search:
            links = links.filter(
                Q(parent__user__first_name__icontains=search)
                | Q(parent__user__last_name__icontains=search)
                | Q(parent__user__username__icontains=search)
                | Q(parent__user__email__icontains=search)
                | Q(student__user__first_name__icontains=search)
                | Q(student__user__last_name__icontains=search)
                | Q(student__user__username__icontains=search)
                | Q(student__admission_number__icontains=search)
            )

        return Response({
            "links": [
                serialize_college_parent_student_link(link)
                for link in links
            ]
        })

    def post(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can create parent links."},
                status=403
            )

        parent_profile_id = request.data.get(
            "parent_profile_id"
        )
        student_profile_id = request.data.get(
            "student_profile_id"
        )
        relationship = request.data.get(
            "relationship",
            ParentStudent.Relationship.GUARDIAN,
        )
        valid_relationships = [
            choice[0]
            for choice in ParentStudent.Relationship.choices
        ]

        if relationship not in valid_relationships:
            return Response(
                {"detail": "Invalid relationship."},
                status=400
            )

        parent = ParentProfile.objects.filter(
            id=parent_profile_id,
            user__role="parent",
            user__organization=organization,
        ).select_related(
            "user",
        ).first()

        if not parent:
            return Response(
                {"detail": "Parent not found."},
                status=404
            )

        student = StudentProfile.objects.filter(
            id=student_profile_id,
            user__role="student",
            user__organization=organization,
        ).select_related(
            "user",
        ).first()

        if not student:
            return Response(
                {"detail": "Student not found."},
                status=404
            )

        if ParentStudent.objects.filter(
            parent=parent,
            student=student,
        ).exists():
            return Response(
                {"detail": "Student is already linked to this parent."},
                status=400
            )

        link = ParentStudent.objects.create(
            parent=parent,
            student=student,
            relationship=relationship,
        )

        return Response(
            {
                "message": "Parent-student link created successfully.",
                "link": serialize_college_parent_student_link(link),
            },
            status=201
        )


class CollegeAdminParentStudentLinkManagementDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get_link(self, user, link_id):
        organization = college_admin_organization(user)

        if not organization:
            return None

        return college_parent_student_link_queryset(
            organization
        ).filter(
            id=link_id
        ).first()

    def patch(self, request, link_id):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can update parent links."},
                status=403
            )

        link = self.get_link(request.user, link_id)

        if not link:
            return Response(
                {"detail": "Parent-student link not found."},
                status=404
            )

        relationship = request.data.get(
            "relationship",
            link.relationship,
        )
        valid_relationships = [
            choice[0]
            for choice in ParentStudent.Relationship.choices
        ]

        if relationship not in valid_relationships:
            return Response(
                {"detail": "Invalid relationship."},
                status=400
            )

        link.relationship = relationship
        link.save(update_fields=["relationship"])

        return Response({
            "message": "Parent-student link updated successfully.",
            "link": serialize_college_parent_student_link(link),
        })

    def delete(self, request, link_id):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can unlink students."},
                status=403
            )

        link = self.get_link(request.user, link_id)

        if not link:
            return Response(
                {"detail": "Parent-student link not found."},
                status=404
            )

        link.delete()

        return Response({
            "message": "Parent-student link removed successfully."
        })


class CollegeAdminParentStudentLinksAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def post(self, request, parent_id):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can link students."},
                status=403
            )

        parent = college_parent_queryset(organization).filter(
            id=parent_id
        ).first()

        if not parent:
            return Response(
                {"detail": "Parent not found."},
                status=404
            )

        parent_profile = getattr(parent, "parent_profile", None)

        if not parent_profile:
            return Response(
                {"detail": "Parent profile not found."},
                status=404
            )

        student_profile_id = request.data.get("student_profile_id")
        relationship = request.data.get(
            "relationship",
            ParentStudent.Relationship.GUARDIAN,
        )

        valid_relationships = [
            choice[0]
            for choice in ParentStudent.Relationship.choices
        ]

        if relationship not in valid_relationships:
            return Response(
                {"detail": "Invalid relationship."},
                status=400
            )

        student = StudentProfile.objects.filter(
            id=student_profile_id,
            user__role="student",
            user__organization=organization,
        ).select_related(
            "user",
        ).first()

        if not student:
            return Response(
                {"detail": "Student not found."},
                status=404
            )

        if ParentStudent.objects.filter(
            parent=parent_profile,
            student=student,
        ).exists():
            return Response(
                {"detail": "Student is already linked to this parent."},
                status=400
            )

        link = ParentStudent.objects.create(
            parent=parent_profile,
            student=student,
            relationship=relationship,
        )

        return Response(
            {
                "message": "Student linked successfully.",
                "link": serialize_parent_student_link(link),
            },
            status=201
        )


class CollegeAdminParentStudentLinkDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def delete(self, request, parent_id, link_id):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can unlink students."},
                status=403
            )

        parent = college_parent_queryset(organization).filter(
            id=parent_id
        ).first()

        if not parent:
            return Response(
                {"detail": "Parent not found."},
                status=404
            )

        parent_profile = getattr(parent, "parent_profile", None)

        if not parent_profile:
            return Response(
                {"detail": "Parent profile not found."},
                status=404
            )

        link = ParentStudent.objects.filter(
            id=link_id,
            parent=parent_profile,
            student__user__organization=organization,
        ).first()

        if not link:
            return Response(
                {"detail": "Parent-student link not found."},
                status=404
            )

        link.delete()

        return Response({
            "message": "Student unlinked successfully."
        })


def serialize_college_enrollment(enrollment):
    student_user = enrollment.student.user
    section = enrollment.section
    classroom = section.classroom
    academic_session = classroom.academic_session

    return {
        "enrollment_id": enrollment.id,
        "student_id": enrollment.student_id,
        "student_user_id": student_user.id,
        "admission_number": enrollment.student.admission_number,
        "academic_session_id": academic_session.id,
        "class_id": classroom.id,
        "section_id": section.id,
        "student_name": (
            student_user.get_full_name().strip()
            or student_user.username
        ),
        "username": student_user.username,
        "roll_number": enrollment.roll_number,
        "classroom_name": classroom.name,
        "section_name": section.name,
        "academic_session": academic_session.name,
        "is_active": enrollment.is_active,
        "enrolled_at": enrollment.enrolled_at,
    }


def college_enrollment_queryset(organization):
    return StudentEnrollment.objects.filter(
        section__organization=organization,
        student__user__organization=organization,
        student__user__role="student",
    ).select_related(
        "student",
        "student__user",
        "section",
        "section__classroom",
        "section__classroom__academic_session",
    )


def serialize_college_teacher_assignment(assignment):
    section = assignment.section
    classroom = section.classroom
    session = classroom.academic_session

    return {
        "assignment_id": assignment.id,
        "teacher_id": assignment.teacher.user_id,
        "teacher_name": (
            assignment.teacher.user.get_full_name().strip()
            or assignment.teacher.user.username
        ),
        "subject_id": assignment.subject_id,
        "subject_name": assignment.subject.name,
        "subject_code": assignment.subject.code,
        "section_id": section.id,
        "section_name": section.name,
        "class_id": classroom.id,
        "class_name": classroom.name,
        "academic_session_id": session.id,
        "academic_session": session.name,
        "is_active": assignment.is_active,
    }


def college_teacher_assignment_queryset(organization):
    return TeacherAssignment.objects.filter(
        teacher__user__organization=organization,
        teacher__user__role="teacher",
        subject__organization=organization,
        subject__classroom__organization=organization,
        subject__classroom__academic_session__organization=organization,
        section__organization=organization,
        section__classroom__organization=organization,
        section__classroom__academic_session__organization=organization,
    ).select_related(
        "teacher",
        "teacher__user",
        "subject",
        "subject__classroom",
        "section",
        "section__classroom",
        "section__classroom__academic_session",
    )


def parse_boolean(value):
    return (
        value.lower() in ["true", "1", "yes", "on"]
        if isinstance(value, str)
        else bool(value)
    )


def get_college_teacher_profile(teacher_id, organization):
    return TeacherProfile.objects.filter(
        user_id=teacher_id,
        user__role="teacher",
        user__is_active=True,
        user__organization=organization,
    ).select_related("user").first()


def get_college_subject(subject_id, organization):
    return Subject.objects.filter(
        id=subject_id,
        organization=organization,
        classroom__organization=organization,
        classroom__academic_session__organization=organization,
    ).select_related(
        "classroom",
        "classroom__academic_session",
    ).first()


def get_college_section(section_id, organization):
    return Section.objects.filter(
        id=section_id,
        organization=organization,
        classroom__organization=organization,
        classroom__academic_session__organization=organization,
    ).select_related(
        "classroom",
        "classroom__academic_session",
    ).first()


def validate_teacher_assignment_payload(
    data,
    organization,
    assignment=None,
):
    teacher = assignment.teacher if assignment else None
    subject = assignment.subject if assignment else None
    section = assignment.section if assignment else None
    is_active = assignment.is_active if assignment else True

    if "teacher_id" in data or not assignment:
        teacher = get_college_teacher_profile(
            data.get("teacher_id"),
            organization,
        )

        if not teacher:
            return None, {"detail": "Teacher not found."}, 404

    if "subject_id" in data or not assignment:
        subject = get_college_subject(
            data.get("subject_id"),
            organization,
        )

        if not subject:
            return None, {"detail": "Subject not found."}, 404

    if "section_id" in data or not assignment:
        section = get_college_section(
            data.get("section_id"),
            organization,
        )

        if not section:
            return None, {"detail": "Section not found."}, 404

    if subject.classroom_id != section.classroom_id:
        return (
            None,
            {"detail": "Subject and section must belong to the same class."},
            400,
        )

    if "is_active" in data:
        is_active = parse_boolean(data.get("is_active"))

    duplicate = TeacherAssignment.objects.filter(
        teacher=teacher,
        subject=subject,
        section=section,
    )

    if assignment:
        duplicate = duplicate.exclude(id=assignment.id)

    if duplicate.exists():
        return (
            None,
            {
                "detail": (
                    "This teacher is already assigned to this subject "
                    "and section."
                )
            },
            400,
        )

    return {
        "teacher": teacher,
        "subject": subject,
        "section": section,
        "is_active": is_active,
    }, None, None


class CollegeAdminTeacherAssignmentSetupAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can manage assignments."},
                status=403
            )

        teachers = college_teacher_queryset(
            organization
        ).filter(
            is_active=True,
            teacher_profile__isnull=False,
        ).order_by(
            "first_name",
            "username",
        )

        sessions = AcademicSession.objects.filter(
            organization=organization
        ).order_by(
            "-is_active",
            "name",
        )

        classrooms = ClassRoom.objects.filter(
            organization=organization,
            academic_session__organization=organization,
        ).select_related(
            "academic_session"
        ).order_by(
            "name"
        )

        sections = Section.objects.filter(
            organization=organization,
            classroom__organization=organization,
            classroom__academic_session__organization=organization,
        ).select_related(
            "classroom",
            "classroom__academic_session",
        ).order_by(
            "classroom__name",
            "name",
        )

        subjects = Subject.objects.filter(
            organization=organization,
            classroom__organization=organization,
            classroom__academic_session__organization=organization,
        ).select_related(
            "classroom",
            "classroom__academic_session",
        ).order_by(
            "name"
        )

        return Response({
            "teachers": [
                {
                    "id": teacher.id,
                    "name": (
                        teacher.get_full_name().strip()
                        or teacher.username
                    ),
                    "username": teacher.username,
                }
                for teacher in teachers
            ],
            "academic_sessions": [
                {
                    "id": session.id,
                    "name": session.name,
                    "is_active": session.is_active,
                }
                for session in sessions
            ],
            "classes": [
                {
                    "id": classroom.id,
                    "name": classroom.name,
                    "academic_session_id": (
                        classroom.academic_session_id
                    ),
                }
                for classroom in classrooms
            ],
            "sections": [
                {
                    "id": section.id,
                    "name": section.name,
                    "class_id": section.classroom_id,
                    "academic_session_id": (
                        section.classroom.academic_session_id
                    ),
                }
                for section in sections
            ],
            "subjects": [
                {
                    "id": subject.id,
                    "name": subject.name,
                    "code": subject.code,
                    "class_id": subject.classroom_id,
                    "academic_session_id": (
                        subject.classroom.academic_session_id
                    ),
                }
                for subject in subjects
            ],
        })


class CollegeAdminTeacherAssignmentsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can view assignments."},
                status=403
            )

        assignments = college_teacher_assignment_queryset(
            organization
        ).order_by(
            "-is_active",
            "teacher__user__username",
            "subject__name",
        )

        search = request.query_params.get("search", "").strip()

        if search:
            assignments = assignments.filter(
                Q(teacher__user__username__icontains=search)
                | Q(teacher__user__first_name__icontains=search)
                | Q(teacher__user__last_name__icontains=search)
                | Q(subject__name__icontains=search)
                | Q(subject__code__icontains=search)
                | Q(section__name__icontains=search)
                | Q(section__classroom__name__icontains=search)
            )

        return Response({
            "assignments": [
                serialize_college_teacher_assignment(assignment)
                for assignment in assignments
            ]
        })

    def post(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can create assignments."},
                status=403
            )

        values, error, status_code = validate_teacher_assignment_payload(
            request.data,
            organization,
        )

        if error:
            return Response(error, status=status_code)

        try:
            assignment = TeacherAssignment.objects.create(**values)
        except IntegrityError:
            return Response(
                {
                    "detail": (
                        "This teacher is already assigned to this subject "
                        "and section."
                    )
                },
                status=400
            )

        return Response(
            {
                "message": "Teacher assignment saved successfully.",
                "assignment": serialize_college_teacher_assignment(
                    assignment
                ),
            },
            status=201
        )


class CollegeAdminTeacherAssignmentDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get_assignment(self, user, assignment_id):
        organization = college_admin_organization(user)

        if not organization:
            return None

        return college_teacher_assignment_queryset(
            organization
        ).filter(
            id=assignment_id
        ).first()

    def get(self, request, assignment_id):
        assignment = self.get_assignment(
            request.user,
            assignment_id,
        )

        if not assignment:
            return Response(
                {"detail": "Teacher assignment not found."},
                status=404
            )

        return Response({
            "assignment": serialize_college_teacher_assignment(assignment)
        })

    def patch(self, request, assignment_id):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can update assignments."},
                status=403
            )

        assignment = self.get_assignment(
            request.user,
            assignment_id,
        )

        if not assignment:
            return Response(
                {"detail": "Teacher assignment not found."},
                status=404
            )

        values, error, status_code = validate_teacher_assignment_payload(
            request.data,
            organization,
            assignment=assignment,
        )

        if error:
            return Response(error, status=status_code)

        assignment.teacher = values["teacher"]
        assignment.subject = values["subject"]
        assignment.section = values["section"]
        assignment.is_active = values["is_active"]

        try:
            assignment.save(
                update_fields=[
                    "teacher",
                    "subject",
                    "section",
                    "is_active",
                ]
            )
        except IntegrityError:
            return Response(
                {
                    "detail": (
                        "This teacher is already assigned to this subject "
                        "and section."
                    )
                },
                status=400
            )

        return Response({
            "message": "Teacher assignment updated successfully.",
            "assignment": serialize_college_teacher_assignment(assignment),
        })


class CollegeAdminEnrollmentSetupAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can manage enrollments."},
                status=403
            )

        students = college_student_queryset(
            organization
        ).filter(is_staff=False, is_superuser=False, student_profile__isnull=False).order_by(
            "first_name",
            "username",
        )

        active_enrollments = {
            enrollment.student.user_id: enrollment
            for enrollment in college_enrollment_queryset(
                organization
            ).filter(is_active=True)
        }

        sessions = AcademicSession.objects.filter(
            organization=organization
        ).order_by(
            "-is_active",
            "name",
        )

        classrooms = ClassRoom.objects.filter(
            organization=organization
        ).select_related(
            "academic_session"
        ).order_by(
            "name"
        )

        sections = Section.objects.filter(
            organization=organization
        ).select_related(
            "classroom",
            "classroom__academic_session",
        ).order_by(
            "classroom__name",
            "name",
        )

        roll_sequences = {
            sequence.classroom_id: sequence.next_number
            for sequence in RollNumberSequence.objects.filter(
                organization=organization,
                classroom__in=classrooms,
            ).exclude(classroom_id=None)
        }

        return Response({
            "students": [
                {
                    "id": student.id,
                    "name": (
                        student.get_full_name().strip()
                        or student.username
                    ),
                    "username": student.username,
                    "admission_number": student.student_profile.admission_number,
                    "active_enrollment": (
                        serialize_college_enrollment(
                            active_enrollments[student.id]
                        )
                        if student.id in active_enrollments
                        else None
                    ),
                }
                for student in students if not student_enrollment_conflict(student)
            ],
            "academic_sessions": [
                {
                    "id": session.id,
                    "name": session.name,
                    "is_active": session.is_active,
                }
                for session in sessions
            ],
            "roll_number_settings": {
                "prefix": roll_number_prefix(organization),
                "digits": organization.roll_number_digits,
                "start": organization.roll_number_start,
            },
            "classes": [
                {
                    "id": classroom.id,
                    "name": classroom.name,
                    "academic_session_id": (
                        classroom.academic_session_id
                    ),
                    "roll_number_prefix": roll_number_prefix(
                        organization,
                        classroom,
                    ),
                    "roll_number_digits": roll_number_digits(
                        organization,
                        classroom,
                    ),
                    "roll_number_start": roll_number_start(
                        organization,
                        classroom,
                    ),
                    "next_roll_number": format_roll_number(
                        organization,
                        classroom,
                        roll_sequences.get(
                            classroom.id,
                            roll_number_start(
                                organization,
                                classroom,
                            ),
                        ),
                    ),
                }
                for classroom in classrooms
            ],
            "sections": [
                {
                    "id": section.id,
                    "name": section.name,
                    "class_id": section.classroom_id,
                    "academic_session_id": (
                        section.classroom.academic_session_id
                    ),
                }
                for section in sections
            ],
        })


class CollegeAdminEnrollmentsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can view enrollments."},
                status=403
            )

        enrollments = college_enrollment_queryset(
            organization
        ).order_by(
            "-is_active",
            "student__user__username",
        )

        class_id = request.query_params.get("class_id")
        if class_id is not None:
            try:
                class_pk = int(class_id)
                if class_pk <= 0 or class_pk > 9223372036854775807:
                    raise ValueError
            except (TypeError, ValueError):
                return Response({"detail": "Invalid class ID."}, status=400)
            if not ClassRoom.objects.filter(
                pk=class_pk, organization=organization,
                academic_session__organization=organization,
            ).exists():
                return Response({"detail": "Class not found."}, status=404)
            enrollments = enrollments.filter(
                section__classroom_id=class_pk,
                section__classroom__organization=organization,
                section__classroom__academic_session__organization=organization,
            )

        search = request.query_params.get("search", "").strip()

        if search:
            enrollments = enrollments.filter(
                Q(student__user__username__icontains=search)
                | Q(student__user__first_name__icontains=search)
                | Q(student__user__last_name__icontains=search)
                | Q(roll_number__icontains=search)
            )

        conflict_candidates = StudentEnrollment.objects.filter(
            student__user__organization=organization,
            section__organization=organization,
            section__classroom__organization=organization,
            section__classroom__academic_session__organization=organization,
        )
        if class_id is not None:
            conflict_candidates = conflict_candidates.filter(section__classroom_id=class_pk)
        conflicts = flagged_enrollments(conflict_candidates).select_related(
            "student__user", "section__classroom__academic_session"
        ).order_by("id")

        return Response({
            "role_conflicts": [
                {**serialize_college_enrollment(item), "reason": student_enrollment_conflict(item.student.user)}
                for item in conflicts
            ],
            "enrollments": [
                serialize_college_enrollment(enrollment)
                for enrollment in enrollments
            ]
        })

    @transaction.atomic
    def post(self, request):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can create enrollments."},
                status=403
            )

        lock_college(organization.pk)
        student_id = request.data.get("student_id")
        section_id = request.data.get("section_id")
        roll_number = str(
            request.data.get("roll_number", "") or ""
        ).strip()
        roll_number_auto = request_boolean(
            request.data.get(
                "roll_number_auto",
                not roll_number,
            )
        )

        student = StudentProfile.objects.filter(
            user_id=student_id,
            user__role="student",
            user__organization=organization,
        ).first()

        if not student:
            return Response(
                {"detail": "Student not found."},
                status=404
            )

        conflict = student_enrollment_conflict(student.user)
        if conflict:
            return Response({"detail": conflict}, status=409)

        section = Section.objects.filter(
            id=section_id,
            organization=organization,
            classroom__organization=organization,
            classroom__academic_session__organization=organization,
        ).first()

        if not section:
            return Response(
                {"detail": "Section not found."},
                status=404
            )

        classroom = section.classroom

        with transaction.atomic():
            existing_enrollment = StudentEnrollment.objects.filter(
                student=student,
                section=section,
            ).first()

            first_enrolled = student.enrollments.order_by("enrolled_at").values_list("enrolled_at", flat=True).first()
            date_warning = student_date_warning(student, first_enrolled or timezone.localdate())
            if date_warning:
                return Response({"detail": date_warning}, status=409)

            if roll_number_auto:
                if (
                    existing_enrollment
                    and existing_enrollment.roll_number
                ):
                    roll_number = existing_enrollment.roll_number
                else:
                    roll_number = generate_roll_number(
                        organization,
                        classroom,
                    )
            elif not roll_number:
                return Response(
                    {"detail": "Roll number cannot be empty."},
                    status=400,
                )
            elif not manual_roll_matches_class_prefix(
                organization, classroom, roll_number,
            ):
                return Response(
                    {"detail": (
                        f"Roll number must start with "
                        f"{roll_number_prefix(organization, classroom)}- "
                        f"followed by at least {roll_number_digits(organization, classroom)} digits."
                    )},
                    status=400,
                )
            elif roll_number_exists(
                organization,
                classroom,
                roll_number,
                exclude_enrollment_id=(
                    existing_enrollment.id
                    if existing_enrollment
                    else None
                ),
            ):
                return Response(
                    {
                        "detail": (
                            "This roll number already exists in "
                            "the selected class."
                        )
                    },
                    status=400,
                )

            StudentEnrollment.objects.filter(
                student=student,
                is_active=True,
            ).exclude(
                section=section
            ).update(
                is_active=False
            )

            enrollment, _created = StudentEnrollment.objects.get_or_create(
                student=student,
                section=section,
                defaults={
                    "roll_number": roll_number,
                    "is_active": True,
                },
            )

            enrollment.roll_number = roll_number
            enrollment.is_active = True
            enrollment.save(
                update_fields=[
                    "roll_number",
                    "is_active",
                ]
            )

        return Response(
            {
                "message": "Enrollment saved successfully.",
                "enrollment": serialize_college_enrollment(enrollment),
            },
            status=201
        )


class CollegeAdminStudentEnrollmentAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, student_id):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can view enrollments."},
                status=403
            )

        student = StudentProfile.objects.filter(
            user_id=student_id,
            user__role="student",
            user__organization=organization,
        ).first()

        if not student:
            return Response(
                {"detail": "Student not found."},
                status=404
            )

        enrollment = college_enrollment_queryset(
            organization
        ).filter(
            student=student,
            is_active=True,
        ).first()

        return Response({
            "enrollment": (
                serialize_college_enrollment(enrollment)
                if enrollment
                else None
            )
        })


class CollegeAdminEnrollmentDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get_enrollment(self, user, enrollment_id):
        organization = college_admin_organization(user)

        if not organization:
            return None

        return college_enrollment_queryset(
            organization
        ).filter(
            id=enrollment_id
        ).first()

    def get(self, request, enrollment_id):
        enrollment = self.get_enrollment(
            request.user,
            enrollment_id,
        )

        if not enrollment:
            return Response(
                {"detail": "Enrollment not found."},
                status=404
            )

        return Response({
            "enrollment": serialize_college_enrollment(enrollment)
        })

    @transaction.atomic
    def patch(self, request, enrollment_id):
        organization = college_admin_organization(request.user)

        if not organization:
            return Response(
                {"detail": "Only college admins can update enrollments."},
                status=403
            )

        enrollment = self.get_enrollment(
            request.user,
            enrollment_id,
        )

        if not enrollment:
            return Response(
                {"detail": "Enrollment not found."},
                status=404
            )

        lock_college(organization.pk)
        enrollment.refresh_from_db()
        section = enrollment.section

        if "section_id" in request.data:
            section = Section.objects.filter(
                id=request.data.get("section_id"),
                organization=organization,
                classroom__organization=organization,
                classroom__academic_session__organization=organization,
            ).first()

            if not section:
                return Response(
                    {"detail": "Section not found."},
                    status=404
                )

        roll_number = (
            request.data.get(
                "roll_number",
                enrollment.roll_number,
            ).strip()
        )

        if (
            ("roll_number" in request.data or section.classroom_id != enrollment.section.classroom_id)
            and not manual_roll_matches_class_prefix(organization, section.classroom, roll_number)
        ):
            return Response(
                {"detail": (
                    f"Roll number must use the configured class prefix "
                    f"{roll_number_prefix(organization, section.classroom)}-."
                )},
                status=400,
            )

        if roll_number and roll_number_exists(
            organization,
            section.classroom,
            roll_number,
            exclude_enrollment_id=enrollment.id,
        ):
            return Response(
                {
                    "detail": (
                        "This roll number already exists in "
                        "the selected class."
                    )
                },
                status=400,
            )

        is_active = enrollment.is_active

        if "is_active" in request.data:
            value = request.data.get("is_active")
            is_active = (
                value.lower() in ["true", "1", "yes", "on"]
                if isinstance(value, str)
                else bool(value)
            )

        if is_active:
            first_enrolled = enrollment.student.enrollments.order_by("enrolled_at").values_list("enrolled_at", flat=True).first()
            date_warning = student_date_warning(enrollment.student, first_enrolled)
            if date_warning:
                return Response({"detail": date_warning}, status=409)
            conflict = student_enrollment_conflict(enrollment.student.user)
            if conflict:
                return Response({"detail": conflict}, status=409)

        with transaction.atomic():
            if is_active:
                StudentEnrollment.objects.filter(
                    student=enrollment.student,
                    is_active=True,
                ).exclude(
                    id=enrollment.id
                ).update(
                    is_active=False
                )

            existing = StudentEnrollment.objects.filter(
                student=enrollment.student,
                section=section,
            ).exclude(
                id=enrollment.id
            ).first()

            if existing:
                enrollment.is_active = False
                enrollment.save(update_fields=["is_active"])

                existing.roll_number = roll_number
                existing.is_active = is_active
                existing.save(
                    update_fields=[
                        "roll_number",
                        "is_active",
                    ]
                )
                enrollment = existing
            else:
                enrollment.section = section
                enrollment.roll_number = roll_number
                enrollment.is_active = is_active
                enrollment.save(
                    update_fields=[
                        "section",
                        "roll_number",
                        "is_active",
                    ]
                )

        return Response({
            "message": "Enrollment updated successfully.",
            "enrollment": serialize_college_enrollment(enrollment),
        })


class ParentLoginAPIView(APIView):

    def post(self, request):
        identifier = request.data.get("identifier")
        if identifier is None:
            identifier = request.data.get("username")

        password = request.data.get("password")

        user, auth_error = authenticate_portal_user(
            identifier,
            password,
            "parent",
        )

        if not user:
            return Response(
                {"detail": auth_error},
                status=401,
            )


        if not user.is_active:
            return Response(
                {"detail": "This account is inactive."},
                status=403
            )

        refresh = RefreshToken.for_user(user)

        return Response({
            "access": str(refresh.access_token),
            "refresh": str(refresh),
            "user": {
                "username": user.username,
                "profile_picture": uploaded_file_url(request, getattr(getattr(user, "parent_profile", None), "profile_picture", None)),
                "name": (
                    user.get_full_name().strip()
                    or user.username
                ),
                "role": user.role,
                "organization": (
                    user.organization.name
                    if user.organization
                    else None
                ),
            }
        })
        
        
class ParentChildrenAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        if user.role != "parent" or not user.is_active or not user.organization_id or not user.organization.is_active:
            return Response(
                {"detail": "Only parents can access linked students."},
                status=403
            )

        parent_profile = ParentProfile.objects.filter(
            user=user
        ).first()

        if not parent_profile:
            return Response(
                {"detail": "Parent profile not found."},
                status=404
            )

        links = ParentStudent.objects.filter(
            parent=parent_profile,
            student__user__organization=user.organization,
            student__user__role="student",
        ).select_related(
            "student",
            "student__user",
        )

        children = []

        for link in links:
            student = link.student
            student_user = student.user

            enrollment = StudentEnrollment.objects.filter(
                student=student,
                is_active=True,
                section__organization=user.organization,
                section__classroom__organization=user.organization,
                section__classroom__academic_session__organization=user.organization,
            ).select_related(
                "section",
                "section__classroom",
            ).first()

            children.append({
                "student_profile_id": student.id,
                "student_user_id": student_user.id,
                "name": (
                    student_user.get_full_name().strip()
                    or f"Student {student.admission_number or student.pk}"
                ),
                "email": student_user.email,
                "phone": student.phone,
                "address": student.address,
                "admission_number": student.admission_number,
                "roll_number": (
                    enrollment.roll_number
                    if enrollment
                    else ""
                ),
                "enrollment_id": (
                    enrollment.id
                    if enrollment
                    else None
                ),
                "class_id": (
                    enrollment.section.classroom_id
                    if enrollment
                    else None
                ),
                "section_id": (
                    enrollment.section_id
                    if enrollment
                    else None
                ),
                "academic_session_id": (
                    enrollment.section.classroom.academic_session_id
                    if enrollment
                    else None
                ),
                "classroom_name": (
                    enrollment.section.classroom.name
                    if enrollment
                    else ""
                ),
                "section_name": (
                    enrollment.section.name
                    if enrollment
                    else ""
                ),
                "academic_session_name": (
                    enrollment.section.classroom.academic_session.name
                    if enrollment
                    else ""
                ),
                "relationship": link.relationship if link.relationship in ParentStudent.Relationship.values else "other",
                "relationship_label": link.get_relationship_display() if link.relationship in ParentStudent.Relationship.values else "Unspecified",
                "identity_review_fields": identity_review_fields(student_user, student),
            })

        return Response({
            "children": children
        })


class ParentProfileAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def allowed(self, user):
        return bool(user.role == "parent" and user.is_active and user.organization_id and user.organization.is_active)

    def serialize(self, request, profile):
        user = profile.user
        return {
            "name": user.get_full_name().strip() or user.username,
            "first_name": user.first_name,
            "last_name": user.last_name,
            "username": user.username,
            "email": user.email,
            "phone": profile.phone,
            "occupation": profile.occupation,
            "organization": user.organization.name,
            "profile_picture": uploaded_file_url(request, profile.profile_picture),
            "identity_review_fields": identity_review_fields(user, profile),
        }

    def get(self, request):
        if not self.allowed(request.user):
            return Response({"detail": "Parent access required."}, status=403)
        profile = ParentProfile.objects.filter(user=request.user).first()
        if not profile:
            return Response({"detail": "Parent profile not found."}, status=404)
        return Response({"profile": self.serialize(request, profile)})

    @transaction.atomic
    def patch(self, request):
        if not self.allowed(request.user):
            return Response({"detail": "Parent access required."}, status=403)
        allowed = {"first_name", "last_name", "phone", "occupation", "profile_picture", "remove_picture"}
        if not request.data or set(request.data) - allowed:
            return Response({"detail": "Only your name, phone, occupation and profile picture can be updated here. Contact your college administrator for email, account or child details."}, status=400)
        user = User.objects.select_for_update().get(pk=request.user.pk)
        profile = ParentProfile.objects.select_for_update().filter(user=user).first()
        if not profile:
            return Response({"detail": "Parent profile not found."}, status=404)
        user_fields, profile_fields = [], []
        for field, validator in (
            ("first_name", lambda value: valid_identity_name(value, required=True)),
            ("last_name", valid_identity_name),
            ("phone", valid_identity_phone),
            ("occupation", valid_guardian_occupation),
        ):
            if field not in request.data:
                continue
            raw = request.data[field]
            if not isinstance(raw, str) or not validator(raw.strip()):
                return Response({"detail": f"Enter a valid {field.replace('_', ' ')}."}, status=400)
            if field in ("first_name", "last_name"):
                setattr(user, field, raw.strip())
                user_fields.append(field)
            else:
                setattr(profile, field, raw.strip())
                profile_fields.append(field)
        picture = request.FILES.get("profile_picture")
        remove = request_boolean(request.data.get("remove_picture", False))
        if "profile_picture" in request.data and not picture:
            return Response({"detail": "Choose a valid image file."}, status=400)
        if picture and remove:
            return Response({"detail": "Choose upload or removal, not both."}, status=400)
        old_name = profile.profile_picture.name if profile.profile_picture else ""
        storage = profile.profile_picture.storage
        if picture:
            from io import BytesIO
            from PIL import Image, ImageOps
            from django.core.files.base import ContentFile
            if picture.size < 1 or picture.size > 5 * 1024 * 1024:
                return Response({"detail": "Choose a picture up to 5 MB."}, status=400)
            try:
                with Image.open(picture) as image:
                    if image.format not in {"JPEG", "PNG", "WEBP"} or image.width * image.height > 25_000_000:
                        raise ValueError("Unsupported image")
                    image = ImageOps.exif_transpose(image)
                    image.thumbnail((800, 800))
                    buffer = BytesIO()
                    image.convert("RGB").save(buffer, "JPEG", quality=88)
                    profile.profile_picture = ContentFile(buffer.getvalue(), name="avatar.jpg")
            except (OSError, ValueError, Image.DecompressionBombError):
                return Response({"detail": "Upload a valid JPG, PNG or WebP image."}, status=400)
            profile_fields.append("profile_picture")
        elif remove:
            profile.profile_picture = None
            profile_fields.append("profile_picture")
        profile.user = user
        if user_fields:
            user.save(update_fields=user_fields)
        if profile_fields:
            profile.save(update_fields=profile_fields)
        if old_name and "profile_picture" in profile_fields:
            def remove_old():
                try:
                    storage.delete(old_name)
                except OSError:
                    logging.getLogger(__name__).warning("Could not remove previous parent avatar.")
            transaction.on_commit(remove_old)
        return Response({"message": "Profile updated successfully.", "profile": self.serialize(request, profile)})
