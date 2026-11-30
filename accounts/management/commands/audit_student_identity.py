from django.core.management.base import BaseCommand, CommandError

from accounts.models import StudentProfile, ParentProfile
from accounts.qa_validators import identity_review_fields
from institutions.models import Organization


class Command(BaseCommand):
    help = "Review invalid active student and guardian identity fields without changing any data."

    def add_arguments(self, parser):
        parser.add_argument("--organization-id", type=int, required=True)

    def handle(self, *args, **options):
        organization_id = options["organization_id"]
        if not Organization.objects.filter(pk=organization_id).exists():
            raise CommandError("Organization not found.")
        count = 0
        for role, model in (("student", StudentProfile), ("parent", ParentProfile)):
            rows = model.objects.filter(user__organization_id=organization_id,
                                        user__role=role, user__is_active=True).select_related("user")
            for profile in rows.iterator():
                fields = identity_review_fields(profile.user, profile)
                if fields:
                    count += 1
                    self.stdout.write(f"{role} user ID {profile.user_id}: {', '.join(fields)}")
        self.stdout.write(f"Accounts requiring review: {count}")
        self.stdout.write("Read only. Valid-looking information still requires human verification; no records changed.")
