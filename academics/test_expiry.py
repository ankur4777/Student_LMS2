from datetime import datetime, time, timedelta
from io import StringIO
from types import SimpleNamespace

from django.core.management import call_command
from django.test import TestCase
from django.utils import timezone

from academics.expiry import assignment_effective_status, live_effective_status
from academics.models import AcademicSession
from institutions.models import Organization


class AcademicExpiryTests(TestCase):
    def test_session_expiry_is_idempotent_and_dry_run_is_safe(self):
        org = Organization.objects.create(name="Expiry College", code="EXP")
        today = timezone.localdate()
        old = AcademicSession.objects.create(
            organization=org, name="Old", start_date=today-timedelta(days=60),
            end_date=today-timedelta(days=1), is_active=True,
        )
        current = AcademicSession.objects.create(
            organization=org, name="Current", start_date=today-timedelta(days=30),
            end_date=today, is_active=True,
        )
        call_command("expire_academic_sessions", dry_run=True, stdout=StringIO())
        old.refresh_from_db()
        self.assertTrue(old.is_active)
        for _ in range(2):
            call_command("expire_academic_sessions", stdout=StringIO())
        old.refresh_from_db()
        current.refresh_from_db()
        self.assertFalse(old.is_active)
        self.assertTrue(current.is_active)
        self.assertEqual(AcademicSession.objects.filter(organization=org).count(), 2)

    def test_derived_status_at_deadline(self):
        today = timezone.localdate()
        now = timezone.make_aware(datetime.combine(today, time(12, 0)))
        session = SimpleNamespace(end_date=today)
        teaching_assignment = SimpleNamespace(section=SimpleNamespace(classroom=SimpleNamespace(academic_session=session)))
        item = SimpleNamespace(status="live", class_date=today, end_time=time(12, 0), teacher_assignment=teaching_assignment)
        self.assertEqual(live_effective_status(item, now), "expired")
        item.status = "completed"
        self.assertEqual(live_effective_status(item, now), "completed")
        assignment = SimpleNamespace(
            is_published=True, due_date=today, due_time=time(11, 0),
            teacher_assignment=SimpleNamespace(
                section=SimpleNamespace(classroom=SimpleNamespace(academic_session=session))
            ),
        )
        self.assertEqual(assignment_effective_status(assignment, now), "overdue")
        session.end_date = today-timedelta(days=1)
        self.assertEqual(assignment_effective_status(assignment, now), "closed")
        self.assertTrue(assignment.is_published)
