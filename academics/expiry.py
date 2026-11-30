"""Expiry is derived from the configured Django timezone, preserving history."""
from django.db.models import Q
from django.utils import timezone


def ended_live_classes(now=None):
    now = timezone.localtime(now or timezone.now())
    return Q(class_date__lt=now.date()) | Q(
        class_date=now.date(), end_time__lte=now.time().replace(tzinfo=None)
    )


def expired_live_classes(now=None):
    now = timezone.localtime(now or timezone.now())
    return Q(status__in=("scheduled", "live")) & (
        ended_live_classes(now) | Q(teacher_assignment__section__classroom__academic_session__end_date__lt=now.date())
    )


def live_effective_status(item, now=None):
    now = timezone.localtime(now or timezone.now())
    if item.status in ("scheduled", "live") and (
        item.teacher_assignment.section.classroom.academic_session.end_date < now.date() or
        item.class_date < now.date() or (
            item.class_date == now.date() and item.end_time <= now.time().replace(tzinfo=None)
        )
    ):
        return "expired"
    return item.status


def overdue_assignments(now=None):
    now = timezone.localtime(now or timezone.now())
    return Q(due_date__lt=now.date()) | Q(
        due_date=now.date(), due_time__lt=now.time().replace(tzinfo=None)
    )


def assignment_effective_status(item, now=None):
    if not item.is_published:
        return "draft"
    now = timezone.localtime(now or timezone.now())
    if item.teacher_assignment.section.classroom.academic_session.end_date < now.date():
        return "closed"
    if item.due_date < now.date() or (
        item.due_date == now.date() and item.due_time is not None
        and item.due_time < now.time().replace(tzinfo=None)
    ):
        return "overdue"
    return "published"


def session_has_expired(session):
    return session.end_date < timezone.localdate()
