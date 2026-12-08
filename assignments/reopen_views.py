from django.db import transaction
from django.utils import timezone
from django.utils.dateparse import parse_datetime
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.feature_access import StudentClassFeaturePermission, class_assignment_reopen_enabled
from academics.models import StudentEnrollment
from academics.subject_access import student_studies_subject
from accounts.models import StudentProfile
from notifications.services import create_notification
from .deadlines import serialize_reopen_request, session_deadline, submission_window
from .models import Assignment, AssignmentReopenRequest


def eligible(assignment, student):
    teaching = assignment.teacher_assignment
    section = teaching.section
    org = assignment.organization_id
    return (student.user.organization_id == org and student.user.role == "student"
            and student.user.is_active and not student.user.is_staff and not student.user.is_superuser
            and section.organization_id == org and section.classroom.organization_id == org
            and section.classroom.academic_session.organization_id == org and teaching.subject.organization_id == org
            and teaching.teacher.user.organization_id == org and teaching.teacher.user.is_active
            and teaching.is_active and assignment.is_published
            and StudentEnrollment.objects.filter(student=student, is_active=True, section=section).exists()
            and student_studies_subject(student, teaching.subject))


class StudentAssignmentReopenAPIView(APIView):
    permission_classes = [IsAuthenticated, StudentClassFeaturePermission]
    student_feature_key = "assignments"

    @transaction.atomic
    def post(self, request, assignment_id):
        if request.user.role != "student":
            return Response({"detail": "Only students can request reopening."}, status=403)
        student = StudentProfile.objects.filter(user=request.user).select_related("user").first()
        assignment = Assignment.objects.select_for_update().filter(id=assignment_id, organization=request.user.organization).select_related("teacher_assignment__teacher__user", "teacher_assignment__section__classroom__academic_session", "teacher_assignment__subject").first()
        if not assignment or not student or not eligible(assignment, student):
            return Response({"detail": "Assignment not found."}, status=404)
        if not class_assignment_reopen_enabled(assignment.teacher_assignment.section.classroom):
            return Response({"detail": "Assignment reopening is disabled for this class."}, status=403)
        if assignment.submissions.filter(student=student).exists():
            return Response({"detail": "This assignment has already been submitted."}, status=409)
        if timezone.now() >= session_deadline(assignment):
            return Response({"detail": "This academic session has ended."}, status=409)
        if not submission_window(assignment, student)[1]:
            return Response({"detail": "The assignment is still open for submission."}, status=409)
        if assignment.reopen_requests.filter(student=student, status="pending").exists():
            return Response({"detail": "A reopen request is already awaiting the teacher's decision."}, status=409)
        reason = str(request.data.get("reason") or "").strip()
        if not 5 <= len(reason) <= 1000:
            return Response({"detail": "Explain your request in 5–1000 characters."}, status=400)
        item = AssignmentReopenRequest.objects.create(assignment=assignment, student=student, reason=reason)
        teacher = assignment.teacher_assignment.teacher.user
        if teacher.is_active and teacher.organization_id == assignment.organization_id:
            create_notification(organization=assignment.organization, user=teacher, title="Assignment Reopen Request",
                                notification_type="assignment", message=f"{student.user.get_full_name() or student.user.username} has requested reopening of {assignment.title}.",
                                related_url=f"/teacher/assignments?reopen={item.id}#reopen-requests")
        return Response({"message": "Reopen request sent to your teacher.", "request": serialize_reopen_request(item)}, status=201)


class TeacherAssignmentReopenAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def queryset(self, user):
        return AssignmentReopenRequest.objects.filter(assignment__organization=user.organization,
            assignment__teacher_assignment__teacher__user=user, assignment__teacher_assignment__is_active=True,
            student__user__organization=user.organization).select_related("assignment__teacher_assignment__section__classroom__academic_session", "student__user")

    def get(self, request):
        if request.user.role != "teacher":
            return Response({"detail": "Only teachers can review reopening requests."}, status=403)
        items = list(self.queryset(request.user))
        classrooms = {item.assignment.teacher_assignment.section.classroom_id: item.assignment.teacher_assignment.section.classroom for item in items}
        enabled = {pk: class_assignment_reopen_enabled(classroom) for pk, classroom in classrooms.items()}
        return Response({"requests": [{**serialize_reopen_request(item), "assignment_id": item.assignment_id,
            "assignment_title": item.assignment.title, "student_name": item.student.user.get_full_name() or item.student.user.username,
            "admission_number": item.student.admission_number,
            "reopen_enabled": enabled[item.assignment.teacher_assignment.section.classroom_id]} for item in items]})

    @transaction.atomic
    def patch(self, request, request_id):
        if request.user.role != "teacher":
            return Response({"detail": "Only teachers can review reopening requests."}, status=403)
        item = self.queryset(request.user).select_for_update().filter(id=request_id).first()
        if not item:
            return Response({"detail": "Request not found."}, status=404)
        if item.status != "pending":
            return Response({"detail": "This request has already been reviewed."}, status=409)
        assignment = Assignment.objects.select_for_update().get(id=item.assignment_id)
        if not eligible(assignment, item.student) or assignment.submissions.filter(student=item.student).exists():
            return Response({"detail": "The student is no longer eligible for reopening."}, status=409)
        if timezone.now() >= session_deadline(assignment):
            return Response({"detail": "This academic session has ended."}, status=409)
        action = request.data.get("action")
        note = str(request.data.get("teacher_note") or "").strip()
        if action not in ("approved", "rejected") or len(note) > 500:
            return Response({"detail": "Choose approve/reject and keep the note within 500 characters."}, status=400)
        if action == "approved":
            if not class_assignment_reopen_enabled(assignment.teacher_assignment.section.classroom):
                return Response({"detail": "Assignment reopening is disabled for this class. Ask College Admin to enable it."}, status=403)
            try:
                until = parse_datetime(str(request.data.get("extended_until") or ""))
            except ValueError:
                until = None
            if not until or timezone.is_naive(until) or until <= max(timezone.now(), submission_window(assignment, item.student)[0]) or until > session_deadline(assignment):
                return Response({"detail": "Choose a new deadline after the current deadline and now, within this academic session."}, status=400)
            item.extended_until = until
        item.status, item.teacher_note = action, note
        item.reviewed_at, item.reviewed_by = timezone.now(), request.user
        item.save(update_fields=["status", "teacher_note", "extended_until", "reviewed_at", "reviewed_by"])
        create_notification(organization=assignment.organization, user=item.student.user,
                            title="Assignment Reopen " + action.title(), notification_type="assignment", message=f"Your request for {assignment.title} was {action}.",
                            related_url=f"/student/assignments?reopen={item.id}")
        return Response({"message": "Reopen request " + action + ".", "request": serialize_reopen_request(item)})
