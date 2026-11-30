"""Shared duplicate detection; never merges or deletes historical records."""
from django.db.models import Q
from django.db.models.functions import Lower, Trim
from django.utils.dateparse import parse_date

from accounts.models import StudentProfile
from institutions.models import Organization
from studentresults.models import Exam


def lock_college(organization_id):
    """Call inside an atomic write transaction before duplicate checks."""
    Organization.objects.select_for_update().get(pk=organization_id)


def normalize(value):
    return " ".join(str(value or "").split()).casefold()


def student_duplicate_candidates(organization, first_name, last_name, address, date_of_birth=None, exclude_user_id=None):
    first, last, address = map(normalize, (first_name, last_name, address))
    if not first or not address:
        return []
    # Match names and addresses across case and whitespace differences.
    rows = StudentProfile.objects.filter(
        user__organization=organization, user__role="student",
    ).exclude(address="").select_related("user")
    if exclude_user_id:
        rows = rows.exclude(user_id=exclude_user_id)
    dob = parse_date(date_of_birth) if isinstance(date_of_birth, str) else date_of_birth
    candidates = []
    for row in rows.iterator():
        if (normalize(row.user.first_name), normalize(row.user.last_name), normalize(row.address)) != (first, last, address):
            continue
        if dob and row.date_of_birth and dob != row.date_of_birth:
            continue
        candidates.append(row.user_id)
    return candidates


def exam_conflicts(organization, section, subject, exam_date, name, exclude_id=None):
    rows = Exam.objects.filter(organization=organization, section=section)
    if exclude_id is not None:
        rows = rows.exclude(pk=exclude_id)
    if rows.filter(name__iexact=name.strip()).exists():
        return "An exam with this name already exists for this section."
    if rows.filter(exam_date=exam_date).filter(
        Q(teacher_assignment__subject=subject)
        | Q(online_teacher_assignment__subject=subject)
        | Q(teacher_assignment__isnull=True, online_teacher_assignment__isnull=True, results__subject=subject)
    ).exists():
        return "An exam for this subject is already scheduled in this section on this date."
    return ""
