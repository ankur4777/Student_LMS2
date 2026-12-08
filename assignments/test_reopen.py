from datetime import timedelta, time
from unittest.mock import patch

from django.test import TestCase
from django.utils import timezone
from rest_framework.test import APIClient
from academics.models import AcademicSession, ClassRoom, Section, Subject, TeacherAssignment, StudentEnrollment, SubjectStudentAccess, ClassFeatureAccess
from accounts.models import User, StudentProfile, TeacherProfile
from institutions.models import Organization
from notifications.models import Notification
from .models import Assignment, AssignmentSubmission, AssignmentReopenRequest
from .deadlines import assignment_deadline, submission_window, session_deadline


class AssignmentDeadlineReopenTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.org = Organization.objects.create(name="Deadline College", code="DEAD")
        self.session = AcademicSession.objects.create(organization=self.org, name="Current", start_date=timezone.localdate()-timedelta(days=30), end_date=timezone.localdate()+timedelta(days=90), is_active=True)
        self.classroom = ClassRoom.objects.create(organization=self.org, academic_session=self.session, name="Class 10")
        self.section = Section.objects.create(organization=self.org, classroom=self.classroom, name="A")
        self.subject = Subject.objects.create(organization=self.org, classroom=self.classroom, name="Science", code="SCI")
        self.teacher = User.objects.create_user(username="deadline-teacher", role="teacher", organization=self.org)
        profile = TeacherProfile.objects.create(user=self.teacher, employee_id="DEAD-T")
        self.teaching = TeacherAssignment.objects.create(teacher=profile, subject=self.subject, section=self.section, is_active=True)
        self.student = self.make_student("deadline-student", "DEAD001")
        self.other = self.make_student("second-student", "DEAD002")
        self.assignment = Assignment.objects.create(organization=self.org, teacher_assignment=self.teaching, title="Science Questions", instructions="Explain the experiment", due_date=timezone.localdate()-timedelta(days=1), is_published=True)

    def make_student(self, username, admission):
        user = User.objects.create_user(username=username, role="student", organization=self.org)
        profile = StudentProfile.objects.create(user=user, admission_number=admission)
        StudentEnrollment.objects.create(student=profile, section=self.section, is_active=True, roll_number=admission)
        return profile

    def submit(self, student=None):
        self.client.force_authenticate((student or self.student).user)
        return self.client.post(f"/api/assignments/student/{self.assignment.pk}/submit/", {"submission_text": "My answer"}, format="json")

    def request_reopen(self, **data):
        self.client.force_authenticate(self.student.user)
        return self.client.post(f"/api/assignments/student/{self.assignment.pk}/reopen/", {"reason": "I was unable to complete the assignment in time.", **data}, format="json")

    def approve(self, item, **data):
        self.client.force_authenticate(self.teacher)
        return self.client.patch(f"/api/assignments/teacher/reopen-requests/{item.id}/", {"action": "approved", "extended_until": (timezone.now()+timedelta(hours=2)).isoformat(), **data}, format="json")

    def test_expired_upload_is_blocked_on_server_and_list_explains_it(self):
        self.assertEqual(self.submit().status_code, 409)
        self.assertFalse(AssignmentSubmission.objects.exists())
        response = self.client.get('/api/assignments/student/')
        data = response.data['assignments'][0]
        self.assertEqual(data['status'], 'expired')
        self.assertFalse(data['can_submit'])
        self.assertTrue(data['can_request_reopen'])
        self.assertIn('deadline_at', data)
        self.assertIn('server_now', response.data)

    def test_expired_file_upload_is_rejected_without_saving_file(self):
        from tempfile import TemporaryDirectory
        from pathlib import Path
        from django.test import override_settings
        from django.core.files.uploadedfile import SimpleUploadedFile
        self.client.force_authenticate(self.student.user)
        with TemporaryDirectory() as directory, override_settings(MEDIA_ROOT=directory):
            response = self.client.post(f"/api/assignments/student/{self.assignment.pk}/submit/", {"attachment": SimpleUploadedFile("answer.pdf", b"answer")}, format="multipart")
            self.assertEqual(response.status_code, 409)
            self.assertEqual(list(Path(directory).rglob("*.pdf")), [])
        self.assertFalse(AssignmentSubmission.objects.exists())

    def test_teacher_approval_reopens_only_requesting_student(self):
        response = self.request_reopen()
        self.assertEqual(response.status_code, 201, response.data)
        item = AssignmentReopenRequest.objects.get()
        self.assertTrue(Notification.objects.filter(user=self.teacher, title='Assignment Reopen Request').exists())
        approved = self.approve(item)
        self.assertEqual(approved.status_code, 200, approved.data)
        self.assertTrue(Notification.objects.filter(user=self.student.user, title='Assignment Reopen Approved').exists())
        self.assertEqual(self.submit(self.other).status_code, 409)
        response = self.submit()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(AssignmentSubmission.objects.get().status, 'submitted')

    def test_pending_request_does_not_unlock_upload_and_cannot_be_duplicated(self):
        self.assertEqual(self.request_reopen().status_code, 201)
        self.assertEqual(self.request_reopen().status_code, 409)
        self.assertEqual(AssignmentReopenRequest.objects.count(), 1)
        self.assertEqual(self.submit().status_code, 409)

    def test_rejected_request_stays_expired_and_history_is_preserved(self):
        self.request_reopen()
        item = AssignmentReopenRequest.objects.get()
        self.assertEqual(self.approve(item, action='rejected', teacher_note='Please discuss in class.').status_code, 200)
        self.assertEqual(self.submit().status_code, 409)
        self.assertEqual(self.request_reopen().status_code, 201)
        self.assertEqual(AssignmentReopenRequest.objects.count(), 2)
        self.assertEqual(Notification.objects.filter(user=self.teacher, title="Assignment Reopen Request").count(), 2)
        item.refresh_from_db()
        self.assertEqual(item.status, 'rejected')

    def test_approval_cannot_be_replayed(self):
        self.request_reopen(); item = AssignmentReopenRequest.objects.get()
        self.assertEqual(self.approve(item).status_code, 200)
        self.assertEqual(self.approve(item).status_code, 409)

    def test_approval_must_choose_valid_future_deadline_within_session(self):
        self.request_reopen(); item = AssignmentReopenRequest.objects.get()
        for until in ['invalid', (timezone.now()-timedelta(minutes=1)).isoformat(), (session_deadline(self.assignment)+timedelta(days=1)).isoformat(), '2027-01-01T12:00:00']:
            with self.subTest(until=until):
                self.assertEqual(self.approve(item, extended_until=until).status_code, 400)
        item.refresh_from_db(); self.assertEqual(item.status, 'pending')

    def test_unauthorized_teacher_and_student_cannot_review(self):
        self.request_reopen(); item = AssignmentReopenRequest.objects.get()
        other_teacher = User.objects.create_user(username='other-teacher', role='teacher', organization=self.org)
        self.client.force_authenticate(other_teacher)
        self.assertEqual(self.client.get('/api/assignments/teacher/reopen-requests/').data['requests'], [])
        self.assertEqual(self.client.patch(f'/api/assignments/teacher/reopen-requests/{item.pk}/', {'action': 'approved'}, format='json').status_code, 404)
        self.client.force_authenticate(self.student.user)
        self.assertEqual(self.client.patch(f'/api/assignments/teacher/reopen-requests/{item.pk}/', {'action': 'approved'}, format='json').status_code, 403)

    def test_cross_college_and_excluded_subject_requests_are_blocked(self):
        another = Organization.objects.create(name='Other', code='DEAD-OTHER')
        self.assignment.organization = another; self.assignment.save(update_fields=['organization'])
        self.assertEqual(self.request_reopen().status_code, 404)
        self.assignment.organization = self.org; self.assignment.save(update_fields=['organization'])
        SubjectStudentAccess.objects.create(subject=self.subject, student=self.student, is_enrolled=False)
        self.assertEqual(self.request_reopen().status_code, 404)

    def test_session_end_blocks_reopen_and_upload(self):
        self.session.end_date = timezone.localdate()-timedelta(days=1); self.session.save()
        self.assertEqual(self.request_reopen().status_code, 409)
        self.assertEqual(self.submit().status_code, 409)

    def test_open_assignment_does_not_need_reopen(self):
        self.assignment.due_date = timezone.localdate()+timedelta(days=1); self.assignment.save()
        self.assertEqual(self.request_reopen().status_code, 409)
        self.assertEqual(self.submit().status_code, 201)

    def test_exact_deadline_is_expired_and_date_only_means_end_of_local_day(self):
        self.assignment.due_date = timezone.localdate(); self.assignment.due_time = None; self.assignment.save()
        deadline = assignment_deadline(self.assignment)
        self.assertEqual(timezone.localtime(deadline).date(), timezone.localdate()+timedelta(days=1))
        self.assertFalse(submission_window(self.assignment, self.student, deadline-timedelta(microseconds=1))[1])
        self.assertTrue(submission_window(self.assignment, self.student, deadline)[1])
        self.assignment.due_time = time(12, 30); self.assignment.save()
        with patch('assignments.deadlines.timezone.now', return_value=assignment_deadline(self.assignment)):
            self.assertEqual(self.submit().status_code, 409)

    def test_expired_extension_locks_upload_again(self):
        AssignmentReopenRequest.objects.create(assignment=self.assignment, student=self.student, reason='Earlier approved request', status='approved', extended_until=timezone.now()-timedelta(minutes=1))
        self.assertEqual(self.submit().status_code, 409)


    def set_reopen_access(self, enabled):
        admin, _ = User.objects.get_or_create(username="deadline-admin", defaults={"role": "college_admin", "organization": self.org})
        self.client.force_authenticate(admin)
        response = self.client.patch("/api/academics/college-admin/class-feature-access/",
            {"class_id": self.classroom.pk, "features": {"assignment_reopen": {"student_enabled": enabled}}}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        feature = next(item for item in response.data["features"] if item["key"] == "assignment_reopen")
        self.assertEqual(feature["student_enabled"], enabled)
        self.assertFalse(feature["parent_supported"])

    def test_admin_toggle_blocks_requests_and_can_reenable(self):
        self.set_reopen_access(False)
        self.assertEqual(self.request_reopen().status_code, 403)
        self.assertFalse(AssignmentReopenRequest.objects.exists())
        self.assertFalse(Notification.objects.filter(user=self.teacher, title="Assignment Reopen Request").exists())
        row = self.client.get("/api/assignments/student/").data["assignments"][0]
        self.assertFalse(row["reopen_enabled"])
        self.assertFalse(row["can_request_reopen"])
        self.set_reopen_access(True)
        self.assertEqual(self.request_reopen().status_code, 201)
        self.assertTrue(self.client.get("/api/assignments/student/").data["assignments"][0]["reopen_enabled"])

    def test_disabled_class_preserves_pending_requests_but_blocks_approval(self):
        self.assertEqual(self.request_reopen().status_code, 201)
        item = AssignmentReopenRequest.objects.get()
        self.set_reopen_access(False)
        self.assertEqual(self.approve(item).status_code, 403)
        item.refresh_from_db()
        self.assertEqual(item.status, "pending")
        row = self.client.get("/api/assignments/teacher/reopen-requests/").data["requests"][0]
        self.assertFalse(row["reopen_enabled"])
        self.set_reopen_access(True)
        self.assertEqual(self.approve(item).status_code, 200)
        self.set_reopen_access(False)
        self.assertEqual(self.submit().status_code, 201)

    def test_disabled_class_still_allows_normal_submissions_and_other_classes(self):
        from academics.feature_access import class_assignment_reopen_enabled
        self.set_reopen_access(False)
        other_class = ClassRoom.objects.create(organization=self.org, academic_session=self.session, name="Class 11")
        self.assertTrue(class_assignment_reopen_enabled(other_class))
        self.assignment.due_date = timezone.localdate() + timedelta(days=1)
        self.assignment.save()
        self.assertEqual(self.submit().status_code, 201)
