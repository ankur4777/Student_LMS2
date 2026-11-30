from io import StringIO

from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User, StudentProfile, ParentProfile
from accounts.qa_validators import (
    valid_identity_name, valid_identity_username, valid_identity_email,
    valid_identity_phone, valid_guardian_occupation,
)
from institutions.models import Organization


class StudentIdentityTests(TestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Identity College", code="IDENTITY")
        self.other = Organization.objects.create(name="Other College", code="IDENTITY-OTHER")
        self.admin = User.objects.create_user(username="identity-admin", role="college_admin", organization=self.org)
        self.student = User.objects.create_user(username="identity-student", first_name="Aarav", last_name="Singh",
                                               email="student@example.com", role="student", organization=self.org)
        self.profile = StudentProfile.objects.create(user=self.student, admission_number="9999", phone="9876543210")
        self.parent = User.objects.create_user(username="identity-parent", first_name="Amrita", last_name="Singh",
                                              email="guardian@example.com", role="parent", organization=self.org)
        ParentProfile.objects.create(user=self.parent, occupation="marketing")
        self.client = APIClient()
        self.client.force_authenticate(self.admin)

    def test_placeholder_and_contact_validation(self):
        for value in ("test", "dummy", "unknown", "asdf", "placeholder"):
            self.assertFalse(valid_identity_name(value, required=True))
            self.assertFalse(valid_identity_username(value))
            self.assertFalse(valid_guardian_occupation(value))
        self.assertTrue(valid_identity_name("kooko", required=True))
        self.assertTrue(valid_identity_email("student@example.com"))
        self.assertFalse(valid_identity_email("student@invalid"))
        self.assertFalse(valid_identity_phone("9999"))
        self.assertFalse(valid_identity_phone("9999999999"))
        self.assertTrue(valid_guardian_occupation("marketing"))
        self.assertTrue(valid_guardian_occupation(""))

    def test_student_edit_rejects_invalid_identity(self):
        url = f"/api/accounts/college-admin/students/{self.student.pk}/"
        for payload in ({"first_name":"dummy"}, {"email":"bad"}, {"username":"placeholder"}, {"phone":"9999"}, {"admission_number":"test"}):
            with self.subTest(payload=payload):
                response = self.client.patch(url, payload, format="json")
                self.assertEqual(response.status_code, 400, response.data)
        self.student.refresh_from_db()
        self.profile.refresh_from_db()
        self.assertEqual(self.student.first_name, "Aarav")
        self.assertEqual(self.profile.admission_number, "9999")

    def test_parent_occupation_validation(self):
        url = f"/api/accounts/college-admin/parents/{self.parent.pk}/"
        self.assertEqual(self.client.patch(url, {"occupation":"dummy"}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(url, {"occupation":"Marketing"}, format="json").status_code, 200)

    def test_audit_is_read_only_and_tenant_scoped(self):
        self.profile.phone = "9999"
        self.profile.save(update_fields=["phone"])
        foreign = User.objects.create_user(username="foreign-identity", first_name="dummy", role="student", organization=self.other)
        StudentProfile.objects.create(user=foreign, admission_number="OTHER-9999", phone="9999")
        output = StringIO()
        call_command("audit_student_identity", organization_id=self.org.pk, stdout=output)
        self.assertIn(f"student user ID {self.student.pk}: Phone", output.getvalue())
        self.assertNotIn(f"student user ID {foreign.pk}:", output.getvalue())
        self.profile.refresh_from_db()
        self.assertEqual(self.profile.phone, "9999")
        self.student.refresh_from_db()
        self.assertTrue(self.student.is_active)
