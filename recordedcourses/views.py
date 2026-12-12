from notifications.admin_events import notify_recorded_purchase
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.core.exceptions import ValidationError
from django.http import FileResponse
import mimetypes
import re
from django.db import IntegrityError, transaction
from django.db.models import Q
from liveclasses.video_sources import external_video_response, video_provider
from django.utils import timezone
from academics.feature_access import (
    StudentClassFeaturePermission,
    parent_child_feature_is_enabled,
)
from academics.subject_access import subject_access_filter

from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from accounts.models import ParentProfile, StudentProfile
from academics.models import ParentStudent
from liveclasses.models import LiveClass, LiveClassRecording
from .progress import progress_payload, video_revision
from .thumbnails import prepare_course_thumbnail
from .progression import module_is_unlocked, module_states
from .models import (
    RecordedClassAccess,
    RecordedClassPurchase,
    RecordedCourse,
    RecordedCourseAccess,
    RecordedCoursePurchase,
    RecordedLesson,
    RecordedModule,
    RecordedLessonProgress,
    RecordedModuleQuiz,
)


def college_admin_organization(user):
    if user.role != "college_admin" or not user.is_active:
        return None
    if not user.organization or not user.organization.is_active:
        return None
    return user.organization


def serialize_module(module):
    return {
        "id": module.id,
        "title": module.title,
        "description": module.description,
        "position": module.position,
    }


def serialize_lesson(lesson):
    return {
        "id": lesson.id,
        "module_id": lesson.module_id,
        "video_source": "link" if lesson.video_url else "file",
        "video_provider": video_provider(lesson.video_url),
        "title": lesson.title,
        "description": lesson.description,
        "position": lesson.position,
        "is_active": lesson.is_active,
        "created_at": lesson.created_at,
        "updated_at": lesson.updated_at,
    }


def serialize_course(course, include_lessons=False):
    data = {
        "id": course.id,
        "title": course.title,
        "description": course.description,
        "instructor_name": course.instructor_name,
        "thumbnail_url": course.thumbnail_image.url if course.thumbnail_image else course.thumbnail_url,
        "price": course.price,
        "access_duration_days": course.access_duration_days,
        "is_active": course.is_active,
        "lesson_count": getattr(course, "lesson_count", course.lessons.count()),
        "created_at": course.created_at,
        "updated_at": course.updated_at,
    }
    if include_lessons:
        data["modules"] = [serialize_module(module) for module in course.modules.all()]
        data["lessons"] = [serialize_lesson(lesson) for lesson in course.lessons.all()]
    return data


def serialize_recorded_class_purchase(purchase):
    recording = purchase.recording
    live_class = recording.live_class
    return {
        "id": purchase.id,
        "recording": {
            "id": recording.id,
            "public_id": recording.public_id,
            "title": recording.title or live_class.title,
            "live_class_title": live_class.title,
            "class_date": live_class.class_date,
            "subject_name": live_class.teacher_assignment.subject.name,
        },
        "student": {
            "id": purchase.student_id,
            "name": str(purchase.student),
            "admission_number": purchase.student.admission_number,
        },
        "buyer_type": purchase.buyer_type,
        "amount": purchase.amount,
        "status": purchase.status,
        "payment_method": purchase.payment_method,
        "payment_reference": purchase.payment_reference,
        "has_payment_proof": bool(purchase.proof_document),
        "payment_needs_review": purchase.status == "paid" and purchase.amount > 0 and bool(validate_recorded_purchase_payment_reference(
            purchase.payment_method, purchase.payment_reference.strip(), has_proof=bool(purchase.proof_document),
        )),
        "paid_at": purchase.paid_at,
        "created_at": purchase.created_at,
    }


def student_recording_for_purchase(student, public_id):
    return (
        LiveClassRecording.objects.filter(
            public_id=public_id,
            is_available=True,
            live_class__organization=student.user.organization,
            live_class__status=LiveClass.Status.COMPLETED,
            live_class__teacher_assignment__section__student_enrollments__student=student,
            live_class__teacher_assignment__section__student_enrollments__is_active=True,
        )
        .filter(~Q(video="") | ~Q(video_url=""))
        .filter(
            subject_access_filter(
                "live_class__teacher_assignment__subject",
                student,
            )
        )
        .select_related(
            "live_class",
            "live_class__teacher_assignment__subject",
            "live_class__teacher_assignment__section",
        )
        .distinct()
        .first()
    )


def grant_recorded_class_access(purchase):
    now = timezone.now()
    recording = purchase.recording

    access, created = RecordedClassAccess.objects.get_or_create(
        organization=purchase.organization,
        recording=recording,
        student=purchase.student,
        defaults={
            "purchase": purchase,
            "starts_at": now,
            "is_active": True,
        },
    )

    if not created:
        access.purchase = purchase
        access.starts_at = now
        access.expires_at = now + timedelta(
            days=recording.access_duration_days
        )
        access.is_active = True
        access.revoked_at = None
        access.revoke_reason = ""
        access.save()

    return access


