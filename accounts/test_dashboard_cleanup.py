import json
import tempfile
from datetime import date, time
from io import StringIO
from pathlib import Path

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase

from academics.models import AcademicSession, ClassRoom, Section, Subject, TeacherAssignment
from accounts.models import TeacherProfile, User
from documents.models import Document
from institutions.models import Organization
from liveclasses.models import LiveClass
from notices.models import Notice
from studentresults.models import Exam


class DashboardCleanupTests(TestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="College", code="CLEAN")
        self.admin = User.objects.create_user(username="cleanup-admin", role="college_admin", organization=self.org, first_name="Ankur", last_name="singh")
        teacher_user = User.objects.create_user(username="cleanup-teacher", role="teacher", organization=self.org)
        teacher = TeacherProfile.objects.create(user=teacher_user, employee_id="CL1")
        session = AcademicSession.objects.create(organization=self.org, name="2026", start_date=date(2026, 1, 1), end_date=date(2026, 12, 31))
        classroom = ClassRoom.objects.create(organization=self.org, academic_session=session, name="Class 1")
        section = Section.objects.create(organization=self.org, classroom=classroom, name="A")
        subject = Subject.objects.create(organization=self.org, classroom=classroom, name="Math", code="M1")
        assignment = TeacherAssignment.objects.create(teacher=teacher, subject=subject, section=section)
        self.notice = Notice.objects.create(organization=self.org, created_by=self.admin, title="Notice test", message="Original message")
        self.live = LiveClass.objects.create(organization=self.org, teacher_assignment=assignment, title="test5", class_date=date(2026, 12, 1), start_time=time(9), end_time=time(10))
        self.document = Document.objects.create(organization=self.org, teacher_assignment=assignment, uploaded_by=teacher_user, title="titk", file="documents/existing.pdf")
        self.exam = Exam.objects.create(organization=self.org, section=section, name="Exam title", exam_date=date(2026, 12, 1))
        self.valid = Notice.objects.create(organization=self.org, created_by=self.admin, title="Unit Test 1", message="Keep this")
        other_org = Organization.objects.create(name="Other College", code="OTHER")
        other_admin = User.objects.create_user(username="other-cleanup-admin", role="college_admin", organization=other_org)
        self.other = Notice.objects.create(organization=other_org, created_by=other_admin, title="test", message="Other tenant")

    def command(self, **options):
        output = StringIO()
        call_command("clean_dashboard_placeholders", admin_username=self.admin.username, stdout=output, **options)
        return output.getvalue()

    def test_preview_does_not_write(self):
        self.assertIn("5 record(s)", self.command())
        self.notice.refresh_from_db()
        self.admin.refresh_from_db()
        self.assertEqual(self.notice.title, "Notice test")
        self.assertEqual(self.admin.last_name, "singh")

    def test_apply_renames_only_exact_matches_in_college_and_is_idempotent(self):
        with tempfile.TemporaryDirectory() as directory:
            backup = Path(directory) / "cleanup.json"
            self.command(apply=True, backup=str(backup))
            saved = json.loads(backup.read_text())
            self.assertEqual(len(saved["changes"]), 5)
            self.assertEqual(saved["organization_id"], self.org.pk)
            self.assertEqual(backup.stat().st_mode & 0o777, 0o600)
            self.assertIn("0 record(s)", self.command())
        for row, field in ((self.notice, "title"), (self.live, "title"), (self.document, "title"), (self.exam, "name")):
            row.refresh_from_db()
            self.assertNotIn(getattr(row, field), {"Notice test", "test5", "titk", "Exam title"})
        self.admin.refresh_from_db()
        self.assertEqual(self.admin.get_full_name(), "Ankur Singh")
        self.valid.refresh_from_db()
        self.other.refresh_from_db()
        self.assertEqual(self.valid.title, "Unit Test 1")
        self.assertEqual(self.other.title, "test")
        self.assertEqual(self.notice.message, "Original message")
        self.assertEqual(self.document.file.name, "documents/existing.pdf")
        self.assertEqual(Exam.objects.count(), 1)
        self.assertEqual(LiveClass.objects.count(), 1)

    def test_apply_requires_new_backup_before_writing(self):
        with self.assertRaises(CommandError):
            self.command(apply=True)
        with tempfile.TemporaryDirectory() as directory:
            backup = Path(directory) / "existing.json"
            backup.write_text("keep")
            with self.assertRaises(CommandError):
                self.command(apply=True, backup=str(backup))
            self.assertEqual(backup.read_text(), "keep")
        self.notice.refresh_from_db()
        self.assertEqual(self.notice.title, "Notice test")

    def test_rejects_non_admin_scope(self):
        self.admin.role = "student"
        self.admin.save(update_fields=["role"])
        with self.assertRaises(CommandError):
            self.command()
