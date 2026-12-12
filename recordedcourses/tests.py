from datetime import time, timedelta
from decimal import Decimal
import tempfile
from pathlib import Path

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from accounts.models import (
    ParentProfile,
    StudentProfile,
    TeacherProfile,
    User,
)
from academics.models import (
    AcademicSession,
    ClassRoom,
    ParentStudent,
    Section,
    StudentEnrollment,
    Subject,
    TeacherAssignment,
)
from institutions.models import Organization
from liveclasses.models import LiveClass, LiveClassRecording
from recordedcourses.progress import video_revision
from recordedcourses.models import (
    RecordedClassAccess,
    RecordedClassPurchase,
    RecordedCourse,
    RecordedCourseAccess,
    RecordedCoursePurchase,
    RecordedLesson,
    RecordedModule,
    RecordedLessonProgress,
    RecordedModuleQuiz,
    RecordedQuizAttempt,
    RecordedModuleMaterial,
    RecordedFinalExam,
    RecordedFinalExamAttempt,
    RecordedCourseCertificate,
)


class CollegeAdminRecordedCourseAPITests(APITestCase):
    def setUp(self):
        self.org_a = Organization.objects.create(name="College A", code="CA")
        self.org_b = Organization.objects.create(name="College B", code="CB")

        self.admin_a = User.objects.create_user(
            username="admin_a", password="pass12345", role="college_admin", organization=self.org_a
        )
        self.admin_b = User.objects.create_user(
            username="admin_b", password="pass12345", role="college_admin", organization=self.org_b
        )
        self.student = User.objects.create_user(
            username="student_a", password="pass12345", role="student", organization=self.org_a
        )
        self.parent = User.objects.create_user(
            username="parent_a", password="pass12345", role="parent", organization=self.org_a
        )
        self.teacher = User.objects.create_user(
            username="teacher_a", password="pass12345", role="teacher", organization=self.org_a
        )

        self.course_a = RecordedCourse.objects.create(
            organization=self.org_a, title="Python", price="4999.00", access_duration_days=180
        )
        self.course_b = RecordedCourse.objects.create(
            organization=self.org_b, title="Data Science", price="6999.00", access_duration_days=180
        )

        self.list_url = "/api/recorded-courses/college-admin/courses/"

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    def test_college_admin_lists_only_own_organization_courses(self):
        self.authenticate(self.admin_a)
        response = self.client.get(self.list_url)
        self.assertEqual(response.status_code, 200)
        ids = [item["id"] for item in response.data["courses"]]
        self.assertIn(self.course_a.id, ids)
        self.assertNotIn(self.course_b.id, ids)

    def test_college_admin_can_create_course_only_in_own_organization(self):
        self.authenticate(self.admin_a)
        response = self.client.post(
            self.list_url,
            {"title": "Django", "description": "Backend course", "price": "3999.00", "access_duration_days": 90},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        created = RecordedCourse.objects.get(id=response.data["course"]["id"])
        self.assertEqual(created.organization, self.org_a)

    def test_course_thumbnail_upload_and_replacement(self):
        from io import BytesIO
        from PIL import Image

        def image():
            data = BytesIO()
            Image.new("RGB", (32, 24), "blue").save(data, format="PNG")
            return SimpleUploadedFile("cover.png", data.getvalue(), content_type="image/png")

        self.authenticate(self.admin_a)
        with tempfile.TemporaryDirectory() as media, override_settings(MEDIA_ROOT=media):
            response = self.client.post(self.list_url, {
                "title": "Course With Cover", "price": "100.00",
                "access_duration_days": "90", "thumbnail_image": image(),
            }, format="multipart")
            self.assertEqual(response.status_code, 201)
            course = RecordedCourse.objects.get(pk=response.data["course"]["id"])
            self.assertFalse(course.is_active)
            self.assertTrue(course.thumbnail_image.name.endswith(".jpg"))
            self.assertEqual(response.data["course"]["thumbnail_url"], course.thumbnail_image.url)
            self.assertTrue(course.thumbnail_image.storage.exists(course.thumbnail_image.name))
            old = course.thumbnail_image.name
            url = f"{self.list_url}{course.pk}/"
            self.authenticate(self.admin_b)
            self.assertEqual(self.client.patch(url, {"thumbnail_image": image()}, format="multipart").status_code, 404)
            self.authenticate(self.admin_a)
            self.assertEqual(self.client.patch(url, {"thumbnail_image": image()}, format="multipart").status_code, 200)
            course.refresh_from_db()
            self.assertNotEqual(course.thumbnail_image.name, old)
            self.assertEqual(self.client.get(url).data["course"]["thumbnail_url"], course.thumbnail_image.url)
            invalid = self.client.post(self.list_url, {
                "title": "Invalid Cover", "price": "100", "thumbnail_image": SimpleUploadedFile("fake.png", b"not an image", content_type="image/png"),
            }, format="multipart")
            self.assertEqual(invalid.status_code, 400)
            self.assertIn("thumbnail_image", invalid.data)
            self.assertFalse(RecordedCourse.objects.filter(title="Invalid Cover").exists())

    def test_new_course_defaults_to_inactive_and_cannot_activate_without_lessons(self):
        self.authenticate(self.admin_a)
        create = self.client.post(
            self.list_url,
            {"title": "Pending Video", "price": "1999.00", "access_duration_days": 30},
            format="json",
        )
        self.assertEqual(create.status_code, 201)
        course = RecordedCourse.objects.get(pk=create.data["course"]["id"])
        self.assertFalse(course.is_active)

        activate = self.client.patch(
            f"/api/recorded-courses/college-admin/courses/{course.id}/",
            {"is_active": True}, format="json",
        )
        self.assertEqual(activate.status_code, 400)
        course.refresh_from_db()
        self.assertFalse(course.is_active)

        create_active = self.client.post(
            self.list_url,
            {"title": "Empty Published Video", "price": "1999.00", "access_duration_days": 30, "is_active": True},
            format="json",
        )
        self.assertEqual(create_active.status_code, 400)
        self.assertFalse(RecordedCourse.objects.filter(title="Empty Published Video").exists())

    def test_cross_organization_course_id_tampering_returns_not_found(self):
        self.authenticate(self.admin_a)
        url = f"/api/recorded-courses/college-admin/courses/{self.course_b.id}/"
        self.assertEqual(self.client.get(url).status_code, 404)
        self.assertEqual(self.client.patch(url, {"title": "Hacked"}, format="json").status_code, 404)
        self.course_b.refresh_from_db()
        self.assertEqual(self.course_b.title, "Data Science")

    def test_non_college_admin_roles_cannot_use_course_collection(self):
        for user in (self.student, self.parent, self.teacher):
            self.authenticate(user)
            self.assertEqual(self.client.get(self.list_url).status_code, 403)
            self.assertEqual(
                self.client.post(
                    self.list_url, {"title": "No", "price": "1.00", "access_duration_days": 30}, format="json"
                ).status_code,
                403,
            )

    def test_unauthenticated_course_request_is_rejected(self):
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(self.list_url).status_code, 401)

    def test_invalid_price_and_duration_are_rejected(self):
        self.authenticate(self.admin_a)
        response = self.client.post(
            self.list_url, {"title": "Invalid", "price": "-1", "access_duration_days": 0}, format="json"
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(RecordedCourse.objects.filter(organization=self.org_a, title="Invalid").exists())


@override_settings(PRIVATE_MEDIA_ROOT=Path(tempfile.gettempdir()) / "lms-recordedcourses-tests")
class CollegeAdminRecordedLessonAPITests(APITestCase):
    def setUp(self):
        self.org_a = Organization.objects.create(name="College A", code="LCA")
        self.org_b = Organization.objects.create(name="College B", code="LCB")
        self.admin_a = User.objects.create_user(
            username="lesson_admin_a", password="pass12345", role="college_admin", organization=self.org_a
        )
        self.admin_b = User.objects.create_user(
            username="lesson_admin_b", password="pass12345", role="college_admin", organization=self.org_b
        )
        self.student = User.objects.create_user(
            username="lesson_student", password="pass12345", role="student", organization=self.org_a
        )
        self.course_a = RecordedCourse.objects.create(
            organization=self.org_a, title="Course A", price="1000.00", access_duration_days=60
        )
        self.course_b = RecordedCourse.objects.create(
            organization=self.org_b, title="Course B", price="1000.00", access_duration_days=60
        )

    def video(self, name="lesson.mp4"):
        return SimpleUploadedFile(name, b"fake-video-content", content_type="video/mp4")

    def test_college_admin_can_upload_lesson_to_own_course(self):
        self.client.force_authenticate(user=self.admin_a)
        url = f"/api/recorded-courses/college-admin/courses/{self.course_a.id}/lessons/"
        response = self.client.post(
            url, {"title": "Lesson 1", "position": "1", "video": self.video()}, format="multipart"
        )
        self.assertEqual(response.status_code, 201)
        lesson = RecordedLesson.objects.get(id=response.data["lesson"]["id"])
        self.assertEqual(lesson.course.organization, self.org_a)

    def test_cross_organization_course_cannot_receive_lesson(self):
        self.client.force_authenticate(user=self.admin_a)
        url = f"/api/recorded-courses/college-admin/courses/{self.course_b.id}/lessons/"
        response = self.client.post(
            url, {"title": "Injected", "position": "1", "video": self.video()}, format="multipart"
        )
        self.assertEqual(response.status_code, 404)
        self.assertFalse(RecordedLesson.objects.filter(course=self.course_b, title="Injected").exists())

    def test_cross_organization_lesson_id_tampering_returns_not_found(self):
        lesson_b = RecordedLesson.objects.create(
            course=self.course_b, title="Private B", position=1, video=self.video("private-b.mp4")
        )
        self.client.force_authenticate(user=self.admin_a)
        url = f"/api/recorded-courses/college-admin/lessons/{lesson_b.id}/"
        response = self.client.patch(url, {"title": "Hacked"}, format="multipart")
        self.assertEqual(response.status_code, 404)
        lesson_b.refresh_from_db()
        self.assertEqual(lesson_b.title, "Private B")

    def test_lesson_positions_are_independent_per_module(self):
        self.client.force_authenticate(user=self.admin_a)
        first = RecordedModule.objects.create(course=self.course_a, title="HTML", position=1)
        second = RecordedModule.objects.create(course=self.course_a, title="Java", position=2)
        url = f"/api/recorded-courses/college-admin/courses/{self.course_a.id}/lessons/"
        for module in (first, second):
            response = self.client.post(
                url, {"title": "Lesson 5", "module_id": module.id,
                      "position": "5", "video": self.video()}, format="multipart"
            )
            self.assertEqual(response.status_code, 201, response.data)
        duplicate = self.client.post(
            url, {"title": "Duplicate", "module_id": second.id,
                  "position": "5", "video": self.video()}, format="multipart"
        )
        self.assertEqual(duplicate.status_code, 400)
        self.assertIn("position", duplicate.data)
        self.assertEqual(RecordedLesson.objects.filter(course=self.course_a, position=5).count(), 2)

    def test_duplicate_lesson_position_is_rejected(self):
        RecordedLesson.objects.create(
            course=self.course_a, title="Existing", position=1, video=self.video("existing.mp4")
        )
        self.client.force_authenticate(user=self.admin_a)
        url = f"/api/recorded-courses/college-admin/courses/{self.course_a.id}/lessons/"
        response = self.client.post(
            url, {"title": "Duplicate", "position": "1", "video": self.video("duplicate.mp4")}, format="multipart"
        )
        self.assertEqual(response.status_code, 400)
        self.assertFalse(RecordedLesson.objects.filter(course=self.course_a, title="Duplicate").exists())

    def test_student_cannot_upload_lesson(self):
        self.client.force_authenticate(user=self.student)
        url = f"/api/recorded-courses/college-admin/courses/{self.course_a.id}/lessons/"
        response = self.client.post(
            url, {"title": "No Access", "position": "1", "video": self.video()}, format="multipart"
        )
        self.assertEqual(response.status_code, 403)



class RecordedCoursePurchaseAccessSecurityTests(APITestCase):
    def setUp(self):
        self.org_a = Organization.objects.create(name="Purchase College A", code="PCA")
        self.org_b = Organization.objects.create(name="Purchase College B", code="PCB")

        self.admin_a = User.objects.create_user(
            username="purchase_admin_a", password="pass12345", role="college_admin", organization=self.org_a
        )
        self.admin_b = User.objects.create_user(
            username="purchase_admin_b", password="pass12345", role="college_admin", organization=self.org_b
        )
        self.student_user_a = User.objects.create_user(
            username="purchase_student_a", password="pass12345", role="student", organization=self.org_a
        )
        self.student_a = StudentProfile.objects.create(
            user=self.student_user_a, admission_number="PCA001"
        )
        self.other_student_user_a = User.objects.create_user(
            username="purchase_student_other", password="pass12345", role="student", organization=self.org_a
        )
        self.other_student_a = StudentProfile.objects.create(
            user=self.other_student_user_a, admission_number="PCA002"
        )
        self.student_user_b = User.objects.create_user(
            username="purchase_student_b", password="pass12345", role="student", organization=self.org_b
        )
        self.student_b = StudentProfile.objects.create(
            user=self.student_user_b, admission_number="PCB001"
        )
        self.parent_user_a = User.objects.create_user(
            username="purchase_parent_a", password="pass12345", role="parent", organization=self.org_a
        )
        self.parent_a = ParentProfile.objects.create(user=self.parent_user_a)
        ParentStudent.objects.create(parent=self.parent_a, student=self.student_a, relationship="guardian")
        self.teacher_a = User.objects.create_user(
            username="purchase_teacher_a", password="pass12345", role="teacher", organization=self.org_a
        )
        # Catalog/playback permissions require an active enrollment. Without
        # these fixtures every request fails 403 before tenant checks run.
        for org, students in (
            (self.org_a, [self.student_a, self.other_student_a]),
            (self.org_b, [self.student_b]),
        ):
            academic_session = AcademicSession.objects.create(
                organization=org,
                name="Purchase Session",
                start_date=timezone.localdate(),
                end_date=timezone.localdate() + timedelta(days=365),
            )
            classroom = ClassRoom.objects.create(
                organization=org,
                academic_session=academic_session,
                name="Purchase Class",
            )
            section = Section.objects.create(
                organization=org, classroom=classroom, name="A",
            )
            for index, student in enumerate(students, start=1):
                StudentEnrollment.objects.create(
                    student=student, section=section, roll_number=str(index),
                )

        self.course_a = RecordedCourse.objects.create(
            organization=self.org_a, title="Purchase Python", price="2500.00", access_duration_days=90
        )
        self.inactive_course_a = RecordedCourse.objects.create(
            organization=self.org_a, title="Hidden Course", price="1000.00", access_duration_days=30, is_active=False
        )
        self.course_b = RecordedCourse.objects.create(
            organization=self.org_b, title="Purchase Data", price="3500.00", access_duration_days=90
        )

    def test_payment_proof_upload_and_preview_are_private_and_do_not_grant_access(self):
        from io import BytesIO
        from PIL import Image
        from django.core.files.storage import FileSystemStorage
        from unittest.mock import patch
        purchase = RecordedCoursePurchase.objects.create(
            organization=self.org_a, course=self.course_a, student=self.student_a,
            buyer_type="student", purchased_by_student=self.student_a, amount=self.course_a.price,
        )
        url = f"/api/recorded-courses/purchase-proofs/course/{purchase.pk}/"
        buffer = BytesIO()
        Image.new("RGB", (2, 2)).save(buffer, format="PNG")
        payload = buffer.getvalue()

        def upload():
            return self.client.post(url, {"proof_document": SimpleUploadedFile("proof.png", payload, content_type="image/png")}, format="multipart")

        field = RecordedCoursePurchase._meta.get_field("proof_document")
        with tempfile.TemporaryDirectory() as tmp, patch.object(field, "storage", FileSystemStorage(location=tmp)):
            self.client.force_authenticate(self.other_student_user_a)
            self.assertEqual(upload().status_code, 404)
            self.client.force_authenticate(self.student_user_a)
            bad = self.client.post(url, {"proof_document": SimpleUploadedFile("fake.png", b"<html>bad</html>", content_type="image/png")}, format="multipart")
            self.assertEqual(bad.status_code, 400)
            self.assertEqual(upload().status_code, 200)
            self.assertEqual(upload().status_code, 409)
            purchase.refresh_from_db()
            self.assertTrue(purchase.proof_document)
            self.assertEqual(purchase.status, "pending")
            self.assertFalse(RecordedCourseAccess.objects.filter(purchase=purchase).exists())
            self.assertEqual(self.client.get(url).status_code, 403)
            self.client.force_authenticate(self.admin_b)
            self.assertEqual(self.client.get(url).status_code, 404)
            self.client.force_authenticate(self.admin_a)
            response = self.client.get(url)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response["Content-Type"], "image/png")
            self.assertEqual(response["Cache-Control"], "private, no-store")
            self.assertEqual(b"".join(response.streaming_content), payload)
            response.close()

    def test_reject_pending_course_purchase_preserves_records_and_tenant_isolation(self):
        purchase = RecordedCoursePurchase.objects.create(
            organization=self.org_a,
            course=self.course_a,
            student=self.student_a,
            buyer_type=RecordedCoursePurchase.BuyerType.STUDENT,
            purchased_by_student=self.student_a,
            amount=self.course_a.price,
        )
        url = f"/api/recorded-courses/college-admin/purchases/{purchase.id}/reject/"
        self.client.force_authenticate(user=self.admin_b)
        self.assertEqual(self.client.post(url).status_code, 404)
        self.client.force_authenticate(user=self.admin_a)
        self.assertEqual(self.client.post(url).status_code, 200)
        purchase.refresh_from_db()
        self.assertEqual(purchase.status, RecordedCoursePurchase.Status.FAILED)
        self.assertEqual(self.client.post(url).status_code, 400)
        self.assertTrue(RecordedCoursePurchase.objects.filter(pk=purchase.id).exists())

    def test_student_catalog_contains_only_active_same_org_courses(self):
        self.client.force_authenticate(user=self.student_user_a)
        response = self.client.get("/api/recorded-courses/student/catalog/")
        self.assertEqual(response.status_code, 200)
        ids = [course["id"] for course in response.data["courses"]]
        self.assertIn(self.course_a.id, ids)
        self.assertNotIn(self.inactive_course_a.id, ids)
        self.assertNotIn(self.course_b.id, ids)

    def test_student_purchase_uses_authenticated_student_and_server_price(self):
        self.client.force_authenticate(user=self.student_user_a)
        response = self.client.post(
            "/api/recorded-courses/student/purchases/",
            {"course_id": self.course_a.id, "student_id": self.other_student_a.id, "amount": "1.00", "status": "paid"},
            format="json",
        )
        self.assertEqual(response.status_code, 201)
        purchase = RecordedCoursePurchase.objects.get(id=response.data["purchase"]["id"])
        self.assertEqual(purchase.student, self.student_a)
        self.assertEqual(purchase.purchased_by_student, self.student_a)
        self.assertEqual(purchase.amount, Decimal("2500.00"))
        self.assertEqual(purchase.status, RecordedCoursePurchase.Status.PENDING)
        self.assertFalse(RecordedCourseAccess.objects.filter(purchase=purchase).exists())

    def test_student_cannot_purchase_cross_org_or_inactive_course(self):
        self.client.force_authenticate(user=self.student_user_a)
        cross = self.client.post(
            "/api/recorded-courses/student/purchases/", {"course_id": self.course_b.id}, format="json"
        )
        inactive = self.client.post(
            "/api/recorded-courses/student/purchases/", {"course_id": self.inactive_course_a.id}, format="json"
        )
        self.assertEqual(cross.status_code, 404)
        self.assertEqual(inactive.status_code, 404)

    def test_parent_catalog_returns_only_linked_same_org_child(self):
        self.client.force_authenticate(user=self.parent_user_a)
        response = self.client.get("/api/recorded-courses/parent/catalog/")
        self.assertEqual(response.status_code, 200)
        child_ids = [child["id"] for child in response.data["children"]]
        self.assertEqual(child_ids, [self.student_a.id])
        course_ids = [course["id"] for course in response.data["courses"]]
        self.assertIn(self.course_a.id, course_ids)
        self.assertNotIn(self.course_b.id, course_ids)

    def test_parent_can_purchase_only_for_linked_child(self):
        self.client.force_authenticate(user=self.parent_user_a)
        allowed = self.client.post(
            "/api/recorded-courses/parent/purchases/",
            {"course_id": self.course_a.id, "student_id": self.student_a.id, "amount": "1.00", "status": "paid"},
            format="json",
        )
        self.assertEqual(allowed.status_code, 201)
        purchase = RecordedCoursePurchase.objects.get(id=allowed.data["purchase"]["id"])
        self.assertEqual(purchase.student, self.student_a)
        self.assertEqual(purchase.purchased_by_parent, self.parent_a)
        self.assertEqual(purchase.amount, Decimal("2500.00"))
        self.assertEqual(purchase.status, RecordedCoursePurchase.Status.PENDING)

        blocked = self.client.post(
            "/api/recorded-courses/parent/purchases/",
            {"course_id": self.course_a.id, "student_id": self.other_student_a.id},
            format="json",
        )
        self.assertEqual(blocked.status_code, 403)

        cross_org = self.client.post(
            "/api/recorded-courses/parent/purchases/",
            {"course_id": self.course_a.id, "student_id": self.student_b.id},
            format="json",
        )
        self.assertEqual(cross_org.status_code, 403)

    def test_wrong_roles_and_anonymous_are_rejected(self):
        self.client.force_authenticate(user=self.teacher_a)
        self.assertEqual(self.client.get("/api/recorded-courses/student/catalog/").status_code, 403)
        self.assertEqual(self.client.get("/api/recorded-courses/parent/catalog/").status_code, 403)
        self.assertEqual(self.client.get("/api/recorded-courses/college-admin/purchases/").status_code, 403)
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get("/api/recorded-courses/student/catalog/").status_code, 401)
        self.assertEqual(self.client.get("/api/recorded-courses/parent/catalog/").status_code, 401)

    def test_college_admin_lists_only_own_org_purchases(self):
        own = RecordedCoursePurchase.objects.create(
            organization=self.org_a,
            course=self.course_a,
            student=self.student_a,
            buyer_type=RecordedCoursePurchase.BuyerType.STUDENT,
            purchased_by_student=self.student_a,
            amount=self.course_a.price,
        )
        other = RecordedCoursePurchase.objects.create(
            organization=self.org_b,
            course=self.course_b,
            student=self.student_b,
            buyer_type=RecordedCoursePurchase.BuyerType.STUDENT,
            purchased_by_student=self.student_b,
            amount=self.course_b.price,
        )
        self.client.force_authenticate(user=self.admin_a)
        response = self.client.get("/api/recorded-courses/college-admin/purchases/")
        self.assertEqual(response.status_code, 200)
        ids = [purchase["id"] for purchase in response.data["purchases"]]
        self.assertIn(own.id, ids)
        self.assertNotIn(other.id, ids)

    def test_cross_org_admin_cannot_verify_purchase(self):
        purchase = RecordedCoursePurchase.objects.create(
            organization=self.org_a,
            course=self.course_a,
            student=self.student_a,
            buyer_type=RecordedCoursePurchase.BuyerType.STUDENT,
            purchased_by_student=self.student_a,
            amount=self.course_a.price,
        )
        self.client.force_authenticate(user=self.admin_b)
        response = self.client.post(
            f"/api/recorded-courses/college-admin/purchases/{purchase.id}/verify/",
            {"payment_method": "cash", "payment_reference": "NOPE"},
            format="json",
        )
        self.assertEqual(response.status_code, 404)
        purchase.refresh_from_db()
        self.assertEqual(purchase.status, RecordedCoursePurchase.Status.PENDING)
        self.assertFalse(RecordedCourseAccess.objects.filter(purchase=purchase).exists())

    def test_verification_marks_paid_and_grants_correct_access(self):
        purchase = RecordedCoursePurchase.objects.create(
            organization=self.org_a,
            course=self.course_a,
            student=self.student_a,
            buyer_type=RecordedCoursePurchase.BuyerType.STUDENT,
            purchased_by_student=self.student_a,
            amount=self.course_a.price,
        )
        self.client.force_authenticate(user=self.admin_a)
        response = self.client.post(
            f"/api/recorded-courses/college-admin/purchases/{purchase.id}/verify/",
            {"payment_method": "cash", "payment_reference": "RC-1001"},
            format="json",
        )
        self.assertEqual(response.status_code, 200)
        purchase.refresh_from_db()
        self.assertEqual(purchase.status, RecordedCoursePurchase.Status.PAID)
        self.assertEqual(purchase.payment_method, "cash")
        access = RecordedCourseAccess.objects.get(purchase=purchase)
        self.assertEqual(access.organization, self.org_a)
        self.assertEqual(access.course, self.course_a)
        self.assertEqual(access.student, self.student_a)
        self.assertTrue(access.has_access)
        self.assertIsNotNone(access.expires_at)

    def test_upi_purchase_requires_valid_12_digit_reference(self):
        purchase = RecordedCoursePurchase.objects.create(
            organization=self.org_a,
            course=self.course_a,
            student=self.student_a,
            buyer_type=RecordedCoursePurchase.BuyerType.STUDENT,
            purchased_by_student=self.student_a,
            amount=self.course_a.price,
        )
        self.client.force_authenticate(user=self.admin_a)
        url = f"/api/recorded-courses/college-admin/purchases/{purchase.id}/verify/"
        invalid = self.client.post(
            url, {"payment_method": "upi", "payment_reference": "89898"},
            format="json",
        )
        self.assertEqual(invalid.status_code, 400)
        purchase.refresh_from_db()
        self.assertEqual(purchase.status, RecordedCoursePurchase.Status.PENDING)
        self.assertFalse(RecordedCourseAccess.objects.filter(purchase=purchase).exists())

        valid = self.client.post(
            url, {"payment_method": "upi", "payment_reference": "123456789012"},
            format="json",
        )
        self.assertEqual(valid.status_code, 200)
        self.assertTrue(RecordedCourseAccess.objects.filter(purchase=purchase).exists())

    def test_verification_requires_proof_or_reference_before_access(self):
        purchase = RecordedCoursePurchase.objects.create(
            organization=self.org_a, course=self.course_a, student=self.student_a,
            buyer_type=RecordedCoursePurchase.BuyerType.STUDENT,
            purchased_by_student=self.student_a, amount=self.course_a.price,
        )
        self.client.force_authenticate(user=self.admin_a)
        url = f"/api/recorded-courses/college-admin/purchases/{purchase.pk}/verify/"
        response = self.client.post(url, {"payment_method": "cash"}, format="json")
        self.assertEqual(response.status_code, 400)
        purchase.refresh_from_db()
        self.assertEqual(purchase.status, RecordedCoursePurchase.Status.PENDING)
        self.assertFalse(RecordedCourseAccess.objects.filter(purchase=purchase).exists())
        purchase.proof_document = "recorded-purchase-proofs/existing.pdf"
        purchase.save(update_fields=["proof_document"])
        approved = self.client.post(url, {"payment_method": "cash"}, format="json")
        self.assertEqual(approved.status_code, 200)

    def test_student_cannot_verify_own_purchase(self):
        purchase = RecordedCoursePurchase.objects.create(
            organization=self.org_a,
            course=self.course_a,
            student=self.student_a,
            buyer_type=RecordedCoursePurchase.BuyerType.STUDENT,
            purchased_by_student=self.student_a,
            amount=self.course_a.price,
        )
        self.client.force_authenticate(user=self.student_user_a)
        response = self.client.post(
            f"/api/recorded-courses/college-admin/purchases/{purchase.id}/verify/",
            {"payment_method": "cash"},
            format="json",
        )
        self.assertEqual(response.status_code, 403)
        purchase.refresh_from_db()
        self.assertEqual(purchase.status, RecordedCoursePurchase.Status.PENDING)



