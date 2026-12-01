import json
import os
from pathlib import Path

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import User
from documents.models import Document
from liveclasses.models import LiveClass
from notices.models import Notice
from studentresults.models import Exam


PLACEHOLDERS = {"test", "notice test", "test5", "titk", "title", "exam title"}


class Command(BaseCommand):
    help = "Preview or rename the reported dashboard placeholders in one admin's college; never delete payments or linked records."

    def add_arguments(self, parser):
        parser.add_argument("--admin-username", required=True)
        parser.add_argument("--apply", action="store_true")
        parser.add_argument("--backup", help="New private JSON backup path, required with --apply.")

    @transaction.atomic
    def handle(self, *args, **options):
        admin = User.objects.filter(
            username=options["admin_username"], role="college_admin", is_active=True,
        ).first()
        if not admin or not admin.organization_id:
            raise CommandError("Active college admin with an organization not found.")
        organization_id = admin.organization_id
        changes = []
        targets = []
        # Exact title matches only. Legitimate titles containing 'test' (for
        # example 'Unit Test 1') must remain intact.
        for model, field in ((Notice, "title"), (LiveClass, "title"), (Document, "title"), (Exam, "name")):
            rows = model.objects.filter(organization_id=organization_id).select_for_update()
            if model in (LiveClass, Document):
                rows = rows.select_related("teacher_assignment__subject")
            elif model is Exam:
                rows = rows.select_related("section")
            for row in rows:
                old_title = getattr(row, field)
                if old_title.strip().casefold() not in PLACEHOLDERS:
                    continue
                if model is Notice:
                    title = f"Institution Announcement #{row.pk}"
                elif model is LiveClass:
                    title = f"{row.teacher_assignment.subject.name} - Class {row.class_date}"
                elif model is Document:
                    title = f"{row.teacher_assignment.subject.name} - {row.get_document_type_display()}"
                else:
                    title = f"{row.section.name} - Exam {row.exam_date}"
                if model is not Notice:
                    title = f"{title[:130]} #{row.pk}"
                changes.append({"model": model._meta.label, "id": row.pk, "before": {field: old_title}, "after": {field: title}})
                targets.append((row, {field: title}))

        for user in User.objects.select_for_update().filter(
            organization_id=organization_id, first_name__iexact="Ankur", last_name__iexact="Singh",
        ):
            values = {"first_name": "Ankur", "last_name": "Singh"}
            before = {key: getattr(user, key) for key in values}
            if before != values:
                changes.append({"model": "accounts.User", "id": user.pk, "before": before, "after": values})
                targets.append((user, values))

        self.stdout.write(f"College {organization_id}: {len(changes)} record(s) to update.")
        for change in changes:
            self.stdout.write(json.dumps(change, ensure_ascii=False))
        self.stdout.write("Payments are unchanged. A person's name does not establish that a payment is test data.")
        if not options["apply"]:
            self.stdout.write("Preview only; use --apply --backup /private/path/cleanup.json to save these renames.")
            return
        if not options["backup"]:
            raise CommandError("--backup is required with --apply.")
        if not changes:
            return
        backup = Path(options["backup"])
        try:
            descriptor = os.open(backup, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, "w", encoding="utf-8") as output:
                json.dump({"organization_id": organization_id, "changes": changes}, output, ensure_ascii=False, indent=2)
        except OSError as error:
            raise CommandError(f"Could not create backup; no records changed: {error}") from error
        for row, values in targets:
            for field, value in values.items():
                setattr(row, field, value)
            row.save(update_fields=list(values))
        self.stdout.write(self.style.SUCCESS(f"Updated {len(changes)} records. Previous values saved to {backup}."))
