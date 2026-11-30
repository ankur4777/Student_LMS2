from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from academics.models import StudentEnrollment
from accounts.role_integrity import flagged_enrollments
from institutions.models import Organization


class Command(BaseCommand):
    help = "List active enrollment role conflicts; optionally deactivate one confirmed enrollment."

    def add_arguments(self, parser):
        parser.add_argument("--organization-id", type=int, required=True)
        parser.add_argument("--enrollment-id", type=int)
        parser.add_argument("--apply", action="store_true")

    @transaction.atomic
    def handle(self, *args, **options):
        organization = options["organization_id"]
        if not Organization.objects.filter(pk=organization).exists():
            raise CommandError("Organization not found.")
        rows = StudentEnrollment.objects.filter(
            student__user__organization_id=organization,
            section__organization_id=organization,
            section__classroom__organization_id=organization,
            section__classroom__academic_session__organization_id=organization,
        )
        enrollment_id = options["enrollment_id"]
        if options["apply"]:
            if enrollment_id is None:
                raise CommandError("--apply requires a reviewed --enrollment-id.")
            row = rows.select_for_update().filter(pk=enrollment_id).first()
            if row is None or not flagged_enrollments(rows.filter(pk=row.pk)).exists():
                raise CommandError("No active flagged enrollment with that ID in this institution.")
            row.is_active = False
            row.save(update_fields=["is_active"])
            self.stdout.write(self.style.SUCCESS(f"Deactivated enrollment {row.pk}; account and records retained."))
            return
        conflicts = flagged_enrollments(rows)
        if enrollment_id is not None:
            conflicts = conflicts.filter(pk=enrollment_id)
        self.stdout.write(f"Active enrollment conflicts: {conflicts.count()}")
        for row in conflicts.select_related("student__user").order_by("pk"):
            user = row.student.user
            reason = "non-student or privileged account" if user.role != "student" or user.is_staff or user.is_superuser else "shared college admin email; review identity"
            self.stdout.write(f"Enrollment ID: {row.pk} | User ID: {user.pk} | {reason}")
        self.stdout.write("Read only: no records changed. Review each match before applying.")
