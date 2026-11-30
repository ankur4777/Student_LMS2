from datetime import date
from io import StringIO

from django.core.management import call_command, CommandError
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User, StudentProfile
from academics.models import AcademicSession, ClassRoom, Section, StudentEnrollment
from institutions.models import Organization


class EnrollmentRoleIntegrityTests(TestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Role College", code="ROLE")
        self.admin = User.objects.create_user(
            username="role-admin", email="admin@example.com", role="college_admin", organization=self.org,
        )
        session = AcademicSession.objects.create(
            organization=self.org, name="Session", start_date=date(2026, 1, 1), end_date=date(2027, 12, 31),
        )
        classroom = ClassRoom.objects.create(organization=self.org, name="Class 12", academic_session=session)
        self.section = Section.objects.create(organization=self.org, name="A", classroom=classroom)
        self.student = User.objects.create_user(
            username="role-student", email="ADMIN@example.com", role="student", organization=self.org,
        )
        self.profile = StudentProfile.objects.create(user=self.student, admission_number="ROLE-01")
        self.client = APIClient()
        self.client.force_authenticate(self.admin)
        self.url = "/api/accounts/college-admin/enrollments/"

    def test_conflicting_email_blocks_enrollment(self):
        result = self.client.post(self.url, {"student_id": self.student.pk, "section_id": self.section.pk}, format="json")
        self.assertEqual(result.status_code, 409, result.data)
        self.assertFalse(StudentEnrollment.objects.filter(student=self.profile).exists())

    def test_review_command_preserves_accounts_and_enrollment(self):
        enrollment = StudentEnrollment.objects.create(student=self.profile, section=self.section)
        result = self.client.get(self.url)
        self.assertEqual(result.status_code, 200, result.data)
        self.assertEqual(result.data["role_conflicts"][0]["enrollment_id"], enrollment.pk)
        output = StringIO()
        call_command("review_enrollment_role_conflicts", organization_id=self.org.pk, stdout=output)
        self.assertIn("Active enrollment conflicts: 1", output.getvalue())
        enrollment.refresh_from_db()
        self.assertTrue(enrollment.is_active)
        with self.assertRaises(CommandError):
            call_command("review_enrollment_role_conflicts", organization_id=self.org.pk, apply=True)
        call_command("review_enrollment_role_conflicts", organization_id=self.org.pk, enrollment_id=enrollment.pk, apply=True, stdout=StringIO())
        enrollment.refresh_from_db()
        self.assertFalse(enrollment.is_active)
        self.assertTrue(User.objects.filter(pk=self.student.pk).exists())
        self.assertTrue(User.objects.filter(pk=self.admin.pk).exists())

    def test_same_email_in_different_college_not_flagged(self):
        other = Organization.objects.create(name="Other", code="ROLE-OTHER")
        self.admin.organization = other
        self.admin.save(update_fields=["organization"])
        from accounts.role_integrity import student_enrollment_conflict
        self.assertEqual(student_enrollment_conflict(self.student), "")
