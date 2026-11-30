"""College Admin input validation shared by create/update endpoints.

Do not rewrite existing records: validate only new/edited inputs. Optional
phone numbers remain optional except for active teacher accounts.
"""
import re


def valid_phone(value, *, required=False):
    text = str(value or "").strip()
    if not text:
        return not required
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
