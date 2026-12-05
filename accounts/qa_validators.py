"""College Admin input validation shared by create/update endpoints.

Do not rewrite existing records: validate only new/edited inputs. Optional
phone numbers remain optional except for active teacher accounts.
"""
import re


def valid_phone(value, *, required=False):
    text = str(value or "").strip()
    if not text:
        return not required
    if len(set(text)) == 1:
        return False
    # Local 10-digit numbers, or explicit country-code forms for the supported markets.
    # This validates format/length, not whether a number has been assigned.
    return re.fullmatch(r"(?:[0-9]{10}|1[2-9][0-9]{2}[2-9][0-9]{6}|61[23478][0-9]{8}|91[1-9][0-9]{9})", text) is not None


def valid_person_name(value, *, required=False):
    text = str(value or "").strip()
    if not text:
        return not required
    letters = [char.casefold() for char in text if char.isalpha()]
    if len(letters) < 2 or len(set(letters)) == 1 and len(letters) > 3:
        return False
    return all(char.isalpha() or char in " -'’." for char in text)


def valid_qualification(value):
    text = str(value or "").strip()
    if not text:
        return True
    letters = [char.casefold() for char in text if char.isalpha()]
    if len(letters) < 2 or (len(letters) > 3 and len(set(letters)) == 1):
        return False
    return text.casefold() not in {"fail", "test", "unknown", "none", "n/a", "na"}


def valid_admission_number(value):
    return re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9_/-]{2,49}", str(value or "").strip()) is not None


def valid_new_account_password(value):
    """Minimum guard for newly issued portal credentials.

    Legacy passwords remain valid so that an upgrade does not lock users out.
    """
    if not isinstance(value, str) or len(value) < 8 or len(value) > 128:
        return False
    if any(char.isspace() for char in value):
        return False
    if not (any(char.isalpha() for char in value) and any(char.isdigit() for char in value)):
        return False
    return value.casefold() not in {"password123", "password1", "12345678"}


def valid_postal_code(value):
    """Accept India, Canada, Australia, and other common postal formats."""
    code = str(value or "").strip()
    return (re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9 -]{2,11}", code) is not None
            and any(char.isdigit() for char in code)
            and code[-1].isalnum())


def valid_student_address(address):
    """Basic completeness guard, not a postal-address verification service."""
    value = str(address or "").strip()
    return not value or (5 <= len(value) <= 1000 and any(c.isalpha() for c in value)
                         and value.casefold() not in {"unknown", "none", "n/a", "test", "na"})


# Only unambiguous placeholder tokens are blocked. Unfamiliar names, numeric
# admission IDs and syntactically valid email addresses are not proof of dummy data.
_PLACEHOLDERS = {"test", "dummy", "placeholder", "unknown", "not applicable", "n/a", "none", "sample", "asdf", "qwerty", "tbd"}


def is_placeholder(value):
    return " ".join(str(value or "").casefold().split()) in _PLACEHOLDERS


def valid_identity_name(value, *, required=False):
    return valid_person_name(value, required=required) and not is_placeholder(value) and len(str(value or "").strip()) <= 150


def valid_identity_username(value):
    text = str(value or "").strip()
    return bool(text and len(text) <= 150 and re.fullmatch(r"[\w.@+-]+", text) and not is_placeholder(text))


def valid_identity_phone(value):
    text = str(value or "").strip()
    return valid_phone(text) and (not text or len(set(text)) > 1)


def valid_guardian_occupation(value):
    text = str(value or "").strip()
    return not text or (len(text) <= 100 and any(c.isalpha() for c in text) and not is_placeholder(text) and not any(ord(c) < 32 for c in text))


def valid_identity_email(value):
    from django.core.exceptions import ValidationError
    from django.core.validators import validate_email

    if not isinstance(value, str) or not value.strip() or len(value.strip()) > 254:
        return False
    try:
        validate_email(value.strip())
    except ValidationError:
        return False
    domain = value.strip().rsplit("@", 1)[-1]
    return "." in domain and not domain.startswith(".") and not domain.endswith(".")


def institution_contact_review_fields(organization):
    fields = []
    if organization.email and not valid_identity_email(organization.email):
        fields.append("Email")
    if not valid_phone(organization.phone):
        fields.append("Phone")
    return fields


def identity_review_fields(user, profile):
    """Return field labels only; never infer that a person is fictitious."""
    fields = []
    if not valid_identity_name(user.first_name, required=True):
        fields.append("First name")
    if not valid_identity_name(user.last_name):
        fields.append("Last name")
    if not valid_identity_username(user.username):
        fields.append("Username")
    if not valid_identity_email(user.email):
        fields.append("Email")
    if not valid_identity_phone(profile.phone):
        fields.append("Phone")
    if user.role == "student" and (not valid_admission_number(profile.admission_number) or is_placeholder(profile.admission_number)):
        fields.append("Admission number")
    if user.role == "parent" and not valid_guardian_occupation(profile.occupation):
        fields.append("Occupation")
    return fields
