"""Common definitions for dashboard and report enrollment counts."""
from academics.models import StudentEnrollment
from academics.subject_access import eligible_enrollments_for_subject


def active_reporting_enrollments(organization, filters=None):
    """Active enrollment rows, not a count of registered user accounts."""
    rows = StudentEnrollment.objects.filter(
        is_active=True,
        student__user__organization=organization,
        student__user__role="student",
        student__user__is_staff=False,
        student__user__is_superuser=False,
        section__organization=organization,
        section__classroom__organization=organization,
        section__classroom__academic_session__organization=organization,
    )
    filters = filters or {}
    if filters.get("session"):
        rows = rows.filter(section__classroom__academic_session=filters["session"])
    if filters.get("classroom"):
        rows = rows.filter(section__classroom=filters["classroom"])
    if filters.get("section"):
        rows = rows.filter(section=filters["section"])
    if filters.get("subject"):
        eligible = eligible_enrollments_for_subject(
            filters["subject"], organization=organization,
            section=filters.get("section"),
        )
        rows = rows.filter(pk__in=eligible.values("pk"))
    return rows