def parse_price(value):
    try:
        price = Decimal(str(value)).quantize(Decimal("0.01"))
    except (InvalidOperation, TypeError, ValueError):
        return None
    return price if price >= 0 else None


def parse_positive_int(value):
    try:
        value = int(value)
    except (TypeError, ValueError):
        return None
    return value if value > 0 else None


def parse_bool(value, default=True):
    if value is None:
        return default
    if isinstance(value, bool):
        return value
    return str(value).lower() in {"1", "true", "yes", "on"}


def validate_recorded_purchase_payment_reference(payment_method, payment_reference, *, has_proof=False):
    if len(payment_method) > 40 or len(payment_reference) > 120:
        return {"payment_reference": "Payment method or reference is too long."}
    if not has_proof and not payment_reference:
        return {"payment_reference": "Upload payment proof or enter the transaction/receipt reference you have verified before granting access."}
    # Cash, bank transfer and other methods have different reference formats.
    # Only UPI has the 12-digit transaction/UTR rule requested by QA.
    if payment_method.casefold() == "upi" and not re.fullmatch(r"[0-9]{12}", payment_reference):
        return {"payment_reference": "UPI transaction reference must contain exactly 12 digits."}
    return None


class CollegeAdminRejectRecordedPurchaseAPIView(APIView):
    """Reject an unverified purchase without deleting its financial trail."""
    permission_classes = [IsAuthenticated]

    def post(self, request, purchase_type, purchase_id):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response({"detail": "College Admin access required."}, status=403)
        model = (
            RecordedCoursePurchase if purchase_type == "course"
            else RecordedClassPurchase if purchase_type == "class" else None
        )
        if model is None:
            return Response({"detail": "Unknown purchase type."}, status=400)

        with transaction.atomic():
            purchase = model.objects.select_for_update().filter(
                pk=purchase_id,
                organization=organization,
            ).first()
            if not purchase:
                return Response({"detail": "Purchase not found."}, status=404)
            if purchase.status != model.Status.PENDING:
                return Response({
                    "detail": "Only unverified pending purchases can be rejected. Paid history is immutable."
                }, status=400)
            purchase.status = model.Status.FAILED
            purchase.save(update_fields=["status"])
        return Response({"message": "Pending purchase rejected.", "status": "failed"})


class CollegeAdminRecordedCoursesAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, FormParser, MultiPartParser]

    def get(self, request):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response({"detail": "Only college admins can access recorded courses."}, status=403)

        courses = RecordedCourse.objects.filter(organization=organization).prefetch_related("lessons")
        search = request.query_params.get("search", "").strip()
        if search:
            courses = courses.filter(title__icontains=search)
        return Response({"courses": [serialize_course(course) for course in courses]})

    def post(self, request):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response({"detail": "Only college admins can create recorded courses."}, status=403)

        title = str(request.data.get("title", "")).strip()
        price = parse_price(request.data.get("price"))
        duration = parse_positive_int(request.data.get("access_duration_days", 180))
        errors = {}
        if not title:
            errors["title"] = "Title is required."
        if price is None:
            errors["price"] = "Enter a valid non-negative price."
        if duration is None:
            errors["access_duration_days"] = "Access duration must be greater than zero."
        if parse_bool(request.data.get("is_active"), False):
            errors["is_active"] = (
                "Add at least one active lesson before activating a new course."
            )
        if errors:
            return Response(errors, status=400)

        thumbnail = None
        if "thumbnail_image" in request.data:
            try:
                thumbnail = prepare_course_thumbnail(request.FILES.get("thumbnail_image"))
            except ValidationError as exc:
                return Response({"thumbnail_image": exc.messages[0]}, status=400)

        try:
            course = RecordedCourse(
                organization=organization,
                title=title,
                description=str(request.data.get("description", "")).strip(),
                instructor_name=str(request.data.get("instructor_name", "")).strip(),
                thumbnail_url="" if thumbnail else str(request.data.get("thumbnail_url", "")).strip(),
                thumbnail_image=thumbnail or "",
                price=price,
                access_duration_days=duration,
                is_active=False,
            )
            course.full_clean()
            course.save()
        except (ValidationError, IntegrityError):
            return Response({"detail": "A recorded course with these details already exists or is invalid."}, status=400)

        return Response({"message": "Recorded course created successfully.", "course": serialize_course(course)}, status=201)


class CollegeAdminRecordedCourseDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [JSONParser, FormParser, MultiPartParser]

    def get_course(self, user, course_id):
        organization = college_admin_organization(user)
        if not organization:
            return None
        return RecordedCourse.objects.filter(id=course_id, organization=organization).prefetch_related("lessons").first()

    def get(self, request, course_id):
        course = self.get_course(request.user, course_id)
        if not course:
            return Response({"detail": "Recorded course not found."}, status=404)
        return Response({"course": serialize_course(course, include_lessons=True)})

    def patch(self, request, course_id):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response({"detail": "Only college admins can update recorded courses."}, status=403)

        course = RecordedCourse.objects.filter(id=course_id, organization=organization).first()
        if not course:
            return Response({"detail": "Recorded course not found."}, status=404)

        if "title" in request.data:
            title = str(request.data.get("title", "")).strip()
            if not title:
                return Response({"title": "Title is required."}, status=400)
            course.title = title
        if "description" in request.data:
            course.description = str(request.data.get("description", "")).strip()
        if "instructor_name" in request.data:
            course.instructor_name = str(request.data.get("instructor_name", "")).strip()
        if "thumbnail_image" in request.data:
            try:
                course.thumbnail_image = prepare_course_thumbnail(request.FILES.get("thumbnail_image"))
            except ValidationError as exc:
                return Response({"thumbnail_image": exc.messages[0]}, status=400)
            course.thumbnail_url = ""
        elif "thumbnail_url" in request.data:
            # Preserve compatibility with legacy URL-based API clients.
            course.thumbnail_url = str(request.data.get("thumbnail_url", "")).strip()
            course.thumbnail_image = ""
        if "price" in request.data:
            price = parse_price(request.data.get("price"))
            if price is None:
                return Response({"price": "Enter a valid non-negative price."}, status=400)
            course.price = price
        if "access_duration_days" in request.data:
            duration = parse_positive_int(request.data.get("access_duration_days"))
            if duration is None:
                return Response({"access_duration_days": "Access duration must be greater than zero."}, status=400)
            course.access_duration_days = duration
        if "is_active" in request.data:
            next_active = parse_bool(request.data.get("is_active"))
            if next_active and not course.lessons.filter(is_active=True).exists():
                return Response(
                    {"is_active": "Add at least one active lesson before activating this course."},
                    status=400,
                )
            course.is_active = next_active

        try:
            course.full_clean()
            course.save()
        except (ValidationError, IntegrityError):
            return Response({"detail": "Recorded course update is invalid."}, status=400)

        return Response({"message": "Recorded course updated successfully.", "course": serialize_course(course)})


class CollegeAdminRecordedModulesAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, course_id):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response({"detail": "Only college admins can manage modules."}, status=403)
        course = RecordedCourse.objects.filter(id=course_id, organization=organization).first()
        if not course:
            return Response({"detail": "Recorded course not found."}, status=404)
        return Response({"modules": [serialize_module(module) for module in course.modules.all()]})

    def post(self, request, course_id):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response({"detail": "Only college admins can manage modules."}, status=403)
        course = RecordedCourse.objects.filter(id=course_id, organization=organization).first()
        if not course:
            return Response({"detail": "Recorded course not found."}, status=404)
        return save_recorded_module(RecordedModule(course=course), request.data, creating=True)


def save_recorded_module(module, data, creating=False):
    title = str(data.get("title", module.title) or "").strip()
    position = parse_positive_int(data.get("position", module.position))
    if not title or len(title) > 180:
        return Response({"detail": "Module title must contain 1 to 180 characters."}, status=400)
    if position is None or position > 2147483647:
        return Response({"detail": "Module position must be a positive integer."}, status=400)
    module.title = title
    module.position = position
    module.description = str(data.get("description", module.description) or "").strip()
    try:
        with transaction.atomic():
            module.full_clean()
            module.save()
    except (ValidationError, IntegrityError):
        return Response({"detail": "Module is invalid or that position is already in use."}, status=400)
    return Response({"module": serialize_module(module)}, status=201 if creating else 200)


class CollegeAdminRecordedModuleDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, course_id, module_id):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response({"detail": "Only college admins can manage modules."}, status=403)
        module = RecordedModule.objects.filter(id=module_id, course_id=course_id, course__organization=organization).first()
        if not module:
            return Response({"detail": "Module not found."}, status=404)
        return save_recorded_module(module, request.data)

    def delete(self, request, course_id, module_id):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response({"detail": "Only college admins can manage modules."}, status=403)
        with transaction.atomic():
            module = RecordedModule.objects.select_for_update().filter(
                id=module_id, course_id=course_id, course__organization=organization
            ).first()
            if not module:
                return Response({"detail": "Module not found."}, status=404)
            if module.lessons.exists():
                return Response({"detail": "Move lessons out of this module before deleting it."}, status=400)
            if module.materials.exists():
                return Response({"detail": "Remove study materials before deleting this module."}, status=400)
            if RecordedModuleQuiz.objects.filter(module=module).exists():
                return Response({"detail": "Remove the module quiz before deleting this module."}, status=400)
            module.delete()
        return Response(status=204)


def assign_lesson_module(lesson, value):
    if value in (None, ""):
        lesson.module = None
        return True
    module_id = parse_positive_int(value)
    module = RecordedModule.objects.filter(id=module_id, course_id=lesson.course_id).first()
    if not module:
        return False
    lesson.module = module
    return True


class CollegeAdminRecordedCourseLessonsAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_course(self, user, course_id):
        organization = college_admin_organization(user)
        if not organization:
            return None
        return RecordedCourse.objects.filter(id=course_id, organization=organization).first()

    def get(self, request, course_id):
        course = self.get_course(request.user, course_id)
        if not course:
            return Response({"detail": "Recorded course not found."}, status=404)
        return Response({"lessons": [serialize_lesson(lesson) for lesson in course.lessons.all()]})

    def post(self, request, course_id):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response({"detail": "Only college admins can upload recorded lessons."}, status=403)

        course = RecordedCourse.objects.filter(id=course_id, organization=organization).first()
        if not course:
            return Response({"detail": "Recorded course not found."}, status=404)

        title = str(request.data.get("title", "")).strip()
        position = parse_positive_int(request.data.get("position"))
        video = request.FILES.get("video")
        video_url = str(request.data.get("video_url") or "").strip()
        errors = {}
        if not title:
            errors["title"] = "Title is required."
        if position is None:
            errors["position"] = "Position must be greater than zero."
        if bool(video) == bool(video_url):
            errors["video"] = "Choose exactly one video file or direct video link."
        if errors:
            return Response(errors, status=400)

        try:
            with transaction.atomic():
                lesson = RecordedLesson(
                    course=course,
                    title=title,
                    description=str(request.data.get("description", "")).strip(),
                    position=position,
                    video=video or "",
                    video_url=video_url,
                    is_active=parse_bool(request.data.get("is_active"), True),
                )
                if "module_id" in request.data and not assign_lesson_module(lesson, request.data["module_id"]):
                    return Response({"detail": "Module must belong to this course."}, status=400)
                lesson.full_clean()
                lesson.save()
        except ValidationError as exc:
            return Response(exc.message_dict if hasattr(exc, "message_dict") else {"detail": exc.messages}, status=400)
        except IntegrityError:
            return Response({"position": "This position is already in use in the selected module or unassigned lessons."}, status=400)

        return Response({"message": "Recorded lesson uploaded successfully.", "lesson": serialize_lesson(lesson)}, status=201)


class CollegeAdminRecordedLessonDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser, JSONParser]

    def get_lesson(self, user, lesson_id):
        organization = college_admin_organization(user)
        if not organization:
            return None
        return RecordedLesson.objects.select_related("course").filter(
            id=lesson_id, course__organization=organization
        ).first()

    def patch(self, request, lesson_id):
        lesson = self.get_lesson(request.user, lesson_id)
        if not lesson:
            return Response({"detail": "Recorded lesson not found."}, status=404)

        if "title" in request.data:
            title = str(request.data.get("title", "")).strip()
            if not title:
                return Response({"title": "Title is required."}, status=400)
            lesson.title = title
        if "description" in request.data:
            lesson.description = str(request.data.get("description", "")).strip()
        if "position" in request.data:
            position = parse_positive_int(request.data.get("position"))
            if position is None:
                return Response({"position": "Position must be greater than zero."}, status=400)
            lesson.position = position
        if "is_active" in request.data:
            lesson.is_active = parse_bool(request.data.get("is_active"))
        if "module_id" in request.data and not assign_lesson_module(lesson, request.data["module_id"]):
            return Response({"detail": "Module must belong to this course."}, status=400)
        replacement = request.FILES.get("video")
        replacement_url = str(request.data.get("video_url") or "").strip()
        if replacement and replacement_url:
            return Response({"video_url": "Choose either a file or a video link, not both."}, status=400)
        if "video_url" in request.data and not replacement_url and not replacement:
            return Response({"video_url": "Enter a replacement link or upload a file."}, status=400)
        source_changed = bool(replacement or (replacement_url and replacement_url != lesson.video_url))
        if replacement:
            lesson.video = replacement
            lesson.video_url = ""
        elif replacement_url:
            lesson.video = ""
            lesson.video_url = replacement_url

        try:
            with transaction.atomic():
                lesson.full_clean()
                lesson.save()
                if source_changed:
                    RecordedLessonProgress.objects.filter(lesson=lesson).delete()
        except ValidationError as exc:
            return Response(exc.message_dict if hasattr(exc, "message_dict") else {"detail": exc.messages}, status=400)
        except IntegrityError:
            return Response({"position": "This position is already in use in the selected module or unassigned lessons."}, status=400)

        return Response({"message": "Recorded lesson updated successfully.", "lesson": serialize_lesson(lesson)})


def student_profile_for_user(user):
    if user.role != "student" or not user.is_active or not user.organization:
        return None
    return StudentProfile.objects.filter(user=user, user__organization=user.organization).first()


def parent_profile_for_user(user):
    if user.role != "parent" or not user.is_active or not user.organization:
        return None
    return ParentProfile.objects.filter(user=user, user__organization=user.organization).first()


def serialize_catalog_course(course, student=None):
    access = None
    if student:
        access = RecordedCourseAccess.objects.filter(
            organization=student.user.organization, course=course, student=student
        ).first()
    return {
        "id": course.id,
        "title": course.title,
        "description": course.description,
        "thumbnail_url": course.thumbnail_image.url if course.thumbnail_image else course.thumbnail_url,
        "price": course.price,
        "access_duration_days": course.access_duration_days,
        "lesson_count": course.lessons.filter(is_active=True).count(),
        "has_access": bool(access and access.has_access),
        "access_expires_at": access.expires_at if access and access.has_access else None,
    }


