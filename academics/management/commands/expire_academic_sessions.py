from django.core.management.base import BaseCommand
from django.utils import timezone

from academics.models import AcademicSession


class Command(BaseCommand):
    help = "Deactivate expired academic sessions without deleting historical records."

    def add_arguments(self, parser):
        parser.add_argument("--dry-run", action="store_true")
        parser.add_argument("--organization-id", type=int)

    def handle(self, *args, **options):
        sessions = AcademicSession.objects.filter(
            is_active=True, end_date__lt=timezone.localdate(),
        )
        if options["organization_id"] is not None:
            sessions = sessions.filter(organization_id=options["organization_id"])
        if options["dry_run"]:
            self.stdout.write(f"Would deactivate {sessions.count()} expired session(s).")
            return
        count = sessions.update(is_active=False)
        self.stdout.write(self.style.SUCCESS(f"Deactivated {count} expired session(s)."))
