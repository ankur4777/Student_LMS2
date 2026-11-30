from io import BytesIO
from tempfile import TemporaryDirectory

from PIL import Image
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from accounts.models import User, ParentProfile, StudentProfile
from academics.models import ParentStudent
from institutions.models import Organization


class ParentProfileIntegrityTests(TestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Parent QA College", code="PQA")
        self.other = Organization.objects.create(name="Other College", code="PQA-OTHER")
        self.parent = User.objects.create_user(username="pqa-parent", email="pqa@example.com",
            first_name="Amrita", last_name="Singh", role="parent", organization=self.org)
        self.profile = ParentProfile.objects.create(user=self.parent, phone="9876543210")
        self.child = User.objects.create_user(username="pqa-private-login", first_name="Aarav",
            email="child@example.com", role="student", organization=self.org)
        self.student = StudentProfile.objects.create(user=self.child, admission_number="PQA-001")
        self.link = ParentStudent.objects.create(parent=self.profile, student=self.student, relationship="legal_guardian")
        self.client = APIClient()
        self.client.force_authenticate(self.parent)
        self.url = "/api/accounts/parent/profile/"

    def test_child_directory_omits_username_and_labels_relationship(self):
        response = self.client.get("/api/accounts/parent/children/")
        self.assertEqual(response.status_code, 200)
        child = response.data["children"][0]
        self.assertNotIn("username", child)
        self.assertEqual(child["admission_number"], "PQA-001")
        self.assertEqual(child["relationship_label"], "Legal Guardian")
        self.child.first_name = ""
        self.child.save(update_fields=["first_name"])
        response = self.client.get("/api/accounts/parent/children/")
        self.assertNotIn(self.child.username, response.data["children"][0]["name"])
        self.link.relationship = "guardian"
        self.link.save(update_fields=["relationship"])
        self.assertEqual(self.client.get("/api/accounts/parent/children/").data["children"][0]["relationship_label"], "Guardian")

    def test_foreign_child_not_exposed(self):
        user = User.objects.create_user(username="foreign-child-pqa", role="student", organization=self.other)
        profile = StudentProfile.objects.create(user=user, admission_number="PQA-OTHER")
        ParentStudent.objects.create(parent=self.profile, student=profile)
        ids = [row["student_profile_id"] for row in self.client.get("/api/accounts/parent/children/").data["children"]]
        self.assertEqual(ids, [self.student.pk])

    def test_self_service_updates_only_own_allowed_fields(self):
        response = self.client.patch(self.url, {"first_name":"Amrita", "last_name":"Kaur",
            "phone":"61412345678", "occupation":"Marketing"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["profile"]["name"], "Amrita Kaur")
        self.assertEqual(response.data["profile"]["occupation"], "Marketing")
        self.assertEqual(self.client.get(self.url).data["profile"]["phone"], "61412345678")
        for payload in ({"first_name":"dummy"}, {"phone":"9999"}, {"occupation":"placeholder"},
                        {"email":"other@example.com"}, {"role":"college_admin"}, {"student_id":self.student.pk}):
            self.assertEqual(self.client.patch(self.url, payload, format="json").status_code, 400)
        self.parent.refresh_from_db()
        self.assertEqual(self.parent.email, "pqa@example.com")
        self.client.force_authenticate(self.child)
        self.assertEqual(self.client.patch(self.url, {"occupation":"Teacher"}, format="json").status_code, 403)

    def test_picture_upload_and_removal(self):
        with TemporaryDirectory() as directory, override_settings(MEDIA_ROOT=directory):
            invalid = SimpleUploadedFile("fake.png", b"not an image", content_type="image/png")
            self.assertEqual(self.client.patch(self.url, {"profile_picture":invalid}, format="multipart").status_code, 400)
            buffer = BytesIO()
            Image.new("RGB", (10, 10)).save(buffer, format="PNG")
            image = SimpleUploadedFile("avatar.png", buffer.getvalue(), content_type="image/png")
            response = self.client.patch(self.url, {"profile_picture":image}, format="multipart")
            self.assertEqual(response.status_code, 200, response.data)
            self.assertTrue(response.data["profile"]["profile_picture"].endswith(".jpg"))
            self.profile.refresh_from_db()
            old_name = self.profile.profile_picture.name
            storage = self.profile.profile_picture.storage
            self.assertTrue(storage.exists(old_name))
            with self.captureOnCommitCallbacks(execute=True):
                response = self.client.patch(self.url, {"remove_picture":True}, format="json")
            self.assertEqual(response.status_code, 200, response.data)
            self.assertEqual(response.data["profile"]["profile_picture"], "")
            self.assertFalse(storage.exists(old_name))
