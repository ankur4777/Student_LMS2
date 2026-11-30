from datetime import date
from io import StringIO

from django.core.management import call_command
from django.test import TestCase

from institutions.models import Organization
from academics.models import AcademicSession, ClassRoom


class CollegeDataIntegrityAuditTests(TestCase):
    def test_audit_reports_duplicates_and_does_not_modify_records(self):
        organization = Organization.objects.create(name="Audit College", code="QA-AUDIT")
        session = AcademicSession.objects.create(
            organization=organization,
            name="Historical",
            start_date=date(2024, 1, 1),
            end_date=date(2024, 12, 31),
            is_active=True,
        )
        first = ClassRoom.objects.create(
            organization=organization,
            academic_session=session,
            name="Class 9",
            roll_number_prefix="DUP",
        )
        second = ClassRoom.objects.create(
            organization=organization,
            academic_session=session,
            name="Class 10",
            roll_number_prefix="UNI",
        )
        # Simulate historical records imported before prefix validation.
        ClassRoom.objects.filter(pk=second.pk).update(roll_number_prefix="DUP")
        output = StringIO()
        call_command(
            "audit_college_data_integrity",
            organization_id=organization.pk,
            stdout=output,
        )
        text = output.getvalue()
        self.assertIn("Repeated class-specific prefixes: 1 group(s)", text)
        self.assertIn("Expired sessions still stored active: 1", text)
        self.assertIn("No records were changed", text)
        first.refresh_from_db()
        second.refresh_from_db()
        session.refresh_from_db()
        self.assertEqual(first.roll_number_prefix, second.roll_number_prefix)
        self.assertTrue(session.is_active)
