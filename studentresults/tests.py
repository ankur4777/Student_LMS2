from datetime import date

from django.contrib.auth import get_user_model
from django.urls import reverse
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
from institutions.models import Organization
from studentresults.models import Exam, StudentResult


User = get_user_model()


class CollegeAdminResultsAPITests(APITestCase):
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
        self.published_exam = Exam.objects.create(
            organization=self.org,
            section=self.section,
            name="Midterm",
            exam_date=date(2026, 9, 20),
            is_published=True,
        )
        self.unpublished_exam = Exam.objects.create(
            organization=self.org,
            section=self.section,
            name="Internal",
            exam_date=date(2026, 9, 25),
            is_published=False,
        )
        self.result = StudentResult.objects.create(
            exam=self.published_exam,
            student=self.student,
            subject=self.subject,
            teacher=self.teacher,
            marks_obtained=80,
            maximum_marks=100,
            remarks="Good",
        )
        self.unpublished_result = StudentResult.objects.create(
            exam=self.unpublished_exam,
            student=self.student,
            subject=self.subject,
            teacher=self.teacher,
            marks_obtained=70,
            maximum_marks=100,
            remarks="Draft",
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
        TeacherAssignment.objects.create(
            teacher=self.other_teacher,
            subject=self.other_subject,
            section=self.other_section,
        )
        StudentEnrollment.objects.create(
            student=self.other_student,
            section=self.other_section,
            roll_number="9",
        )
        self.other_exam = Exam.objects.create(
            organization=self.other_org,
            section=self.other_section,
            name="Foreign",
            exam_date=date(2026, 9, 22),
            is_published=True,
        )
        StudentResult.objects.create(
            exam=self.other_exam,
            student=self.other_student,
            subject=self.other_subject,
            teacher=self.other_teacher,
            marks_obtained=88,
            maximum_marks=100,
        )

    def authenticate(self, user=None):
        self.client.force_authenticate(user=user or self.admin)

    def test_paper_exam_keeps_subject_and_teacher_before_marks(self):
        self.authenticate(self.teacher_user)
        response = self.client.post(
            reverse("teacher-exam-create"),
            {
                "teacher_assignment_id": self.teacher_assignment.id,
                "name": "Science and Numbers",
                "exam_date": "2026-10-08",
            },
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        exam_id = response.data["exam"]["id"]
        exam = Exam.objects.get(pk=exam_id)
        self.assertEqual(exam.teacher_assignment_id, self.teacher_assignment.id)

        self.authenticate(self.admin)
        detail = self.client.get(
            reverse("college-admin-result-detail", kwargs={"exam_id": exam_id})
        )
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        summary = detail.data.get("exam", detail.data)
        self.assertIn(self.subject.name, str(summary))

        self.authenticate(self.teacher_user)
        duplicate = self.client.post(
            reverse("teacher-exam-create"),
            {
                "teacher_assignment_id": self.teacher_assignment.id,
                "name": "Another Mathematics Test",
                "exam_date": "2026-10-08",
            },
            format="json",
        )
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("already scheduled", duplicate.data["detail"])

    def test_incomplete_exam_review_and_explicit_repair(self):
        from io import StringIO
        from django.core.management import call_command, CommandError
        exam = Exam.objects.create(
            organization=self.org, section=self.section, name="Incomplete",
            exam_date=date(2026, 10, 19),
        )
        self.authenticate(self.admin)
        url = reverse("college-admin-result-detail", kwargs={"exam_id": exam.pk})
        self.assertEqual(self.client.get(url).data["exam"]["metadata_state"], "review_required")
        self.assertEqual(self.client.patch(url, {"is_published": True}, format="json").status_code, 409)
        output = StringIO()
        call_command("review_incomplete_records", organization_id=self.org.pk, stdout=output)
        self.assertIn(f"Exam ID: {exam.pk}", output.getvalue())
        exam.refresh_from_db()
        self.assertIsNone(exam.teacher_assignment_id)
        with self.assertRaises(CommandError):
            call_command("review_incomplete_records", organization_id=self.org.pk, apply=True)
        call_command("review_incomplete_records", organization_id=self.org.pk,
                     exam_id=exam.pk, assignment_id=self.teacher_assignment.pk,
                     apply=True, stdout=StringIO())
        response = self.client.get(url)
        self.assertEqual(response.data["exam"]["metadata_state"], "complete")
        self.assertIn(self.subject.name, response.data["exam"]["subject_names"])

    def test_online_draft_has_subject_and_teacher_before_results(self):
        exam = Exam.objects.create(
            organization=self.org, section=self.section, name="Online Draft",
            exam_date=date(2026, 10, 20), online_teacher_assignment=self.teacher_assignment,
        )
        self.authenticate(self.admin)
        response = self.client.get(reverse("college-admin-results"), {"subject": self.subject.pk, "teacher": self.teacher.pk})
        row = next(item for item in response.data["exams"] if item["id"] == exam.pk)
        self.assertEqual(row["metadata_state"], "complete")
        self.assertIn(self.subject.name, row["subject_names"])
        self.assertTrue(row["teacher_names"])

    def test_teacher_manages_only_unused_owned_paper_exam(self):
        self.authenticate(self.teacher_user)
        response = self.client.post(reverse("teacher-exam-create"), {
            "teacher_assignment_id": self.teacher_assignment.id,
            "name": "Practice Paper", "exam_date": "2026-11-09",
            "maximum_marks": "50.00",
        }, format="json")
        self.assertEqual(response.status_code, 201, response.data)
        exam_id = response.data["exam"]["id"]
        url = reverse("teacher-paper-exam-manage", kwargs={"exam_id": exam_id})
        self.assertEqual(str(Exam.objects.get(pk=exam_id).paper_maximum_marks), "50.00")
        self.assertEqual(self.client.patch(url, {"maximum_marks": "60.00"}, format="json").status_code, 200)
        self.authenticate(self.other_teacher_user)
        self.assertEqual(self.client.delete(url).status_code, 404)
        self.authenticate(self.teacher_user)
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertFalse(Exam.objects.filter(pk=exam_id).exists())

    def test_teacher_cannot_delete_paper_exam_with_marks(self):
        self.unpublished_exam.teacher_assignment = self.teacher_assignment
        self.unpublished_exam.save(update_fields=["teacher_assignment"])
        self.authenticate(self.teacher_user)
        url = reverse("teacher-paper-exam-manage", kwargs={"exam_id": self.unpublished_exam.id})
        self.assertEqual(self.client.delete(url).status_code, 409)
        self.assertTrue(StudentResult.objects.filter(pk=self.unpublished_result.pk).exists())

    def test_college_admin_can_list_own_organization_exams(self):
        self.authenticate()

        response = self.client.get(reverse("college-admin-results"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        ids = [item["id"] for item in response.data["exams"]]
        self.assertIn(self.published_exam.id, ids)
        self.assertIn(self.unpublished_exam.id, ids)

    def test_foreign_organization_exams_are_excluded(self):
        self.authenticate()

        response = self.client.get(reverse("college-admin-results"))

        ids = [item["id"] for item in response.data["exams"]]
        self.assertNotIn(self.other_exam.id, ids)

    def test_college_admin_can_open_own_exam_detail(self):
        self.authenticate()

        response = self.client.get(
            reverse(
                "college-admin-result-detail",
                kwargs={"exam_id": self.published_exam.id},
            )
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["exam"]["name"], "Midterm")

    def test_cross_college_exam_detail_returns_404(self):
        self.authenticate()

        response = self.client.get(
            reverse(
                "college-admin-result-detail",
                kwargs={"exam_id": self.other_exam.id},
            )
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_foreign_student_results_cannot_leak(self):
        self.authenticate()

        response = self.client.get(
            reverse(
                "college-admin-result-detail",
                kwargs={"exam_id": self.published_exam.id},
            )
        )

        usernames = [item["username"] for item in response.data["students"]]
        self.assertEqual(usernames, ["student"])
        self.assertNotIn("otherstudent", usernames)

    def test_setup_contains_only_same_organization_data(self):
        self.authenticate()

        response = self.client.get(reverse("college-admin-results-setup"))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        teacher_ids = [item["id"] for item in response.data["teachers"]]
        subject_ids = [item["id"] for item in response.data["subjects"]]
        section_ids = [item["id"] for item in response.data["sections"]]
        class_ids = [item["id"] for item in response.data["classes"]]
        self.assertIn(self.teacher.id, teacher_ids)
        self.assertNotIn(self.other_teacher.id, teacher_ids)
        self.assertNotIn(self.other_subject.id, subject_ids)
        self.assertNotIn(self.other_section.id, section_ids)
        self.assertNotIn(self.other_classroom.id, class_ids)

    def test_foreign_teacher_filter_cannot_expose_foreign_results(self):
        self.authenticate()

        response = self.client.get(
            reverse("college-admin-results"),
            {"teacher": self.other_teacher.id},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 0)

    def test_foreign_subject_filter_cannot_expose_foreign_results(self):
        self.authenticate()

        response = self.client.get(
            reverse("college-admin-results"),
            {"subject": self.other_subject.id},
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 0)

    def test_foreign_section_and_class_filters_cannot_expose_results(self):
        self.authenticate()

        section_response = self.client.get(
            reverse("college-admin-results"),
            {"section": self.other_section.id},
        )
        class_response = self.client.get(
            reverse("college-admin-results"),
            {"class": self.other_classroom.id},
        )

        self.assertEqual(section_response.data["count"], 0)
        self.assertEqual(class_response.data["count"], 0)

    def test_teacher_cannot_access_college_admin_endpoints(self):
        self.authenticate(self.teacher_user)

        response = self.client.get(reverse("college-admin-results"))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_student_cannot_access_college_admin_endpoints(self):
        self.authenticate(self.student_user)

        response = self.client.get(reverse("college-admin-results"))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_parent_cannot_access_college_admin_endpoints(self):
        self.authenticate(self.parent_user)

        response = self.client.get(reverse("college-admin-results"))

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_unauthenticated_requests_are_rejected(self):
        response = self.client.get(reverse("college-admin-results"))

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_college_admin_rejects_unrecognized_detail_changes(self):
        self.authenticate()

        list_response = self.client.post(
            reverse("college-admin-results"),
            {"name": "Nope"},
        )
        detail_response = self.client.patch(
            reverse(
                "college-admin-result-detail",
                kwargs={"exam_id": self.published_exam.id},
            ),
            {"name": "Changed"},
        )

        self.assertEqual(
            list_response.status_code,
            status.HTTP_405_METHOD_NOT_ALLOWED,
        )
        self.assertEqual(
            detail_response.status_code,
            status.HTTP_400_BAD_REQUEST,
        )
        self.published_exam.refresh_from_db()
        self.assertEqual(self.published_exam.name, "Midterm")

    def test_college_admin_can_monitor_unpublished_own_org_results(self):
        self.authenticate()

        response = self.client.get(
            reverse(
                "college-admin-result-detail",
                kwargs={"exam_id": self.unpublished_exam.id},
            )
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["exam"]["is_published"])
        self.assertEqual(response.data["summary"]["results_entered"], 1)

    def test_student_unpublished_result_protection_remains(self):
        self.authenticate(self.student_user)

        response = self.client.get(reverse("student-results"))

        exam_ids = [item["id"] for item in response.data["exams"]]
        self.assertIn(self.published_exam.id, exam_ids)
        self.assertNotIn(self.unpublished_exam.id, exam_ids)

    def test_manual_exam_publication_rejects_partial_marks(self):
        second_user = User.objects.create_user(
            username="pending_student",
            password="pass",
            role="student",
            organization=self.org,
        )
        second_profile = StudentProfile.objects.create(
            user=second_user, admission_number="S-3",
        )
        StudentEnrollment.objects.create(
            student=second_profile,
            section=self.section,
            roll_number="8",
        )
        self.authenticate(self.teacher_user)
        url = reverse(
            "teacher-publish-exam",
            kwargs={"exam_id": self.unpublished_exam.id},
        )
        response = self.client.patch(
            url, {"is_published": True}, format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["pending_students"], 1)
        self.unpublished_exam.refresh_from_db()
        self.assertFalse(self.unpublished_exam.is_published)

        StudentResult.objects.create(
            exam=self.unpublished_exam,
            student=second_profile,
            subject=self.subject,
            teacher=self.teacher,
            marks_obtained=75,
            maximum_marks=100,
        )
        response = self.client.patch(
            url, {"is_published": True}, format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.unpublished_exam.refresh_from_db()
        self.assertTrue(self.unpublished_exam.is_published)

    def test_manual_exam_publication_requires_active_enrollments(self):
        StudentEnrollment.objects.filter(section=self.section).update(is_active=False)
        self.authenticate(self.teacher_user)
        response = self.client.patch(
            reverse(
                "teacher-publish-exam",
                kwargs={"exam_id": self.unpublished_exam.id},
            ),
            {"is_published": True}, format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.unpublished_exam.refresh_from_db()
        self.assertFalse(self.unpublished_exam.is_published)

    def test_parent_unpublished_result_protection_remains(self):
        self.authenticate(self.parent_user)

        response = self.client.get(
            reverse(
                "parent-student-results",
                kwargs={"student_id": self.student.id},
            )
        )

        exam_ids = [item["id"] for item in response.data["exams"]]
        self.assertIn(self.published_exam.id, exam_ids)
        self.assertNotIn(self.unpublished_exam.id, exam_ids)


    def test_admin_repairs_unused_exam_metadata_with_scoped_assignment(self):
        self.authenticate()
        draft = Exam.objects.create(organization=self.org, section=self.section, name="Metadata repair", exam_date=date(2026, 12, 1))
        url = reverse("college-admin-result-detail", kwargs={"exam_id": draft.id})
        foreign = TeacherAssignment.objects.get(subject=self.other_subject)
        rejected = self.client.patch(url, {"teacher_assignment_id": foreign.pk}, format="json")
        self.assertEqual(rejected.status_code, 400)
        draft.refresh_from_db()
        self.assertIsNone(draft.teacher_assignment_id)
        response = self.client.patch(url, {"teacher_assignment_id": self.teacher_assignment.pk}, format="json")
        self.assertEqual(response.status_code, 200)
        draft.refresh_from_db()
        self.assertEqual(draft.teacher_assignment_id, self.teacher_assignment.pk)
        self.assertFalse(draft.is_published)
        self.assertEqual(response.data["exam"]["metadata_state"], "complete")

    def test_metadata_repair_cannot_reassign_historical_results(self):
        self.authenticate()
        url = reverse("college-admin-result-detail", kwargs={"exam_id": self.published_exam.pk})
        response = self.client.patch(url, {"teacher_assignment_id": self.teacher_assignment.pk}, format="json")
        self.assertEqual(response.status_code, 409)
        self.result.refresh_from_db()
        self.assertEqual(self.result.marks_obtained, 80)

    def test_exam_eligibility_matches_selected_subject_students(self):
        self.authenticate()
        second_user = User.objects.create_user(username="second-roster-student", role="student", organization=self.org)
        second = StudentProfile.objects.create(user=second_user, admission_number="QA-SELECTED-2")
        StudentEnrollment.objects.create(student=second, section=self.section, roll_number="8")
        self.subject.student_assignment_mode = "selected"
        self.subject.save(update_fields=["student_assignment_mode"])
        SubjectStudentAccess.objects.create(subject=self.subject, student=self.student, is_enrolled=True)
        self.unpublished_exam.teacher_assignment = self.teacher_assignment
        self.unpublished_exam.save(update_fields=["teacher_assignment"])
        for exam in (self.unpublished_exam, self.published_exam):
            with self.subTest(exam=exam.name):
                url = reverse("college-admin-result-detail", kwargs={"exam_id": exam.pk})
                response = self.client.get(url)
                self.assertEqual(response.data["exam"]["eligible_students"], 1)
                self.assertEqual(response.data["summary"]["eligible_students"], 1)
                self.assertEqual([row["student_profile_id"] for row in response.data["students"]], [self.student.pk])

    def test_admin_publication_uses_subject_roster(self):
        self.authenticate()
        self.unpublished_exam.teacher_assignment = self.teacher_assignment
        self.unpublished_exam.save(update_fields=["teacher_assignment"])
        excluded_user = User.objects.create_user(username="excluded-publish-student", role="student", organization=self.org)
        excluded = StudentProfile.objects.create(user=excluded_user, admission_number="S-3")
        StudentEnrollment.objects.create(student=excluded, section=self.section, roll_number="9")
        SubjectStudentAccess.objects.create(subject=self.subject, student=excluded, is_enrolled=False)
        response = self.client.patch(reverse("college-admin-result-detail", kwargs={"exam_id": self.unpublished_exam.pk}), {"is_published": True}, format="json")
        self.assertEqual(response.status_code, 200)
