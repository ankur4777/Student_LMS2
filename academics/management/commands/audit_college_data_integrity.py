"""Read-only report of historical College Admin QA duplicate and expiry candidates.

Run: python manage.py audit_college_data_integrity --organization-id 5
This command NEVER edits or deletes records.
"""
from django.core.management.base import BaseCommand, CommandError
from django.db.models import Count
from django.db.models.functions import Lower
from django.utils import timezone

from academics.models import AcademicSession, ClassRoom, StudentEnrollment, Subject
from accounts.models import StudentProfile
from institutions.models import Organization
from liveclasses.models import LiveClass
from studentresults.models import Exam


class Command(BaseCommand):
    help = "Read-only tenant-scoped QA audit for duplicate and expired academic data."

    def add_arguments(self, parser):
        parser.add_argument("--organization-id", type=int, required=True)

    def handle(self, *args, **options):
        organization = Organization.objects.filter(pk=options["organization_id"]).first()
        if organization is None:
            raise CommandError("Organization not found. Supply a valid --organization-id.")

        today = timezone.localdate()
        classes = ClassRoom.objects.filter(organization=organization)
        duplicate_prefixes = list(
            classes.exclude(roll_number_prefix="")
            .annotate(prefix_normalized=Lower("roll_number_prefix"))
            .values("academic_session_id", "prefix_normalized")
            .annotate(count=Count("id"))
            .filter(count__gt=1)
            .order_by("academic_session_id", "prefix_normalized")
        )
        duplicate_subject_codes = list(
            Subject.objects.filter(organization=organization)
            .exclude(code="")
            .annotate(code_normalized=Lower("code"))
            .values("classroom_id", "code_normalized")
            .annotate(count=Count("id"))
            .filter(count__gt=1)
            .order_by("classroom_id", "code_normalized")
        )
        duplicate_rolls = list(
            StudentEnrollment.objects.filter(student__user__organization=organization)
            .exclude(roll_number="")
            .annotate(roll_normalized=Lower("roll_number"))
            .values("section__classroom_id", "roll_normalized")
            .annotate(count=Count("id"))
            .filter(count__gt=1)
            .order_by("section__classroom_id", "roll_normalized")
        )
        conflicting_exams = list(
            Exam.objects.filter(
                organization=organization, teacher_assignment__isnull=False
            )
            .values("section_id", "exam_date", "teacher_assignment__subject_id")
            .annotate(count=Count("id"))
            .filter(count__gt=1)
            .order_by("exam_date")
        )
        possible_duplicate_students = list(
            StudentProfile.objects.filter(user__organization=organization)
            .exclude(address="")
            .annotate(
                first_normalized=Lower("user__first_name"),
                last_normalized=Lower("user__last_name"),
                address_normalized=Lower("address"),
            )
            .values("first_normalized", "last_normalized", "address_normalized")
            .annotate(count=Count("id"))
            .filter(count__gt=1)
            .order_by("-count")[:25]
        )
        role_conflicts = StudentEnrollment.objects.filter(
            student__user__organization=organization,
        ).exclude(student__user__role="student").count()
        expired_sessions = AcademicSession.objects.filter(
            organization=organization, is_active=True, end_date__lt=today,
        ).count()
        expired_live_classes = LiveClass.objects.filter(
            organization=organization,
            class_date__lt=today,
            status__in=[LiveClass.Status.SCHEDULED, LiveClass.Status.LIVE],
        ).count()

        self.stdout.write(f"College: {organization.pk} ({organization.name}) | QA audit | read only")
        for name, groups in (
            ("Repeated class-specific prefixes", duplicate_prefixes),
            ("Repeated subject codes within a class", duplicate_subject_codes),
            ("Repeated roll numbers within a class", duplicate_rolls),
            ("Same-day same-subject exam conflicts", conflicting_exams),
        ):
            self.stdout.write(f"{name}: {len(groups)} group(s)")
            for group in groups[:25]:
                self.stdout.write(f"  {group}")
            if len(groups) > 25:
                self.stdout.write(f"  ... {len(groups) - 25} more group(s)")
        self.stdout.write(
            f"Potential duplicate students by name/address: "
            f"{len(possible_duplicate_students)} group(s), up to 25 shown"
        )
        # Avoid printing names, addresses or other student PII in terminal logs.
        self.stdout.write(f"Role-conflicting enrollments: {role_conflicts}")
        self.stdout.write(f"Expired sessions still stored active: {expired_sessions}")
        self.stdout.write(f"Past live classes still stored scheduled/live: {expired_live_classes}")
        self.stdout.write("No records were changed. Review suspicious records before any cleanup.")