class RecordedCoursePlaybackSecurityTests(RecordedCoursePurchaseAccessSecurityTests):
    def setUp(self):
        super().setUp()
        self.lesson_a = RecordedLesson.objects.create(
            course=self.course_a,
            title="Secure Lesson A",
            position=1,
            video=SimpleUploadedFile("secure-a.mp4", b"secure-video-a", content_type="video/mp4"),
        )
        self.lesson_b = RecordedLesson.objects.create(
            course=self.course_b,
            title="Secure Lesson B",
            position=1,
            video=SimpleUploadedFile("secure-b.mp4", b"secure-video-b", content_type="video/mp4"),
        )

    def grant_access(self, student=None, course=None, **overrides):
        student = student or self.student_a
        course = course or self.course_a
        defaults = {
            "organization": course.organization,
            "course": course,
            "student": student,
            "starts_at": timezone.now() - timedelta(minutes=1),
            "expires_at": timezone.now() + timedelta(days=30),
            "is_active": True,
        }
        defaults.update(overrides)
        return RecordedCourseAccess.objects.create(**defaults)

    def test_valid_student_can_list_purchased_course_without_private_video_path(self):
        self.grant_access()
        self.client.force_authenticate(user=self.student_user_a)
        response = self.client.get("/api/recorded-courses/student/my-courses/")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(len(response.data["courses"]), 1)
        payload = response.data["courses"][0]
        self.assertEqual(payload["id"], self.course_a.id)
        self.assertEqual(payload["lessons"][0]["id"], self.lesson_a.id)
        self.assertNotIn("video", payload["lessons"][0])
        self.assertNotIn("video_url", payload["lessons"][0])
        self.assertNotIn("purchased_recorded_courses", str(response.data))

    def test_purchased_course_detail_exposes_only_modules_with_active_lessons(self):
        second = RecordedModule.objects.create(course=self.course_a, title="Second", position=2)
        first = RecordedModule.objects.create(course=self.course_a, title="First", position=1)
        hidden = RecordedModule.objects.create(course=self.course_a, title="Hidden", position=3)
        RecordedModule.objects.create(course=self.course_b, title="Other college", position=1)
        self.lesson_a.module = second
        self.lesson_a.save()
        first_lesson = RecordedLesson.objects.create(course=self.course_a, module=first, title="First lesson", position=2, video="first.mp4")
        legacy = RecordedLesson.objects.create(course=self.course_a, title="Legacy lesson", position=3, video="legacy.mp4")
        RecordedLesson.objects.create(course=self.course_a, module=hidden, title="Hidden lesson", position=4, video="hidden.mp4", is_active=False)
        self.grant_access()
        self.client.force_authenticate(user=self.student_user_a)
        url = f"/api/recorded-courses/student/my-courses/{self.course_a.id}/"
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        payload = response.data["course"]
        self.assertEqual([m["id"] for m in payload["modules"]], [first.id, second.id])
        self.assertEqual({l["id"]: l["module_id"] for l in payload["lessons"]}, {
            self.lesson_a.id: second.id, first_lesson.id: first.id, legacy.id: None,
        })
        self.assertNotIn("video", payload["lessons"][0])
        self.client.force_authenticate(user=self.other_student_user_a)
        self.assertEqual(self.client.get(url).status_code, 403)

    def test_progress_merges_watched_ranges_and_does_not_complete_by_seeking(self):
        access = self.grant_access()
        self.client.force_authenticate(user=self.student_user_a)
        url = f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/progress/"
        def report(position, ranges, duration=100):
            return self.client.post(url, {"video_revision": video_revision(self.lesson_a), "duration_seconds": duration, "position_seconds": position, "watched_ranges": ranges}, format="json")
        first = report(99, [[95, 99]])
        self.assertEqual(first.status_code, 200)
        self.assertFalse(first.data["progress"]["completed"])
        self.assertEqual(first.data["progress"]["watched_percent"], 4)
        second = report(50, [[0, 50]])
        self.assertEqual(second.data["progress"]["watched_percent"], 54)
        third = report(96, [[40, 96]])
        self.assertTrue(third.data["progress"]["completed"])
        self.assertEqual(report(5, [[0, 5]]).data["progress"]["watched_percent"], 100)
        self.assertEqual(report(10, [[0, 101]]).status_code, 400)
        self.assertEqual(report(10, [[0, 10]], duration=200).status_code, 400)
        detail = self.client.get(f"/api/recorded-courses/student/my-courses/{self.course_a.id}/")
        self.assertEqual(detail.data["course"]["lessons"][0]["progress"]["position_seconds"], 5)
        self.assertEqual(RecordedLessonProgress.objects.filter(access=access, lesson=self.lesson_a).count(), 1)

    def test_replaced_video_rejects_stale_progress(self):
        access = self.grant_access()
        self.client.force_authenticate(user=self.student_user_a)
        detail_url = f"/api/recorded-courses/student/my-courses/{self.course_a.id}/"
        url = f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/progress/"
        revision = self.client.get(detail_url).data["course"]["lessons"][0]["video_revision"]
        body = {"video_revision": revision, "duration_seconds": 100,
                "position_seconds": 100, "watched_ranges": [[0,100]]}
        self.assertEqual(self.client.post(url, body, format="json").status_code, 200)
        self.client.force_authenticate(user=self.admin_a)
        replaced = self.client.patch(f"/api/recorded-courses/college-admin/lessons/{self.lesson_a.id}/",
            {"video": SimpleUploadedFile("replacement.mp4", b"replacement", content_type="video/mp4")}, format="multipart")
        self.assertEqual(replaced.status_code, 200)
        self.assertFalse(RecordedLessonProgress.objects.filter(access=access, lesson=self.lesson_a).exists())
        self.client.force_authenticate(user=self.student_user_a)
        self.assertEqual(self.client.post(url, body, format="json").status_code, 409)
        self.assertFalse(RecordedLessonProgress.objects.filter(access=access, lesson=self.lesson_a).exists())
        updated = self.client.get(detail_url).data["course"]["lessons"][0]["video_revision"]
        self.assertNotEqual(revision, updated)
        self.assertEqual(self.client.post(url, {**body,"video_revision":updated}, format="json").status_code, 200)

    def test_drive_completion_is_explicit_and_scoped(self):
        self.lesson_a.video = ""
        self.lesson_a.video_url = "https://drive.google.com/file/d/abcdefghijk/view"
        self.lesson_a.save()
        self.grant_access()
        url = f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/progress/"
        data = {"action":"confirm_watched", "video_revision":video_revision(self.lesson_a)}
        self.client.force_authenticate(user=self.other_student_user_a)
        self.assertEqual(self.client.post(url, data, format="json").status_code, 403)
        self.client.force_authenticate(user=self.student_user_a)
        self.assertEqual(self.client.post(url, {**data,"video_revision":"stale"}, format="json").status_code, 409)
        self.assertEqual(self.client.post(url, {"video_revision":data["video_revision"],"duration_seconds":100,"position_seconds":100,"watched_ranges":[[0,100]]}, format="json").status_code, 400)
        response = self.client.post(url, data, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data["progress"]["completed"])
        self.assertEqual(response.data["progress"]["completion_method"], "self_reported")
        self.assertEqual(response.data["progress"]["watched_percent"], 0)
        self.lesson_a.video_url = "https://youtu.be/M7lc1UVf-VE"
        self.lesson_a.save()
        self.assertEqual(self.client.post(url, {**data,"video_revision":video_revision(self.lesson_a)}, format="json").status_code, 400)

    def test_external_lesson_playback_preserves_access_and_progress(self):
        self.lesson_a.video = ""
        self.lesson_a.video_url = "https://media.example.com/lesson.mp4"
        self.lesson_a.save()
        url = f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/play/"
        self.client.force_authenticate(user=self.student_user_a)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.grant_access()
        self.client.force_authenticate(user=self.other_student_user_a)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(user=self.student_user_a)
        response = self.client.get(url)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["video_url"], self.lesson_a.video_url)
        self.assertEqual(response["Cache-Control"], "private, no-store")
        detail = self.client.get(f"/api/recorded-courses/student/my-courses/{self.course_a.id}/")
        self.assertNotIn("video_url", detail.data["course"]["lessons"][0])
        progress_url = f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/progress/"
        report = {"video_revision":video_revision(self.lesson_a),"duration_seconds":100,"position_seconds":100,"watched_ranges":[[0,100]]}
        self.assertTrue(self.client.post(progress_url, report, format="json").data["progress"]["completed"])
        self.client.force_authenticate(user=self.admin_a)
        replacement = self.client.patch(f"/api/recorded-courses/college-admin/lessons/{self.lesson_a.id}/", {"video_url":"https://media.example.com/replacement.mp4"}, format="json")
        self.assertEqual(replacement.status_code, 200, replacement.data)
        self.assertFalse(RecordedLessonProgress.objects.filter(lesson=self.lesson_a).exists())
        self.client.force_authenticate(user=self.student_user_a)
        self.assertEqual(self.client.post(progress_url, report, format="json").status_code, 409)

    def test_progress_requires_own_active_access(self):
        access = self.grant_access()
        url = f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/progress/"
        data = {"video_revision": video_revision(self.lesson_a), "duration_seconds": 100, "position_seconds": 25, "watched_ranges": [[0, 25]]}
        self.client.force_authenticate(user=self.other_student_user_a)
        self.assertEqual(self.client.post(url, data, format="json").status_code, 403)
        self.client.force_authenticate(user=self.student_user_a)
        foreign = f"/api/recorded-courses/student/lessons/{self.lesson_b.id}/progress/"
        self.assertEqual(self.client.post(foreign, data, format="json").status_code, 404)
        self.assertEqual(self.client.post(url, data, format="json").status_code, 200)
        access.is_active = False
        access.save()
        self.assertEqual(self.client.post(url, data, format="json").status_code, 403)

    def test_student_quiz_unlock_grade_and_expiry(self):
        module = RecordedModule.objects.create(course=self.course_a, title="Quiz module", position=1)
        self.lesson_a.module = module
        self.lesson_a.save()
        quiz = RecordedModuleQuiz.objects.create(module=module, title="Quiz", passing_percent=100, max_attempts=2,
            questions=[{"prompt": "2+2?", "options": ["1","2","3","4"], "correct_index": 3}], is_published=True)
        access = self.grant_access()
        self.client.force_authenticate(user=self.student_user_a)
        url = f"/api/recorded-courses/student/my-courses/{self.course_a.id}/modules/{module.id}/quiz/"
        self.assertFalse(self.client.get(url).data["quiz"]["eligible"])
        self.assertEqual(self.client.post(url, {"action": "start"}, format="json").status_code, 403)
        RecordedLessonProgress.objects.create(access=access, lesson=self.lesson_a, completed_at=timezone.now())
        start = self.client.post(url, {"action": "start"}, format="json")
        self.assertEqual(start.status_code, 201)
        attempt = start.data["quiz"]["active_attempt"]
        self.assertNotIn("correct_index", str(start.data))
        self.assertEqual(self.client.post(url, {"action": "start"}, format="json").data["quiz"]["active_attempt"]["id"], attempt["id"])
        self.client.force_authenticate(user=self.other_student_user_a)
        self.assertEqual(self.client.post(url, {"action": "submit", "attempt_id": attempt["id"]}, format="json").status_code, 403)
        self.client.force_authenticate(user=self.student_user_a)
        self.assertEqual(self.client.post(url, {"action": "answer", "attempt_id": attempt["id"], "question_index": 0, "option_index": 4}, format="json").status_code, 400)
        RecordedQuizAttempt.objects.filter(pk=attempt["id"]).update(deadline=timezone.now()-timedelta(seconds=1))
        late = self.client.post(url, {"action": "answer", "attempt_id": attempt["id"], "question_index": 0, "option_index": 3}, format="json")
        self.assertFalse(late.data["quiz"]["results"][0]["passed"])
        self.assertEqual(late.data["quiz"]["remaining_attempts"], 1)
        second = self.client.post(url, {"action": "start"}, format="json").data["quiz"]["active_attempt"]
        quiz.questions = [{"prompt": "Changed", "options": ["1","2","3","4"], "correct_index": 0}]
        quiz.save()
        answer = self.client.post(url, {"action": "answer", "attempt_id": second["id"], "question_index": 0, "option_index": 3}, format="json")
        self.assertEqual(answer.status_code, 200)
        result = self.client.post(url, {"action": "submit", "attempt_id": second["id"]}, format="json")
        self.assertTrue(result.data["quiz"]["passed"])
        self.assertEqual(result.data["quiz"]["results"][-1]["score_percent"], 100)
        self.assertEqual(self.client.post(url, {"action": "start"}, format="json").status_code, 403)

    def test_sequential_modules_require_previous_lessons_and_published_quiz(self):
        first = RecordedModule.objects.create(course=self.course_a, title="First", position=1)
        second = RecordedModule.objects.create(course=self.course_a, title="Second", position=2)
        self.lesson_a.module = first
        self.lesson_a.save()
        next_lesson = RecordedLesson.objects.create(course=self.course_a, module=second, title="Second lesson", position=2,
            video=SimpleUploadedFile("second.mp4", b"second", content_type="video/mp4"))
        question = {"prompt": "2+2?", "options": ["1","2","3","4"], "correct_index": 3}
        quiz = RecordedModuleQuiz.objects.create(module=first, title="First quiz", questions=[question], is_published=True)
        RecordedModuleQuiz.objects.create(module=second, title="Second quiz", questions=[question], is_published=True)
        access = self.grant_access()
        self.client.force_authenticate(user=self.student_user_a)
        detail = f"/api/recorded-courses/student/my-courses/{self.course_a.id}/"
        first_quiz = f"{detail}modules/{first.id}/quiz/"
        next_quiz = f"{detail}modules/{second.id}/quiz/"
        play = f"/api/recorded-courses/student/lessons/{next_lesson.id}/play/"
        progress = f"/api/recorded-courses/student/lessons/{next_lesson.id}/progress/"
        body = {"video_revision": video_revision(next_lesson), "duration_seconds": 100, "position_seconds": 100, "watched_ranges": [[0,100]]}
        self.assertEqual([s["status"] for s in self.client.get(detail).data["course"]["module_states"]], ["available", "locked"])
        self.assertEqual(self.client.get(play).status_code, 403)
        self.assertEqual(self.client.post(progress, body, format="json").status_code, 403)
        self.assertEqual(self.client.get(next_quiz).status_code, 403)
        self.assertEqual(self.client.post(next_quiz, {"action":"start"}, format="json").status_code, 403)
        RecordedLessonProgress.objects.create(access=access, lesson=self.lesson_a, completed_at=timezone.now())
        self.assertEqual(self.client.get(play).status_code, 403)
        attempt = self.client.post(first_quiz, {"action":"start"}, format="json").data["quiz"]["active_attempt"]
        failed = self.client.post(first_quiz, {"action":"submit", "attempt_id":attempt["id"]}, format="json")
        self.assertFalse(failed.data["quiz"]["passed"])
        self.assertTrue(failed.data["module_states"][1]["locked"])
        attempt = self.client.post(first_quiz, {"action":"start"}, format="json").data["quiz"]["active_attempt"]
        self.client.post(first_quiz, {"action":"answer", "attempt_id":attempt["id"], "question_index":0, "option_index":3}, format="json")
        passed = self.client.post(first_quiz, {"action":"submit", "attempt_id":attempt["id"]}, format="json")
        self.assertEqual([s["status"] for s in passed.data["module_states"]], ["completed", "available"])
        response = self.client.get(play)
        self.assertEqual(response.status_code, 200)
        response.close()
        self.assertEqual(self.client.post(progress, body, format="json").status_code, 200)
        self.assertTrue(self.client.get(next_quiz).data["quiz"]["eligible"])

    def test_modules_without_published_quiz_unlock_after_video_completion(self):
        first = RecordedModule.objects.create(course=self.course_a, title="First", position=1)
        empty = RecordedModule.objects.create(course=self.course_a, title="Empty", position=2)
        second = RecordedModule.objects.create(course=self.course_a, title="Second", position=3)
        self.lesson_a.module = first
        self.lesson_a.save()
        RecordedModuleQuiz.objects.create(module=first, title="Draft")
        next_lesson = RecordedLesson.objects.create(course=self.course_a, module=second, title="Second", position=2, video="next.mp4")
        legacy = RecordedLesson.objects.create(course=self.course_a, title="Legacy", position=3, video="legacy.mp4")
        access = self.grant_access()
        self.client.force_authenticate(user=self.student_user_a)
        from .progression import module_is_unlocked
        self.assertTrue(module_is_unlocked(access, legacy.module_id))
        self.assertFalse(module_is_unlocked(access, next_lesson.module_id))
        RecordedLessonProgress.objects.create(access=access, lesson=self.lesson_a, completed_at=timezone.now())
        self.assertTrue(module_is_unlocked(access, next_lesson.module_id))
        detail = self.client.get(f"/api/recorded-courses/student/my-courses/{self.course_a.id}/")
        self.assertEqual([s["module_id"] for s in detail.data["course"]["module_states"]], [first.id, second.id])

    def test_study_materials_require_active_unlocked_course_access(self):
        from unittest.mock import patch
        from django.core.files.storage import FileSystemStorage
        first = RecordedModule.objects.create(course=self.course_a, title="First", position=1)
        second = RecordedModule.objects.create(course=self.course_a, title="Second", position=2)
        self.lesson_a.module = first
        self.lesson_a.save()
        RecordedLesson.objects.create(course=self.course_a, module=second, title="Second", position=2, video="second.mp4")
        field = RecordedModuleMaterial._meta.get_field("file")
        with tempfile.TemporaryDirectory() as tmp, patch.object(field, "storage", FileSystemStorage(location=tmp)):
            material = RecordedModuleMaterial.objects.create(module=second, title="Notes", file=SimpleUploadedFile("notes.pdf", b"%PDF-1.4\nnotes"), original_filename="notes.pdf", size_bytes=14, is_published=True)
            hidden = RecordedModuleMaterial.objects.create(module=second, title="Draft", file="hidden.pdf", original_filename="hidden.pdf")
            access = self.grant_access()
            url = f"/api/recorded-courses/student/my-courses/{self.course_a.id}/modules/{second.id}/materials/"
            self.client.force_authenticate(user=self.other_student_user_a)
            self.assertEqual(self.client.get(url).status_code, 403)
            self.client.force_authenticate(user=self.student_user_a)
            self.assertEqual(self.client.get(url).status_code, 403)
            self.assertEqual(self.client.get(f"{url}{material.id}/").status_code, 403)
            RecordedLessonProgress.objects.create(access=access, lesson=self.lesson_a, completed_at=timezone.now())
            response = self.client.get(url)
            self.assertEqual([item["id"] for item in response.data["materials"]], [material.id])
            self.assertNotIn("file", response.data["materials"][0])
            self.assertEqual(self.client.get(f"{url}{hidden.id}/").status_code, 404)
            download = self.client.get(f"{url}{material.id}/")
            self.assertEqual(download.status_code, 200)
            self.assertEqual(download["Cache-Control"], "private, no-store")
            self.assertIn("attachment", download["Content-Disposition"])
            self.assertEqual(b"".join(download.streaming_content), b"%PDF-1.4\nnotes")
            download.close()

    def test_final_exam_requires_all_lessons_and_required_quizzes(self):
        module = RecordedModule.objects.create(course=self.course_a, title="First", position=1)
        self.lesson_a.module = module
        self.lesson_a.save()
        legacy = RecordedLesson.objects.create(course=self.course_a, title="Legacy", position=2, video="legacy.mp4")
        question = {"prompt":"2+2?", "options":["1","2","3","4"], "correct_index":3}
        module_quiz = RecordedModuleQuiz.objects.create(module=module, title="Module quiz", questions=[question], is_published=True)
        exam = RecordedFinalExam.objects.create(course=self.course_a, title="Final", questions=[question], is_published=True, max_attempts=2, passing_percent=100)
        access = self.grant_access()
        url = f"/api/recorded-courses/student/my-courses/{self.course_a.id}/final-exam/"
        self.client.force_authenticate(user=self.other_student_user_a)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(user=self.student_user_a)
        self.assertFalse(self.client.get(url).data["quiz"]["eligible"])
        self.assertEqual(self.client.post(url, {"action":"start"}, format="json").status_code, 403)
        RecordedLessonProgress.objects.create(access=access, lesson=self.lesson_a, completed_at=timezone.now())
        RecordedQuizAttempt.objects.create(access=access, quiz=module_quiz, number=1, title="Module", questions=[question], passing_percent=70, deadline=timezone.now(), submitted_at=timezone.now(), correct_count=1, passed=True)
        self.assertFalse(self.client.get(url).data["quiz"]["eligible"])
        RecordedLessonProgress.objects.create(access=access, lesson=legacy, completed_at=timezone.now())
        self.assertTrue(self.client.get(url).data["quiz"]["eligible"])
        started = self.client.post(url, {"action":"start"}, format="json")
        self.assertEqual(started.status_code, 201)
        self.assertNotIn("correct_index", str(started.data))
        attempt = started.data["quiz"]["active_attempt"]
        RecordedFinalExamAttempt.objects.filter(pk=attempt["id"]).update(deadline=timezone.now()-timedelta(seconds=1))
        expired = self.client.post(url, {"action":"answer", "attempt_id":attempt["id"], "question_index":0, "option_index":3}, format="json")
        self.assertFalse(expired.data["quiz"]["passed"])
        self.assertEqual(expired.data["quiz"]["remaining_attempts"], 1)
        second = self.client.post(url, {"action":"start"}, format="json").data["quiz"]["active_attempt"]
        exam.questions = [{**question, "correct_index":0}]
        exam.save()
        self.assertEqual(self.client.post(url, {"action":"answer","attempt_id":second["id"],"question_index":0,"option_index":3}, format="json").status_code, 200)
        result = self.client.post(url, {"action":"submit","attempt_id":second["id"]}, format="json")
        self.assertTrue(result.data["quiz"]["passed"])
        self.assertTrue(result.data["quiz"]["certificate_eligible"])
        self.assertEqual(result.data["quiz"]["results"][-1]["score_percent"], 100)
        self.assertEqual(self.client.post(url, {"action":"start"}, format="json").status_code, 403)
        self.assertEqual(RecordedFinalExamAttempt.objects.filter(access=access).count(), 2)

    def test_certificate_issue_download_and_public_verification(self):
        self.student_user_a.first_name = "Example"
        self.student_user_a.last_name = "Learner"
        self.student_user_a.save()
        access = self.grant_access()
        question = {"prompt":"Question", "options":["A","B","C","D"], "correct_index":0}
        exam = RecordedFinalExam.objects.create(course=self.course_a, title="Final", questions=[question], is_published=True)
        url = f"/api/recorded-courses/student/my-courses/{self.course_a.id}/final-exam/"
        self.client.force_authenticate(user=self.student_user_a)
        self.assertIsNone(self.client.get(url).data["quiz"]["certificate"])
        RecordedLessonProgress.objects.create(access=access, lesson=self.lesson_a, completed_at=timezone.now())
        started = self.client.post(url, {"action":"start"}, format="json").data["quiz"]["active_attempt"]
        self.client.post(url, {"action":"answer", "attempt_id":started["id"], "question_index":0, "option_index":0}, format="json")
        result = self.client.post(url, {"action":"submit", "attempt_id":started["id"]}, format="json")
        self.assertEqual(result.status_code, 200)
        cert = RecordedCourseCertificate.objects.get(access=access)
        self.assertEqual(cert.student_name, "Example Learner")
        self.assertEqual(result.data["quiz"]["certificate"]["certificate_id"], str(cert.public_id))
        self.client.get(url)
        self.assertEqual(RecordedCourseCertificate.objects.filter(access=access).count(), 1)
        listing = "/api/recorded-courses/student/certificates/"
        download = f"{listing}{cert.public_id}/download/"
        self.assertEqual(len(self.client.get(listing).data["certificates"]), 1)
        access.expires_at = timezone.now() - timedelta(seconds=1)
        access.save()
        pdf = self.client.get(download)
        self.assertEqual(pdf.status_code, 200)
        self.assertEqual(pdf["Content-Type"], "application/pdf")
        self.assertTrue(b"".join(pdf.streaming_content).startswith(b"%PDF-"))
        pdf.close()
        self.client.force_authenticate(user=self.other_student_user_a)
        self.assertEqual(self.client.get(download).status_code, 404)
        self.assertEqual(self.client.get(listing).data["certificates"], [])
        self.client.force_authenticate(user=None)
        verified = self.client.get(f"/api/recorded-courses/certificates/verify/{cert.public_id}/")
        self.assertTrue(verified.data["valid"])
        self.assertEqual(verified.data["certificate"]["student_name"], "Example Learner")
        self.assertNotIn("score_percent", verified.data["certificate"])
        self.assertNotIn("email", verified.data["certificate"])
        self.assertEqual(self.client.get("/api/recorded-courses/certificates/verify/00000000-0000-0000-0000-000000000000/").status_code, 404)

    def test_college_admin_progress_reports_and_csv_isolation(self):
        module = RecordedModule.objects.create(course=self.course_a, title="First", position=1)
        self.lesson_a.module = module
        self.lesson_a.save()
        question = {"prompt":"Question","options":["A","B","C","D"],"correct_index":0}
        quiz = RecordedModuleQuiz.objects.create(module=module,title="Quiz",questions=[question],is_published=True)
        exam = RecordedFinalExam.objects.create(course=self.course_a,title="Final",questions=[question],is_published=True)
        access = self.grant_access()
        self.student_user_a.first_name = "=Formula"
        self.student_user_a.last_name = "Learner"
        self.student_user_a.save()
        other = self.grant_access(student=self.other_student_a, expires_at=timezone.now()-timedelta(seconds=1))
        RecordedLessonProgress.objects.create(access=access, lesson=self.lesson_a, duration_seconds=100, watched_ranges=[[0,100]], completed_at=timezone.now())
        RecordedQuizAttempt.objects.create(access=access,quiz=quiz,number=1,title="Quiz",questions=[question],passing_percent=70,deadline=timezone.now()-timedelta(seconds=1),answers={"0":0})
        final = RecordedFinalExamAttempt.objects.create(access=access,quiz=exam,number=1,title="Final",questions=[question],passing_percent=70,deadline=timezone.now(),submitted_at=timezone.now(),correct_count=1,passed=True)
        RecordedCourseCertificate.objects.create(access=access,exam_attempt=final,student_name="Example",course_name=self.course_a.title,college_name=self.org_a.name,completion_date=timezone.now(),score_percent=100)
        url = f"/api/recorded-courses/college-admin/courses/{self.course_a.id}/progress/"
        self.client.force_authenticate(self.admin_b)
        self.assertEqual(self.client.get(url).status_code, 404)
        self.client.force_authenticate(self.student_user_a)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(self.admin_a)
        result = self.client.get(url)
        self.assertEqual(result.status_code, 200)
        self.assertEqual(result.data["summary"]["students"], 2)
        self.assertEqual(result.data["summary"]["learning_completed"], 1)
        self.assertEqual(result.data["summary"]["final_exam_passed"], 1)
        self.assertEqual(result.data["summary"]["certificates_issued"], 1)
        self.assertEqual(self.client.get(url, {"search":"Learner","certificate_status":"issued"}).data["summary"]["students"], 1)
        self.assertEqual(self.client.get(url, {"access_status":"expired"}).data["students"][0]["access_id"], other.id)
        detail = self.client.get(f"{url}{access.id}/").data["student"]
        self.assertEqual(detail["modules"][0]["quiz_attempts"][0]["status"], "passed")
        self.assertEqual(detail["lessons"][0]["watched_percent"], 100)
        self.assertNotIn("correct_index", str(detail))
        self.assertIsNone(RecordedQuizAttempt.objects.get(access=access).submitted_at)
        response = self.client.get(url, {"export":"csv", "certificate_status":"issued"})
        self.assertEqual(response.status_code, 200)
        content = b"".join(response.streaming_content).decode("utf-8-sig")
        self.assertIn("'=Formula Learner", content)
        self.assertNotIn(other.student.admission_number, content)
        self.assertEqual(self.client.get(url, {"page":0}).status_code, 400)

    def test_valid_student_can_open_course_and_stream_lesson(self):
        self.grant_access()
        self.client.force_authenticate(user=self.student_user_a)
        detail = self.client.get(f"/api/recorded-courses/student/my-courses/{self.course_a.id}/")
        self.assertEqual(detail.status_code, 200)
        playback = self.client.get(f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/play/")
        self.assertEqual(playback.status_code, 200)
        self.assertEqual(playback["Content-Type"], "video/mp4")
        self.assertEqual(playback["Cache-Control"], "private, no-store")
        self.assertNotIn("purchased_recorded_courses", playback.get("Content-Disposition", ""))

    def test_student_without_access_is_blocked(self):
        self.client.force_authenticate(user=self.student_user_a)
        detail = self.client.get(f"/api/recorded-courses/student/my-courses/{self.course_a.id}/")
        playback = self.client.get(f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/play/")
        self.assertEqual(detail.status_code, 403)
        self.assertEqual(playback.status_code, 403)

    def test_pending_purchase_does_not_grant_playback(self):
        RecordedCoursePurchase.objects.create(
            organization=self.org_a,
            course=self.course_a,
            student=self.student_a,
            buyer_type=RecordedCoursePurchase.BuyerType.STUDENT,
            purchased_by_student=self.student_a,
            amount=self.course_a.price,
            status=RecordedCoursePurchase.Status.PENDING,
        )
        self.client.force_authenticate(user=self.student_user_a)
        response = self.client.get(f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/play/")
        self.assertEqual(response.status_code, 403)

    def test_expired_access_is_blocked(self):
        self.grant_access(expires_at=timezone.now() - timedelta(seconds=1))
        self.client.force_authenticate(user=self.student_user_a)
        response = self.client.get(f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/play/")
        self.assertEqual(response.status_code, 403)

    def test_revoked_access_is_blocked(self):
        self.grant_access(revoked_at=timezone.now())
        self.client.force_authenticate(user=self.student_user_a)
        response = self.client.get(f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/play/")
        self.assertEqual(response.status_code, 403)

    def test_other_same_org_student_cannot_use_another_students_access(self):
        self.grant_access()
        self.client.force_authenticate(user=self.other_student_user_a)
        response = self.client.get(f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/play/")
        self.assertEqual(response.status_code, 403)

    def test_cross_org_lesson_id_tampering_is_blocked(self):
        self.grant_access()
        self.client.force_authenticate(user=self.student_user_a)
        response = self.client.get(f"/api/recorded-courses/student/lessons/{self.lesson_b.id}/play/")
        self.assertEqual(response.status_code, 404)

    def test_inactive_lesson_and_inactive_course_are_blocked(self):
        self.grant_access()
        self.lesson_a.is_active = False
        self.lesson_a.save(update_fields=["is_active"])
        self.client.force_authenticate(user=self.student_user_a)
        lesson_response = self.client.get(f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/play/")
        self.assertEqual(lesson_response.status_code, 404)

        self.lesson_a.is_active = True
        self.lesson_a.save(update_fields=["is_active"])
        self.course_a.is_active = False
        self.course_a.save(update_fields=["is_active"])
        course_response = self.client.get(f"/api/recorded-courses/student/my-courses/{self.course_a.id}/")
        playback_response = self.client.get(f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/play/")
        self.assertEqual(course_response.status_code, 403)
        self.assertEqual(playback_response.status_code, 404)

    def test_parent_teacher_admin_and_anonymous_cannot_use_student_playback(self):
        url = f"/api/recorded-courses/student/lessons/{self.lesson_a.id}/play/"
        self.grant_access()
        for user in (self.parent_user_a, self.teacher_a, self.admin_a):
            self.client.force_authenticate(user=user)
            self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(user=None)
        self.assertEqual(self.client.get(url).status_code, 401)



@override_settings(
    PRIVATE_MEDIA_ROOT=Path(tempfile.gettempdir()) / "lms-recorded-class-tests"
)
class RecordedClassPurchaseAccessSecurityTests(APITestCase):
    def setUp(self):
        self.org_a = Organization.objects.create(
            name="Recorded Class College A",
            code="RCCA",
        )
        self.org_b = Organization.objects.create(
            name="Recorded Class College B",
            code="RCCB",
        )

        self.admin_a = User.objects.create_user(
            username="recording_admin_a",
            password="pass12345",
            role="college_admin",
            organization=self.org_a,
        )
        self.admin_b = User.objects.create_user(
            username="recording_admin_b",
            password="pass12345",
            role="college_admin",
            organization=self.org_b,
        )

        self.teacher_user_a = User.objects.create_user(
            username="recording_teacher_a",
            password="pass12345",
            role="teacher",
            organization=self.org_a,
        )
        self.teacher_a = TeacherProfile.objects.create(
            user=self.teacher_user_a,
            employee_id="RCT-A",
        )
        self.teacher_user_b = User.objects.create_user(
            username="recording_teacher_b",
            password="pass12345",
            role="teacher",
            organization=self.org_b,
        )
        self.teacher_b = TeacherProfile.objects.create(
            user=self.teacher_user_b,
            employee_id="RCT-B",
        )

        self.student_user_a = User.objects.create_user(
            username="recording_student_a",
            password="pass12345",
            role="student",
            organization=self.org_a,
        )
        self.student_a = StudentProfile.objects.create(
            user=self.student_user_a,
            admission_number="RCS-A",
        )
        self.student_user_b = User.objects.create_user(
            username="recording_student_b",
            password="pass12345",
            role="student",
            organization=self.org_b,
        )
        self.student_b = StudentProfile.objects.create(
            user=self.student_user_b,
            admission_number="RCS-B",
        )

        self.session_a = AcademicSession.objects.create(
            organization=self.org_a,
            name="2026-A",
            start_date=timezone.localdate() - timedelta(days=60),
            end_date=timezone.localdate() + timedelta(days=300),
            is_active=True,
        )
        self.classroom_a = ClassRoom.objects.create(
            organization=self.org_a,
            name="Class A",
            academic_session=self.session_a,
        )
        self.section_a = Section.objects.create(
            organization=self.org_a,
            name="A",
            classroom=self.classroom_a,
        )
        self.subject_a = Subject.objects.create(
            organization=self.org_a,
            name="Mathematics",
            code="MATH-RC",
            classroom=self.classroom_a,
        )
        self.assignment_a = TeacherAssignment.objects.create(
            teacher=self.teacher_a,
            subject=self.subject_a,
            section=self.section_a,
            is_active=True,
        )
        self.enrollment_a = StudentEnrollment.objects.create(
            student=self.student_a,
            section=self.section_a,
            roll_number="RCA-001",
            is_active=True,
        )

        self.session_b = AcademicSession.objects.create(
            organization=self.org_b,
            name="2026-B",
            start_date=timezone.localdate() - timedelta(days=60),
            end_date=timezone.localdate() + timedelta(days=300),
            is_active=True,
        )
        self.classroom_b = ClassRoom.objects.create(
            organization=self.org_b,
            name="Class B",
            academic_session=self.session_b,
        )
        self.section_b = Section.objects.create(
            organization=self.org_b,
            name="B",
            classroom=self.classroom_b,
        )
        self.subject_b = Subject.objects.create(
            organization=self.org_b,
            name="Science",
            code="SCI-RC",
            classroom=self.classroom_b,
        )
        self.assignment_b = TeacherAssignment.objects.create(
            teacher=self.teacher_b,
            subject=self.subject_b,
            section=self.section_b,
            is_active=True,
        )
        StudentEnrollment.objects.create(
            student=self.student_b,
            section=self.section_b,
            roll_number="RCB-001",
            is_active=True,
        )

        self.live_class_a = LiveClass.objects.create(
            organization=self.org_a,
            teacher_assignment=self.assignment_a,
            title="Paid Mathematics Recording",
            class_date=timezone.localdate() - timedelta(days=1),
            start_time=time(10, 0),
            end_time=time(11, 0),
            status=LiveClass.Status.COMPLETED,
        )
        self.recording_a = LiveClassRecording.objects.create(
            live_class=self.live_class_a,
            uploaded_by=self.teacher_a,
            title="Paid Mathematics Recording",
            video=self.video("paid-math.mp4"),
            is_available=True,
            price=Decimal("1200.00"),
            access_duration_days=30,
        )

        self.live_class_b = LiveClass.objects.create(
            organization=self.org_b,
            teacher_assignment=self.assignment_b,
            title="Other College Recording",
            class_date=timezone.localdate() - timedelta(days=1),
            start_time=time(12, 0),
            end_time=time(13, 0),
            status=LiveClass.Status.COMPLETED,
        )
        self.recording_b = LiveClassRecording.objects.create(
            live_class=self.live_class_b,
            uploaded_by=self.teacher_b,
            title="Other College Recording",
            video=self.video("other-college.mp4"),
            is_available=True,
            price=Decimal("1500.00"),
            access_duration_days=30,
        )

    def video(self, name):
        return SimpleUploadedFile(
            name,
            b"recorded-class-video",
            content_type="video/mp4",
        )

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    def create_student_purchase(self):
        self.authenticate(self.student_user_a)
        return self.client.post(
            "/api/recorded-courses/student/recorded-class-purchases/",
            {
                "recording_public_id": str(self.recording_a.public_id),
                "amount": "1.00",
                "status": "paid",
            },
            format="json",
        )

    def test_link_recording_is_listed_and_requires_paid_access(self):
        self.recording_a.video = ""
        self.recording_a.video_url = "https://media.example.com/class.mp4"
        self.recording_a.save()
        self.authenticate(self.student_user_a)
        listing = self.client.get("/api/live-classes/student/recorded/")
        self.assertEqual(listing.status_code, 200)
        item = next(row for row in listing.data if str(row["recording_public_id"]) == str(self.recording_a.public_id))
        self.assertIsNone(item["recording_playback_url"])
        self.assertNotIn("video_url", item)
        play = f"/api/live-classes/student/recordings/{self.recording_a.public_id}/play/"
        self.assertEqual(self.client.get(play).status_code, 403)
        purchase = self.create_student_purchase()
        self.assertEqual(purchase.status_code, 201, purchase.data)
        self.authenticate(self.admin_a)
        verify = self.client.post(f"/api/recorded-courses/college-admin/recorded-class-purchases/{purchase.data['purchase']['id']}/verify/", {"payment_method":"cash","payment_reference":"RECEIPT-LINK"}, format="json")
        self.assertEqual(verify.status_code, 200, verify.data)
        self.authenticate(self.student_user_a)
        response = self.client.get(play)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["video_url"], self.recording_a.video_url)
        self.authenticate(self.student_user_b)
        self.assertIn(self.client.get(play).status_code, (403, 404))

    def test_admin_can_configure_own_recording_purchase_settings(self):
        self.authenticate(self.admin_a)

        response = self.client.patch(
            (
                "/api/recorded-courses/college-admin/recorded-classes/"
                f"{self.recording_a.public_id}/purchase-settings/"
            ),
            {
                "price": "999.00",
                "access_duration_days": 45,
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        self.recording_a.refresh_from_db()
        self.assertEqual(self.recording_a.price, Decimal("999.00"))
        self.assertEqual(self.recording_a.access_duration_days, 45)

        cross_org = self.client.patch(
            (
                "/api/recorded-courses/college-admin/recorded-classes/"
                f"{self.recording_b.public_id}/purchase-settings/"
            ),
            {"price": "1.00"},
            format="json",
        )
        self.assertEqual(cross_org.status_code, 404)

    def test_recorded_class_list_hides_playback_until_access_is_granted(self):
        self.authenticate(self.student_user_a)

        before = self.client.get(
            "/api/live-classes/student/recorded/"
        )

        self.assertEqual(before.status_code, 200)
        item = next(
            row for row in before.data
            if str(row["recording_public_id"]) == str(
                self.recording_a.public_id
            )
        )
        self.assertEqual(item["recording_price"], Decimal("1200.00"))
        self.assertTrue(item["recording_price_configured"])
        self.assertFalse(item["recording_has_access"])
        self.assertIsNone(item["recording_playback_url"])

        purchase_response = self.create_student_purchase()
        purchase_id = purchase_response.data["purchase"]["id"]

        self.authenticate(self.admin_a)
        verify_response = self.client.post(
            (
                "/api/recorded-courses/college-admin/"
                f"recorded-class-purchases/{purchase_id}/verify/"
            ),
            {"payment_method": "cash", "payment_reference": "RECEIPT-1001"},
            format="json",
        )
        self.assertEqual(verify_response.status_code, 200)

        self.authenticate(self.student_user_a)
        after = self.client.get(
            "/api/live-classes/student/recorded/"
        )
        item = next(
            row for row in after.data
            if str(row["recording_public_id"]) == str(
                self.recording_a.public_id
            )
        )
        self.assertTrue(item["recording_has_access"])
        self.assertIsNotNone(item["recording_access_expires_at"])
        self.assertEqual(
            item["recording_playback_url"],
            (
                "/api/live-classes/student/recordings/"
                f"{self.recording_a.public_id}/play/"
            ),
        )

    def test_unpriced_recording_cannot_be_purchased(self):
        self.recording_a.price = None
        self.recording_a.save(update_fields=["price", "updated_at"])
        self.authenticate(self.student_user_a)

        response = self.client.post(
            "/api/recorded-courses/student/recorded-class-purchases/",
            {
                "recording_public_id": str(self.recording_a.public_id),
            },
            format="json",
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn(
            "college admin must set a price",
            str(response.data["detail"]).lower(),
        )
        self.assertFalse(RecordedClassPurchase.objects.exists())

    def test_student_cannot_purchase_cross_organization_recording(self):
        self.authenticate(self.student_user_a)

        response = self.client.post(
            "/api/recorded-courses/student/recorded-class-purchases/",
            {
                "recording_public_id": str(self.recording_b.public_id),
            },
            format="json",
        )

        self.assertEqual(response.status_code, 404)
        self.assertFalse(RecordedClassPurchase.objects.exists())

    def test_student_purchase_uses_server_price_and_stays_pending(self):
        response = self.create_student_purchase()

        self.assertEqual(response.status_code, 201)
        purchase = RecordedClassPurchase.objects.get(
            id=response.data["purchase"]["id"]
        )
        self.assertEqual(purchase.student, self.student_a)
        self.assertEqual(
            purchase.purchased_by_student,
            self.student_a,
        )
        self.assertEqual(purchase.amount, Decimal("1200.00"))
        self.assertEqual(
            purchase.status,
            RecordedClassPurchase.Status.PENDING,
        )
        self.assertFalse(
            RecordedClassAccess.objects.filter(
                purchase=purchase
            ).exists()
        )

    def test_duplicate_pending_recorded_class_purchase_is_rejected(self):
        first = self.create_student_purchase()
        second = self.create_student_purchase()

        self.assertEqual(first.status_code, 201)
        self.assertEqual(second.status_code, 400)
        self.assertEqual(
            RecordedClassPurchase.objects.filter(
                recording=self.recording_a,
                student=self.student_a,
                status=RecordedClassPurchase.Status.PENDING,
            ).count(),
            1,
        )

    def test_free_recording_grants_access_immediately(self):
        free_live_class = LiveClass.objects.create(
            organization=self.org_a,
            teacher_assignment=self.assignment_a,
            title="Free Revision Recording",
            class_date=timezone.localdate() - timedelta(days=2),
            start_time=time(14, 0),
            end_time=time(15, 0),
            status=LiveClass.Status.COMPLETED,
        )
        free_recording = LiveClassRecording.objects.create(
            live_class=free_live_class,
            uploaded_by=self.teacher_a,
            title="Free Revision Recording",
            video=self.video("free-revision.mp4"),
            is_available=True,
            price=Decimal("0.00"),
            access_duration_days=15,
        )

        self.authenticate(self.student_user_a)
        response = self.client.post(
            "/api/recorded-courses/student/recorded-class-purchases/",
            {
                "recording_public_id": str(free_recording.public_id),
            },
            format="json",
        )

        self.assertEqual(response.status_code, 201)
        purchase = RecordedClassPurchase.objects.get(
            id=response.data["purchase"]["id"]
        )
        self.assertEqual(
            purchase.status,
            RecordedClassPurchase.Status.PAID,
        )
        access = RecordedClassAccess.objects.get(purchase=purchase)
        self.assertTrue(access.has_access)
        self.assertEqual(access.recording, free_recording)

    def test_admin_verification_grants_recorded_class_access(self):
        purchase_response = self.create_student_purchase()
        purchase_id = purchase_response.data["purchase"]["id"]

        self.authenticate(self.admin_a)
        response = self.client.post(
            (
                "/api/recorded-courses/college-admin/"
                f"recorded-class-purchases/{purchase_id}/verify/"
            ),
            {
                "payment_method": "upi",
                "payment_reference": "123456789012",
            },
            format="json",
        )

        self.assertEqual(response.status_code, 200)
        purchase = RecordedClassPurchase.objects.get(id=purchase_id)
        self.assertEqual(
            purchase.status,
            RecordedClassPurchase.Status.PAID,
        )
        access = RecordedClassAccess.objects.get(purchase=purchase)
        self.assertEqual(access.recording, self.recording_a)
        self.assertEqual(access.student, self.student_a)
        self.assertTrue(access.has_access)
        self.assertIsNotNone(access.expires_at)

    def test_invalid_upi_recorded_class_reference_does_not_grant_access(self):
        purchase_response = self.create_student_purchase()
        purchase_id = purchase_response.data["purchase"]["id"]
        self.authenticate(self.admin_a)
        result = self.client.post(
            f"/api/recorded-courses/college-admin/recorded-class-purchases/{purchase_id}/verify/",
            {"payment_method": "upi", "payment_reference": "89898"},
            format="json",
        )
        self.assertEqual(result.status_code, 400)
        self.assertFalse(RecordedClassAccess.objects.filter(purchase_id=purchase_id).exists())

    def test_cross_org_admin_cannot_verify_recorded_class_purchase(self):
        purchase_response = self.create_student_purchase()
        purchase_id = purchase_response.data["purchase"]["id"]

        self.authenticate(self.admin_b)
        response = self.client.post(
            (
                "/api/recorded-courses/college-admin/"
                f"recorded-class-purchases/{purchase_id}/verify/"
            ),
            {"payment_method": "cash"},
            format="json",
        )

        self.assertEqual(response.status_code, 404)
        purchase = RecordedClassPurchase.objects.get(id=purchase_id)
        self.assertEqual(
            purchase.status,
            RecordedClassPurchase.Status.PENDING,
        )
        self.assertFalse(
            RecordedClassAccess.objects.filter(
                purchase=purchase
            ).exists()
        )

    def test_playback_requires_verified_recorded_class_access(self):
        playback_url = (
            "/api/live-classes/student/recordings/"
            f"{self.recording_a.public_id}/play/"
        )

        self.authenticate(self.student_user_a)
        blocked = self.client.get(playback_url)
        self.assertEqual(blocked.status_code, 403)
        self.assertIn(
            "Purchase this recorded class",
            str(blocked.data["detail"]),
        )

        purchase_response = self.create_student_purchase()
        purchase_id = purchase_response.data["purchase"]["id"]
        self.authenticate(self.admin_a)
        verify_response = self.client.post(
            (
                "/api/recorded-courses/college-admin/"
                f"recorded-class-purchases/{purchase_id}/verify/"
            ),
            {"payment_method": "cash", "payment_reference": "RECEIPT-1001"},
            format="json",
        )
        self.assertEqual(verify_response.status_code, 200)

        self.authenticate(self.student_user_a)
        allowed = self.client.get(playback_url)
        self.assertEqual(allowed.status_code, 200)
        self.assertEqual(allowed["Content-Type"], "video/mp4")
        self.assertEqual(
            allowed["Cache-Control"],
            "private, no-store",
        )

    def test_expired_or_revoked_recorded_class_access_is_blocked(self):
        paid_purchase = RecordedClassPurchase.objects.create(
            organization=self.org_a,
            recording=self.recording_a,
            student=self.student_a,
            buyer_type=RecordedClassPurchase.BuyerType.STUDENT,
            purchased_by_student=self.student_a,
            amount=self.recording_a.price,
            status=RecordedClassPurchase.Status.PAID,
            payment_method="cash",
            paid_at=timezone.now(),
        )
        access = RecordedClassAccess.objects.create(
            organization=self.org_a,
            recording=self.recording_a,
            student=self.student_a,
            purchase=paid_purchase,
            starts_at=timezone.now() - timedelta(days=3),
            expires_at=timezone.now() - timedelta(days=1),
            is_active=True,
        )

        playback_url = (
            "/api/live-classes/student/recordings/"
            f"{self.recording_a.public_id}/play/"
        )
        self.authenticate(self.student_user_a)

        expired = self.client.get(playback_url)
        self.assertEqual(expired.status_code, 403)

        access.expires_at = timezone.now() + timedelta(days=1)
        access.revoked_at = timezone.now()
        access.save()

        revoked = self.client.get(playback_url)
        self.assertEqual(revoked.status_code, 403)


    def test_recorded_class_verification_requires_payment_evidence(self):
        purchase_response = self.create_student_purchase()
        purchase_id = purchase_response.data["purchase"]["id"]
        self.authenticate(self.admin_a)
        response = self.client.post(f"/api/recorded-courses/college-admin/recorded-class-purchases/{purchase_id}/verify/", {"payment_method": "cash"}, format="json")
        self.assertEqual(response.status_code, 400)
        purchase = RecordedClassPurchase.objects.get(pk=purchase_id)
        self.assertEqual(purchase.status, RecordedClassPurchase.Status.PENDING)
        self.assertFalse(RecordedClassAccess.objects.filter(purchase=purchase).exists())



class RecordedModuleAPITests(APITestCase):
    def setUp(self):
        org = Organization.objects.create(name="Module College", code="MOD")
        other = Organization.objects.create(name="Other Module College", code="OMOD")
        self.admin = User.objects.create_user(username="module_admin", password="pass12345", role="college_admin", organization=org)
        self.student = User.objects.create_user(username="module_student", password="pass12345", role="student", organization=org)
        self.course = RecordedCourse.objects.create(organization=org, title="Modules", price="0.00")
        self.other_course = RecordedCourse.objects.create(organization=other, title="Private Modules", price="0.00")
        self.foreign = RecordedModule.objects.create(course=self.other_course, title="Private", position=1)
        self.url = f"/api/recorded-courses/college-admin/courses/{self.course.id}/modules/"
        self.client.force_authenticate(self.admin)

    def test_module_crud_and_position_validation(self):
        created = self.client.post(self.url, {"title": "Introduction", "position": 1}, format="json")
        self.assertEqual(created.status_code, 201)
        detail = f"{self.url}{created.data['module']['id']}/"
        self.assertEqual(self.client.post(self.url, {"title": "Duplicate", "position": 1}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(detail, {"title": "Basics", "position": 2}, format="json").status_code, 200)
        self.assertEqual(self.client.get(self.url).data["modules"][0]["title"], "Basics")
        self.assertEqual(self.client.delete(detail).status_code, 204)

    def test_tenant_and_role_isolation(self):
        foreign_url = f"/api/recorded-courses/college-admin/courses/{self.other_course.id}/modules/"
        self.assertEqual(self.client.get(foreign_url).status_code, 404)
        self.assertEqual(self.client.patch(f"{foreign_url}{self.foreign.id}/", {"title": "No"}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(f"{self.url}{self.foreign.id}/").status_code, 404)
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.post(self.url, {"title": "No", "position": 1}, format="json").status_code, 403)

    def test_existing_lesson_can_move_and_nonempty_module_cannot_be_deleted(self):
        module = RecordedModule.objects.create(course=self.course, title="Basics", position=1)
        lesson = RecordedLesson.objects.create(course=self.course, title="Existing", position=1, video="existing.mp4")
        self.assertIsNone(lesson.module_id)
        lesson_url = f"/api/recorded-courses/college-admin/lessons/{lesson.id}/"
        self.assertEqual(self.client.patch(lesson_url, {"module_id": self.foreign.id}, format="json").status_code, 400)
        self.assertEqual(self.client.patch(lesson_url, {"module_id": module.id}, format="json").status_code, 200)
        self.assertEqual(self.client.delete(f"{self.url}{module.id}/").status_code, 400)
        lesson.refresh_from_db()
        self.assertEqual(lesson.module_id, module.id)
        self.assertEqual(lesson.video.name, "existing.mp4")
        self.assertEqual(self.client.patch(lesson_url, {"module_id": None}, format="json").status_code, 200)
        self.assertEqual(self.client.delete(f"{self.url}{module.id}/").status_code, 204)
        self.assertTrue(RecordedLesson.objects.filter(id=lesson.id).exists())


    def test_admin_quiz_create_validate_publish_and_delete(self):
        module = RecordedModule.objects.create(course=self.course, title="Quiz Module", position=1)
        url = f"{self.url}{module.id}/quiz/"
        payload = {"title": "Module quiz", "passing_percent": 70, "duration_minutes": 15,
                   "max_attempts": 3, "is_published": False, "questions": []}
        self.assertIsNone(self.client.get(url).data["quiz"])
        self.assertEqual(self.client.put(url, payload, format="json").status_code, 201)
        self.assertEqual(self.client.put(url, {**payload, "is_published": True}, format="json").status_code, 400)
        question = {"prompt": "What is 2 + 2?", "options": ["1", "2", "3", "4"], "correct_index": 3}
        payload["questions"] = [question]
        self.assertEqual(self.client.put(url, {**payload, "passing_percent": 101}, format="json").status_code, 400)
        self.assertEqual(self.client.put(url, {**payload, "questions": [{**question, "correct_index": 4}]}, format="json").status_code, 400)
        self.assertEqual(self.client.put(url, {**payload, "questions": [{**question, "options": ["1", "1", "3", "4"]}]}, format="json").status_code, 400)
        self.assertEqual(self.client.put(url, {**payload, "is_published": True}, format="json").status_code, 400)
        lesson = RecordedLesson.objects.create(course=self.course, module=module, title="Lesson", position=1, video="quiz-lesson.mp4")
        result = self.client.put(url, {**payload, "is_published": True}, format="json")
        self.assertEqual(result.status_code, 200)
        self.assertTrue(result.data["quiz"]["is_published"])
        self.assertEqual(self.client.get(url).data["quiz"]["questions"][0]["correct_index"], 3)
        self.assertEqual(RecordedModuleQuiz.objects.filter(module=module).count(), 1)
        self.assertEqual(self.client.delete(url).status_code, 400)
        self.assertEqual(self.client.put(url, payload, format="json").status_code, 200)
        lesson.module = None
        lesson.save()
        self.assertEqual(self.client.delete(f"{self.url}{module.id}/").status_code, 400)
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertEqual(self.client.delete(f"{self.url}{module.id}/").status_code, 204)

    def test_quiz_admin_tenant_isolation(self):
        module = RecordedModule.objects.create(course=self.course, title="Quiz", position=1)
        quiz = RecordedModuleQuiz.objects.create(module=self.foreign, title="Private quiz")
        url = f"{self.url}{module.id}/quiz/"
        foreign_url = f"/api/recorded-courses/college-admin/courses/{self.other_course.id}/modules/{self.foreign.id}/quiz/"
        self.assertEqual(self.client.get(foreign_url).status_code, 404)
        self.assertEqual(self.client.put(foreign_url, {}, format="json").status_code, 404)
        self.assertEqual(self.client.delete(foreign_url).status_code, 404)
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.assertEqual(self.client.put(url, {}, format="json").status_code, 403)
        self.assertEqual(self.client.delete(url).status_code, 403)
        self.assertTrue(RecordedModuleQuiz.objects.filter(pk=quiz.pk).exists())


    def test_admin_study_material_upload_edit_delete_and_isolation(self):
        from unittest.mock import patch
        from django.core.files.storage import FileSystemStorage
        module = RecordedModule.objects.create(course=self.course, title="Notes module", position=1)
        url = f"{self.url}{module.id}/materials/"
        field = RecordedModuleMaterial._meta.get_field("file")
        with tempfile.TemporaryDirectory() as tmp, patch.object(field, "storage", FileSystemStorage(location=tmp)):
            invalid = self.client.post(url, {"title":"Bad", "file":SimpleUploadedFile("bad.pdf", b"<html>bad")}, format="multipart")
            self.assertEqual(invalid.status_code, 400)
            created = self.client.post(url, {"title":"Notes", "file":SimpleUploadedFile("notes.pdf", b"%PDF-1.4\nnotes"), "is_published":"true"}, format="multipart")
            self.assertEqual(created.status_code, 201)
            row = created.data["material"]
            self.assertTrue(row["is_published"])
            self.assertNotIn("file", row)
            detail = f"{url}{row['id']}/"
            self.assertEqual(self.client.patch(detail, {"title":"Updated", "is_published":False}, format="json").status_code, 200)
            self.assertEqual(self.client.get(url).data["materials"][0]["title"], "Updated")
            self.assertEqual(self.client.delete(f"{self.url}{module.id}/").status_code, 400)
            foreign = f"/api/recorded-courses/college-admin/courses/{self.other_course.id}/modules/{self.foreign.id}/materials/"
            self.assertEqual(self.client.get(foreign).status_code, 404)
            self.client.force_authenticate(self.student)
            self.assertEqual(self.client.get(url).status_code, 403)
            self.client.force_authenticate(self.admin)
            self.assertEqual(self.client.delete(detail).status_code, 204)
            self.assertFalse(RecordedModuleMaterial.objects.filter(pk=row["id"]).exists())


    def test_final_exam_admin_configuration_and_isolation(self):
        url = f"/api/recorded-courses/college-admin/courses/{self.course.id}/final-exam/"
        foreign = f"/api/recorded-courses/college-admin/courses/{self.other_course.id}/final-exam/"
        question = {"prompt":"Question", "options":["A","B","C","D"], "correct_index":1}
        data = {"title":"Final Examination", "passing_percent":70, "duration_minutes":60, "max_attempts":3, "questions":[question], "is_published":False}
        self.assertIsNone(self.client.get(url).data["quiz"])
        self.assertEqual(self.client.put(url, data, format="json").status_code, 201)
        self.assertEqual(self.client.put(url, {**data,"is_published":True}, format="json").status_code, 400)
        RecordedLesson.objects.create(course=self.course, title="Lesson", position=1, video="lesson.mp4")
        self.assertEqual(self.client.put(url, {**data,"is_published":True}, format="json").status_code, 200)
        self.assertEqual(self.client.get(url).data["quiz"]["questions"][0]["correct_index"], 1)
        self.assertEqual(self.client.delete(url).status_code, 400)
        self.assertEqual(self.client.get(foreign).status_code, 404)
        self.assertEqual(self.client.put(foreign, data, format="json").status_code, 404)
        self.client.force_authenticate(self.student)
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(self.admin)
        self.assertEqual(self.client.put(url, data, format="json").status_code, 200)
        self.assertEqual(self.client.delete(url).status_code, 204)
