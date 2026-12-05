from django.test import TestCase
from rest_framework.test import APIClient

from accounts.admissions import admission_prefix, create_student_profile_with_admission
from accounts.models import StudentProfile, User
from institutions.models import Organization


class AutomaticAdmissionTests(TestCase):
    def setUp(self):
        self.college = Organization.objects.create(name="Verma's College", code="VERMA")
        self.admin = User.objects.create_user(username="verma-admin", role="college_admin", organization=self.college)
        self.client = APIClient()
        self.client.force_authenticate(self.admin)
        self.url = "/api/accounts/college-admin/students/"

    def payload(self, **changes):
        payload = {"first_name": "Aarav", "last_name": "Sharma", "email": "aarav@example.com", "password": "StudentPass123!", "username_auto": True}
        payload.update(changes)
        return payload

    def test_number_is_assigned_from_college_letters(self):
        response = self.client.post(self.url, self.payload(), format="json")
        self.assertEqual(response.status_code, 201, response.data)
        number = response.data["student"]["profile"]["admission_number"]
        self.assertRegex(number, r"^VERM\d{6,}$")
        self.assertIn("successfully", response.data["message"])

    def test_auto_flag_does_not_trust_client_supplied_number(self):
        response = self.client.post(self.url, self.payload(admission_number_auto=True, admission_number="FORGED999"), format="json")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertTrue(response.data["student"]["profile"]["admission_number"].startswith("VERM"))

    def test_legacy_manual_number_remains_supported(self):
        response = self.client.post(self.url, self.payload(admission_number="ADM-2026/101"), format="json")
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data["student"]["profile"]["admission_number"], "ADM-2026/101")

    def test_same_prefix_colleges_have_distinct_numbers(self):
        first = self.client.post(self.url, self.payload(), format="json")
        other = Organization.objects.create(name="Verma Institute", code="VERMA2")
        other_admin = User.objects.create_user(username="other-admin", role="college_admin", organization=other)
        self.client.force_authenticate(other_admin)
        second = self.client.post(self.url, self.payload(email="aarav2@example.com"), format="json")
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(second.status_code, 201, second.data)
        self.assertNotEqual(first.data["student"]["profile"]["admission_number"], second.data["student"]["profile"]["admission_number"])

    def test_occupied_legacy_number_is_skipped(self):
        student = User.objects.create_user(username="new-student", role="student", organization=self.college)
        previous = User.objects.create_user(username="previous-student", role="student", organization=self.college)
        occupied = f"VERM{student.pk:06d}"
        StudentProfile.objects.create(user=previous, admission_number=occupied)
        profile = create_student_profile_with_admission(student)
        self.assertNotEqual(profile.admission_number, occupied)
        self.assertEqual(previous.student_profile.admission_number, occupied)

    def test_short_and_accented_college_names(self):
        self.college.name = "KPU"
        self.assertEqual(admission_prefix(self.college), "KPUX")
        self.college.name = "École College"
        self.assertEqual(admission_prefix(self.college), "ECOL")

    def test_student_error_identifies_field_and_creates_nothing(self):
        response = self.client.post(self.url, self.payload(email="invalid"), format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("email", response.data["errors"])
        self.assertFalse(StudentProfile.objects.exists())

    def test_parent_error_identifies_parent_and_field(self):
        payload = self.payload(parents=[{"mode": "new", "first_name": "Rahul", "email": "rahul@example.com", "password": "ParentPass123!", "phone": "123"}])
        response = self.client.post(self.url, payload, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("parents.0.phone", response.data["errors"])
        self.assertFalse(User.objects.filter(email="aarav@example.com").exists())

    def test_date_error_identifies_date_fields(self):
        response = self.client.post(self.url, self.payload(date_of_birth="invalid"), format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("date_of_birth", response.data["errors"])

    def test_other_role_cannot_create_student(self):
        teacher = User.objects.create_user(username="a-teacher", role="teacher", organization=self.college)
        self.client.force_authenticate(teacher)
        self.assertEqual(self.client.post(self.url, self.payload(), format="json").status_code, 403)
