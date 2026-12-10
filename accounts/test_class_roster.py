from datetime import date

from django.test import TestCase
from rest_framework.test import APIClient

from accounts.models import User, StudentProfile
from academics.models import AcademicSession, ClassRoom, Section, StudentEnrollment
from institutions.models import Organization


class ClassRosterTests(TestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Roster College", code="ROSTER")
        self.other = Organization.objects.create(name="Other College", code="ROSTER-OTHER")
        self.admin = User.objects.create_user(username="roster-admin", role="college_admin", organization=self.org)
        self.client = APIClient()
        self.client.force_authenticate(self.admin)
        self.url = "/api/accounts/college-admin/enrollments/"
        self.first = self.create_class(self.org, "2026", "Class 10")
        self.second = self.create_class(self.org, "2027", "Class 10")
        self.foreign = self.create_class(self.other, "2026", "Class 10")
        self.active = self.enroll(self.first, "active-student", True)
        self.inactive = self.enroll(self.first, "inactive-student", False)
        self.unrelated = self.enroll(self.second, "other-class-student", True)
        self.enroll(self.foreign, "foreign-student", True)

    def create_class(self, org, session_name, name):
        session = AcademicSession.objects.create(
            organization=org, name=session_name, start_date=date(2026, 1, 1), end_date=date(2027, 12, 31),
        )
        return ClassRoom.objects.create(organization=org, name=name, academic_session=session)

    def enroll(self, classroom, username, active):
        section, _ = Section.objects.get_or_create(organization=classroom.organization, classroom=classroom, name="A")
        user = User.objects.create_user(username=username, role="student", organization=classroom.organization)
        profile = StudentProfile.objects.create(user=user, admission_number=username)
        return StudentEnrollment.objects.create(student=profile, section=section, is_active=active)

    def test_roster_filters_exact_class_and_preserves_inactive_status(self):
        response = self.client.get(self.url, {"class_id": self.first.pk})
        self.assertEqual(response.status_code, 200, response.data)
        rows = response.data["enrollments"]
        self.assertEqual({row["enrollment_id"] for row in rows}, {self.active.pk, self.inactive.pk})
        self.assertEqual({row["is_active"] for row in rows}, {True, False})
        self.assertEqual({row["admission_number"] for row in rows}, {"active-student", "inactive-student"})

    def test_foreign_and_invalid_class_are_rejected(self):
        self.assertEqual(self.client.get(self.url, {"class_id": self.foreign.pk}).status_code, 404)
        self.assertEqual(self.client.get(self.url, {"class_id": "invalid"}).status_code, 400)

    def test_unfiltered_enrollment_directory_still_works(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual({row["enrollment_id"] for row in response.data["enrollments"]},
                         {self.active.pk, self.inactive.pk, self.unrelated.pk})