def serialize_purchase(purchase):
    return {
        "id": purchase.id,
        "course": {"id": purchase.course_id, "title": purchase.course.title},
        "student": {
            "id": purchase.student_id,
            "name": str(purchase.student),
            "admission_number": purchase.student.admission_number,
        },
        "buyer_type": purchase.buyer_type,
        "amount": purchase.amount,
        "status": purchase.status,
        "payment_method": purchase.payment_method,
        "payment_reference": purchase.payment_reference,
        "has_payment_proof": bool(purchase.proof_document),
        "payment_needs_review": purchase.status == "paid" and purchase.amount > 0 and bool(validate_recorded_purchase_payment_reference(
            purchase.payment_method, purchase.payment_reference.strip(), has_proof=bool(purchase.proof_document),
        )),
        "paid_at": purchase.paid_at,
        "created_at": purchase.created_at,
    }


class StudentRecordedCourseCatalogAPIView(APIView):
    permission_classes = [IsAuthenticated, StudentClassFeaturePermission]
    student_feature_key = "recorded_courses"

    def get(self, request):
        student = student_profile_for_user(request.user)
        if not student:
            return Response({"detail": "Only students can access this catalog."}, status=403)
        courses = RecordedCourse.objects.filter(
            organization=request.user.organization, is_active=True
        ).prefetch_related("lessons")
        return Response({"courses": [serialize_catalog_course(course, student) for course in courses]})


class ParentRecordedCourseCatalogAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        parent = parent_profile_for_user(request.user)
        if not parent:
            return Response({"detail": "Only parents can access this catalog."}, status=403)
        children = ParentStudent.objects.filter(
            parent=parent, student__user__organization=request.user.organization
        ).select_related("student__user")
        courses = RecordedCourse.objects.filter(
            organization=request.user.organization, is_active=True
        ).prefetch_related("lessons")
        return Response({
            "children": [
                {
                    "id": link.student_id,
                    "name": str(link.student),
                    "admission_number": link.student.admission_number,
                    "parent_feature_enabled": (
                        parent_child_feature_is_enabled(
                            request.user,
                            link.student_id,
                            "recorded_courses",
                        )
                        is not False
                    ),
                }
                for link in children
            ],
            "courses": [serialize_catalog_course(course) for course in courses],
        })


class CollegeAdminRecordedClassPurchaseSettingsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, public_id):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response(
                {
                    "detail": (
                        "Only college admins can configure recorded class "
                        "purchase settings."
                    )
                },
                status=403,
            )

        recording = LiveClassRecording.objects.select_related(
            "live_class",
            "live_class__teacher_assignment__subject",
        ).filter(
            public_id=public_id,
            live_class__organization=organization,
        ).first()

        if not recording:
            return Response(
                {"detail": "Recorded class not found."},
                status=404,
            )

        update_fields = []

        if "price" in request.data:
            raw_price = request.data.get("price")

            if raw_price in (None, ""):
                recording.price = None
            else:
                price = parse_price(raw_price)
                if price is None:
                    return Response(
                        {
                            "price": (
                                "Enter a valid non-negative recording price."
                            )
                        },
                        status=400,
                    )
                recording.price = price

            update_fields.append("price")

        if "access_duration_days" in request.data:
            duration = parse_positive_int(
                request.data.get("access_duration_days")
            )
            if duration is None:
                return Response(
                    {
                        "access_duration_days": (
                            "Access duration must be greater than zero."
                        )
                    },
                    status=400,
                )

            recording.access_duration_days = duration
            update_fields.append("access_duration_days")

        if not update_fields:
            return Response(
                {
                    "detail": (
                        "Provide price or access_duration_days to update."
                    )
                },
                status=400,
            )

        recording.save(
            update_fields=[*update_fields, "updated_at"]
        )

        return Response({
            "message": "Recorded class purchase settings updated.",
            "recording": {
                "id": recording.id,
                "public_id": recording.public_id,
                "title": recording.title or recording.live_class.title,
                "price": recording.price,
                "access_duration_days": recording.access_duration_days,
                "is_available": recording.is_available,
            },
        })


