from datetime import date
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.urls import reverse
from django.test import SimpleTestCase, override_settings
from types import SimpleNamespace
from rest_framework import status
from rest_framework.test import APITestCase

from academics.models import (
    AcademicSession,
    ClassRoom,
    ParentStudent,
    Section,
    StudentEnrollment,
    Subject,
    SubjectStudentAccess,
    TeacherAssignment,
)
from accounts.models import ParentProfile, StudentProfile, TeacherProfile
from assignments.models import Assignment, AssignmentSubmission
from institutions.models import Organization


User = get_user_model()


class CollegeAdminAssignmentAPITests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Org One", code="ORG1")
        self.other_org = Organization.objects.create(
            name="Org Two",
            code="ORG2",
        )

        self.admin = User.objects.create_user(
            username="admin",
            password="pass",
            role="college_admin",
            organization=self.org,
        )
        self.teacher_user = User.objects.create_user(
            username="teacher",
            password="pass",
            role="teacher",
            organization=self.org,
            first_name="Tina",
            last_name="Teacher",
        )
        self.student_user = User.objects.create_user(
            username="student",
            password="pass",
            role="student",
            organization=self.org,
            first_name="Sam",
            last_name="Student",
        )
        self.parent_user = User.objects.create_user(
            username="parent",
            password="pass",
            role="parent",
            organization=self.org,
        )

        self.teacher = TeacherProfile.objects.create(
            user=self.teacher_user,
            employee_id="T-1",
        )
        self.student = StudentProfile.objects.create(
            user=self.student_user,
            admission_number="S-1",
        )
        self.parent = ParentProfile.objects.create(user=self.parent_user)
        ParentStudent.objects.create(parent=self.parent, student=self.student)

        self.session = AcademicSession.objects.create(
            organization=self.org,
            name="2026",
            start_date=date(2026, 1, 1),
            end_date=date(2026, 12, 31),
            is_active=True,
        )
        self.classroom = ClassRoom.objects.create(
            organization=self.org,
            name="Class 10",
            academic_session=self.session,
        )
        self.section = Section.objects.create(
            organization=self.org,
            name="A",
            classroom=self.classroom,
        )
        self.subject = Subject.objects.create(
            organization=self.org,
            name="Math",
            code="MATH",
            classroom=self.classroom,
        )
        self.teacher_assignment = TeacherAssignment.objects.create(
            teacher=self.teacher,
            subject=self.subject,
            section=self.section,
        )
        self.enrollment = StudentEnrollment.objects.create(
            student=self.student,
            section=self.section,
            roll_number="7",
        )
        self.assignment = Assignment.objects.create(
            organization=self.org,
            teacher_assignment=self.teacher_assignment,
            title="Algebra",
            instructions="Solve problems",
            due_date=date(2026, 9, 30),
            is_published=True,
        )
        self.submission = AssignmentSubmission.objects.create(
            assignment=self.assignment,
            student=self.student,
            submission_text="Done",
            status=AssignmentSubmission.Status.GRADED,
            marks_obtained=9,
            feedback="Good",
        )

        self.other_teacher_user = User.objects.create_user(
            username="otherteacher",
            password="pass",
            role="teacher",
            organization=self.other_org,
        )
        self.other_student_user = User.objects.create_user(
            username="otherstudent",
            password="pass",
            role="student",
            organization=self.other_org,
        )
        self.other_admin = User.objects.create_user(
            username="otheradmin",
            password="pass",
            role="college_admin",
            organization=self.other_org,
        )
        self.other_teacher = TeacherProfile.objects.create(
            user=self.other_teacher_user,
            employee_id="T-2",
        )
        self.other_student = StudentProfile.objects.create(
            user=self.other_student_user,
            admission_number="S-2",
        )
        self.other_session = AcademicSession.objects.create(
            organization=self.other_org,
            name="2026",
            start_date=date(2026, 1, 1),
            end_date=date(2026, 12, 31),
        )
        self.other_classroom = ClassRoom.objects.create(
            organization=self.other_org,
            name="Class 10",
            academic_session=self.other_session,
        )
        self.other_section = Section.objects.create(
            organization=self.other_org,
            name="B",
            classroom=self.other_classroom,
        )
        self.other_subject = Subject.objects.create(
            organization=self.other_org,
            name="Science",
            code="SCI",
            classroom=self.other_classroom,
        )
        self.other_teacher_assignment = TeacherAssignment.objects.create(
            teacher=self.other_teacher,
            subject=self.other_subject,
            section=self.other_section,
        )
        StudentEnrollment.objects.create(
            student=self.other_student,
            section=self.other_section,
            roll_number="9",
        )
        self.other_assignment = Assignment.objects.create(
            organization=self.other_org,
            teacher_assignment=self.other_teacher_assignment,
            title="Physics",
            due_date=date(2026, 10, 1),
        )
        AssignmentSubmission.objects.create(
            assignment=self.other_assignment,
            student=self.other_student,
            submission_text="Foreign",
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin)

    def test_college_admin_can_list_own_organization_assignments(self):
        self.authenticate()

        response = self.client.get(reverse("college-admin-assignments"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["assignments"][0]["id"],
            self.assignment.id,
        )

    def test_college_admin_cannot_see_another_organization_assignments(self):
        self.authenticate()

        response = self.client.get(reverse("college-admin-assignments"))

        ids = [item["id"] for item in response.data["assignments"]]
        self.assertNotIn(self.other_assignment.id, ids)

    def test_cross_college_assignment_detail_returns_404(self):
        self.authenticate()

        response = self.client.get(
            reverse(
                "college-admin-assignment-detail",
                kwargs={"assignment_id": self.other_assignment.id},
            )
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_cross_college_submissions_cannot_leak(self):
        self.authenticate()

        response = self.client.get(
            reverse(
                "college-admin-assignment-detail",
                kwargs={"assignment_id": self.assignment.id},
            )
        )

        usernames = [item["username"] for item in response.data["students"]]
        self.assertEqual(usernames, ["student"])
        self.assertNotIn("otherstudent", usernames)

    def test_teacher_cannot_access_college_admin_endpoints(self):
        self.authenticate(self.teacher_user)

        response = self.client.get(reverse("college-admin-assignments"))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_student_cannot_access_college_admin_endpoints(self):
        self.authenticate(self.student_user)

        response = self.client.get(reverse("college-admin-assignments"))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_cannot_access_college_admin_endpoints(self):
        self.authenticate(self.parent_user)

        response = self.client.get(reverse("college-admin-assignments"))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_unauthenticated_request_is_rejected(self):
        response = self.client.get(reverse("college-admin-assignments"))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_filters_cannot_expose_foreign_organization_data(self):
        self.authenticate()

        response = self.client.get(
            reverse("college-admin-assignments"),
            {"teacher": self.other_teacher.id},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 0)

    def test_college_admin_endpoints_are_read_only(self):
        self.authenticate()

        list_response = self.client.post(
            reverse("college-admin-assignments"),
            {"title": "Nope"},
        )
        detail_response = self.client.patch(
            reverse(
                "college-admin-assignment-detail",
                kwargs={"assignment_id": self.assignment.id},
            ),
            {"title": "Changed"},
        )

        self.assertEqual(
            list_response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            detail_response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assignment.refresh_from_db()
        self.assertEqual(self.assignment.title, "Algebra")

    def test_own_organization_assignment_detail_works(self):
        self.authenticate()

        response = self.client.get(
            reverse(
                "college-admin-assignment-detail",
                kwargs={"assignment_id": self.assignment.id},
            )
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["assignment"]["title"], "Algebra")
        self.assertEqual(response.data["summary"]["total_students"], 1)

    def test_submission_counts_details_contain_only_authorized_students(self):
        self.authenticate()

        response = self.client.get(
            reverse(
                "college-admin-assignment-detail",
                kwargs={"assignment_id": self.assignment.id},
            )
        )

        self.assertEqual(response.data["assignment"]["submission_count"], 1)
        self.assertEqual(response.data["assignment"]["graded_count"], 1)
        self.assertEqual(len(response.data["students"]), 1)
        self.assertEqual(response.data["students"][0]["status"], "graded")


    def test_assignment_pdf_download_includes_instructions_without_an_attachment(self):
        from io import BytesIO
        from pypdf import PdfReader
        self.assignment.instructions = "Solve x < 10 & y > 2.\nShow all steps.\n" * 80
        self.assignment.save(update_fields=["instructions"])
        self.authenticate()
        response = self.client.get(reverse("college-admin-assignment-download", args=[self.assignment.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertIn("attachment;", response["Content-Disposition"])
        pdf = PdfReader(BytesIO(b"".join(response.streaming_content)))
        self.assertGreater(len(pdf.pages), 1)
        text = "\n".join(page.extract_text() for page in pdf.pages)
        self.assertIn("Algebra", text)
        self.assertIn("Tina Teacher", text)
        self.assertIn("Solve x < 10 & y > 2.", text)
        self.assertIn("Show all steps.", text)
        self.assertIn("Page 2", text)

    def test_college_admin_can_download_original_teacher_attachment(self):
        with TemporaryDirectory() as directory, override_settings(MEDIA_ROOT=directory):
            self.assignment.attachment = SimpleUploadedFile("worksheet.pdf", b"teacher worksheet", content_type="application/pdf")
            self.assignment.save(update_fields=["attachment"])
            self.authenticate()
            detail = self.client.get(reverse("college-admin-assignment-detail", args=[self.assignment.pk]))
            self.assertTrue(detail.data["assignment"]["has_attachment"])
            self.assertEqual(detail.data["assignment"]["attachment_filename"], "worksheet.pdf")
            response = self.client.get(reverse("college-admin-assignment-attachment", args=[self.assignment.pk]))
            self.assertEqual(response.status_code, 200)
            self.assertIn('attachment; filename="worksheet.pdf"', response["Content-Disposition"])
            self.assertEqual(response["Cache-Control"], "private, no-store")
            self.assertEqual(b"".join(response.streaming_content), b"teacher worksheet")
            response.close()

    def test_assignment_attachment_download_without_file_returns_404(self):
        self.authenticate()
        response = self.client.get(reverse("college-admin-assignment-attachment", args=[self.assignment.pk]))
        self.assertEqual(response.status_code, 404)

    def test_missing_assignment_attachment_on_storage_returns_404(self):
        from unittest.mock import patch
        self.assignment.attachment = "missing/worksheet.pdf"
        self.assignment.save(update_fields=["attachment"])
        self.authenticate()
        storage = Assignment._meta.get_field("attachment").storage
        with patch.object(storage, "open", side_effect=FileNotFoundError):
            response = self.client.get(reverse("college-admin-assignment-attachment", args=[self.assignment.pk]))
        self.assertEqual(response.status_code, 404)

    def test_assignment_downloads_cannot_access_other_college(self):
        self.authenticate()
        for name in ("college-admin-assignment-download", "college-admin-assignment-attachment"):
            with self.subTest(endpoint=name):
                response = self.client.get(reverse(name, args=[self.other_assignment.pk]))
                self.assertEqual(response.status_code, 404)

    def test_assignment_downloads_require_college_admin_role(self):
        for user in (self.teacher_user, self.student_user, self.parent_user):
            self.authenticate(user)
            for name in ("college-admin-assignment-download", "college-admin-assignment-attachment"):
                with self.subTest(user=user.role, endpoint=name):
                    self.assertEqual(self.client.get(reverse(name, args=[self.assignment.pk])).status_code, 403)
        self.client.force_authenticate(user=None)
        for name in ("college-admin-assignment-download", "college-admin-assignment-attachment"):
            self.assertEqual(self.client.get(reverse(name, args=[self.assignment.pk])).status_code, 401)


class TeacherAssignmentGradingValidationTests(APITestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Org One", code="ORG1")
        self.other_org = Organization.objects.create(
            name="Org Two",
            code="ORG2",
        )

        self.teacher_user = User.objects.create_user(
            username="teacher-grade",
            password="pass",
            role="teacher",
            organization=self.org,
        )
        self.other_teacher_user = User.objects.create_user(
            username="teacher-other-section",
            password="pass",
            role="teacher",
            organization=self.org,
        )
        self.cross_org_teacher_user = User.objects.create_user(
            username="teacher-cross-org",
            password="pass",
            role="teacher",
            organization=self.other_org,
        )
        self.student_user = User.objects.create_user(
            username="student-grade",
            password="pass",
            role="student",
            organization=self.org,
        )

        self.teacher = TeacherProfile.objects.create(
            user=self.teacher_user,
            employee_id="GT-1",
        )
        self.other_teacher = TeacherProfile.objects.create(
            user=self.other_teacher_user,
            employee_id="GT-2",
        )
        self.cross_org_teacher = TeacherProfile.objects.create(
            user=self.cross_org_teacher_user,
            employee_id="GT-3",
        )
        self.student = StudentProfile.objects.create(
            user=self.student_user,
            admission_number="GS-1",
        )

        self.session = AcademicSession.objects.create(
            organization=self.org,
            name="2026",
            start_date=date(2026, 1, 1),
            end_date=date(2026, 12, 31),
        )
        self.classroom = ClassRoom.objects.create(
            organization=self.org,
            name="Class 8",
            academic_session=self.session,
        )
        self.section = Section.objects.create(
            organization=self.org,
            name="A",
            classroom=self.classroom,
        )
        self.subject = Subject.objects.create(
            organization=self.org,
            name="English",
            classroom=self.classroom,
        )
        self.teacher_assignment = TeacherAssignment.objects.create(
            teacher=self.teacher,
            subject=self.subject,
            section=self.section,
        )
        StudentEnrollment.objects.create(
            student=self.student,
            section=self.section,
            roll_number="11",
        )
        self.assignment = Assignment.objects.create(
            organization=self.org,
            teacher_assignment=self.teacher_assignment,
            title="Essay",
            due_date=date(2026, 9, 30),
        )
        self.submission = AssignmentSubmission.objects.create(
            assignment=self.assignment,
            student=self.student,
            submission_text="Essay text",
        )

        self.url = reverse(
            "teacher-grade-submission",
            kwargs={"submission_id": self.submission.id},
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.teacher_user)

    def test_valid_marks_success(self):
        self.authenticate()

        response = self.client.patch(
            self.url,
            {"marks_obtained": "95.50"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.submission.refresh_from_db()
        self.assertEqual(str(self.submission.marks_obtained), "95.50")
        self.assertEqual(self.submission.status, "graded")

    def test_negative_marks_return_400(self):
        self.authenticate()

        response = self.client.patch(
            self.url,
            {"marks_obtained": "-1"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("marks_obtained", response.data)

    def test_alphabetic_grade_success(self):
        self.authenticate()

        response = self.client.patch(
            self.url,
            {"marks_obtained": "A+"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.submission.refresh_from_db()
        self.assertEqual(self.submission.marks_obtained, "A+")
        self.assertEqual(self.submission.status, "graded")

    def test_alphanumeric_grade_success(self):
        self.authenticate()

        response = self.client.patch(
            self.url,
            {"marks_obtained": "B1"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.submission.refresh_from_db()
        self.assertEqual(self.submission.marks_obtained, "B1")

    def test_extremely_large_marks_return_400_not_500(self):
        self.authenticate()

        response = self.client.patch(
            self.url,
            {"marks_obtained": "999999999999999999999999"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("marks_obtained", response.data)

    def test_valid_feedback_and_marks_still_save(self):
        self.authenticate()

        response = self.client.patch(
            self.url,
            {
                "marks_obtained": "88",
                "feedback": "Well done",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.submission.refresh_from_db()
        self.assertEqual(self.submission.marks_obtained, "88")
        self.assertEqual(self.submission.feedback, "Well done")
        self.assertIsNotNone(self.submission.graded_at)

    def test_text_grade_pass_success(self):
        self.authenticate()

        response = self.client.patch(
            self.url,
            {
                "marks_obtained": "Pass",
                "feedback": "Completed successfully",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.submission.refresh_from_db()
        self.assertEqual(self.submission.marks_obtained, "Pass")
        self.assertEqual(
            self.submission.feedback,
            "Completed successfully",
        )

    def test_unauthorized_teacher_cannot_grade(self):
        self.authenticate(self.other_teacher_user)

        response = self.client.patch(
            self.url,
            {"marks_obtained": "80"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_cross_organization_teacher_cannot_grade(self):
        self.authenticate(self.cross_org_teacher_user)

        response = self.client.patch(
            self.url,
            {"marks_obtained": "80"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class SubjectSpecificAssignmentAccessTests(APITestCase):
    def setUp(self):
        media_directory = TemporaryDirectory(prefix="mysls-assignment-tests-")
        self.addCleanup(media_directory.cleanup)
        media_settings = override_settings(MEDIA_ROOT=media_directory.name)
        media_settings.enable()
        self.addCleanup(media_settings.disable)

        self.org = Organization.objects.create(
            name="Subject Assignment College",
            code="SAC-A",
        )
        self.session = AcademicSession.objects.create(
            organization=self.org,
            name="2026-27",
            start_date=date(2026, 6, 1),
            end_date=date(2027, 5, 31),
            is_active=True,
        )
        self.classroom = ClassRoom.objects.create(
            organization=self.org,
            academic_session=self.session,
            name="Class 10",
        )
        self.section = Section.objects.create(
            organization=self.org,
            classroom=self.classroom,
            name="A",
        )
        self.subject = Subject.objects.create(
            organization=self.org,
            classroom=self.classroom,
            name="Maths",
            code="MATH",
        )

        self.teacher_user = User.objects.create_user(
            username="subject-teacher",
            email="subject-teacher@example.com",
            password="pass12345",
            role="teacher",
            organization=self.org,
        )
        self.teacher = TeacherProfile.objects.create(
            user=self.teacher_user,
            employee_id="SUB-T-1",
        )
        self.teacher_assignment = TeacherAssignment.objects.create(
            teacher=self.teacher,
            subject=self.subject,
            section=self.section,
            is_active=True,
        )

        self.included_user = User.objects.create_user(
            username="included-student",
            email="included@example.com",
            password="pass12345",
            role="student",
            organization=self.org,
        )
        self.included_student = StudentProfile.objects.create(
            user=self.included_user,
            admission_number="SUB-S-1",
        )
        StudentEnrollment.objects.create(
            student=self.included_student,
            section=self.section,
            roll_number="SUB-001",
            is_active=True,
        )

        self.excluded_user = User.objects.create_user(
            username="excluded-student",
            email="excluded@example.com",
            password="pass12345",
            role="student",
            organization=self.org,
        )
        self.excluded_student = StudentProfile.objects.create(
            user=self.excluded_user,
            admission_number="SUB-S-2",
        )
        StudentEnrollment.objects.create(
            student=self.excluded_student,
            section=self.section,
            roll_number="SUB-002",
            is_active=True,
        )

        SubjectStudentAccess.objects.create(
            subject=self.subject,
            student=self.excluded_student,
            is_enrolled=False,
        )

        self.assignment = Assignment.objects.create(
            organization=self.org,
            teacher_assignment=self.teacher_assignment,
            title="Algebra",
            due_date=date(2026, 10, 10),
            is_published=True,
        )

    def test_excluded_student_does_not_see_subject_assignment(self):
        self.client.force_authenticate(user=self.excluded_user)

        response = self.client.get(reverse("student-assignments"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 0)

    def test_included_student_sees_subject_assignment(self):
        self.client.force_authenticate(user=self.included_user)

        response = self.client.get(reverse("student-assignments"))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["assignments"][0]["id"],
            self.assignment.id,
        )


    def test_student_assignment_list_exposes_attachment_filename(self):
        self.assignment.attachment = SimpleUploadedFile(
            "worksheet.pdf",
            b"assignment file",
            content_type="application/pdf",
        )
        self.assignment.save(update_fields=["attachment"])

        self.client.force_authenticate(user=self.included_user)

        response = self.client.get(reverse("student-assignments"))

        self.assertEqual(response.status_code, 200)
        assignment_data = response.data["assignments"][0]
        self.assertTrue(assignment_data["has_attachment"])
        self.assertEqual(
            assignment_data["attachment_filename"],
            "worksheet.pdf",
        )

    def test_student_can_download_teacher_assignment_attachment(self):
        self.assignment.attachment = SimpleUploadedFile(
            "worksheet.pdf",
            b"assignment file",
            content_type="application/pdf",
        )
        self.assignment.save(update_fields=["attachment"])

        self.client.force_authenticate(user=self.included_user)

        response = self.client.get(
            reverse(
                "student-assignment-attachment",
                args=[self.assignment.id],
            )
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn(
            'attachment; filename="worksheet.pdf"',
            response["Content-Disposition"],
        )
        self.assertEqual(
            b"".join(response.streaming_content),
            b"assignment file",
        )

    def test_excluded_student_cannot_download_subject_attachment(self):
        self.assignment.attachment = SimpleUploadedFile(
            "worksheet.pdf",
            b"assignment file",
            content_type="application/pdf",
        )
        self.assignment.save(update_fields=["attachment"])

        self.client.force_authenticate(user=self.excluded_user)

        response = self.client.get(
            reverse(
                "student-assignment-attachment",
                args=[self.assignment.id],
            )
        )

        self.assertEqual(response.status_code, 403)

    def test_excluded_student_cannot_submit_subject_assignment(self):
        self.client.force_authenticate(user=self.excluded_user)

        response = self.client.post(
            reverse(
                "student-assignment-submit",
                args=[self.assignment.id],
            ),
            {
                "submission_text": "Should not be accepted",
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 403)
        self.assertFalse(
            AssignmentSubmission.objects.filter(
                assignment=self.assignment,
                student=self.excluded_student,
            ).exists()
        )

    def test_teacher_submission_roster_excludes_non_subject_student(self):
        self.client.force_authenticate(user=self.teacher_user)

        response = self.client.get(
            reverse(
                "teacher-assignment-submissions",
                args=[self.assignment.id],
            )
        )

        self.assertEqual(response.status_code, 200)
        student_ids = {
            item["student_profile_id"]
            for item in response.data["students"]
        }
        self.assertEqual(
            student_ids,
            {self.included_student.id},
        )


class TeacherAttachmentValidationTests(SimpleTestCase):
    def test_attachment_types_and_size(self):
        from .views import TEACHER_ATTACHMENT_MAX_BYTES, _teacher_attachment_error

        self.assertIsNone(_teacher_attachment_error(None))
        self.assertIsNone(_teacher_attachment_error(SimpleNamespace(name="worksheet.PDF", size=TEACHER_ATTACHMENT_MAX_BYTES)))
        self.assertIsNotNone(_teacher_attachment_error(SimpleNamespace(name="worksheet.pdf", size=TEACHER_ATTACHMENT_MAX_BYTES + 1)))
        self.assertIsNotNone(_teacher_attachment_error(SimpleNamespace(name="script.exe", size=1)))
