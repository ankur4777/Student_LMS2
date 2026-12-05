"""Admission identifiers for newly created students; preserve legacy records."""
import re
import unicodedata

from django.db import IntegrityError, transaction

from .models import StudentProfile


def admission_prefix(organization):
    name = unicodedata.normalize("NFKD", organization.name)
    letters = re.sub(r"[^A-Za-z]", "", name.encode("ascii", "ignore").decode())
    return (letters.upper()[:4] or "SLS").ljust(4, "X")


def create_student_profile_with_admission(user, **fields):
    # User IDs are globally allocated, including colleges with the same prefix.
    # The database unique constraint remains authoritative for legacy collisions.
    prefix = admission_prefix(user.organization)
    number = user.pk
    while True:
        admission_number = f"{prefix}{number:06d}"
        if StudentProfile.objects.filter(admission_number__iexact=admission_number).exists():
            number += 1
            continue
        try:
            with transaction.atomic():
                return StudentProfile.objects.create(
                    user=user, admission_number=admission_number, **fields
                )
        except IntegrityError:
            if not StudentProfile.objects.filter(admission_number__iexact=admission_number).exists():
                raise
            number += 1