class StudentRecordedClassPurchasesAPIView(APIView):
    permission_classes = [IsAuthenticated, StudentClassFeaturePermission]
    student_feature_key = "recorded_classes"

    def get(self, request):
        student = student_profile_for_user(request.user)
        if not student:
            return Response(
                {"detail": "Only students can access recorded class purchases."},
                status=403,
            )

        purchases = RecordedClassPurchase.objects.filter(
            organization=request.user.organization,
            student=student,
            purchased_by_student=student,
        ).select_related(
            "recording",
            "recording__live_class",
            "recording__live_class__teacher_assignment__subject",
            "student__user",
        )

        return Response({
            "purchases": [
                serialize_recorded_class_purchase(purchase)
                for purchase in purchases
            ]
        })

    def post(self, request):
        student = student_profile_for_user(request.user)
        if not student:
            return Response(
                {"detail": "Only students can purchase recorded classes."},
                status=403,
            )

        public_id = request.data.get("recording_public_id")
        recording = student_recording_for_purchase(student, public_id)

        if not recording:
            return Response(
                {"detail": "Recorded class not found."},
                status=404,
            )

        if recording.price is None:
            return Response(
                {
                    "detail": (
                        "This recording is not available for purchase yet. "
                        "The college admin must set a price first."
                    )
                },
                status=400,
            )

        access = RecordedClassAccess.objects.filter(
            organization=request.user.organization,
            recording=recording,
            student=student,
        ).first()

        if access and access.has_access:
            return Response(
                {"detail": "You already have active access to this recording."},
                status=400,
            )

        pending = RecordedClassPurchase.objects.filter(
            organization=request.user.organization,
            recording=recording,
            student=student,
            status=RecordedClassPurchase.Status.PENDING,
        ).first()

        if pending:
            return Response(
                {
                    "detail": (
                        "A purchase for this recording is already pending "
                        "verification."
                    )
                },
                status=400,
            )

        with transaction.atomic():
            purchase = RecordedClassPurchase.objects.create(
                organization=request.user.organization,
                recording=recording,
                student=student,
                buyer_type=RecordedClassPurchase.BuyerType.STUDENT,
                purchased_by_student=student,
                amount=recording.price,
                status=RecordedClassPurchase.Status.PENDING,
            )

            granted_access = None

            if recording.price == Decimal("0.00"):
                purchase.status = RecordedClassPurchase.Status.PAID
                purchase.payment_method = "free"
                purchase.paid_at = timezone.now()
                purchase.save()
                granted_access = grant_recorded_class_access(purchase)
            else:
                notify_recorded_purchase(purchase, "class")

        payload = {
            "message": (
                "Free recording access granted."
                if granted_access
                else (
                    "Purchase created. Access will be granted after "
                    "payment verification."
                )
            ),
            "purchase": serialize_recorded_class_purchase(purchase),
        }

        if granted_access:
            payload["access"] = {
                "id": granted_access.id,
                "expires_at": granted_access.expires_at,
                "is_active": granted_access.has_access,
            }

        return Response(payload, status=201)


class CollegeAdminRecordedClassPurchasesAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response(
                {
                    "detail": (
                        "Only college admins can access recorded class "
                        "purchases."
                    )
                },
                status=403,
            )

        purchases = RecordedClassPurchase.objects.filter(
            organization=organization
        ).select_related(
            "recording",
            "recording__live_class",
            "recording__live_class__teacher_assignment__subject",
            "student__user",
            "purchased_by_parent__user",
            "purchased_by_student__user",
        )

        return Response({
            "purchases": [
                serialize_recorded_class_purchase(purchase)
                for purchase in purchases
            ]
        })


class CollegeAdminVerifyRecordedClassPurchaseAPIView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, purchase_id):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response(
                {"detail": "Only college admins can verify purchases."},
                status=403,
            )

        purchase = RecordedClassPurchase.objects.select_for_update().select_related(
            "recording",
            "recording__live_class",
            "recording__live_class__teacher_assignment__subject",
            "student__user",
        ).filter(
            id=purchase_id,
            organization=organization,
        ).first()

        if not purchase:
            return Response(
                {"detail": "Recorded class purchase not found."},
                status=404,
            )

        if purchase.status != RecordedClassPurchase.Status.PENDING:
            return Response(
                {"detail": "Only pending purchases can be verified."},
                status=400,
            )

        payment_method = str(
            request.data.get("payment_method", "")
        ).strip()
        payment_reference = str(
            request.data.get("payment_reference", "")
        ).strip()

        if not payment_method:
            return Response(
                {"payment_method": "Payment method is required."},
                status=400,
            )
        reference_error = validate_recorded_purchase_payment_reference(
            payment_method, payment_reference, has_proof=bool(purchase.proof_document),
        )
        if reference_error:
            return Response(reference_error, status=400)

        with transaction.atomic():
            purchase.status = RecordedClassPurchase.Status.PAID
            purchase.payment_method = payment_method
            purchase.payment_reference = payment_reference
            purchase.paid_at = timezone.now()
            purchase.save()

            access = grant_recorded_class_access(purchase)

        return Response({
            "message": (
                "Payment verified and recorded class access granted."
            ),
            "purchase": serialize_recorded_class_purchase(purchase),
            "access": {
                "id": access.id,
                "expires_at": access.expires_at,
                "is_active": access.has_access,
            },
        })


