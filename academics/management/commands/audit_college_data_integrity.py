"""Read-only report of historical College Admin QA duplicate and expiry candidates.

Run: python manage.py audit_college_data_integrity --organization-id 5
This command NEVER edits or deletes records.
"""
from collections import defaultdict
from django.core.management.base import BaseCommand, CommandError
from academics.duplicate_checks import normalize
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
        exam_groups = defaultdict(set)
        for exam in Exam.objects.filter(organization=organization).select_related(
            "teacher_assignment", "online_teacher_assignment",
        ).prefetch_related("results"):
            assignment = exam.teacher_assignment or exam.online_teacher_assignment
            subject_ids = {assignment.subject_id} if assignment else {row.subject_id for row in exam.results.all()}
            for subject_id in subject_ids:
                exam_groups[(exam.section_id, exam.exam_date, subject_id)].add(exam.pk)
        conflicting_exams = [
            {"section_id": key[0], "exam_date": str(key[1]), "subject_id": key[2], "exam_ids": sorted(ids)}
            for key, ids in sorted(exam_groups.items()) if len(ids) > 1
        ]
        student_groups = defaultdict(list)
        for profile in StudentProfile.objects.filter(
            user__organization=organization, user__role="student",
        ).exclude(address="").select_related("user"):
            key = tuple(map(normalize, (profile.user.first_name, profile.user.last_name, profile.address)))
            if key[0] and key[2]:
                student_groups[key].append(profile)
        possible_duplicate_students = []
        for profiles in student_groups.values():
            ids = set()
            for index, first in enumerate(profiles):
                for second in profiles[index+1:]:
                    if first.date_of_birth and second.date_of_birth and first.date_of_birth != second.date_of_birth:
                        continue
                    ids.update((first.user_id, second.user_id))
            if ids:
                possible_duplicate_students.append(sorted(ids))
        for group in duplicate_prefixes:
            group["class_ids"] = list(classes.filter(
                academic_session_id=group["academic_session_id"], roll_number_prefix__iexact=group["prefix_normalized"],
            ).values_list("id", flat=True))
        for group in duplicate_subject_codes:
            group["subject_ids"] = list(Subject.objects.filter(
                organization=organization, classroom_id=group["classroom_id"], code__iexact=group["code_normalized"],
            ).values_list("id", flat=True))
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
        for ids in possible_duplicate_students[:25]:
            self.stdout.write(f"  Review student user IDs: {ids}")
        # Avoid printing names, addresses or other student PII in terminal logs.
        self.stdout.write(f"Role-conflicting enrollments: {role_conflicts}")
        self.stdout.write(f"Expired sessions still stored active: {expired_sessions}")
        self.stdout.write(f"Past live classes still stored scheduled/live: {expired_live_classes}")
        self.stdout.write("No records were changed. Review suspicious records before any cleanup.")
