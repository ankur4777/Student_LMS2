"""Distinguish proven account-role conflicts from possible duplicate people."""
from django.db.models import Exists, OuterRef, Q

from .models import User


def admin_email_conflict(user):
    if not user.organization_id or not user.email.strip():
        return False
    return User.objects.filter(
        organization_id=user.organization_id,
        role=User.Role.COLLEGE_ADMIN,
        email__iexact=user.email.strip(),
    ).exclude(pk=user.pk).exists()


def student_enrollment_conflict(user):
    if user.role != User.Role.STUDENT or user.is_staff or user.is_superuser:
        return "This account is not an ordinary student account."
    if admin_email_conflict(user):
        return "This student shares an email with a college admin account. Correct the account email before enrolling or reactivating."
    return ""


def flagged_enrollments(queryset):
    """Return distinct active conflicts, scoped by the caller to one institution."""
    admin_email = User.objects.filter(
        organization_id=OuterRef("student__user__organization_id"),
        role=User.Role.COLLEGE_ADMIN,
        email__iexact=OuterRef("student__user__email"),
    ).exclude(email="")
    return queryset.filter(is_active=True).annotate(
        shared_admin_email=Exists(admin_email),
    ).filter(
        ~Q(student__user__role=User.Role.STUDENT)
        | Q(student__user__is_staff=True)
        | Q(student__user__is_superuser=True)
        | Q(shared_admin_email=True)
    )