class StudentRecordedCoursePurchasesAPIView(APIView):
    permission_classes = [IsAuthenticated, StudentClassFeaturePermission]
    student_feature_key = "recorded_courses"

    def get(self, request):
        student = student_profile_for_user(request.user)
        if not student:
            return Response({"detail": "Only students can access purchases."}, status=403)
        purchases = RecordedCoursePurchase.objects.filter(
            organization=request.user.organization, purchased_by_student=student, student=student
        ).select_related("course", "student__user")
        return Response({"purchases": [serialize_purchase(p) for p in purchases]})

    def post(self, request):
        student = student_profile_for_user(request.user)
        if not student:
            return Response({"detail": "Only students can create purchases."}, status=403)
        course = RecordedCourse.objects.filter(
            id=request.data.get("course_id"), organization=request.user.organization, is_active=True
        ).first()
        if not course:
            return Response({"detail": "Recorded course not found."}, status=404)
        existing_access = RecordedCourseAccess.objects.filter(
            organization=request.user.organization, course=course, student=student
        ).first()
        if existing_access and existing_access.has_access:
            return Response({"detail": "You already have active access to this course."}, status=400)
        purchase = RecordedCoursePurchase.objects.create(
            organization=request.user.organization,
            course=course,
            student=student,
            buyer_type=RecordedCoursePurchase.BuyerType.STUDENT,
            purchased_by_student=student,
            amount=course.price,
            status=RecordedCoursePurchase.Status.PENDING,
        )
        notify_recorded_purchase(purchase, "course")
        return Response({"message": "Purchase created. Access will be granted after payment verification.", "purchase": serialize_purchase(purchase)}, status=201)


class ParentRecordedCoursePurchasesAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        parent = parent_profile_for_user(request.user)
        if not parent:
            return Response({"detail": "Only parents can access purchases."}, status=403)
        purchases = RecordedCoursePurchase.objects.filter(
            organization=request.user.organization, purchased_by_parent=parent
        ).select_related("course", "student__user")
        return Response({"purchases": [serialize_purchase(p) for p in purchases]})

    def post(self, request):
        parent = parent_profile_for_user(request.user)
        if not parent:
            return Response({"detail": "Only parents can create purchases."}, status=403)
        link = ParentStudent.objects.filter(
            parent=parent,
            student_id=request.data.get("student_id"),
            student__user__organization=request.user.organization,
        ).select_related("student__user").first()
        if not link:
            return Response({"detail": "Selected student is not linked to this parent."}, status=403)

        if parent_child_feature_is_enabled(
            request.user,
            link.student_id,
            "recorded_courses",
        ) is False:
            return Response(
                {
                    "detail": (
                        "This feature has been restricted for parents "
                        "of this class."
                    )
                },
                status=403,
            )

        course = RecordedCourse.objects.filter(
            id=request.data.get("course_id"), organization=request.user.organization, is_active=True
        ).first()
        if not course:
            return Response({"detail": "Recorded course not found."}, status=404)
        existing_access = RecordedCourseAccess.objects.filter(
            organization=request.user.organization, course=course, student=link.student
        ).first()
        if existing_access and existing_access.has_access:
            return Response({"detail": "This student already has active access to this course."}, status=400)
        purchase = RecordedCoursePurchase.objects.create(
            organization=request.user.organization,
            course=course,
            student=link.student,
            buyer_type=RecordedCoursePurchase.BuyerType.PARENT,
            purchased_by_parent=parent,
            amount=course.price,
            status=RecordedCoursePurchase.Status.PENDING,
        )
        notify_recorded_purchase(purchase, "course")
        return Response({"message": "Purchase created. Access will be granted after payment verification.", "purchase": serialize_purchase(purchase)}, status=201)


class CollegeAdminRecordedCoursePurchasesAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response({"detail": "Only college admins can access recorded course purchases."}, status=403)
        purchases = RecordedCoursePurchase.objects.filter(
            organization=organization
        ).select_related("course", "student__user", "purchased_by_parent__user", "purchased_by_student__user")
        return Response({"purchases": [serialize_purchase(p) for p in purchases]})


class CollegeAdminVerifyRecordedCoursePurchaseAPIView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, purchase_id):
        organization = college_admin_organization(request.user)
        if not organization:
            return Response({"detail": "Only college admins can verify purchases."}, status=403)
        purchase = RecordedCoursePurchase.objects.select_for_update().select_related("course", "student__user").filter(
            id=purchase_id, organization=organization
        ).first()
        if not purchase:
            return Response({"detail": "Purchase not found."}, status=404)
        if purchase.status != RecordedCoursePurchase.Status.PENDING:
            return Response({"detail": "Only pending purchases can be verified."}, status=400)

        payment_method = str(request.data.get("payment_method", "")).strip()
        payment_reference = str(request.data.get("payment_reference", "")).strip()
        if not payment_method:
            return Response({"payment_method": "Payment method is required."}, status=400)
        reference_error = validate_recorded_purchase_payment_reference(
            payment_method, payment_reference, has_proof=bool(purchase.proof_document),
        )
        if reference_error:
            return Response(reference_error, status=400)

        with transaction.atomic():
            purchase.status = RecordedCoursePurchase.Status.PAID
            purchase.payment_method = payment_method
            purchase.payment_reference = payment_reference
            purchase.paid_at = timezone.now()
            purchase.save()

            access, created = RecordedCourseAccess.objects.get_or_create(
                organization=organization,
                course=purchase.course,
                student=purchase.student,
                defaults={"purchase": purchase, "starts_at": timezone.now(), "is_active": True},
            )
            if not created:
                access.purchase = purchase
                access.starts_at = timezone.now()
                access.expires_at = timezone.now() + timedelta(days=purchase.course.access_duration_days)
                access.is_active = True
                access.revoked_at = None
                access.revoke_reason = ""
                access.save()

        return Response({
            "message": "Payment verified and course access granted.",
            "purchase": serialize_purchase(purchase),
            "access": {"id": access.id, "expires_at": access.expires_at, "is_active": access.has_access},
        })



