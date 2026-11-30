from datetime import date, datetime

from django.conf import settings
from django.utils import timezone
from django.utils.dateparse import parse_date


def student_minimum_age():
    # The LMS serves schools as well as colleges. Deployments may set a
    # stricter policy; do not infer the age from a hostname or class name.
    return max(1, int(getattr(settings, "STUDENT_MINIMUM_ADMISSION_AGE", 3)))


def parse_student_date(value, label):
    if value is None or value == "":
        return None
    if isinstance(value, date) and not isinstance(value, datetime):
        return value
    if isinstance(value, str):
        try:
            parsed = parse_date(value)
            if parsed and parsed.isoformat() == value:
                return parsed
        except ValueError:
            pass
    raise ValueError(f"{label} must be a valid date (YYYY-MM-DD).")


def validate_student_dates(birth, admission, *, first_enrolled=None, today=None):
    birth = parse_student_date(birth, "Date of birth")
    admission = parse_student_date(admission, "Admission date")
    first_enrolled = parse_student_date(first_enrolled, "Enrollment date")
    today = today or timezone.localdate()
    if birth and birth > today:
        raise ValueError("Date of birth cannot be in the future.")
    if birth:
        reference = admission or today
        age = reference.year - birth.year - ((reference.month, reference.day) < (birth.month, birth.day))
        minimum = student_minimum_age()
        if age < minimum:
            raise ValueError(f"Student must be at least {minimum} years old on the admission date (or today if admission date is missing).")
    if admission and first_enrolled and admission > first_enrolled:
        raise ValueError("Admission date cannot be later than the first recorded class enrollment date.")
    return birth, admission


def student_date_warning(profile, first_enrolled=None):
    try:
        validate_student_dates(profile.date_of_birth, profile.admission_date, first_enrolled=first_enrolled)
    except ValueError as exc:
        return str(exc)
    return ""
