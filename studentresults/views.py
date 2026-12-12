from academics.feature_access import ParentChildFeaturePermission, StudentClassFeaturePermission

from rest_framework.views import APIView
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework import status

from accounts.models import TeacherProfile
from academics.models import (
    TeacherAssignment,
    StudentEnrollment,
    ParentStudent,
    AcademicSession,
    ClassRoom,
    Section,
    Subject,
)
from academics.subject_access import (
    eligible_enrollments_for_subject,
    student_studies_subject,
    subject_access_filter,
)

from datetime import datetime
from decimal import Decimal, InvalidOperation
from django.db import transaction, IntegrityError
from django.db.models import Q
from django.utils import timezone

from studentresults.models import Exam, StudentResult
from studentresults.integrity import historical_exam_results, valid_exam_assignment, exam_metadata_state, exam_eligible_enrollments
from academics.duplicate_checks import lock_college, exam_conflicts
from notifications.services import notify_exam_created, notify_exam_published
from notifications.admin_events import notify_college_admins


def _display_name(user):
    return user.get_full_name().strip() or user.username


def _college_admin_required(user):
    return user.role == "college_admin" and user.organization_id


def _college_exam_queryset(user):
    return Exam.objects.filter(
        organization=user.organization,
        section__organization=user.organization,
        section__classroom__organization=user.organization,
        section__classroom__academic_session__organization=user.organization,
    ).select_related(
        "section",
        "section__classroom",
        "section__classroom__academic_session",
    )


def _exam_summary(exam):
    section = exam.section
    classroom = section.classroom
    academic_session = classroom.academic_session

    eligible_ids = exam_eligible_enrollments(exam).values_list("student_id", flat=True)
    eligible_students = eligible_ids.distinct().count()

    results = StudentResult.objects.filter(
        exam=exam,
        student_id__in=eligible_ids,
        student__user__organization=exam.organization,
        student__enrollments__section=section,
        student__enrollments__is_active=True,
        subject__organization=exam.organization,
        teacher__user__organization=exam.organization,
    ).select_related(
        "subject",
        "teacher",
        "teacher__user",
    ).distinct()

    subjects = []
    teachers = []
    subject_ids = set()
    teacher_ids = set()
    maximum_marks = None

    for result in historical_exam_results(exam).select_related("subject", "teacher__user"):
        if result.subject_id not in subject_ids:
            subject_ids.add(result.subject_id)
            subjects.append({
                "id": result.subject_id,
                "name": result.subject.name,
            })
        if result.teacher_id not in teacher_ids:
            teacher_ids.add(result.teacher_id)
            teachers.append({
                "id": result.teacher_id,
                "name": _display_name(result.teacher.user),
            })
        if maximum_marks is None:
            maximum_marks = result.maximum_marks

    # Paper exams created before marks are entered still have a
    # subject and a responsible teacher. Legacy rows without this link
    # retain their historical result-derived metadata.
    assignment = exam.teacher_assignment or exam.online_teacher_assignment
    if valid_exam_assignment(exam, assignment):
        if assignment.subject_id not in subject_ids:
            subjects.append({"id": assignment.subject_id, "name": assignment.subject.name})
        if assignment.teacher_id not in teacher_ids:
            teachers.append({
                "id": assignment.teacher_id,
                "name": _display_name(assignment.teacher.user),
            })

    entered_count = results.values("student_id").distinct().count()

    return {
        "id": exam.id,
        "name": exam.name,
        "exam_date": exam.exam_date,
        "is_published": exam.is_published,
        "status": "published" if exam.is_published else "unpublished",
        "class_id": classroom.id,
        "classroom_name": classroom.name,
        "section_id": section.id,
        "section_name": section.name,
        "academic_session_id": academic_session.id,
        "academic_session_name": academic_session.name,
        "subjects": subjects,
        "subject_names": ", ".join(item["name"] for item in subjects),
        "teachers": teachers,
        "teacher_names": ", ".join(item["name"] for item in teachers),
        "maximum_marks": exam.paper_maximum_marks if exam.paper_maximum_marks is not None else maximum_marks,
        "metadata_state": exam_metadata_state(exam),
        "eligible_students": eligible_students,
        "results_entered": entered_count,
        "pending_students": max(0, eligible_students - entered_count),
        "created_at": exam.created_at,
        "updated_at": exam.updated_at,
    }


class CollegeAdminResultsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        if not _college_admin_required(user):
            return Response(
                {"detail": "Only college admins can access results."},
                status=status.HTTP_403_FORBIDDEN,
            )

        exams = _college_exam_queryset(user)

        teacher = request.query_params.get("teacher")
        subject = request.query_params.get("subject")
        classroom = request.query_params.get("class")
        section = request.query_params.get("section")
        academic_session = request.query_params.get("academic_session")
        published = request.query_params.get("is_published")
        status_filter = request.query_params.get("status")
        search = request.query_params.get("search", "").strip()

        if teacher:
            exams = exams.filter(
                Q(results__teacher_id=teacher, results__teacher__user__organization=user.organization)
                | Q(teacher_assignment__teacher_id=teacher, teacher_assignment__teacher__user__organization=user.organization)
                | Q(online_teacher_assignment__teacher_id=teacher, online_teacher_assignment__teacher__user__organization=user.organization)
            )
        if subject:
            exams = exams.filter(
                Q(results__subject_id=subject, results__subject__organization=user.organization)
                | Q(teacher_assignment__subject_id=subject, teacher_assignment__subject__organization=user.organization)
                | Q(online_teacher_assignment__subject_id=subject, online_teacher_assignment__subject__organization=user.organization)
            )
        if classroom:
            exams = exams.filter(
                section__classroom_id=classroom,
                section__classroom__organization=user.organization,
            )
        if section:
            exams = exams.filter(
                section_id=section,
                section__organization=user.organization,
            )
        if academic_session:
            exams = exams.filter(
                section__classroom__academic_session_id=academic_session,
                section__classroom__academic_session__organization=(
                    user.organization
                ),
            )
        if published is not None:
            exams = exams.filter(
                is_published=str(published).lower() in ["true", "1", "yes"]
            )
        if status_filter in ["published", "unpublished"]:
            exams = exams.filter(
                is_published=status_filter == "published"
            )
        if search:
            exams = exams.filter(name__icontains=search)

        data = [
            _exam_summary(exam)
            for exam in exams.distinct().order_by("-exam_date", "-created_at")
        ]
        if status_filter == "review_required":
            data = [item for item in data if item["metadata_state"] == "review_required"]

        return Response({
            "count": len(data),
            "exams": data,
        })


class CollegeAdminResultsSetupAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        if not _college_admin_required(user):
            return Response(
                {"detail": "Only college admins can access result setup."},
                status=status.HTTP_403_FORBIDDEN,
            )

        teachers = TeacherProfile.objects.filter(
            user__organization=user.organization,
            user__role="teacher",
        ).select_related("user").order_by("user__first_name", "user__username")
        subjects = Subject.objects.filter(
            organization=user.organization
        ).order_by("name")
        classrooms = ClassRoom.objects.filter(
            organization=user.organization
        ).select_related("academic_session").order_by("name")
        sections = Section.objects.filter(
            organization=user.organization
        ).select_related("classroom").order_by("classroom__name", "name")
        sessions = AcademicSession.objects.filter(
            organization=user.organization
        ).order_by("-start_date", "name")

        return Response({
            "teachers": [
                {
                    "id": teacher.id,
                    "name": _display_name(teacher.user),
                }
                for teacher in teachers
            ],
            "subjects": [
                {
                    "id": subject.id,
                    "name": subject.name,
                    "class_id": subject.classroom_id,
                }
                for subject in subjects
            ],
            "classes": [
                {
                    "id": classroom.id,
                    "name": classroom.name,
                    "academic_session_id": classroom.academic_session_id,
                    "academic_session_name": classroom.academic_session.name,
                }
                for classroom in classrooms
            ],
            "sections": [
                {
                    "id": section.id,
                    "name": section.name,
                    "class_id": section.classroom_id,
                    "classroom_name": section.classroom.name,
                }
                for section in sections
            ],
            "academic_sessions": [
                {
                    "id": session.id,
                    "name": session.name,
                }
                for session in sessions
            ],
        })


class CollegeAdminResultDetailAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, exam_id):
        user = request.user

        if not _college_admin_required(user):
            return Response(
                {"detail": "Only college admins can access results."},
                status=status.HTTP_403_FORBIDDEN,
            )

        exam = _college_exam_queryset(user).filter(id=exam_id).first()

        if not exam:
            return Response(
                {"detail": "Exam not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        enrollments = exam_eligible_enrollments(exam).select_related(
            "student",
            "student__user",
        ).order_by("roll_number", "student__user__username")

        results = StudentResult.objects.filter(
            exam=exam,
            student__user__organization=user.organization,
            student__enrollments__section=exam.section,
            student__enrollments__is_active=True,
            subject__organization=user.organization,
            teacher__user__organization=user.organization,
        ).select_related(
            "student",
            "student__user",
            "subject",
            "teacher",
            "teacher__user",
        ).distinct()

        results_by_student = {}

        for result in results:
            results_by_student.setdefault(result.student_id, []).append(result)

        students = []

        for enrollment in enrollments:
            student = enrollment.student
            student_user = student.user
            student_results = results_by_student.get(student.id, [])
            total_obtained = sum(
                float(result.marks_obtained)
                for result in student_results
            )
            total_maximum = sum(
                float(result.maximum_marks)
                for result in student_results
            )
            percentage = None

            if total_maximum > 0:
                percentage = round((total_obtained / total_maximum) * 100, 2)

            students.append({
                "student_profile_id": student.id,
                "student_name": _display_name(student_user),
                "username": student_user.username,
                "roll_number": enrollment.roll_number,
                "marks_obtained": (
                    round(total_obtained, 2)
                    if student_results
                    else None
                ),
                "maximum_marks": (
                    round(total_maximum, 2)
                    if student_results
                    else None
                ),
                "percentage": percentage,
                "status": "entered" if student_results else "pending",
                "remarks": "; ".join(
                    result.remarks
                    for result in student_results
                    if result.remarks
                ),
                "subjects": [
                    {
                        "subject_id": result.subject_id,
                        "subject_name": result.subject.name,
                        "marks_obtained": str(result.marks_obtained),
                        "maximum_marks": str(result.maximum_marks),
                        "percentage": result.percentage,
                        "remarks": result.remarks,
                        "teacher_name": _display_name(result.teacher.user),
                    }
                    for result in student_results
                ],
            })

        entered_count = sum(
            1
            for item in students
            if item["status"] == "entered"
        )

        return Response({
            "exam": _exam_summary(exam),
            "metadata_assignments": [
                {"id": assignment.pk, "subject": assignment.subject.name, "teacher": _display_name(assignment.teacher.user)}
                for assignment in TeacherAssignment.objects.filter(
                    section=exam.section, section__organization=user.organization,
                    subject__organization=user.organization,
                    subject__classroom=exam.section.classroom,
                    teacher__user__organization=user.organization,
                    teacher__user__role="teacher", teacher__user__is_active=True,
                    is_active=True,
                ).select_related("subject", "teacher__user").order_by("subject__name")
            ] if exam_metadata_state(exam) == "review_required" else [],
            "summary": {
                "eligible_students": len(students),
                "results_entered": entered_count,
                "pending_students": len(students) - entered_count,
                "is_published": exam.is_published,
                "status": "published" if exam.is_published else "unpublished",
            },
            "students": students,
        })

    @transaction.atomic
    def patch(self, request, exam_id):
        user = request.user
        if not _college_admin_required(user):
            return Response({"detail": "College Admin access required."}, status=403)
        exam = _college_exam_queryset(user).select_for_update().filter(pk=exam_id).first()
        if not exam:
            return Response({"detail": "Exam not found."}, status=404)
        if "teacher_assignment_id" in request.data:
            if (exam_metadata_state(exam) != "review_required" or exam.is_published
                    or historical_exam_results(exam).exists() or exam.online_teacher_assignment_id
                    or exam.questions.exists() or exam.attempts.exists()):
                return Response({"detail": "Only unused, unpublished exams with missing metadata can be repaired here. Historical results remain unchanged."}, status=409)
            if "is_published" in request.data:
                return Response({"detail": "Repair metadata before publishing results."}, status=400)
            assignment_id = request.data.get("teacher_assignment_id")
            if isinstance(assignment_id, bool) or not str(assignment_id).isdigit():
                return Response({"detail": "Select a valid teacher assignment."}, status=400)
            assignment = TeacherAssignment.objects.filter(
                pk=assignment_id, is_active=True, section=exam.section,
                subject__organization=user.organization,
                teacher__user__organization=user.organization,
                teacher__user__is_active=True,
            ).select_related("subject", "teacher__user").first()
            if not valid_exam_assignment(exam, assignment):
                return Response({"detail": "Teacher assignment must belong to this exam's college and section."}, status=400)
            exam.teacher_assignment = assignment
            exam.save(update_fields=["teacher_assignment", "updated_at"])
            return Response({"exam": _exam_summary(exam)})
        publish = request.data.get("is_published")
        if not isinstance(publish, bool):
            return Response({"detail": "is_published must be true or false."}, status=400)
        if publish and not exam.is_published:
            if exam_metadata_state(exam) == "review_required":
                return Response({"detail": "The exam subject and teacher must be reviewed before publication."}, status=409)
            if exam.online_teacher_assignment_id:
                if exam.online_ends_at and timezone.now() < exam.online_ends_at:
                    return Response({"detail": "Wait until the exam window has closed."}, status=400)
                if not exam.attempts.exists() or exam.attempts.exclude(state="graded").exists():
                    return Response({"detail": "All online exam attempts must be graded before publishing."}, status=400)
            else:
                eligible_ids = set(exam_eligible_enrollments(exam).values_list("student_id", flat=True))
                graded_ids = set(StudentResult.objects.filter(
                    exam=exam, student_id__in=eligible_ids,
                    subject__organization=user.organization,
                    teacher__user__organization=user.organization,
                ).values_list("student_id", flat=True))
                if not eligible_ids or eligible_ids - graded_ids:
                    return Response({
                        "detail": "Publish only after every actively enrolled student has marks.",
                        "pending_students": len(eligible_ids - graded_ids),
                    }, status=400)
        exam.is_published = publish
        exam.save(update_fields=["is_published", "updated_at"])
        if publish:
            notify_exam_published(exam)
        return Response({"exam": _exam_summary(exam)})

    def delete(self, request, exam_id):
        user = request.user
        if not _college_admin_required(user):
            return Response({"detail": "College Admin access required."}, status=403)
        exam = _college_exam_queryset(user).filter(pk=exam_id).first()
        if not exam:
            return Response({"detail": "Exam not found."}, status=404)
        if (exam.is_published or exam.results.exists() or exam.attempts.exists()
                or exam.questions.exists()):
            return Response({
                "detail": "This exam has published or historical results/attempts/questions and cannot be deleted."
            }, status=400)
        exam.delete()
        return Response({"message": "Unused draft exam deleted."})


class TeacherResultsSetupAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        if user.role != "teacher":
            return Response(
                {"detail": "Only teachers can access results."},
                status=status.HTTP_403_FORBIDDEN,
            )

        teacher_profile = TeacherProfile.objects.filter(
            user=user
        ).first()

        if not teacher_profile:
            return Response(
                {"detail": "Teacher profile not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        assignments = TeacherAssignment.objects.filter(
            teacher=teacher_profile,
            is_active=True,
            section__organization=user.organization,
            subject__organization=user.organization,
        ).select_related(
            "subject",
            "section",
            "section__classroom",
        )

        data = []

        for assignment in assignments:
            enrollments = StudentEnrollment.objects.filter(
                section=assignment.section,
                is_active=True,
                student__user__organization=user.organization,
            ).select_related(
                "student",
                "student__user",
            ).order_by("roll_number")

            students = []

            for enrollment in enrollments:
                student_user = enrollment.student.user

                students.append({
                    "student_profile_id": enrollment.student.id,
                    "username": student_user.username,
                    "name": (
                        student_user.get_full_name().strip()
                        or student_user.username
                    ),
                    "roll_number": enrollment.roll_number,
                })

            data.append({
                "teacher_assignment_id": assignment.id,
                "subject_id": assignment.subject.id,
                "subject_name": assignment.subject.name,
                "section_id": assignment.section.id,
                "section_name": assignment.section.name,
                "classroom_name": assignment.section.classroom.name,
                "students": students,
            })

        return Response({
            "assignments": data
        })
        
def _parse_paper_maximum_marks(value):
    try:
        amount = Decimal(str(value))
        if not amount.is_finite() or not Decimal("0.01") <= amount <= Decimal("9999.99"):
            return None
        if amount != amount.quantize(Decimal("0.01")):
            return None
        return amount
    except (InvalidOperation, TypeError, ValueError):
        return None


class TeacherExamCreateAPIView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request):
        user = request.user

        if user.role != "teacher":
            return Response(
                {"detail": "Only teachers can create exams."},
                status=status.HTTP_403_FORBIDDEN,
            )

        teacher_profile = TeacherProfile.objects.filter(
            user=user
        ).first()

        if not teacher_profile:
            return Response(
                {"detail": "Teacher profile not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        teacher_assignment_id = request.data.get(
            "teacher_assignment_id"
        )
        name = str(request.data.get("name", "")).strip()
        exam_date = request.data.get("exam_date")
        raw_maximum = request.data.get("maximum_marks")
        maximum_marks = _parse_paper_maximum_marks(raw_maximum) if raw_maximum is not None else None
        if raw_maximum is not None and maximum_marks is None:
            return Response({"detail": "Maximum marks must be between 0.01 and 9999.99 with at most two decimal places."}, status=400)

        if not teacher_assignment_id:
            return Response(
                {"detail": "Class and subject are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not name:
            return Response(
                {"detail": "Exam name is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not exam_date:
            return Response(
                {"detail": "Exam date is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        try:
            parsed_exam_date = datetime.strptime(
                exam_date,
                "%Y-%m-%d",
            ).date()
        except (TypeError, ValueError):
            return Response(
                {"detail": "Invalid exam date."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        assignment = TeacherAssignment.objects.filter(
            id=teacher_assignment_id,
            teacher=teacher_profile,
            is_active=True,
            section__organization=user.organization,
            subject__organization=user.organization,
        ).select_related(
            "section",
            "subject",
        ).first()

        if not assignment:
            return Response(
                {"detail": "Teacher assignment not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        lock_college(user.organization_id)
        conflict = exam_conflicts(user.organization, assignment.section, assignment.subject, parsed_exam_date, name)
        if conflict:
            return Response({"detail": conflict}, status=400)

        exam, created = Exam.objects.get_or_create(
            organization=user.organization,
            section=assignment.section,
            name=name,
            defaults={
                "exam_date": parsed_exam_date,
                "teacher_assignment": assignment,
                "paper_maximum_marks": maximum_marks,
                "is_published": False,
            },
        )

        if not created:
            return Response(
                {
                    "detail": (
                        "An exam with this name already exists "
                        "for this section."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        notify_exam_created(exam, assignment)

        return Response(
            {
                "message": "Exam created successfully.",
                "exam": {
                    "id": exam.id,
                    "name": exam.name,
                    "exam_date": exam.exam_date,
                    "maximum_marks": str(exam.paper_maximum_marks) if exam.paper_maximum_marks is not None else None,
                    "section_id": exam.section.id,
                    "section_name": exam.section.name,
                    "classroom_name": exam.section.classroom.name,
                    "is_published": exam.is_published,
                },
            },
            status=status.HTTP_201_CREATED,
        )
        
class TeacherExamStudentsAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, exam_id):
        user = request.user

        if user.role != "teacher":
            return Response(
                {"detail": "Only teachers can access exam marks."},
                status=status.HTTP_403_FORBIDDEN,
            )

        teacher_profile = TeacherProfile.objects.filter(
            user=user
        ).first()

        if not teacher_profile:
            return Response(
                {"detail": "Teacher profile not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        teacher_assignment_id = request.query_params.get(
            "teacher_assignment_id"
        )

        if not teacher_assignment_id:
            return Response(
                {"detail": "teacher_assignment_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        assignment = TeacherAssignment.objects.filter(
            id=teacher_assignment_id,
            teacher=teacher_profile,
            is_active=True,
            section__organization=user.organization,
            subject__organization=user.organization,
        ).select_related(
            "section",
            "section__classroom",
            "subject",
        ).first()

        if not assignment:
            return Response(
                {"detail": "Teacher assignment not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        exam = Exam.objects.filter(
            id=exam_id,
            organization=user.organization,
            section=assignment.section,
        ).first()

        if not exam:
            return Response(
                {"detail": "Exam not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if exam.online_teacher_assignment_id or (exam.teacher_assignment_id and exam.teacher_assignment_id != assignment.id):
            return Response({"detail": "Exam not found for this teaching assignment."}, status=404)

        enrollments = eligible_enrollments_for_subject(
            assignment.subject,
            section=assignment.section,
            organization=user.organization,
        ).select_related(
            "student",
            "student__user",
        ).order_by("roll_number")

        existing_results = StudentResult.objects.filter(
            exam=exam,
            subject=assignment.subject,
            teacher=teacher_profile,
        )

        result_map = {
            result.student_id: result
            for result in existing_results
        }

        students = []

        for enrollment in enrollments:
            student_profile = enrollment.student
            student_user = student_profile.user

            result = result_map.get(student_profile.id)

            students.append({
                "student_profile_id": student_profile.id,
                "name": (
                    student_user.get_full_name().strip()
                    or student_user.username
                ),
                "username": student_user.username,
                "roll_number": enrollment.roll_number,
                "marks_obtained": (
                    str(result.marks_obtained)
                    if result
                    else None
                ),
                "maximum_marks": (
                    str(result.maximum_marks)
                    if result
                    else str(exam.paper_maximum_marks if exam.paper_maximum_marks is not None else Decimal("100.00"))
                ),
                "remarks": (
                    result.remarks
                    if result
                    else ""
                ),
            })

        return Response({
            "exam": {
                "id": exam.id,
                "name": exam.name,
                "exam_date": exam.exam_date,
                "is_published": exam.is_published,
            },
            "subject": {
                "id": assignment.subject.id,
                "name": assignment.subject.name,
            },
            "section": {
                "id": assignment.section.id,
                "name": assignment.section.name,
                "classroom_name": assignment.section.classroom.name,
            },
            "students": students,
        })


class TeacherSaveExamMarksAPIView(APIView):
    permission_classes = [IsAuthenticated]

    @transaction.atomic
    def post(self, request, exam_id):
        user = request.user

        if user.role != "teacher":
            return Response(
                {"detail": "Only teachers can save exam marks."},
                status=status.HTTP_403_FORBIDDEN,
            )

        teacher_profile = TeacherProfile.objects.filter(
            user=user
        ).first()

        if not teacher_profile:
            return Response(
                {"detail": "Teacher profile not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        teacher_assignment_id = request.data.get(
            "teacher_assignment_id"
        )

        marks_data = request.data.get("results", [])

        if not teacher_assignment_id:
            return Response(
                {"detail": "teacher_assignment_id is required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if not isinstance(marks_data, list) or not marks_data:
            return Response(
                {"detail": "Results are required."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        assignment = TeacherAssignment.objects.filter(
            id=teacher_assignment_id,
            teacher=teacher_profile,
            is_active=True,
            section__organization=user.organization,
            subject__organization=user.organization,
        ).select_related(
            "section",
            "subject",
        ).first()

        if not assignment:
            return Response(
                {"detail": "Teacher assignment not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        exam = Exam.objects.select_for_update().filter(
            id=exam_id,
            organization=user.organization,
            section=assignment.section,
        ).first()

        if not exam:
            return Response(
                {"detail": "Exam not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        if exam.online_teacher_assignment_id:
            return Response(
                {"detail": "Online exam marks are calculated from submitted answers. Use online exam grading instead."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        if exam.teacher_assignment_id and exam.teacher_assignment_id != assignment.id:
            return Response(
                {"detail": "Marks must be entered through the subject and teacher assignment selected for this exam."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if exam_metadata_state(exam) == "review_required":
            return Response({"detail": "This exam has missing or inconsistent subject/teacher information. Ask your college administrator to review it first."}, status=409)

        saved_count = 0

        for item in marks_data:
            student_profile_id = item.get(
                "student_profile_id"
            )

            marks_obtained = item.get("marks_obtained")
            maximum_marks = item.get(
                "maximum_marks",
                100
            )
            remarks = str(
                item.get("remarks", "")
            ).strip()

            if not student_profile_id:
                continue

            enrollment = StudentEnrollment.objects.filter(
                student_id=student_profile_id,
                section=assignment.section,
                is_active=True,
                student__user__organization=user.organization,
            ).first()

            if not enrollment:
                continue

            if not student_studies_subject(
                enrollment.student,
                assignment.subject,
            ):
                continue

            try:
                marks_value = Decimal(str(marks_obtained))
                maximum_value = _parse_paper_maximum_marks(maximum_marks)
                if not marks_value.is_finite() or marks_value != marks_value.quantize(Decimal("0.01")) or maximum_value is None:
                    raise InvalidOperation
            except (InvalidOperation, TypeError, ValueError):
                transaction.set_rollback(True)
                return Response(
                    {
                        "detail": (
                            "Marks and maximum marks "
                            "must be valid numbers."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if exam.paper_maximum_marks is not None and maximum_value != exam.paper_maximum_marks:
                transaction.set_rollback(True)
                return Response({"detail": "Maximum marks must match the exam configuration."}, status=400)

            if maximum_value <= 0:
                transaction.set_rollback(True)
                return Response(
                    {
                        "detail": (
                            "Maximum marks must be "
                            "greater than zero."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if marks_value < 0:
                transaction.set_rollback(True)
                return Response(
                    {"detail": "Marks cannot be negative."},
                    status=status.HTTP_400_BAD_REQUEST,
                )

            if marks_value > maximum_value:
                transaction.set_rollback(True)
                return Response(
                    {
                        "detail": (
                            "Obtained marks cannot be "
                            "greater than maximum marks."
                        )
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

            StudentResult.objects.update_or_create(
                exam=exam,
                student=enrollment.student,
                subject=assignment.subject,
                defaults={
                    "teacher": teacher_profile,
                    "marks_obtained": marks_value,
                    "maximum_marks": maximum_value,
                    "remarks": remarks,
                },
            )

            saved_count += 1

        if saved_count:
            notify_college_admins(request.user.organization, title="Exam Marks Submitted", message=f'Marks for "{exam.name}" have been submitted.', route="/college-admin/results", event=f"exam-{exam.pk}-marks-{assignment.pk}", notification_type="result")
        return Response({
            "message": "Exam marks saved successfully.",
            "saved_count": saved_count,
        })
        
class TeacherExamListAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request):
        user = request.user

        if user.role != "teacher":
            return Response(
                {"detail": "Only teachers can access exams."},
                status=status.HTTP_403_FORBIDDEN,
            )

        teacher_profile = TeacherProfile.objects.filter(
            user=user
        ).first()

        if not teacher_profile:
            return Response(
                {"detail": "Teacher profile not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        assignment_ids = TeacherAssignment.objects.filter(
            teacher=teacher_profile,
            is_active=True,
            section__organization=user.organization,
            subject__organization=user.organization,
        ).values_list("section_id", flat=True)

        exams = Exam.objects.filter(
            organization=user.organization,
            section_id__in=assignment_ids,
            online_teacher_assignment__isnull=True,
        ).filter(Q(teacher_assignment__isnull=True) | Q(teacher_assignment__teacher=teacher_profile, teacher_assignment__is_active=True)).select_related(
            "teacher_assignment__subject",
            "section",
            "section__classroom",
        ).order_by(
            "-exam_date",
            "name",
        )

        data = []

        for exam in exams:
            data.append({
                "id": exam.id,
                "name": exam.name,
                "teacher_assignment_id": exam.teacher_assignment_id,
                "subject_name": exam.teacher_assignment.subject.name if exam.teacher_assignment_id else None,
                "maximum_marks": str(exam.paper_maximum_marks) if exam.paper_maximum_marks is not None else None,
                "can_manage": bool(exam.teacher_assignment_id and not exam.is_published and not exam.results.exists() and not exam.questions.exists() and not exam.attempts.exists()),
                "exam_date": exam.exam_date,
                "is_published": exam.is_published,
                "section_id": exam.section.id,
                "section_name": exam.section.name,
                "classroom_name": exam.section.classroom.name,
            })

        return Response({
            "exams": data
        })
        
class TeacherPaperExamManageAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def _get_exam(self, user, exam_id):
        return Exam.objects.select_for_update().filter(
            pk=exam_id, organization=user.organization, section__organization=user.organization,
            teacher_assignment__teacher__user=user, teacher_assignment__is_active=True,
            teacher_assignment__section__organization=user.organization,
            teacher_assignment__subject__organization=user.organization,
            online_teacher_assignment__isnull=True,
        ).first()

    @transaction.atomic
    def patch(self, request, exam_id):
        if request.user.role != "teacher" or not request.user.is_active:
            return Response({"detail": "Only teachers can manage paper exams."}, status=403)
        if not request.user.organization_id:
            return Response({"detail": "Organization not found."}, status=403)
        lock_college(request.user.organization_id)
        exam = self._get_exam(request.user, exam_id)
        if not exam:
            return Response({"detail": "Exam not found."}, status=404)
        if exam.is_published or exam.results.exists() or exam.questions.exists() or exam.attempts.exists():
            return Response({"detail": "Published exams or exams with recorded work cannot be edited."}, status=409)
        name = str(request.data.get("name", exam.name)).strip()
        if not name or len(name) > 150:
            return Response({"detail": "Enter a valid exam name (up to 150 characters)."}, status=400)
        try:
            exam_date = datetime.strptime(str(request.data.get("exam_date", exam.exam_date)), "%Y-%m-%d").date()
        except ValueError:
            return Response({"detail": "Invalid exam date."}, status=400)
        raw = request.data.get("maximum_marks", exam.paper_maximum_marks)
        maximum = _parse_paper_maximum_marks(raw) if raw is not None else None
        if raw is not None and maximum is None:
            return Response({"detail": "Enter valid maximum marks."}, status=400)
        conflict = exam_conflicts(exam.organization, exam.section, exam.teacher_assignment.subject, exam_date, name, exclude_id=exam.pk)
        if conflict:
            return Response({"detail": conflict}, status=400)
        exam.name, exam.exam_date, exam.paper_maximum_marks = name, exam_date, maximum
        try:
            with transaction.atomic():
                exam.save(update_fields=["name", "exam_date", "paper_maximum_marks", "updated_at"])
        except IntegrityError:
            return Response({"detail": "A conflicting exam already exists."}, status=400)
        return Response({"message": "Exam updated."})

    @transaction.atomic
    def delete(self, request, exam_id):
        if request.user.role != "teacher" or not request.user.is_active:
            return Response({"detail": "Only teachers can manage paper exams."}, status=403)
        exam = self._get_exam(request.user, exam_id)
        if not exam:
            return Response({"detail": "Exam not found."}, status=404)
        if exam.is_published or exam.results.exists() or exam.questions.exists() or exam.attempts.exists():
            return Response({"detail": "Published exams or exams with recorded work cannot be deleted."}, status=409)
        exam.delete()
        return Response(status=204)


class TeacherPublishExamAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def patch(self, request, exam_id):
        user = request.user

        if user.role != "teacher":
            return Response(
                {"detail": "Only teachers can publish results."},
                status=status.HTTP_403_FORBIDDEN,
            )

        teacher_profile = TeacherProfile.objects.filter(
            user=user
        ).first()

        if not teacher_profile:
            return Response(
                {"detail": "Teacher profile not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        exam = Exam.objects.filter(
            id=exam_id,
            organization=user.organization,
        ).select_related("section").first()

        if not exam:
            return Response(
                {"detail": "Exam not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        # Teacher must have an active assignment in this section.
        has_access = TeacherAssignment.objects.filter(
            teacher=teacher_profile,
            section=exam.section,
            is_active=True,
            section__organization=user.organization,
        ).exists()

        if not has_access:
            return Response(
                {"detail": "You do not have access to this exam."},
                status=status.HTTP_403_FORBIDDEN,
            )

        if exam.teacher_assignment_id and (exam.teacher_assignment.teacher_id != teacher_profile.id or not exam.teacher_assignment.is_active):
            return Response({"detail": "Only the assigned teacher can publish this exam."}, status=403)

        # Legacy manual exams retain their original workflow.
        # Online exams require their own teacher and complete evaluation.
        if exam.online_teacher_assignment_id:
            if (
                exam.online_teacher_assignment.teacher_id != teacher_profile.id
                or not exam.online_teacher_assignment.is_active
            ):
                return Response(
                    {"detail": "Only the exam creator can publish its results."},
                    status=status.HTTP_403_FORBIDDEN,
                )
            if request.data.get("is_published") is True:
                if exam.online_ends_at and timezone.now() < exam.online_ends_at:
                    return Response(
                        {"detail": "Publish final results after the exam window has closed."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if not exam.attempts.filter(
                    state__in=["submitted", "graded"]
                ).exists():
                    return Response(
                        {"detail": "At least one submitted attempt is required."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )
                if exam.attempts.exclude(state="graded").exists():
                    return Response(
                        {"detail": "Finish grading every exam attempt first."},
                        status=status.HTTP_400_BAD_REQUEST,
                    )

        is_published = request.data.get("is_published")

        if not isinstance(is_published, bool):
            return Response(
                {
                    "detail": (
                        "is_published must be true or false."
                    )
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        if is_published and exam_metadata_state(exam) == "review_required":
            return Response({"detail": "The exam subject and teacher must be reviewed before publication."}, status=409)

        if is_published and not exam.online_teacher_assignment_id:
            # Manual results must cover every actively enrolled student in
            # this section. Previously a single graded student was enough
            # to publish an entire exam, leaving blank marksheets.
            eligible_ids = set(
                exam_eligible_enrollments(exam).values_list("student_id", flat=True)
            )
            graded_ids = set(
                StudentResult.objects.filter(
                    exam=exam,
                    student_id__in=eligible_ids,
                    subject__organization=user.organization,
                    teacher__user__organization=user.organization,
                ).values_list("student_id", flat=True)
            )
            if not eligible_ids:
                return Response(
                    {"detail": "No active students are enrolled in this exam section."},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            pending_count = len(eligible_ids - graded_ids)
            if pending_count:
                return Response(
                    {
                        "detail": (
                            f"Cannot publish: {pending_count} enrolled "
                            "student(s) still have missing marks."
                        ),
                        "pending_students": pending_count,
                    },
                    status=status.HTTP_400_BAD_REQUEST,
                )

        # Online exam result publication continues to use its dedicated
        # attempt and grading checks above.
        if is_published and not StudentResult.objects.filter(exam=exam).exists():
            return Response(
                {"detail": "Enter student marks before publishing the result."},
                status=status.HTTP_400_BAD_REQUEST,
            )

        was_published = exam.is_published

        exam.is_published = is_published
        exam.save(
            update_fields=[
                "is_published",
                "updated_at",
            ]
        )

        if not was_published and exam.is_published:
            notify_exam_published(exam)

        return Response({
            "message": (
                "Result published successfully."
                if exam.is_published
                else "Result unpublished successfully."
            ),
            "exam": {
                "id": exam.id,
                "name": exam.name,
                "is_published": exam.is_published,
            },
        })

class StudentResultsAPIView(APIView):
    permission_classes = [IsAuthenticated, StudentClassFeaturePermission]
    student_feature_key = "results"

    def get(self, request):
        user = request.user

        if user.role != "student":
            return Response(
                {"detail": "Only students can access results."},
                status=status.HTTP_403_FORBIDDEN,
            )

        student_profile = getattr(user, "student_profile", None)

        if not student_profile:
            return Response(
                {"detail": "Student profile not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        enrollment = StudentEnrollment.objects.filter(
            student=student_profile,
            is_active=True,
            section__organization=user.organization,
        ).select_related(
            "section",
            "section__classroom",
        ).first()

        if not enrollment:
            return Response(
                {"detail": "Active enrollment not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        results = StudentResult.objects.filter(
            student=student_profile,
            exam__organization=user.organization,
            exam__section=enrollment.section,
            exam__is_published=True,
        ).filter(
            subject_access_filter(
                "subject",
                student_profile,
            )
        ).select_related(
            "exam",
            "subject",
            "teacher",
            "teacher__user",
        ).order_by(
            "-exam__exam_date",
            "exam__name",
            "subject__name",
        )

        exams_map = {}

        for result in results:
            exam = result.exam

            if exam.id not in exams_map:
                exams_map[exam.id] = {
                    "id": exam.id,
                    "name": exam.name,
                    "exam_date": exam.exam_date,
                    "section_name": exam.section.name,
                    "classroom_name": exam.section.classroom.name,
                    "subjects": [],
                    "total_obtained": 0,
                    "total_maximum": 0,
                }

            subject_percentage = 0

            if result.maximum_marks:
                subject_percentage = round(
                    (
                        float(result.marks_obtained)
                        / float(result.maximum_marks)
                    ) * 100,
                    2,
                )

            teacher_user = result.teacher.user

            exams_map[exam.id]["subjects"].append({
                "subject_id": result.subject.id,
                "subject_name": result.subject.name,
                "marks_obtained": str(result.marks_obtained),
                "maximum_marks": str(result.maximum_marks),
                "percentage": subject_percentage,
                "remarks": result.remarks,
                "teacher_name": (
                    teacher_user.get_full_name().strip()
                    or teacher_user.username
                ),
            })

            exams_map[exam.id]["total_obtained"] += float(
                result.marks_obtained
            )
            exams_map[exam.id]["total_maximum"] += float(
                result.maximum_marks
            )

        exam_data = []

        for exam in exams_map.values():
            total_percentage = 0

            if exam["total_maximum"] > 0:
                total_percentage = round(
                    (
                        exam["total_obtained"]
                        / exam["total_maximum"]
                    ) * 100,
                    2,
                )

            exam["total_obtained"] = round(
                exam["total_obtained"],
                2,
            )
            exam["total_maximum"] = round(
                exam["total_maximum"],
                2,
            )
            exam["percentage"] = total_percentage

            exam_data.append(exam)

        return Response({
            "student": {
                "id": student_profile.id,
                "name": (
                    user.get_full_name().strip()
                    or user.username
                ),
                "username": user.username,
                "roll_number": enrollment.roll_number,
                "section_name": enrollment.section.name,
                "classroom_name": enrollment.section.classroom.name,
            },
            "exams": exam_data,
        })
        
class ParentStudentResultsAPIView(APIView):
    permission_classes = [IsAuthenticated, ParentChildFeaturePermission]
    parent_feature_key = "results"

    def get(self, request, student_id):
        user = request.user

        if user.role != "parent":
            return Response(
                {"detail": "Only parents can access student results."},
                status=status.HTTP_403_FORBIDDEN,
            )

        parent_profile = getattr(user, "parent_profile", None)

        if not parent_profile:
            return Response(
                {"detail": "Parent profile not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        parent_student = ParentStudent.objects.filter(
            parent=parent_profile,
            student_id=student_id,
            student__user__organization=user.organization,
        ).select_related(
            "student",
            "student__user",
        ).first()

        if not parent_student:
            return Response(
                {"detail": "Student not linked to this parent."},
                status=status.HTTP_403_FORBIDDEN,
            )

        student_profile = parent_student.student

        enrollment = StudentEnrollment.objects.filter(
            student=student_profile,
            is_active=True,
            section__organization=user.organization,
        ).select_related(
            "section",
            "section__classroom",
        ).first()

        if not enrollment:
            return Response(
                {"detail": "Active enrollment not found."},
                status=status.HTTP_404_NOT_FOUND,
            )

        results = StudentResult.objects.filter(
            student=student_profile,
            exam__organization=user.organization,
            exam__section=enrollment.section,
            exam__is_published=True,
        ).filter(
            subject_access_filter(
                "subject",
                student_profile,
            )
        ).select_related(
            "exam",
            "subject",
            "teacher",
            "teacher__user",
        ).order_by(
            "-exam__exam_date",
            "exam__name",
            "subject__name",
        )

        exams_map = {}

        for result in results:
            exam = result.exam

            if exam.id not in exams_map:
                exams_map[exam.id] = {
                    "id": exam.id,
                    "name": exam.name,
                    "exam_date": exam.exam_date,
                    "section_name": exam.section.name,
                    "classroom_name": exam.section.classroom.name,
                    "subjects": [],
                    "total_obtained": 0,
                    "total_maximum": 0,
                }

            subject_percentage = 0

            if result.maximum_marks:
                subject_percentage = round(
                    (
                        float(result.marks_obtained)
                        / float(result.maximum_marks)
                    ) * 100,
                    2,
                )

            teacher_user = result.teacher.user

            exams_map[exam.id]["subjects"].append({
                "subject_id": result.subject.id,
                "subject_name": result.subject.name,
                "marks_obtained": str(result.marks_obtained),
                "maximum_marks": str(result.maximum_marks),
                "percentage": subject_percentage,
                "remarks": result.remarks,
                "teacher_name": (
                    teacher_user.get_full_name().strip()
                    or teacher_user.username
                ),
            })

            exams_map[exam.id]["total_obtained"] += float(
                result.marks_obtained
            )

            exams_map[exam.id]["total_maximum"] += float(
                result.maximum_marks
            )

        exam_data = []

        for exam in exams_map.values():
            total_percentage = 0

            if exam["total_maximum"] > 0:
                total_percentage = round(
                    (
                        exam["total_obtained"]
                        / exam["total_maximum"]
                    ) * 100,
                    2,
                )

            exam["total_obtained"] = round(
                exam["total_obtained"],
                2,
            )

            exam["total_maximum"] = round(
                exam["total_maximum"],
                2,
            )

            exam["percentage"] = total_percentage

            exam_data.append(exam)

        student_user = student_profile.user

        return Response({
            "student": {
                "id": student_profile.id,
                "name": (
                    student_user.get_full_name().strip()
                    or student_user.username
                ),
                "username": student_user.username,
                "roll_number": enrollment.roll_number,
                "section_name": enrollment.section.name,
                "classroom_name": enrollment.section.classroom.name,
            },
            "exams": exam_data,
        })