def active_recorded_course_access(user, course_id):
    student = student_profile_for_user(user)
    if not student:
        return None, None
    access = RecordedCourseAccess.objects.select_related("course").filter(
        organization=user.organization,
        course_id=course_id,
        course__organization=user.organization,
        course__is_active=True,
        student=student,
        is_active=True,
        revoked_at__isnull=True,
        starts_at__lte=timezone.now(),
    ).first()
    if not access or not access.has_access:
        return student, None
    return student, access


class StudentPurchasedRecordedCoursesAPIView(APIView):
    permission_classes = [IsAuthenticated, StudentClassFeaturePermission]
    student_feature_key = "recorded_courses"

    def get(self, request):
        student = student_profile_for_user(request.user)
        if not student:
            return Response({"detail": "Only students can access purchased recorded courses."}, status=403)
        accesses = RecordedCourseAccess.objects.select_related("course").filter(
            organization=request.user.organization,
            student=student,
            course__organization=request.user.organization,
            course__is_active=True,
            is_active=True,
            revoked_at__isnull=True,
            starts_at__lte=timezone.now(),
        ).prefetch_related("course__lessons")
        courses = []
        for access in accesses:
            if not access.has_access:
                continue
            courses.append({
                "id": access.course_id,
                "title": access.course.title,
                "description": access.course.description,
                "thumbnail_url": access.course.thumbnail_image.url if access.course.thumbnail_image else access.course.thumbnail_url,
                "access_expires_at": access.expires_at,
                "lessons": [
                    serialize_lesson(lesson)
                    for lesson in access.course.lessons.all()
                    if lesson.is_active
                ],
            })
        return Response({"courses": courses})


class StudentPurchasedRecordedCourseDetailAPIView(APIView):
    permission_classes = [IsAuthenticated, StudentClassFeaturePermission]
    student_feature_key = "recorded_courses"

    def get(self, request, course_id):
        student, access = active_recorded_course_access(request.user, course_id)
        if not student:
            return Response({"detail": "Only students can access purchased recorded courses."}, status=403)
        if not access:
            return Response({"detail": "You do not have active access to this recorded course."}, status=403)
        lessons = access.course.lessons.filter(is_active=True)
        modules = access.course.modules.filter(lessons__course=access.course, lessons__is_active=True).distinct()
        progress_by_lesson = {p.lesson_id: p for p in access.lesson_progress.filter(lesson__course=access.course, lesson__is_active=True)}
        return Response({
            "course": {
                "id": access.course_id,
                "title": access.course.title,
                "description": access.course.description,
                "access_expires_at": access.expires_at,
                "modules": [serialize_module(module) for module in modules],
                "module_states": module_states(access),
                "lessons": [{**serialize_lesson(lesson), "video_revision": video_revision(lesson), "progress": progress_payload(progress_by_lesson.get(lesson.id))} for lesson in lessons],
            }
        })


class StudentRecordedLessonPlaybackAPIView(APIView):
    permission_classes = [IsAuthenticated, StudentClassFeaturePermission]
    student_feature_key = "recorded_courses"

    def get(self, request, lesson_id):
        student = student_profile_for_user(request.user)
        if not student:
            return Response({"detail": "Only students can play purchased recorded lessons."}, status=403)
        lesson = RecordedLesson.objects.select_related("course").filter(
            id=lesson_id,
            is_active=True,
            course__organization=request.user.organization,
            course__is_active=True,
        ).first()
        if not lesson:
            return Response({"detail": "Recorded lesson not found."}, status=404)
        access = RecordedCourseAccess.objects.filter(
            organization=request.user.organization,
            course=lesson.course,
            student=student,
            is_active=True,
            revoked_at__isnull=True,
            starts_at__lte=timezone.now(),
        ).first()
        if not access or not access.has_access:
            return Response({"detail": "You do not have active access to this recorded lesson."}, status=403)
        if not module_is_unlocked(access, lesson.module_id):
            return Response({"detail": "This module is locked. Complete the previous module first."}, status=403)
        if lesson.video_url:
            return external_video_response(lesson.video_url)
        if not lesson.video:
            return Response({"detail": "Recorded lesson video is unavailable."}, status=404)
        try:
            file_handle = lesson.video.open("rb")
        except (FileNotFoundError, OSError):
            return Response({"detail": "Recorded lesson video is unavailable."}, status=404)
        content_type = mimetypes.guess_type(lesson.video.name)[0] or "application/octet-stream"
        response = FileResponse(file_handle, content_type=content_type)
        response["Content-Disposition"] = 'inline; filename="recorded-lesson"'
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response
