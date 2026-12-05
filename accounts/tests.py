import base64
import shutil
import tempfile
from datetime import date, time

from django.contrib.auth import authenticate
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APIClient

from academics.models import (
    AcademicSession,
    ClassFeatureAccess,
    ClassRoom,
    ParentStudent,
    RollNumberSequence,
    Section,
    StudentEnrollment,
    Subject,
    SubjectStudentAccess,
    TeacherAssignment,
)
from assignments.models import Assignment, AssignmentSubmission
from attendance.models import AttendanceSession, StudentAttendance
from documents.models import Document
from institutions.models import Organization
from liveclasses.models import LiveClass, LiveClassRecording
from notifications.models import Notification
from studentresults.models import Exam, StudentResult

from .models import ParentProfile, StudentProfile, TeacherProfile, User

class CollegeAdminParentManagementTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.org_a = Organization.objects.create(
            name="College A",
            code="college-a",
        )
        self.org_b = Organization.objects.create(
            name="College B",
            code="college-b",
        )
        self.admin_a = User.objects.create_user(
            username="admin-a",
            password="pass",
            role="college_admin",
            organization=self.org_a,
        )
        self.admin_b = User.objects.create_user(
            username="admin-b",
            password="pass",
            role="college_admin",
            organization=self.org_b,
        )
        self.platform_admin = User.objects.create_user(
            username="platform",
            password="pass",
            role="platform_admin",
        )
        self.parent_a_user = User.objects.create_user(
            username="parent-a",
            password="pass",
            role="parent",
            organization=self.org_a,
        )
        self.parent_a = ParentProfile.objects.create(
            user=self.parent_a_user,
            phone="111",
        )
        self.parent_b_user = User.objects.create_user(
            username="parent-b",
            password="pass",
            role="parent",
            organization=self.org_b,
        )
        self.parent_b = ParentProfile.objects.create(
            user=self.parent_b_user,
            phone="222",
        )
        self.student_a_user = User.objects.create_user(
            username="student-a",
            password="pass",
            role="student",
            organization=self.org_a,
        )
        self.student_a = StudentProfile.objects.create(
            user=self.student_a_user,
            admission_number="A001",
        )
        self.student_b_user = User.objects.create_user(
            username="student-b",
            password="pass",
            role="student",
            organization=self.org_b,
        )
        self.student_b = StudentProfile.objects.create(
            user=self.student_b_user,
            admission_number="B001",
        )
        self.teacher_user = User.objects.create_user(
            username="teacher-a",
            password="pass",
            role="teacher",
            organization=self.org_a,
        )
        self.teacher = TeacherProfile.objects.create(
            user=self.teacher_user,
            employee_id="T001",
        )
        self.session = AcademicSession.objects.create(
            organization=self.org_a,
            name="2026-27",
            start_date=date(2026, 6, 1),
            end_date=date(2027, 5, 31),
            is_active=True,
        )
        self.classroom = ClassRoom.objects.create(
            organization=self.org_a,
            academic_session=self.session,
            name="Grade 1",
        )
        self.section = Section.objects.create(
            organization=self.org_a,
            classroom=self.classroom,
            name="A",
        )
        self.enrollment = StudentEnrollment.objects.create(
            student=self.student_a,
            section=self.section,
            roll_number="R001",
            is_active=True,
        )

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    def test_college_admin_can_delete_unused_student_but_keep_parent(self):
        unused_user = User.objects.create_user(
            username="unused-student", password="pass", role="student", organization=self.org_a,
        )
        unused_profile = StudentProfile.objects.create(user=unused_user, admission_number="UNUSED-01")
        ParentStudent.objects.create(parent=self.parent_a, student=unused_profile)
        user_id, profile_id = unused_user.pk, unused_profile.pk
        self.authenticate(self.admin_a)
        response = self.client.delete(f"/api/accounts/college-admin/students/{user_id}/")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertFalse(User.objects.filter(pk=user_id).exists())
        self.assertFalse(StudentProfile.objects.filter(pk=profile_id).exists())
        self.assertTrue(ParentProfile.objects.filter(pk=self.parent_a.pk).exists())

    def test_student_deletion_protects_enrollment_history(self):
        self.authenticate(self.admin_a)
        self.enrollment.is_active = False
        self.enrollment.save(update_fields=["is_active"])
        response = self.client.delete(f"/api/accounts/college-admin/students/{self.student_a_user.pk}/")
        self.assertEqual(response.status_code, 409, response.data)
        self.assertTrue(StudentEnrollment.objects.filter(pk=self.enrollment.pk).exists())
        self.assertTrue(User.objects.filter(pk=self.student_a_user.pk).exists())

    def test_student_deletion_denies_other_colleges_and_roles(self):
        url = f"/api/accounts/college-admin/students/{self.student_b_user.pk}/"
        self.authenticate(self.admin_a)
        self.assertEqual(self.client.delete(url).status_code, 404)
        self.authenticate(self.teacher_user)
        self.assertEqual(self.client.delete(url).status_code, 403)
        self.assertTrue(User.objects.filter(pk=self.student_b_user.pk).exists())

    def test_parent_phone_and_status_search_is_institution_scoped(self):
        self.parent_a.phone = "+1 (416) 555-1234"
        self.parent_a.save(update_fields=["phone"])
        self.parent_b.phone = "14165551234"
        self.parent_b.save(update_fields=["phone"])
        self.authenticate(self.admin_a)
        url = "/api/accounts/college-admin/parents/"
        for query in ("14165551234", "416555", "+1 (416) 555-1234"):
            response = self.client.get(url, {"search": query, "status": "active"})
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual([p["id"] for p in response.data["parents"]], [self.parent_a_user.pk])
        response = self.client.get(url, {"search": "416555", "status": "inactive"})
        self.assertEqual(response.data["parents"], [])
        response = self.client.get(url)
        self.assertEqual([p["id"] for p in response.data["parents"]], [self.parent_a_user.pk])

    def test_college_admin_lists_only_own_organization_parents(self):
        self.authenticate(self.admin_a)

        response = self.client.get(
            "/api/accounts/college-admin/parents/"
        )

        self.assertEqual(response.status_code, 200)
        usernames = [
            parent["username"]
            for parent in response.data["parents"]
        ]
        self.assertIn("parent-a", usernames)
        self.assertNotIn("parent-b", usernames)

    def test_college_admin_cannot_view_or_edit_other_college_parent(self):
        self.authenticate(self.admin_a)
        url = (
            f"/api/accounts/college-admin/parents/"
            f"{self.parent_b_user.id}/"
        )

        get_response = self.client.get(url)
        patch_response = self.client.patch(
            url,
            {"first_name": "Changed"},
            format="json",
        )

        self.assertEqual(get_response.status_code, 404)
        self.assertEqual(patch_response.status_code, 404)
        self.parent_b_user.refresh_from_db()
        self.assertEqual(self.parent_b_user.first_name, "")

    def test_college_admin_can_create_parent(self):
        self.authenticate(self.admin_a)

        response = self.client.post(
            "/api/accounts/college-admin/parents/",
            {
                "username": "created-parent",
                "password": "Pass12345",
                "first_name": "Created",
                "last_name": "Parent",
                "email": "created@example.com",
                "phone": "3333333334",
                "occupation": "Engineer",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(username="created-parent")
        self.assertEqual(user.role, "parent")
        self.assertEqual(user.organization, self.org_a)
        self.assertEqual(user.parent_profile.phone, "3333333334")

    def test_college_admin_can_view_own_parent_detail(self):
        ParentStudent.objects.create(
            parent=self.parent_a,
            student=self.student_a,
            relationship=ParentStudent.Relationship.FATHER,
        )
        self.authenticate(self.admin_a)

        response = self.client.get(
            (
                f"/api/accounts/college-admin/parents/"
                f"{self.parent_a_user.id}/"
            )
        )

        self.assertEqual(response.status_code, 200)
        parent = response.data["parent"]
        self.assertEqual(parent["username"], "parent-a")
        self.assertEqual(len(parent["linked_students"]), 1)
        linked_student = parent["linked_students"][0]
        self.assertEqual(linked_student["roll_number"], "R001")
        self.assertEqual(linked_student["classroom_name"], "Grade 1")
        self.assertEqual(linked_student["section_name"], "A")
        self.assertEqual(
            linked_student["academic_session_name"],
            "2026-27",
        )

    def test_college_admin_can_edit_parent_without_changing_role_or_org(self):
        self.authenticate(self.admin_a)

        response = self.client.patch(
            (
                f"/api/accounts/college-admin/parents/"
                f"{self.parent_a_user.id}/"
            ),
            {
                "first_name": "Edited",
                "email": "edited@example.com",
                "phone": "9999999998",
                "occupation": "Doctor",
                "role": "teacher",
                "organization": self.org_b.id,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.parent_a_user.refresh_from_db()
        self.parent_a.refresh_from_db()
        self.assertEqual(self.parent_a_user.first_name, "Edited")
        self.assertEqual(self.parent_a_user.email, "edited@example.com")
        self.assertEqual(self.parent_a_user.role, "parent")
        self.assertEqual(self.parent_a_user.organization, self.org_a)
        self.assertEqual(self.parent_a.phone, "9999999998")
        self.assertEqual(self.parent_a.occupation, "Doctor")

    def test_college_admin_can_activate_and_deactivate_parent(self):
        self.authenticate(self.admin_a)
        url = (
            f"/api/accounts/college-admin/parents/"
            f"{self.parent_a_user.id}/"
        )

        deactivate_response = self.client.patch(
            url,
            {"is_active": False},
            format="json",
        )
        self.parent_a_user.refresh_from_db()
        self.assertFalse(self.parent_a_user.is_active)
        activate_response = self.client.patch(
            url,
            {"is_active": True, "first_name": "Alice", "email": "alice@example.com", "phone": "9876543210"},
            format="json",
        )
        self.parent_a_user.refresh_from_db()

        self.assertEqual(deactivate_response.status_code, 200)
        self.assertEqual(activate_response.status_code, 200)
        self.assertTrue(self.parent_a_user.is_active)

    def test_college_admin_can_link_same_organization_student(self):
        self.authenticate(self.admin_a)

        response = self.client.post(
            (
                f"/api/accounts/college-admin/parents/"
                f"{self.parent_a_user.id}/student-links/"
            ),
            {
                "student_profile_id": self.student_a.id,
                "relationship": ParentStudent.Relationship.GUARDIAN,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertTrue(
            ParentStudent.objects.filter(
                parent=self.parent_a,
                student=self.student_a,
            ).exists()
        )

    def test_college_admin_cannot_link_cross_college_student(self):
        self.authenticate(self.admin_a)

        response = self.client.post(
            (
                f"/api/accounts/college-admin/parents/"
                f"{self.parent_a_user.id}/student-links/"
            ),
            {
                "student_profile_id": self.student_b.id,
                "relationship": ParentStudent.Relationship.GUARDIAN,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 404)
        self.assertFalse(
            ParentStudent.objects.filter(
                parent=self.parent_a,
                student=self.student_b,
            ).exists()
        )

    def test_duplicate_parent_student_relationship_is_rejected(self):
        ParentStudent.objects.create(
            parent=self.parent_a,
            student=self.student_a,
            relationship=ParentStudent.Relationship.FATHER,
        )
        self.authenticate(self.admin_a)

        response = self.client.post(
            (
                f"/api/accounts/college-admin/parents/"
                f"{self.parent_a_user.id}/student-links/"
            ),
            {
                "student_profile_id": self.student_a.id,
                "relationship": ParentStudent.Relationship.FATHER,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            ParentStudent.objects.filter(
                parent=self.parent_a,
                student=self.student_a,
            ).count(),
            1,
        )

    def test_unlink_removes_only_parent_student_relationship(self):
        link = ParentStudent.objects.create(
            parent=self.parent_a,
            student=self.student_a,
            relationship=ParentStudent.Relationship.MOTHER,
        )
        user_count = User.objects.count()
        parent_count = ParentProfile.objects.count()
        student_count = StudentProfile.objects.count()
        self.authenticate(self.admin_a)

        response = self.client.delete(
            (
                f"/api/accounts/college-admin/parents/"
                f"{self.parent_a_user.id}/student-links/{link.id}/"
            )
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(
            ParentStudent.objects.filter(id=link.id).exists()
        )
        self.assertEqual(User.objects.count(), user_count)
        self.assertEqual(ParentProfile.objects.count(), parent_count)
        self.assertEqual(StudentProfile.objects.count(), student_count)

    def test_other_roles_cannot_use_college_admin_parent_endpoint(self):
        users = [
            self.platform_admin,
            self.teacher_user,
            self.student_a_user,
            self.parent_a_user,
        ]

        for user in users:
            with self.subTest(role=user.role):
                self.authenticate(user)

                response = self.client.get(
                    "/api/accounts/college-admin/parents/"
                )

                self.assertEqual(response.status_code, 403)

    def test_unauthenticated_user_cannot_use_parent_endpoint(self):
        self.client.force_authenticate(user=None)

        response = self.client.get(
            "/api/accounts/college-admin/parents/"
        )

        self.assertEqual(response.status_code, 401)

    def test_parent_create_assigns_role_and_organization_server_side(self):
        self.authenticate(self.admin_a)

        response = self.client.post(
            "/api/accounts/college-admin/parents/",
            {
                "username": "new-parent",
                "password": "Pass12345",
                "first_name": "New",
                "last_name": "Parent",
                "email": "new@example.com",
                "phone": "3333333334",
                "occupation": "Engineer",
                "role": "teacher",
                "organization": self.org_b.id,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(username="new-parent")
        self.assertEqual(user.role, "parent")
        self.assertEqual(user.organization, self.org_a)
        self.assertTrue(
            ParentProfile.objects.filter(user=user).exists()
        )

    def test_link_options_show_only_same_organization_students(self):
        self.authenticate(self.admin_a)

        response = self.client.get(
            (
                f"/api/accounts/college-admin/parents/"
                f"{self.parent_a_user.id}/link-options/"
            )
        )

        self.assertEqual(response.status_code, 200)
        student_profile_ids = [
            student["student_profile_id"]
            for student in response.data["students"]
        ]
        self.assertIn(self.student_a.id, student_profile_ids)
        self.assertNotIn(self.student_b.id, student_profile_ids)

    def test_parent_student_link_setup_contains_only_active_same_org_records(self):
        inactive_parent_user = User.objects.create_user(
            username="inactive-parent",
            password="pass",
            role="parent",
            organization=self.org_a,
            is_active=False,
        )
        inactive_parent = ParentProfile.objects.create(
            user=inactive_parent_user
        )
        inactive_student_user = User.objects.create_user(
            username="inactive-student",
            password="pass",
            role="student",
            organization=self.org_a,
            is_active=False,
        )
        inactive_student = StudentProfile.objects.create(
            user=inactive_student_user,
            admission_number="IA001",
        )
        self.authenticate(self.admin_a)

        response = self.client.get(
            "/api/accounts/college-admin/parent-student-links/setup/"
        )

        self.assertEqual(response.status_code, 200)
        parent_ids = [
            parent["parent_profile_id"]
            for parent in response.data["parents"]
        ]
        student_ids = [
            student["student_profile_id"]
            for student in response.data["students"]
        ]
        self.assertIn(self.parent_a.id, parent_ids)
        self.assertIn(self.student_a.id, student_ids)
        self.assertNotIn(self.parent_b.id, parent_ids)
        self.assertNotIn(self.student_b.id, student_ids)
        self.assertNotIn(inactive_parent.id, parent_ids)
        self.assertNotIn(inactive_student.id, student_ids)

    def test_parent_student_link_management_requires_authentication(self):
        response = self.client.get(
            "/api/accounts/college-admin/parent-student-links/"
        )

        self.assertEqual(response.status_code, 401)

    def test_parent_student_link_management_requires_college_admin_role(self):
        for user in [
            self.platform_admin,
            self.teacher_user,
            self.student_a_user,
            self.parent_a_user,
        ]:
            with self.subTest(role=user.role):
                self.authenticate(user)
                response = self.client.get(
                    "/api/accounts/college-admin/parent-student-links/"
                )
                self.assertEqual(response.status_code, 403)

    def test_parent_student_link_list_is_same_organization_only(self):
        own_link = ParentStudent.objects.create(
            parent=self.parent_a,
            student=self.student_a,
            relationship=ParentStudent.Relationship.FATHER,
        )
        foreign_link = ParentStudent.objects.create(
            parent=self.parent_b,
            student=self.student_b,
            relationship=ParentStudent.Relationship.MOTHER,
        )
        self.authenticate(self.admin_a)

        response = self.client.get(
            "/api/accounts/college-admin/parent-student-links/"
        )

        self.assertEqual(response.status_code, 200)
        link_ids = [
            link["link_id"]
            for link in response.data["links"]
        ]
        self.assertIn(own_link.id, link_ids)
        self.assertNotIn(foreign_link.id, link_ids)

    def test_college_admin_can_create_same_college_parent_student_link(self):
        self.authenticate(self.admin_a)

        response = self.client.post(
            "/api/accounts/college-admin/parent-student-links/",
            {
                "parent_profile_id": self.parent_a.id,
                "student_profile_id": self.student_a.id,
                "relationship": ParentStudent.Relationship.GUARDIAN,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertTrue(
            ParentStudent.objects.filter(
                parent=self.parent_a,
                student=self.student_a,
            ).exists()
        )

    def test_duplicate_parent_student_link_is_rejected(self):
        ParentStudent.objects.create(
            parent=self.parent_a,
            student=self.student_a,
            relationship=ParentStudent.Relationship.FATHER,
        )
        self.authenticate(self.admin_a)

        response = self.client.post(
            "/api/accounts/college-admin/parent-student-links/",
            {
                "parent_profile_id": self.parent_a.id,
                "student_profile_id": self.student_a.id,
                "relationship": ParentStudent.Relationship.FATHER,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            ParentStudent.objects.filter(
                parent=self.parent_a,
                student=self.student_a,
            ).count(),
            1,
        )

    def test_cross_college_parent_is_rejected_for_link_create(self):
        self.authenticate(self.admin_a)

        response = self.client.post(
            "/api/accounts/college-admin/parent-student-links/",
            {
                "parent_profile_id": self.parent_b.id,
                "student_profile_id": self.student_a.id,
                "relationship": ParentStudent.Relationship.GUARDIAN,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 404)
        self.assertFalse(
            ParentStudent.objects.filter(
                parent=self.parent_b,
                student=self.student_a,
            ).exists()
        )

    def test_cross_college_student_is_rejected_for_link_create(self):
        self.authenticate(self.admin_a)

        response = self.client.post(
            "/api/accounts/college-admin/parent-student-links/",
            {
                "parent_profile_id": self.parent_a.id,
                "student_profile_id": self.student_b.id,
                "relationship": ParentStudent.Relationship.GUARDIAN,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 404)
        self.assertFalse(
            ParentStudent.objects.filter(
                parent=self.parent_a,
                student=self.student_b,
            ).exists()
        )

    def test_foreign_relationship_edit_and_unlink_are_blocked(self):
        foreign_link = ParentStudent.objects.create(
            parent=self.parent_b,
            student=self.student_b,
            relationship=ParentStudent.Relationship.MOTHER,
        )
        self.authenticate(self.admin_a)

        patch_response = self.client.patch(
            (
                "/api/accounts/college-admin/parent-student-links/"
                f"{foreign_link.id}/"
            ),
            {
                "relationship": ParentStudent.Relationship.FATHER,
            },
            format="json",
        )
        delete_response = self.client.delete(
            (
                "/api/accounts/college-admin/parent-student-links/"
                f"{foreign_link.id}/"
            )
        )

        self.assertEqual(patch_response.status_code, 404)
        self.assertEqual(delete_response.status_code, 404)
        foreign_link.refresh_from_db()
        self.assertEqual(
            foreign_link.relationship,
            ParentStudent.Relationship.MOTHER,
        )

    def test_relationship_edit_and_unlink_work_for_same_college_link(self):
        link = ParentStudent.objects.create(
            parent=self.parent_a,
            student=self.student_a,
            relationship=ParentStudent.Relationship.GUARDIAN,
        )
        self.authenticate(self.admin_a)

        patch_response = self.client.patch(
            (
                "/api/accounts/college-admin/parent-student-links/"
                f"{link.id}/"
            ),
            {
                "relationship": ParentStudent.Relationship.MOTHER,
            },
            format="json",
        )
        link.refresh_from_db()
        delete_response = self.client.delete(
            (
                "/api/accounts/college-admin/parent-student-links/"
                f"{link.id}/"
            )
        )

        self.assertEqual(patch_response.status_code, 200)
        self.assertEqual(
            link.relationship,
            ParentStudent.Relationship.MOTHER,
        )
        self.assertEqual(delete_response.status_code, 200)
        self.assertFalse(
            ParentStudent.objects.filter(id=link.id).exists()
        )

    def test_organization_payload_tampering_does_not_switch_tenant(self):
        self.authenticate(self.admin_a)

        response = self.client.post(
            "/api/accounts/college-admin/parent-student-links/",
            {
                "parent_profile_id": self.parent_a.id,
                "student_profile_id": self.student_a.id,
                "relationship": ParentStudent.Relationship.FATHER,
                "organization": self.org_b.id,
                "organization_id": self.org_b.id,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        link = ParentStudent.objects.get(
            parent=self.parent_a,
            student=self.student_a,
        )
        self.assertEqual(
            link.parent.user.organization,
            self.org_a,
        )
        self.assertEqual(
            link.student.user.organization,
            self.org_a,
        )


    def test_invalid_historical_parent_requires_contact_review_before_activation(self):
        self.authenticate(self.admin_a)
        self.parent_a_user.is_active = False
        self.parent_a_user.save(update_fields=["is_active"])
        response = self.client.patch(f"/api/accounts/college-admin/parents/{self.parent_a_user.pk}/", {"is_active": True}, format="json")
        self.assertEqual(response.status_code, 400)
        self.parent_a_user.refresh_from_db()
        self.assertFalse(self.parent_a_user.is_active)
        listing = self.client.get("/api/accounts/college-admin/parents/")
        parent = next(row for row in listing.data["parents"] if row["id"] == self.parent_a_user.pk)
        self.assertIn("Phone", parent["review_fields"])


class CollegeAdminProfileTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.media_root = tempfile.mkdtemp()
        self.media_override = override_settings(
            MEDIA_ROOT=self.media_root
        )
        self.media_override.enable()
        self.addCleanup(self.media_override.disable)
        self.addCleanup(shutil.rmtree, self.media_root)
        self.org = Organization.objects.create(
            name="College",
            code="college",
            primary_color="#111111",
            secondary_color="#222222",
            email="office@example.com",
            phone="123",
            address="Main Road",
            website="https://example.com",
            domain="college.example.com",
        )
        self.other_org = Organization.objects.create(
            name="Other College",
            code="other",
        )
        self.admin = User.objects.create_user(
            username="college-admin",
            password="pass",
            role="college_admin",
            organization=self.org,
            first_name="College",
            last_name="Admin",
            email="admin@example.com",
        )
        self.student = User.objects.create_user(
            username="student",
            password="pass",
            role="student",
            organization=self.org,
        )
        self.teacher = User.objects.create_user(
            username="teacher",
            password="pass",
            role="teacher",
            organization=self.org,
        )
        self.parent = User.objects.create_user(
            username="parent",
            password="pass",
            role="parent",
            organization=self.org,
        )

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    def logo_file(self, name="logo.gif"):
        return SimpleUploadedFile(
            name,
            (
                b"GIF87a\x01\x00\x01\x00\x80\x01\x00"
                b"\x00\x00\x00\xff\xff\xff,\x00\x00"
                b"\x00\x00\x01\x00\x01\x00\x00\x02\x02"
                b"D\x01\x00;"
            ),
            content_type="image/gif",
        )

    def test_college_admin_profile_get_returns_account_and_organization(self):
        self.authenticate(self.admin)

        response = self.client.get(
            "/api/accounts/college-admin/profile/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["account"]["username"],
            "college-admin",
        )
        self.assertEqual(
            response.data["organization"]["code"],
            "college",
        )
        self.assertEqual(
            response.data["organization"]["domain"],
            "college.example.com",
        )

    def test_college_admin_profile_patch_updates_only_allowed_fields(self):
        self.authenticate(self.admin)

        response = self.client.patch(
            "/api/accounts/college-admin/profile/",
            {
                "first_name": "Updated",
                "last_name": "Name",
                "email": "updated@example.com",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.admin.refresh_from_db()
        self.assertEqual(self.admin.first_name, "Updated")
        self.assertEqual(self.admin.last_name, "Name")
        self.assertEqual(self.admin.email, "updated@example.com")

    def test_protected_fields_cannot_be_modified(self):
        self.authenticate(self.admin)

        response = self.client.patch(
            "/api/accounts/college-admin/profile/",
            {
                "username": "changed",
                "role": "platform_admin",
                "organization": self.other_org.id,
                "organization_id": self.other_org.id,
                "is_staff": True,
                "is_superuser": True,
                "is_active": False,
                "first_name": "Safe",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.admin.refresh_from_db()
        self.assertEqual(self.admin.username, "college-admin")
        self.assertEqual(self.admin.role, "college_admin")
        self.assertEqual(self.admin.organization, self.org)
        self.assertFalse(self.admin.is_staff)
        self.assertFalse(self.admin.is_superuser)
        self.assertTrue(self.admin.is_active)
        self.assertEqual(self.admin.first_name, "Safe")

    def test_organization_is_read_only_and_server_side(self):
        self.authenticate(self.admin)

        self.client.patch(
            "/api/accounts/college-admin/profile/",
            {
                "organization": self.other_org.id,
                "organization_id": self.other_org.id,
                "code": "changed",
                "is_active": False,
            },
            format="json",
        )

        self.admin.refresh_from_db()
        self.org.refresh_from_db()
        self.assertEqual(self.admin.organization, self.org)
        self.assertEqual(self.org.code, "college")
        self.assertTrue(self.org.is_active)

    def test_other_roles_are_denied(self):
        for user in [self.student, self.teacher, self.parent]:
            self.authenticate(user)
            response = self.client.get(
                "/api/accounts/college-admin/profile/"
            )
            self.assertEqual(response.status_code, 403)

    def test_unauthenticated_request_is_denied(self):
        response = self.client.get(
            "/api/accounts/college-admin/profile/"
        )

        self.assertEqual(response.status_code, 401)

    def test_college_admin_can_retrieve_own_institution_settings(self):
        self.authenticate(self.admin)

        response = self.client.get(
            "/api/accounts/college-admin/institution-settings/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["name"], "College")
        self.assertEqual(response.data["code"], "college")
        self.assertEqual(response.data["domain"], "college.example.com")
        self.assertEqual(response.data["status"], "active")

    def test_college_admin_can_update_allowed_institution_fields(self):
        self.authenticate(self.admin)

        response = self.client.patch(
            "/api/accounts/college-admin/institution-settings/",
            {
                "primary_color": "#123456",
                "secondary_color": "#abcdef",
                "email": "settings@example.com",
                "phone": "9999999998",
                "address": "Updated Road",
                "postal_code": "110001",
                "website": "https://college.example.com",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.org.refresh_from_db()
        self.assertEqual(self.org.primary_color, "#123456")
        self.assertEqual(self.org.secondary_color, "#abcdef")
        self.assertEqual(self.org.email, "settings@example.com")
        self.assertEqual(self.org.phone, "9999999998")
        self.assertEqual(self.org.address, "Updated Road")
        self.assertEqual(self.org.website, "https://college.example.com")

    def test_institution_phone_rejects_invalid_lengths_and_letters(self):
        self.authenticate(self.admin)
        url = "/api/accounts/college-admin/institution-settings/"
        for phone in ("12345", "12345678", "123456789", "22222222222", "abc"):
            with self.subTest(phone=phone):
                response = self.client.patch(url, {"phone": phone}, format="json")
                self.assertEqual(response.status_code, 400, response.data)
        self.org.refresh_from_db()
        self.assertEqual(self.org.phone, "123")
        response = self.client.patch(url, {"phone": "61412345678"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)

    def test_branding_colors_are_validated_and_saved_independently(self):
        self.authenticate(self.admin)
        url = "/api/accounts/college-admin/institution-settings/"
        for invalid in ("", "red", "#12345", "#12345z"):
            response = self.client.patch(url, {"primary_color": invalid}, format="json")
            self.assertEqual(response.status_code, 400, response.data)
        self.org.refresh_from_db()
        self.assertEqual(self.org.primary_color, "#111111")
        response = self.client.patch(url, {"primary_color": "#ff3b30", "secondary_color": "#111827"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.org.refresh_from_db()
        self.assertEqual(self.org.primary_color, "#ff3b30")
        self.assertEqual(self.org.secondary_color, "#111827")
        self.assertEqual(self.org.phone, "123")
        self.assertEqual(self.org.name, "College")

    def test_college_admin_can_upload_own_institution_logo(self):
        self.authenticate(self.admin)

        response = self.client.patch(
            "/api/accounts/college-admin/institution-settings/",
            {
                "logo": self.logo_file(),
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 200)
        self.org.refresh_from_db()
        self.assertTrue(self.org.logo.name)
        self.assertIn("institutions/logos/", self.org.logo.name)
        self.assertIn(
            "/media/institutions/logos/",
            response.data["institution"]["logo"],
        )

        get_response = self.client.get(
            "/api/accounts/college-admin/institution-settings/"
        )
        self.assertIn(
            "/media/institutions/logos/",
            get_response.data["logo"],
        )

    def test_invalid_institution_logo_is_rejected(self):
        self.authenticate(self.admin)

        response = self.client.patch(
            "/api/accounts/college-admin/institution-settings/",
            {
                "logo": SimpleUploadedFile(
                    "logo.txt",
                    b"not an image",
                    content_type="text/plain",
                ),
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 400)
        self.org.refresh_from_db()
        self.assertFalse(self.org.logo)

    def test_college_admin_cannot_change_protected_institution_fields(self):
        self.authenticate(self.admin)

        response = self.client.patch(
            "/api/accounts/college-admin/institution-settings/",
            {
                "id": self.other_org.id,
                "organization": self.other_org.id,
                "organization_id": self.other_org.id,
                "name": "Changed College",
                "code": "changed",
                "domain": "changed.example.com",
                "is_active": False,
                "email": "safe@example.com",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.org.refresh_from_db()
        self.other_org.refresh_from_db()
        self.assertEqual(self.org.name, "Changed College")
        self.assertEqual(self.org.code, "changed")
        self.assertEqual(self.org.domain, "college.example.com")
        self.assertTrue(self.org.is_active)
        self.assertEqual(self.org.email, "safe@example.com")
        self.assertEqual(self.other_org.name, "Other College")

    def test_college_admin_cannot_access_or_update_another_institution(self):
        self.authenticate(self.admin)

        self.client.patch(
            "/api/accounts/college-admin/institution-settings/",
            {
                "organization_id": self.other_org.id,
                "email": "own-org@example.com",
                "logo": self.logo_file("own-logo.gif"),
            },
            format="multipart",
        )

        self.org.refresh_from_db()
        self.other_org.refresh_from_db()
        self.assertEqual(self.org.email, "own-org@example.com")
        self.assertTrue(self.org.logo.name)
        self.assertEqual(self.other_org.email, "")
        self.assertFalse(self.other_org.logo)

    def test_other_roles_cannot_use_institution_settings(self):
        for user in [self.student, self.teacher, self.parent]:
            self.authenticate(user)
            response = self.client.get(
                "/api/accounts/college-admin/institution-settings/"
            )
            self.assertEqual(response.status_code, 403)

            response = self.client.patch(
                "/api/accounts/college-admin/institution-settings/",
                {"email": "blocked@example.com"},
                format="json",
            )
            self.assertEqual(response.status_code, 403)

    def test_unauthenticated_institution_settings_request_is_denied(self):
        response = self.client.get(
            "/api/accounts/college-admin/institution-settings/"
        )

        self.assertEqual(response.status_code, 401)

    def test_missing_organization_is_handled_safely(self):
        no_org_admin = User.objects.create_user(
            username="no-org-admin",
            password="pass",
            role="college_admin",
        )
        self.authenticate(no_org_admin)

        response = self.client.get(
            "/api/accounts/college-admin/profile/"
        )
        self.assertEqual(response.status_code, 403)

        response = self.client.get(
            "/api/accounts/college-admin/institution-settings/"
        )
        self.assertEqual(response.status_code, 403)


    def test_legacy_numeric_institution_code_does_not_block_contact_repair(self):
        self.org.code = "112"
        self.org.save(update_fields=["code"])
        self.authenticate(self.admin)
        response = self.client.patch("/api/accounts/college-admin/institution-settings/", {"code": "112", "phone": "9876543210"}, format="json")
        self.assertEqual(response.status_code, 200)
        self.org.refresh_from_db()
        self.assertEqual(self.org.code, "112")
        self.assertEqual(self.org.phone, "9876543210")

    def test_invalid_institution_email_is_rejected_without_changes(self):
        self.authenticate(self.admin)
        response = self.client.patch("/api/accounts/college-admin/institution-settings/", {"email": "xyz@gmailcom"}, format="json")
        self.assertEqual(response.status_code, 400)
        self.org.refresh_from_db()
        self.assertEqual(self.org.email, "office@example.com")

    def test_profile_flags_historical_contact_details_for_review(self):
        self.authenticate(self.admin)
        response = self.client.get("/api/accounts/college-admin/profile/")
        self.assertIn("Phone", response.data["organization"]["contact_review_fields"])


class CollegeAdminDashboardAnalyticsTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.org = Organization.objects.create(
            name="DU",
            code="du",
        )
        self.other_org = Organization.objects.create(
            name="Other",
            code="other",
        )
        self.admin = User.objects.create_user(
            username="admin-du",
            password="pass",
            role="college_admin",
            organization=self.org,
        )
        self.empty_admin = User.objects.create_user(
            username="empty-admin",
            password="pass",
            role="college_admin",
            organization=Organization.objects.create(
                name="Empty",
                code="empty",
            ),
        )
        self.student_user = User.objects.create_user(
            username="student-du",
            password="pass",
            role="student",
            organization=self.org,
        )
        self.teacher_user = User.objects.create_user(
            username="teacher-du",
            password="pass",
            role="teacher",
            organization=self.org,
        )
        self.parent_user = User.objects.create_user(
            username="parent-du",
            password="pass",
            role="parent",
            organization=self.org,
        )
        self.student = StudentProfile.objects.create(
            user=self.student_user,
            admission_number="DU-S1",
        )
        self.teacher = TeacherProfile.objects.create(
            user=self.teacher_user,
            employee_id="DU-T1",
        )
        ParentProfile.objects.create(user=self.parent_user)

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
            roll_number="1",
        )

        self.attendance_session = AttendanceSession.objects.create(
            organization=self.org,
            section=self.section,
            subject=self.subject,
            teacher=self.teacher,
            date=timezone.localdate(),
        )
        StudentAttendance.objects.create(
            attendance_session=self.attendance_session,
            student=self.student,
            status=StudentAttendance.Status.PRESENT,
        )

        self.assignment = Assignment.objects.create(
            organization=self.org,
            teacher_assignment=self.teacher_assignment,
            title="Algebra",
            due_date=date(2026, 9, 30),
            is_published=True,
        )
        self.submission = AssignmentSubmission.objects.create(
            assignment=self.assignment,
            student=self.student,
            submission_text="Done",
            status=AssignmentSubmission.Status.GRADED,
            marks_obtained=8,
        )

        self.exam = Exam.objects.create(
            organization=self.org,
            section=self.section,
            name="Midterm",
            exam_date=date(2026, 9, 10),
            is_published=True,
        )
        StudentResult.objects.create(
            exam=self.exam,
            student=self.student,
            subject=self.subject,
            teacher=self.teacher,
            marks_obtained=80,
            maximum_marks=100,
        )

        self.live_class = LiveClass.objects.create(
            organization=self.org,
            teacher_assignment=self.teacher_assignment,
            title="Today Class",
            class_date=timezone.localdate(),
            start_time=time(10, 0),
            end_time=time(11, 0),
            status=LiveClass.Status.COMPLETED,
        )
        LiveClassRecording.objects.create(
            live_class=self.live_class,
            uploaded_by=self.teacher,
            video=SimpleUploadedFile(
                "class.mp4",
                b"video",
                content_type="video/mp4",
            ),
        )
        Document.objects.create(
            organization=self.org,
            uploaded_by=self.teacher_user,
            teacher_assignment=self.teacher_assignment,
            title="Notes",
            file=SimpleUploadedFile(
                "notes.txt",
                b"notes",
                content_type="text/plain",
            ),
            is_published=True,
        )
        Notification.objects.create(
            organization=self.org,
            user=self.admin,
            title="Document Published",
            message="Notes published",
            related_url="/college-admin/documents/1",
        )

        self.other_student_user = User.objects.create_user(
            username="student-other",
            password="pass",
            role="student",
            organization=self.other_org,
        )
        self.other_teacher_user = User.objects.create_user(
            username="teacher-other",
            password="pass",
            role="teacher",
            organization=self.other_org,
        )
        other_student = StudentProfile.objects.create(
            user=self.other_student_user,
            admission_number="O-S1",
        )
        other_teacher = TeacherProfile.objects.create(
            user=self.other_teacher_user,
            employee_id="O-T1",
        )
        other_session = AcademicSession.objects.create(
            organization=self.other_org,
            name="2026",
            start_date=date(2026, 1, 1),
            end_date=date(2026, 12, 31),
        )
        other_classroom = ClassRoom.objects.create(
            organization=self.other_org,
            name="Other Class",
            academic_session=other_session,
        )
        other_section = Section.objects.create(
            organization=self.other_org,
            name="B",
            classroom=other_classroom,
        )
        other_subject = Subject.objects.create(
            organization=self.other_org,
            name="Science",
            classroom=other_classroom,
        )
        other_assignment = TeacherAssignment.objects.create(
            teacher=other_teacher,
            subject=other_subject,
            section=other_section,
        )
        StudentEnrollment.objects.create(
            student=other_student,
            section=other_section,
        )
        LiveClass.objects.create(
            organization=self.other_org,
            teacher_assignment=other_assignment,
            title="Foreign Live Class",
            class_date=timezone.localdate(),
            start_time=time(12, 0),
            end_time=time(13, 0),
        )
        Assignment.objects.create(
            organization=self.other_org,
            teacher_assignment=other_assignment,
            title="Foreign Assignment",
            due_date=date(2026, 9, 30),
        )
        other_exam = Exam.objects.create(
            organization=self.other_org,
            section=other_section,
            name="Foreign Exam",
            exam_date=date(2026, 9, 10),
        )
        StudentResult.objects.create(
            exam=other_exam,
            student=other_student,
            subject=other_subject,
            teacher=other_teacher,
            marks_obtained=70,
            maximum_marks=100,
        )
        Document.objects.create(
            organization=self.other_org,
            uploaded_by=self.other_teacher_user,
            teacher_assignment=other_assignment,
            title="Foreign Notes",
            file=SimpleUploadedFile(
                "foreign-notes.txt",
                b"notes",
                content_type="text/plain",
            ),
            is_published=True,
        )
        Notification.objects.create(
            organization=self.other_org,
            user=self.other_teacher_user,
            title="Foreign Activity",
            message="Foreign",
        )

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    def dashboard(self):
        return self.client.get("/api/accounts/college-admin/dashboard/")

    def test_own_organization_statistics(self):
        self.authenticate(self.admin)

        response = self.dashboard()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["summary"]["total_students"], 1)
        self.assertEqual(response.data["summary"]["total_teachers"], 1)
        self.assertEqual(response.data["summary"]["total_parents"], 1)
        self.assertEqual(response.data["summary"]["total_classes"], 1)
        self.assertEqual(response.data["summary"]["total_sections"], 1)
        self.assertEqual(response.data["summary"]["total_subjects"], 1)
        self.assertEqual(response.data["summary"]["active_enrollments"], 1)
        self.assertEqual(
            response.data["summary"]["total_teacher_assignments"],
            1,
        )
        self.assertEqual(response.data["summary"]["total_live_classes"], 1)
        self.assertEqual(response.data["summary"]["total_assignments"], 1)
        self.assertEqual(response.data["summary"]["total_exams"], 1)
        self.assertEqual(response.data["summary"]["total_documents"], 1)
        self.assertEqual(
            response.data["summary"]["attendance_percentage"],
            100,
        )
        self.assertEqual(response.data["summary"]["classrooms"], 1)
        self.assertEqual(response.data["summary"]["sections"], 1)
        self.assertEqual(response.data["summary"]["subjects"], 1)
        self.assertEqual(response.data["summary"]["assignments"], 1)
        self.assertEqual(response.data["summary"]["exams"], 1)
        self.assertEqual(response.data["summary"]["documents"], 1)

    def test_foreign_organization_records_excluded(self):
        self.authenticate(self.admin)

        response = self.dashboard()

        self.assertEqual(response.data["summary"]["total_students"], 1)
        self.assertEqual(response.data["assignments"]["total"], 1)
        self.assertEqual(response.data["summary"]["total_live_classes"], 1)
        self.assertEqual(response.data["summary"]["total_assignments"], 1)
        self.assertEqual(response.data["summary"]["total_exams"], 1)
        self.assertEqual(response.data["summary"]["total_documents"], 1)

        recent_titles = []
        for key in [
            "recent_live_classes",
            "recent_assignments",
            "recent_documents",
        ]:
            recent_titles.extend([
                item["title"]
                for item in response.data[key]
            ])
        recent_titles.extend([
            item["name"]
            for item in response.data["recent_exams"]
        ])

        self.assertIn("Today Class", recent_titles)
        self.assertIn("Algebra", recent_titles)
        self.assertIn("Notes", recent_titles)
        self.assertIn("Midterm", recent_titles)
        self.assertNotIn("Foreign Live Class", recent_titles)
        self.assertNotIn("Foreign Assignment", recent_titles)
        self.assertNotIn("Foreign Notes", recent_titles)
        self.assertNotIn("Foreign Exam", recent_titles)

        titles = [
            item["title"]
            for item in response.data["recent_activity"]
        ]
        self.assertNotIn("Foreign Activity", titles)

    def test_duplicate_recipient_notifications_collapse_into_one_activity(self):
        created_at = timezone.now()
        notifications = [
            Notification.objects.create(
                organization=self.org,
                user=self.admin,
                title="Document Published",
                message='"Shared Notes" was published by Teacher.',
                related_url="/college-admin/documents/25",
            ),
            Notification.objects.create(
                organization=self.org,
                user=self.student_user,
                title="New Document",
                message='A new document "Shared Notes" has been published.',
                related_url="/student/documents",
            ),
            Notification.objects.create(
                organization=self.org,
                user=self.parent_user,
                title="New Document",
                message='A new document "Shared Notes" has been published.',
            ),
        ]
        Notification.objects.filter(
            id__in=[notification.id for notification in notifications]
        ).update(created_at=created_at)
        self.authenticate(self.admin)

        response = self.dashboard()

        matches = [
            item for item in response.data["recent_activity"]
            if "Shared Notes" in item["description"]
        ]
        self.assertEqual(len(matches), 1)
        self.assertEqual(
            matches[0]["related_url"],
            "/college-admin/documents/25",
        )

    def test_separate_events_with_same_title_are_not_merged(self):
        Notification.objects.create(
            organization=self.org,
            user=self.admin,
            title="Document Published",
            message='"Notes One" was published.',
            related_url="/college-admin/documents/31",
        )
        Notification.objects.create(
            organization=self.org,
            user=self.admin,
            title="Document Published",
            message='"Notes Two" was published.',
            related_url="/college-admin/documents/32",
        )
        self.authenticate(self.admin)

        response = self.dashboard()

        urls = [
            item["related_url"]
            for item in response.data["recent_activity"]
        ]
        self.assertIn("/college-admin/documents/31", urls)
        self.assertIn("/college-admin/documents/32", urls)

    def test_recent_activity_is_newest_first_and_limited_to_ten(self):
        old_notification = Notification.objects.create(
            organization=self.org,
            user=self.admin,
            title="Old Activity",
            message='"Old" was published.',
            related_url="/college-admin/documents/40",
        )
        new_notification = Notification.objects.create(
            organization=self.org,
            user=self.admin,
            title="Newest Activity",
            message='"Newest" was published.',
            related_url="/college-admin/documents/41",
        )
        Notification.objects.filter(id=old_notification.id).update(
            created_at=timezone.now() - timezone.timedelta(days=1)
        )
        Notification.objects.filter(id=new_notification.id).update(
            created_at=timezone.now() + timezone.timedelta(minutes=1)
        )
        for index in range(12):
            Notification.objects.create(
                organization=self.org,
                user=self.admin,
                title=f"Bulk Activity {index}",
                message=f'"Bulk {index}" was published.',
                related_url=f"/college-admin/documents/{100 + index}",
            )
        self.authenticate(self.admin)

        response = self.dashboard()

        self.assertEqual(len(response.data["recent_activity"]), 10)
        self.assertEqual(
            response.data["recent_activity"][0]["title"],
            "Newest Activity",
        )

    def test_recent_activity_exposes_only_college_admin_urls(self):
        Notification.objects.create(
            organization=self.org,
            user=self.student_user,
            title="Student Only",
            message='"Private Student Event"',
            related_url="/student/results",
        )
        self.authenticate(self.admin)

        response = self.dashboard()

        urls = [
            item["related_url"]
            for item in response.data["recent_activity"]
        ]
        self.assertNotIn("/student/results", urls)

    def test_parent_oriented_result_text_is_normalized_for_dashboard(self):
        notification = Notification.objects.create(
            organization=self.org,
            user=self.parent_user,
            title="Result Published",
            message='Your child\'s result for "Mid term exam" has been published.',
            notification_type=Notification.Type.RESULT,
            related_url="/parent/results",
        )
        self.authenticate(self.admin)

        response = self.dashboard()

        descriptions = [
            item["description"]
            for item in response.data["recent_activity"]
        ]
        self.assertIn(
            'Result "Mid term exam" was published.',
            descriptions,
        )
        self.assertNotIn(notification.message, descriptions)
        notification.refresh_from_db()
        self.assertEqual(
            notification.message,
            'Your child\'s result for "Mid term exam" has been published.',
        )

    def test_assignment_and_document_text_is_normalized_for_dashboard(self):
        assignment_notification = Notification.objects.create(
            organization=self.org,
            user=self.parent_user,
            title="New Assignment",
            message=(
                'A new assignment "Digital marketing assignment" has been '
                "published for your child."
            ),
            notification_type=Notification.Type.ASSIGNMENT,
            related_url="/parent/assignments",
        )
        document_notification = Notification.objects.create(
            organization=self.org,
            user=self.student_user,
            title="New Document",
            message='A new document "notes2" has been published for Meta Ads.',
            notification_type=Notification.Type.GENERAL,
            related_url="/student/documents",
        )
        self.authenticate(self.admin)

        response = self.dashboard()

        descriptions = [
            item["description"]
            for item in response.data["recent_activity"]
        ]
        self.assertIn(
            'Assignment "Digital marketing assignment" was published.',
            descriptions,
        )
        self.assertIn(
            'Document "notes2" was published for Meta Ads.',
            descriptions,
        )
        self.assertNotIn(assignment_notification.message, descriptions)
        self.assertNotIn(document_notification.message, descriptions)
        assignment_notification.refresh_from_db()
        document_notification.refresh_from_db()
        self.assertEqual(
            assignment_notification.message,
            (
                'A new assignment "Digital marketing assignment" has been '
                "published for your child."
            ),
        )
        self.assertEqual(
            document_notification.message,
            'A new document "notes2" has been published for Meta Ads.',
        )

    def test_attendance_calculations(self):
        self.authenticate(self.admin)

        response = self.dashboard()

        self.assertEqual(response.data["attendance"]["session_count"], 1)
        self.assertEqual(response.data["attendance"]["present"], 1)
        self.assertEqual(
            response.data["attendance"]["attendance_percentage"],
            100,
        )

    def test_assignment_result_and_live_class_calculations(self):
        self.authenticate(self.admin)

        response = self.dashboard()

        self.assertEqual(response.data["assignments"]["submitted"], 1)
        self.assertEqual(response.data["assignments"]["graded"], 1)
        self.assertEqual(response.data["assignments"]["pending"], 0)
        self.assertEqual(response.data["results"]["published_exams"], 1)
        self.assertEqual(response.data["results"]["results_entered"], 1)
        self.assertEqual(response.data["live_classes"]["today"], 1)
        self.assertEqual(response.data["live_classes"]["completed"], 1)
        self.assertEqual(response.data["live_classes"]["recorded"], 1)

    def test_roles_and_unauthenticated_denied(self):
        for user in [
            self.student_user,
            self.teacher_user,
            self.parent_user,
        ]:
            self.authenticate(user)
            self.assertEqual(self.dashboard().status_code, 403)

        self.client.force_authenticate(user=None)
        self.assertEqual(self.dashboard().status_code, 401)

    def test_empty_organization_works(self):
        self.authenticate(self.empty_admin)

        response = self.dashboard()

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["summary"]["total_students"], 0)
        self.assertIsNone(
            response.data["attendance"]["attendance_percentage"]
        )
        self.assertEqual(response.data["assignments"]["pending"], 0)

class StudentDashboardFeatureAccessTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.organization = Organization.objects.create(
            name="Dashboard Feature College",
            code="dashboard-feature-college",
        )
        self.student_user = User.objects.create_user(
            username="dashboard-student",
            password="pass",
            role="student",
            organization=self.organization,
        )
        self.student = StudentProfile.objects.create(
            user=self.student_user,
            admission_number="DASH-001",
        )
        self.teacher_user = User.objects.create_user(
            username="dashboard-teacher",
            password="pass",
            role="teacher",
            organization=self.organization,
        )
        self.teacher = TeacherProfile.objects.create(
            user=self.teacher_user,
            employee_id="DASH-T-001",
        )
        self.session = AcademicSession.objects.create(
            organization=self.organization,
            name="Dashboard 2026-27",
            start_date=date(2026, 6, 1),
            end_date=date(2027, 5, 31),
            is_active=True,
        )
        self.classroom = ClassRoom.objects.create(
            organization=self.organization,
            academic_session=self.session,
            name="Grade 12",
        )
        self.section = Section.objects.create(
            organization=self.organization,
            classroom=self.classroom,
            name="A",
        )
        self.subject = Subject.objects.create(
            organization=self.organization,
            classroom=self.classroom,
            name="Physics",
            code="PHY",
        )
        self.assignment = TeacherAssignment.objects.create(
            teacher=self.teacher,
            subject=self.subject,
            section=self.section,
            is_active=True,
        )
        StudentEnrollment.objects.create(
            student=self.student,
            section=self.section,
            roll_number="123",
            is_active=True,
        )
        self.attendance_session = AttendanceSession.objects.create(
            organization=self.organization,
            section=self.section,
            subject=self.subject,
            teacher=self.teacher,
            date=timezone.localdate(),
            start_time=time(9, 0),
            end_time=time(10, 0),
        )
        StudentAttendance.objects.create(
            attendance_session=self.attendance_session,
            student=self.student,
            status=StudentAttendance.Status.PRESENT,
        )
        LiveClass.objects.create(
            organization=self.organization,
            teacher_assignment=self.assignment,
            title="Physics Live",
            class_date=timezone.localdate(),
            start_time=time(11, 0),
            end_time=time(12, 0),
            status=LiveClass.Status.SCHEDULED,
        )
        self.client.force_authenticate(user=self.student_user)

    def test_dashboard_features_default_to_enabled(self):
        response = self.client.get(
            "/api/accounts/student/dashboard/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data["feature_access"]["classes"])
        self.assertTrue(response.data["feature_access"]["attendance"])
        self.assertEqual(len(response.data["today_classes"]), 1)
        self.assertEqual(response.data["attendance"]["total_classes"], 1)
        self.assertEqual(response.data["attendance"]["present"], 1)

    def test_dashboard_hides_restricted_feature_data(self):
        ClassFeatureAccess.objects.create(
            organization=self.organization,
            classroom=self.classroom,
            feature_key=ClassFeatureAccess.Feature.CLASSES,
            is_enabled=False,
        )
        ClassFeatureAccess.objects.create(
            organization=self.organization,
            classroom=self.classroom,
            feature_key=ClassFeatureAccess.Feature.RECORDED_CLASSES,
            is_enabled=False,
        )
        ClassFeatureAccess.objects.create(
            organization=self.organization,
            classroom=self.classroom,
            feature_key=ClassFeatureAccess.Feature.ATTENDANCE,
            is_enabled=False,
        )

        response = self.client.get(
            "/api/accounts/student/dashboard/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data["feature_access"]["classes"])
        self.assertFalse(
            response.data["feature_access"]["recorded_classes"]
        )
        self.assertFalse(response.data["feature_access"]["attendance"])
        self.assertEqual(response.data["today_classes"], [])
        self.assertEqual(response.data["upcoming_classes"], [])
        self.assertEqual(response.data["recorded_classes"], [])
        self.assertEqual(response.data["attendance"]["total_classes"], 0)
        self.assertEqual(response.data["attendance"]["present"], 0)




@override_settings(
    EMAIL_BACKEND="django.core.mail.backends.locmem.EmailBackend",
    PASSWORD_RESET_FRONTEND_URL="http://localhost:3000",
)
class PasswordManagementTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.user = User.objects.create_user(
            username="password-user",
            email="password-user@example.com",
            password="OldPassword123!",
            role="student",
        )

    def test_authenticated_user_can_change_password(self):
        self.client.force_authenticate(user=self.user)

        response = self.client.post(
            "/api/accounts/change-password/",
            {
                "current_password": "OldPassword123!",
                "new_password": "NewPassword456!",
                "confirm_password": "NewPassword456!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.user.refresh_from_db()
        self.assertTrue(
            self.user.check_password("NewPassword456!")
        )

    def test_password_change_requires_valid_password_format(self):
        self.client.force_authenticate(self.user)
        for candidate in ("short1", "onlyletters", "123456789", "Space Pass123", "A1" * 65):
            response = self.client.post("/api/accounts/change-password/", {
                "current_password": "OldPassword123!", "new_password": candidate, "confirm_password": candidate,
            }, format="json")
            self.assertEqual(response.status_code, 400, response.data)
            self.user.refresh_from_db()
            self.assertTrue(self.user.check_password("OldPassword123!"))

    def test_change_password_rejects_wrong_current_password(self):
        self.client.force_authenticate(user=self.user)

        response = self.client.post(
            "/api/accounts/change-password/",
            {
                "current_password": "WrongPassword123!",
                "new_password": "NewPassword456!",
                "confirm_password": "NewPassword456!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.user.refresh_from_db()
        self.assertTrue(
            self.user.check_password("OldPassword123!")
        )

    def test_password_reset_request_sends_role_specific_email(self):
        from django.core import mail

        response = self.client.post(
            "/api/accounts/password-reset/request/",
            {
                "email": "password-user@example.com",
                "role": "student",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn(
            "/student/reset-password?uid=",
            mail.outbox[0].body,
        )

    def test_password_reset_confirm_changes_password(self):
        from django.contrib.auth.tokens import default_token_generator
        from django.utils.encoding import force_bytes
        from django.utils.http import urlsafe_base64_encode

        uid = urlsafe_base64_encode(force_bytes(self.user.pk))
        token = default_token_generator.make_token(self.user)

        response = self.client.post(
            "/api/accounts/password-reset/confirm/",
            {
                "uid": uid,
                "token": token,
                "role": "student",
                "new_password": "NebulaGarden852!",
                "confirm_password": "NebulaGarden852!",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200, response.data)
        self.user.refresh_from_db()
        self.assertTrue(
            self.user.check_password("NebulaGarden852!")
        )

    def test_password_reset_request_does_not_reveal_missing_account(self):
        from django.core import mail

        response = self.client.post(
            "/api/accounts/password-reset/request/",
            {
                "email": "missing@example.com",
                "role": "student",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(mail.outbox), 0)


class UsernameAndRollNumberAutomationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.organization = Organization.objects.create(
            name="Automation College",
            code="AUTO",
            roll_number_prefix="AC",
            roll_number_digits=4,
            roll_number_start=1,
        )
        self.admin = User.objects.create_user(
            username="college-admin",
            password="pass12345",
            role="college_admin",
            organization=self.organization,
        )
        self.session = AcademicSession.objects.create(
            organization=self.organization,
            name="2026-27",
            start_date=date(2026, 6, 1),
            end_date=date(2027, 5, 31),
            is_active=True,
        )
        self.classroom = ClassRoom.objects.create(
            organization=self.organization,
            academic_session=self.session,
            name="CSE AI",
        )
        self.section = Section.objects.create(
            organization=self.organization,
            classroom=self.classroom,
            name="A",
        )
        self.client.force_authenticate(user=self.admin)

    def create_student(self, admission_number, first_name="Rahul", last_name="Sharma"):
        response = self.client.post(
            "/api/accounts/college-admin/students/",
            {
                "username": "preview-value",
                "username_auto": True,
                "password": "pass12345",
                "first_name": first_name,
                "last_name": last_name,
                "email": f"{admission_number.lower()}@example.com",
                "admission_number": admission_number,
            },
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        return response.data["student"]

    def test_auto_username_uses_short_name_format_and_increments(self):
        first = self.create_student("ADM001")
        second = self.create_student("ADM002")

        self.assertEqual(first["username"], "rahuls01")
        self.assertEqual(second["username"], "rahuls02")

    def test_manual_username_override_is_preserved(self):
        response = self.client.post(
            "/api/accounts/college-admin/parents/",
            {
                "username": "familylogin",
                "username_auto": False,
                "password": "pass12345",
                "first_name": "Neha",
                "last_name": "Singh",
                "email": "family@example.com",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["parent"]["username"], "familylogin")

    def test_non_platform_manager_generates_username_when_omitted(self):
        user = User.objects.create_user(
            username=None,
            password="pass12345",
            first_name="Riya",
            last_name="Gupta",
            role="teacher",
            organization=self.organization,
        )

        self.assertEqual(user.username, "riyag01")

    def test_platform_admin_still_requires_manual_username(self):
        with self.assertRaisesMessage(
            ValueError,
            "Platform admin username must be entered manually.",
        ):
            User.objects.create_user(
                username=None,
                password="pass12345",
                role="platform_admin",
            )

    def test_college_admin_can_change_roll_number_settings(self):
        response = self.client.patch(
            "/api/accounts/college-admin/institution-settings/",
            {
                "roll_number_prefix": "IGDTUW",
                "roll_number_digits": 3,
                "roll_number_start": 25,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        institution = response.data["institution"]
        self.assertEqual(institution["roll_number_prefix"], "IGDTUW")
        self.assertEqual(institution["roll_number_digits"], 3)
        self.assertEqual(institution["roll_number_start"], 25)

        setup = self.client.get(
            "/api/accounts/college-admin/enrollments/setup/"
        )
        self.assertEqual(setup.status_code, 200)
        class_data = setup.data["classes"][0]
        self.assertEqual(class_data["next_roll_number"], "IGDTUW-0001")

    def test_enrollment_auto_generates_and_increments_roll_number(self):
        first = self.create_student("ADM101", "Amit", "Kumar")
        second = self.create_student("ADM102", "Neha", "Singh")

        first_response = self.client.post(
            "/api/accounts/college-admin/enrollments/",
            {
                "student_id": first["id"],
                "section_id": self.section.id,
                "roll_number": "AC-0001",
                "roll_number_auto": True,
            },
            format="json",
        )
        second_response = self.client.post(
            "/api/accounts/college-admin/enrollments/",
            {
                "student_id": second["id"],
                "section_id": self.section.id,
                "roll_number": "AC-0001",
                "roll_number_auto": True,
            },
            format="json",
        )

        self.assertEqual(first_response.status_code, 201)
        self.assertEqual(second_response.status_code, 201)
        self.assertEqual(
            first_response.data["enrollment"]["roll_number"],
            "AC-0001",
        )
        self.assertEqual(
            second_response.data["enrollment"]["roll_number"],
            "AC-0002",
        )
        sequence = RollNumberSequence.objects.get(
            organization=self.organization,
            classroom=self.classroom,
        )
        self.assertEqual(sequence.next_number, 3)

    def test_manual_roll_number_override_is_allowed_but_duplicate_is_rejected(self):
        first = self.create_student("ADM201", "Riya", "Gupta")
        second = self.create_student("ADM202", "Aman", "Verma")

        first_response = self.client.post(
            "/api/accounts/college-admin/enrollments/",
            {
                "student_id": first["id"],
                "section_id": self.section.id,
                "roll_number": "CUSTOM-9",
                "roll_number_auto": False,
            },
            format="json",
        )
        duplicate_response = self.client.post(
            "/api/accounts/college-admin/enrollments/",
            {
                "student_id": second["id"],
                "section_id": self.section.id,
                "roll_number": "custom-9",
                "roll_number_auto": False,
            },
            format="json",
        )

        self.assertEqual(first_response.status_code, 201)
        self.assertEqual(duplicate_response.status_code, 400)
        self.assertIn(
            "already exists",
            duplicate_response.data["detail"],
        )


    def test_configured_class_prefix_rejects_unprefixed_manual_roll(self):
        self.classroom.roll_number_prefix = "112"
        self.classroom.roll_number_digits = 4
        self.classroom.save(update_fields=["roll_number_prefix", "roll_number_digits"])
        student = self.create_student("ADM-112")
        url = "/api/accounts/college-admin/enrollments/"

        invalid = self.client.post(
            url,
            {
                "student_id": student["id"],
                "section_id": self.section.id,
                "roll_number": "101",
                "roll_number_auto": False,
            },
            format="json",
        )
        self.assertEqual(invalid.status_code, 400)

        valid = self.client.post(
            url,
            {
                "student_id": student["id"],
                "section_id": self.section.id,
                "roll_number": "112-0101",
                "roll_number_auto": False,
            },
            format="json",
        )
        self.assertEqual(valid.status_code, 201)
        self.assertEqual(valid.data["enrollment"]["roll_number"], "112-0101")

    def test_class_can_define_its_own_roll_prefix_digits_and_start(self):
        response = self.client.patch(
            f"/api/academics/college-admin/classes/{self.classroom.id}/",
            {
                "roll_number_prefix": "CSE",
                "roll_number_digits": 3,
                "roll_number_start": 101,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        class_data = response.data["class"]
        self.assertEqual(class_data["roll_number_prefix"], "CSE")
        self.assertEqual(class_data["roll_number_digits"], 3)
        self.assertEqual(class_data["roll_number_start"], 101)

        setup = self.client.get(
            "/api/accounts/college-admin/enrollments/setup/"
        )
        self.assertEqual(setup.status_code, 200)
        selected = next(
            item
            for item in setup.data["classes"]
            if item["id"] == self.classroom.id
        )
        self.assertEqual(selected["next_roll_number"], "CSE-101")

    def test_roll_sequences_are_independent_for_each_class(self):
        other_class = ClassRoom.objects.create(
            organization=self.organization,
            academic_session=self.session,
            name="BBA",
            roll_number_prefix="BBA",
            roll_number_digits=3,
            roll_number_start=1,
        )
        other_section = Section.objects.create(
            organization=self.organization,
            classroom=other_class,
            name="A",
        )

        first = self.create_student("ADM301", "Kabir", "Singh")
        second = self.create_student("ADM302", "Meera", "Shah")

        first_response = self.client.post(
            "/api/accounts/college-admin/enrollments/",
            {
                "student_id": first["id"],
                "section_id": self.section.id,
                "roll_number_auto": True,
            },
            format="json",
        )
        second_response = self.client.post(
            "/api/accounts/college-admin/enrollments/",
            {
                "student_id": second["id"],
                "section_id": other_section.id,
                "roll_number_auto": True,
            },
            format="json",
        )

        self.assertEqual(first_response.status_code, 201)
        self.assertEqual(second_response.status_code, 201)
        self.assertEqual(
            first_response.data["enrollment"]["roll_number"],
            "AC-0001",
        )
        self.assertEqual(
            second_response.data["enrollment"]["roll_number"],
            "BBA-001",
        )

        self.assertEqual(
            RollNumberSequence.objects.get(
                organization=self.organization,
                classroom=self.classroom,
            ).next_number,
            2,
        )
        self.assertEqual(
            RollNumberSequence.objects.get(
                organization=self.organization,
                classroom=other_class,
            ).next_number,
            2,
        )


class PortalEmailLoginTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.organization = Organization.objects.create(
            name="Email Login College",
            code="EMAILLOGIN",
        )
        self.password = "PortalPass123!"

        self.student = User.objects.create_user(
            username="studente01",
            email="student-login@example.com",
            password=self.password,
            role="student",
            organization=self.organization,
        )
        self.teacher = User.objects.create_user(
            username="teachere01",
            email="teacher-login@example.com",
            password=self.password,
            role="teacher",
            organization=self.organization,
        )
        self.parent = User.objects.create_user(
            username="parente01",
            email="parent-login@example.com",
            password=self.password,
            role="parent",
            organization=self.organization,
        )
        self.admin = User.objects.create_user(
            username="admine01",
            email="admin-login@example.com",
            password=self.password,
            role="college_admin",
            organization=self.organization,
        )
        self.platform_admin = User.objects.create_superuser(
            username="platformmanual",
            email="platform-login@example.com",
            password=self.password,
        )

    def test_all_portals_accept_email_login(self):
        cases = [
            (
                "/api/accounts/student/login/",
                "student-login@example.com",
                "student",
            ),
            (
                "/api/accounts/teacher/login/",
                "teacher-login@example.com",
                "teacher",
            ),
            (
                "/api/accounts/parent/login/",
                "parent-login@example.com",
                "parent",
            ),
            (
                "/api/accounts/college-admin/login/",
                "admin-login@example.com",
                "college_admin",
            ),
        ]

        for url, email, role in cases:
            with self.subTest(role=role):
                response = self.client.post(
                    url,
                    {
                        "username": email,
                        "password": self.password,
                    },
                    format="json",
                )
                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data["user"]["role"], role)
                self.assertIn("access", response.data)
                self.assertIn("refresh", response.data)

    def test_username_login_still_works(self):
        response = self.client.post(
            "/api/accounts/student/login/",
            {
                "username": self.student.username,
                "password": self.password,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["user"]["username"],
            self.student.username,
        )

    def test_duplicate_email_in_same_portal_requires_username(self):
        User.objects.create_user(
            username="studentduplicate01",
            email=self.student.email,
            password=self.password,
            role="student",
            organization=self.organization,
        )

        response = self.client.post(
            "/api/accounts/student/login/",
            {
                "username": self.student.email,
                "password": self.password,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 401)
        self.assertIn(
            "More than one account uses this email",
            response.data["detail"],
        )

    def test_platform_admin_can_authenticate_with_email(self):
        user = authenticate(
            username="platform-login@example.com",
            password=self.password,
        )

        self.assertIsNotNone(user)
        self.assertEqual(user.id, self.platform_admin.id)


class StudentParentCreationFlowTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.organization = Organization.objects.create(
            name="Family Flow College",
            code="FAMILY",
        )
        self.other_organization = Organization.objects.create(
            name="Other Family College",
            code="OTHERFAMILY",
        )
        self.admin = User.objects.create_user(
            username="family-admin",
            email="family-admin@example.com",
            password="pass12345",
            role="college_admin",
            organization=self.organization,
        )
        self.client.force_authenticate(user=self.admin)

        self.existing_parent_user = User.objects.create_user(
            username="existingp01",
            email="existing-parent@example.com",
            password="pass12345",
            first_name="Existing",
            last_name="Parent",
            role="parent",
            organization=self.organization,
        )
        self.existing_parent = ParentProfile.objects.create(
            user=self.existing_parent_user,
            phone="1111111111",
            occupation="Teacher",
        )

        self.foreign_parent_user = User.objects.create_user(
            username="foreignp01",
            email="foreign-parent@example.com",
            password="pass12345",
            first_name="Foreign",
            last_name="Parent",
            role="parent",
            organization=self.other_organization,
        )
        self.foreign_parent = ParentProfile.objects.create(
            user=self.foreign_parent_user,
        )

    def student_payload(self, admission_number):
        return {
            "first_name": "Aarav",
            "last_name": "Sharma",
            "email": f"{admission_number.lower()}@example.com",
            "password": "StudentPass123!",
            "admission_number": admission_number,
            "username_auto": True,
        }

    def test_student_creation_can_create_and_link_new_parent(self):
        payload = self.student_payload("ADM-FAMILY-1")
        payload["parents"] = [
            {
                "mode": "new",
                "relationship": ParentStudent.Relationship.FATHER,
                "first_name": "Rahul",
                "last_name": "Sharma",
                "email": "rahul-parent@example.com",
                "phone": "9999999999",
                "occupation": "Engineer",
                "password": "ParentPass123!",
                "username_auto": True,
            }
        ]

        response = self.client.post(
            "/api/accounts/college-admin/students/",
            payload,
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        self.assertEqual(len(response.data["parents"]), 1)

        student = StudentProfile.objects.get(
            admission_number="ADM-FAMILY-1"
        )
        parent_user = User.objects.get(
            email="rahul-parent@example.com",
            role="parent",
        )
        parent = parent_user.parent_profile
        link = ParentStudent.objects.get(
            parent=parent,
            student=student,
        )

        self.assertEqual(parent_user.organization, self.organization)
        self.assertEqual(parent_user.username, "rahuls01")
        self.assertEqual(parent.phone, "9999999999")
        self.assertEqual(parent.occupation, "Engineer")
        self.assertEqual(
            link.relationship,
            ParentStudent.Relationship.FATHER,
        )

    def test_student_creation_can_link_existing_parent(self):
        payload = self.student_payload("ADM-FAMILY-2")
        payload["parents"] = [
            {
                "mode": "existing",
                "parent_profile_id": self.existing_parent.id,
                "relationship": ParentStudent.Relationship.MOTHER,
            }
        ]

        response = self.client.post(
            "/api/accounts/college-admin/students/",
            payload,
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        student = StudentProfile.objects.get(
            admission_number="ADM-FAMILY-2"
        )
        self.assertTrue(
            ParentStudent.objects.filter(
                parent=self.existing_parent,
                student=student,
                relationship=ParentStudent.Relationship.MOTHER,
            ).exists()
        )
        self.assertEqual(
            User.objects.filter(
                email="existing-parent@example.com",
                role="parent",
            ).count(),
            1,
        )

    def test_student_creation_supports_multiple_parents(self):
        payload = self.student_payload("ADM-FAMILY-3")
        payload["parents"] = [
            {
                "mode": "existing",
                "parent_profile_id": self.existing_parent.id,
                "relationship": ParentStudent.Relationship.FATHER,
            },
            {
                "mode": "new",
                "relationship": ParentStudent.Relationship.MOTHER,
                "first_name": "Neha",
                "last_name": "Sharma",
                "email": "neha-parent@example.com",
                "password": "ParentPass123!",
                "username_auto": True,
            },
        ]

        response = self.client.post(
            "/api/accounts/college-admin/students/",
            payload,
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        student = StudentProfile.objects.get(
            admission_number="ADM-FAMILY-3"
        )
        self.assertEqual(
            ParentStudent.objects.filter(student=student).count(),
            2,
        )

    def test_cross_college_existing_parent_cannot_be_linked_during_student_creation(self):
        payload = self.student_payload("ADM-FAMILY-4")
        payload["parents"] = [
            {
                "mode": "existing",
                "parent_profile_id": self.foreign_parent.id,
                "relationship": ParentStudent.Relationship.GUARDIAN,
            }
        ]

        response = self.client.post(
            "/api/accounts/college-admin/students/",
            payload,
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertFalse(
            StudentProfile.objects.filter(
                admission_number="ADM-FAMILY-4"
            ).exists()
        )

    def test_existing_parent_email_must_be_selected_instead_of_creating_duplicate(self):
        payload = self.student_payload("ADM-FAMILY-5")
        payload["parents"] = [
            {
                "mode": "new",
                "relationship": ParentStudent.Relationship.GUARDIAN,
                "first_name": "Existing",
                "last_name": "Parent",
                "email": "existing-parent@example.com",
                "password": "ParentPass123!",
                "username_auto": True,
            }
        ]

        response = self.client.post(
            "/api/accounts/college-admin/students/",
            payload,
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn(
            "Select Existing Parent instead",
            response.data["detail"],
        )
        self.assertFalse(
            StudentProfile.objects.filter(
                admission_number="ADM-FAMILY-5"
            ).exists()
        )


class TeacherStudentsPageTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.organization = Organization.objects.create(
            name="Teacher Students College",
            code="TSC",
        )
        self.teacher_user = User.objects.create_user(
            username="teacherstudents01",
            email="teacherstudents@example.com",
            password="pass12345",
            role="teacher",
            organization=self.organization,
        )
        self.teacher = TeacherProfile.objects.create(
            user=self.teacher_user,
            employee_id="TS-001",
        )
        self.session = AcademicSession.objects.create(
            organization=self.organization,
            name="2026-27",
            start_date=date(2026, 6, 1),
            end_date=date(2027, 5, 31),
            is_active=True,
        )
        self.classroom = ClassRoom.objects.create(
            organization=self.organization,
            academic_session=self.session,
            name="Class 10",
        )
        self.section = Section.objects.create(
            organization=self.organization,
            classroom=self.classroom,
            name="A",
        )
        self.maths = Subject.objects.create(
            organization=self.organization,
            classroom=self.classroom,
            name="Maths",
            code="MATH",
        )
        self.history = Subject.objects.create(
            organization=self.organization,
            classroom=self.classroom,
            name="History",
            code="HIST",
        )
        self.maths_assignment = TeacherAssignment.objects.create(
            teacher=self.teacher,
            subject=self.maths,
            section=self.section,
            is_active=True,
        )
        self.history_assignment = TeacherAssignment.objects.create(
            teacher=self.teacher,
            subject=self.history,
            section=self.section,
            is_active=True,
        )

        self.student_one_user = User.objects.create_user(
            username="studentone01",
            email="studentone@example.com",
            password="pass12345",
            first_name="Aman",
            last_name="Sharma",
            role="student",
            organization=self.organization,
        )
        self.student_one = StudentProfile.objects.create(
            user=self.student_one_user,
            admission_number="TS-S-001",
            phone="1111111111",
        )
        StudentEnrollment.objects.create(
            student=self.student_one,
            section=self.section,
            roll_number="TEN-001",
            is_active=True,
        )

        self.student_two_user = User.objects.create_user(
            username="studenttwo01",
            email="studenttwo@example.com",
            password="pass12345",
            first_name="Riya",
            last_name="Gupta",
            role="student",
            organization=self.organization,
        )
        self.student_two = StudentProfile.objects.create(
            user=self.student_two_user,
            admission_number="TS-S-002",
        )
        StudentEnrollment.objects.create(
            student=self.student_two,
            section=self.section,
            roll_number="TEN-002",
            is_active=True,
        )

        SubjectStudentAccess.objects.create(
            subject=self.maths,
            student=self.student_two,
            is_enrolled=False,
        )
        SubjectStudentAccess.objects.create(
            subject=self.history,
            student=self.student_two,
            is_enrolled=False,
        )

        self.client.force_authenticate(user=self.teacher_user)

    def test_teacher_students_returns_only_students_teacher_actually_teaches(self):
        response = self.client.get(
            "/api/accounts/teacher/students/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["count"], 1)
        self.assertEqual(
            response.data["students"][0]["student_profile_id"],
            self.student_one.id,
        )
        self.assertEqual(
            set(response.data["students"][0]["subjects"]),
            {"Maths", "History"},
        )

    def test_teacher_students_respects_subject_specific_access(self):
        SubjectStudentAccess.objects.filter(
            subject=self.history,
            student=self.student_two,
        ).delete()

        response = self.client.get(
            "/api/accounts/teacher/students/"
        )

        self.assertEqual(response.status_code, 200)
        students = {
            item["student_profile_id"]: item
            for item in response.data["students"]
        }
        self.assertIn(self.student_two.id, students)
        self.assertEqual(
            students[self.student_two.id]["subjects"],
            ["History"],
        )

    def test_non_teacher_cannot_use_teacher_students_endpoint(self):
        student_user = self.student_one_user
        self.client.force_authenticate(user=student_user)

        response = self.client.get(
            "/api/accounts/teacher/students/"
        )

        self.assertEqual(response.status_code, 403)


    def test_teacher_can_open_student_personal_and_academic_detail(self):
        attendance_session = AttendanceSession.objects.create(
            organization=self.organization,
            section=self.section,
            subject=self.maths,
            teacher=self.teacher,
            date=date(2026, 10, 1),
        )
        StudentAttendance.objects.create(
            attendance_session=attendance_session,
            student=self.student_one,
            status=StudentAttendance.Status.PRESENT,
        )

        exam = Exam.objects.create(
            organization=self.organization,
            section=self.section,
            name="Maths Unit Test",
            exam_date=date(2026, 10, 2),
        )
        StudentResult.objects.create(
            exam=exam,
            student=self.student_one,
            subject=self.maths,
            teacher=self.teacher,
            marks_obtained=80,
            maximum_marks=100,
            remarks="Good work",
        )

        assignment = Assignment.objects.create(
            organization=self.organization,
            teacher_assignment=self.maths_assignment,
            title="Algebra Homework",
            due_date=date(2026, 10, 10),
            is_published=True,
        )
        AssignmentSubmission.objects.create(
            assignment=assignment,
            student=self.student_one,
            submission_text="Done",
        )

        self.student_one.address = "12 Main Road"
        self.student_one.save(update_fields=["address"])

        response = self.client.get(
            f"/api/accounts/teacher/students/{self.student_one.id}/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["student"]["name"],
            "Aman Sharma",
        )
        self.assertEqual(
            response.data["student"]["address"],
            "12 Main Road",
        )
        self.assertEqual(
            response.data["academic"]["roll_number"],
            "TEN-001",
        )
        self.assertEqual(
            {
                item["name"]
                for item in response.data["academic"]["subjects_i_teach"]
            },
            {"Maths", "History"},
        )
        self.assertEqual(
            response.data["attendance"]["present"],
            1,
        )
        self.assertEqual(
            response.data["attendance"]["percentage"],
            100.0,
        )
        self.assertEqual(
            response.data["assignments"]["published"],
            1,
        )
        self.assertEqual(
            response.data["assignments"]["submitted"],
            1,
        )
        self.assertEqual(len(response.data["results"]), 1)
        self.assertEqual(
            response.data["results"][0]["subject_name"],
            "Maths",
        )

    def test_teacher_cannot_open_student_excluded_from_all_their_subjects(self):
        response = self.client.get(
            f"/api/accounts/teacher/students/{self.student_two.id}/"
        )

        self.assertEqual(response.status_code, 403)

    def test_non_teacher_cannot_open_teacher_student_detail(self):
        self.client.force_authenticate(user=self.student_one_user)

        response = self.client.get(
            f"/api/accounts/teacher/students/{self.student_one.id}/"
        )

        self.assertEqual(response.status_code, 403)


class StudentAddressVisibilityTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.organization = Organization.objects.create(
            name="Address College",
            code="ADDR",
        )
        self.admin = User.objects.create_user(
            username="address-admin",
            email="address-admin@example.com",
            password="pass12345",
            role="college_admin",
            organization=self.organization,
        )
        self.student_user = User.objects.create_user(
            username="addresss01",
            email="student-address@example.com",
            password="pass12345",
            first_name="Address",
            last_name="Student",
            role="student",
            organization=self.organization,
        )
        self.student = StudentProfile.objects.create(
            user=self.student_user,
            admission_number="ADDR-001",
            phone="9999999999",
            address="12 Main Road, Delhi",
        )
        self.parent_user = User.objects.create_user(
            username="addressp01",
            email="parent-address@example.com",
            password="pass12345",
            first_name="Address",
            last_name="Parent",
            role="parent",
            organization=self.organization,
        )
        self.parent = ParentProfile.objects.create(
            user=self.parent_user,
        )
        ParentStudent.objects.create(
            parent=self.parent,
            student=self.student,
            relationship=ParentStudent.Relationship.GUARDIAN,
        )

    def test_college_admin_student_detail_returns_address(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            f"/api/accounts/college-admin/students/{self.student_user.id}/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["student"]["profile"]["address"],
            "12 Main Road, Delhi",
        )

    def test_college_admin_can_update_student_address(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.patch(
            f"/api/accounts/college-admin/students/{self.student_user.id}/",
            {"address": "45 New Street, Delhi", "postal_code": "110001"},
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.student.refresh_from_db()
        self.assertEqual(self.student.address, "45 New Street, Delhi")
        self.assertEqual(
            response.data["student"]["profile"]["address"],
            "45 New Street, Delhi",
        )

    def test_student_postal_code_round_trip_and_review_warning(self):
        self.client.force_authenticate(user=self.admin)
        url = f"/api/accounts/college-admin/students/{self.student_user.id}/"
        response = self.client.get(url)
        self.assertTrue(response.data["student"]["profile"]["address_review_required"])
        response = self.client.patch(url, {"postal_code": "unknown"}, format="json")
        self.assertEqual(response.status_code, 400, response.data)
        response = self.client.patch(url, {"postal_code": "110001"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        response = self.client.get(url)
        self.assertEqual(response.data["student"]["profile"]["postal_code"], "110001")
        self.assertFalse(response.data["student"]["profile"]["address_review_required"])

    def test_college_admin_can_search_student_by_address(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get(
            "/api/accounts/college-admin/students/",
            {"search": "Main Road"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["students"]), 1)
        self.assertEqual(
            response.data["students"][0]["id"],
            self.student_user.id,
        )

    def test_parent_children_returns_child_address(self):
        self.client.force_authenticate(user=self.parent_user)

        response = self.client.get(
            "/api/accounts/parent/children/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["children"]), 1)
        self.assertEqual(
            response.data["children"][0]["address"],
            "12 Main Road, Delhi",
        )


    def test_student_profile_shows_only_linked_same_org_parents(self):
        self.parent.phone = "9876543210"
        self.parent.occupation = "Engineer"
        self.parent.save(update_fields=["phone", "occupation"])

        second_parent_user = User.objects.create_user(
            username="secondaddressparent",
            email="second-parent@example.com",
            password="pass12345",
            first_name="Second",
            last_name="Parent",
            role="parent",
            organization=self.organization,
        )
        second_parent = ParentProfile.objects.create(
            user=second_parent_user,
            phone="1234567890",
            occupation="Teacher",
        )
        ParentStudent.objects.create(
            parent=second_parent,
            student=self.student,
            relationship=ParentStudent.Relationship.MOTHER,
        )

        other_organization = Organization.objects.create(
            name="Unrelated College",
            code="UNRELATED",
        )
        foreign_parent_user = User.objects.create_user(
            username="foreignaddressparent",
            email="foreign-parent@example.com",
            password="pass12345",
            role="parent",
            organization=other_organization,
        )
        foreign_parent = ParentProfile.objects.create(
            user=foreign_parent_user,
        )
        ParentStudent.objects.create(
            parent=foreign_parent,
            student=self.student,
            relationship=ParentStudent.Relationship.OTHER,
        )

        unlinked_user = User.objects.create_user(
            username="unlinkedaddressparent",
            email="unlinked-parent@example.com",
            password="pass12345",
            role="parent",
            organization=self.organization,
        )
        ParentProfile.objects.create(user=unlinked_user)

        self.client.force_authenticate(user=self.student_user)
        response = self.client.get("/api/accounts/student/profile/")

        self.assertEqual(response.status_code, 200)
        parents = response.data["parents"]
        self.assertEqual(len(parents), 2)
        self.assertEqual(
            {(parent["name"], parent["relationship"]) for parent in parents},
            {("Address Parent", "guardian"), ("Second Parent", "mother")},
        )
        guardian = next(
            parent for parent in parents
            if parent["relationship"] == "guardian"
        )
        self.assertEqual(guardian["relationship_label"], "Guardian")
        self.assertEqual(guardian["phone"], "9876543210")
        self.assertEqual(guardian["occupation"], "Engineer")
        self.assertEqual(guardian["email"], "parent-address@example.com")
        self.assertNotIn("password", guardian)

    def test_student_profile_without_linked_parent_returns_empty_list(self):
        ParentStudent.objects.filter(student=self.student).delete()
        self.client.force_authenticate(user=self.student_user)

        response = self.client.get("/api/accounts/student/profile/")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["parents"], [])

    def test_parent_cannot_open_student_profile(self):
        self.client.force_authenticate(user=self.parent_user)

        response = self.client.get("/api/accounts/student/profile/")

        self.assertEqual(response.status_code, 403)


class TeacherDashboardAssignedClassStudentCountTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.organization = Organization.objects.create(
            name="Teacher Dashboard College",
            code="TDC",
        )
        self.session = AcademicSession.objects.create(
            organization=self.organization,
            name="2026-27",
            start_date=date(2026, 6, 1),
            end_date=date(2027, 5, 31),
            is_active=True,
        )
        self.classroom = ClassRoom.objects.create(
            organization=self.organization,
            academic_session=self.session,
            name="Class 10",
        )
        self.section = Section.objects.create(
            organization=self.organization,
            classroom=self.classroom,
            name="A",
        )
        self.maths = Subject.objects.create(
            organization=self.organization,
            classroom=self.classroom,
            name="Maths",
            code="MATH",
        )
        self.teacher_user = User.objects.create_user(
            username="teacherd01",
            email="teacherd@example.com",
            password="pass12345",
            role="teacher",
            organization=self.organization,
        )
        self.teacher = TeacherProfile.objects.create(
            user=self.teacher_user,
            employee_id="TD-001",
        )
        TeacherAssignment.objects.create(
            teacher=self.teacher,
            subject=self.maths,
            section=self.section,
            is_active=True,
        )

        self.students = []
        for index in range(3):
            user = User.objects.create_user(
                username=f"studentd{index + 1:02d}",
                email=f"studentd{index + 1}@example.com",
                password="pass12345",
                role="student",
                organization=self.organization,
            )
            student = StudentProfile.objects.create(
                user=user,
                admission_number=f"TD-ADM-{index + 1}",
            )
            StudentEnrollment.objects.create(
                student=student,
                section=self.section,
                roll_number=f"TDC-{index + 1:03d}",
                is_active=True,
            )
            self.students.append(student)

        self.client.force_authenticate(user=self.teacher_user)

    def test_dashboard_returns_total_students_for_each_assigned_class(self):
        response = self.client.get(
            "/api/accounts/teacher/dashboard/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["assigned_classes"]), 1)

        class_data = response.data["assigned_classes"][0]
        self.assertEqual(class_data["classroom_name"], "Class 10")
        self.assertEqual(class_data["sections"], ["A"])
        self.assertEqual(class_data["subjects"], ["Maths"])
        self.assertEqual(class_data["total_students"], 3)

    def test_dashboard_student_count_respects_subject_exclusions(self):
        SubjectStudentAccess.objects.create(
            subject=self.maths,
            student=self.students[0],
            is_enrolled=False,
        )

        response = self.client.get(
            "/api/accounts/teacher/dashboard/"
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.data["assigned_classes"][0]["total_students"],
            2,
        )


class StudentProfilePictureTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.media_root = tempfile.mkdtemp()
        self.media_override = override_settings(
            MEDIA_ROOT=self.media_root
        )
        self.media_override.enable()
        self.addCleanup(self.media_override.disable)
        self.addCleanup(shutil.rmtree, self.media_root)

        self.organization = Organization.objects.create(
            name="Profile Picture College",
            code="PIC",
        )
        self.student_user = User.objects.create_user(
            username="picturestudent01",
            email="picture-student@example.com",
            password="pass12345",
            first_name="Picture",
            last_name="Student",
            role="student",
            organization=self.organization,
        )
        self.student = StudentProfile.objects.create(
            user=self.student_user,
            admission_number="PIC-001",
        )
        self.teacher_user = User.objects.create_user(
            username="pictureteacher01",
            email="picture-teacher@example.com",
            password="pass12345",
            role="teacher",
            organization=self.organization,
        )

    def png_file(self, name="avatar.png"):
        return SimpleUploadedFile(
            name,
            base64.b64decode(
                "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwC"
                "AAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="
            ),
            content_type="image/png",
        )

    def test_student_can_upload_own_profile_picture(self):
        self.client.force_authenticate(user=self.student_user)

        response = self.client.patch(
            "/api/accounts/student/profile/",
            {"profile_picture": self.png_file()},
            format="multipart",
        )

        self.assertEqual(response.status_code, 200)
        self.student.refresh_from_db()
        self.assertTrue(self.student.profile_picture.name)
        self.assertIn(
            "/media/students/profile_pictures/",
            response.data["profile_picture"],
        )

        profile_response = self.client.get(
            "/api/accounts/student/profile/"
        )
        self.assertEqual(profile_response.status_code, 200)
        self.assertEqual(
            profile_response.data["profile"]["profile_picture"],
            response.data["profile_picture"],
        )

    def test_invalid_profile_picture_is_rejected(self):
        self.client.force_authenticate(user=self.student_user)

        response = self.client.patch(
            "/api/accounts/student/profile/",
            {
                "profile_picture": SimpleUploadedFile(
                    "avatar.txt",
                    b"not-an-image",
                    content_type="text/plain",
                )
            },
            format="multipart",
        )

        self.assertEqual(response.status_code, 400)
        self.student.refresh_from_db()
        self.assertFalse(self.student.profile_picture)

    def test_non_student_cannot_upload_student_profile_picture(self):
        self.client.force_authenticate(user=self.teacher_user)

        response = self.client.patch(
            "/api/accounts/student/profile/",
            {"profile_picture": self.png_file()},
            format="multipart",
        )

        self.assertEqual(response.status_code, 403)

    def test_student_login_returns_profile_picture(self):
        self.student.profile_picture = self.png_file()
        self.student.save(update_fields=["profile_picture"])

        response = self.client.post(
            "/api/accounts/student/login/",
            {
                "username": self.student_user.username,
                "password": "pass12345",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.assertIn(
            "/media/students/profile_pictures/",
            response.data["user"]["profile_picture"],
        )


class OrganizationBrandingPortalTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.organization = Organization.objects.create(
            name="Brand College",
            code="BRAND",
            primary_color="#123456",
            secondary_color="#654321",
        )

    def test_student_teacher_parent_can_read_their_organization_branding(self):
        roles = [
            ("student", "brand-student"),
            ("teacher", "brand-teacher"),
            ("parent", "brand-parent"),
            ("college_admin", "brand-admin"),
        ]

        for role, username in roles:
            with self.subTest(role=role):
                user = User.objects.create_user(
                    username=username,
                    email=f"{username}@example.com",
                    password="pass12345",
                    role=role,
                    organization=self.organization,
                )
                self.client.force_authenticate(user=user)

                response = self.client.get(
                    "/api/accounts/organization-branding/"
                )

                self.assertEqual(response.status_code, 200)
                self.assertEqual(response.data["name"], "Brand College")
                self.assertEqual(response.data["code"], "BRAND")
                self.assertEqual(response.data["logo"], "")

    def test_user_cannot_read_branding_without_organization(self):
        platform_admin = User.objects.create_superuser(
            username="branding-platform-admin",
            email="branding-platform@example.com",
            password="pass12345",
        )
        self.client.force_authenticate(user=platform_admin)

        response = self.client.get(
            "/api/accounts/organization-branding/"
        )

        self.assertEqual(response.status_code, 404)



class CollegeAdminTeacherEmployeeIdGenerationTests(TestCase):
    def setUp(self):
        self.client = APIClient()
        self.organization = Organization.objects.create(
            name="Employee ID College",
            code="EID",
        )
        self.admin = User.objects.create_user(
            username="employee-id-admin",
            email="employee-id-admin@example.com",
            password="pass12345",
            role="college_admin",
            organization=self.organization,
        )
        self.client.force_authenticate(user=self.admin)
        self.url = "/api/accounts/college-admin/teachers/"

    def create_teacher(self, email, **overrides):
        payload = {
            "first_name": "Pardeep",
            "last_name": "Singh",
            "email": email,
            "password": "pass12345",
            "phone": "9876543210",
            "employee_id_auto": True,
        }
        payload.update(overrides)
        return self.client.post(
            self.url,
            payload,
            format="json",
        )

    def test_teacher_requires_valid_phone_on_create_and_activation(self):
        for phone in ("", "12345", "12345678", "123456789", "22222222222", "abc"):
            with self.subTest(phone=phone):
                response = self.create_teacher("invalid-phone@example.com", phone=phone)
                self.assertEqual(response.status_code, 400, response.data)
        response = self.create_teacher("valid-phone@example.com", phone="14165551234")
        self.assertEqual(response.status_code, 201, response.data)
        teacher = User.objects.get(pk=response.data["teacher"]["id"])
        url = f"{self.url}{teacher.pk}/"
        teacher.is_active = False
        teacher.save(update_fields=["is_active"])
        teacher.teacher_profile.phone = ""
        teacher.teacher_profile.save(update_fields=["phone"])
        for activation in (True, "true", "1"):
            response = self.client.patch(url, {"is_active": activation}, format="json")
            self.assertEqual(response.status_code, 400, response.data)
            teacher.refresh_from_db()
            self.assertFalse(teacher.is_active)
        response = self.client.patch(url, {"is_active": True, "phone": "919876543210"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        teacher.refresh_from_db()
        self.assertTrue(teacher.is_active)

    def test_employee_id_auto_generates_from_teacher_name(self):
        first = self.create_teacher("pardeep-one@example.com")
        second = self.create_teacher("pardeep-two@example.com")

        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 201)

        first_teacher = User.objects.get(
            id=first.data["teacher"]["id"]
        )
        second_teacher = User.objects.get(
            id=second.data["teacher"]["id"]
        )

        self.assertEqual(
            first_teacher.teacher_profile.employee_id,
            "EMP-PS-01",
        )
        self.assertEqual(
            second_teacher.teacher_profile.employee_id,
            "EMP-PS-02",
        )

    def test_frontend_suggestion_is_ignored_when_auto_mode_is_enabled(self):
        response = self.create_teacher(
            "pardeep-auto@example.com",
            employee_id="SHOULD-NOT-BE-USED",
            employee_id_auto=True,
        )

        self.assertEqual(response.status_code, 201)
        teacher = User.objects.get(
            id=response.data["teacher"]["id"]
        )
        self.assertEqual(
            teacher.teacher_profile.employee_id,
            "EMP-PS-01",
        )

    def test_manual_employee_id_is_preserved_and_can_be_edited(self):
        response = self.create_teacher(
            "manual-id@example.com",
            employee_id="EMP101",
            employee_id_auto=False,
        )

        self.assertEqual(response.status_code, 201)
        teacher_id = response.data["teacher"]["id"]

        teacher = User.objects.get(id=teacher_id)
        self.assertEqual(
            teacher.teacher_profile.employee_id,
            "EMP101",
        )

        update = self.client.patch(
            f"/api/accounts/college-admin/teachers/{teacher_id}/",
            {"employee_id": "FACULTY-2026-01"},
            format="json",
        )

        self.assertEqual(update.status_code, 200)
        teacher.teacher_profile.refresh_from_db()
        self.assertEqual(
            teacher.teacher_profile.employee_id,
            "FACULTY-2026-01",
        )

    def test_blank_employee_id_defaults_to_auto_generation(self):
        response = self.create_teacher(
            "blank-id@example.com",
            employee_id="",
        )

        self.assertEqual(response.status_code, 201)
        teacher = User.objects.get(
            id=response.data["teacher"]["id"]
        )
        self.assertEqual(
            teacher.teacher_profile.employee_id,
            "EMP-PS-01",
        )
