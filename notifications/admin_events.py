"""Tenant-scoped in-app College Admin activity alerts."""
from accounts.models import User
from .models import Notification

MENU_ROUTES = (
    "dashboard", "students", "teachers", "parents", "academic-sessions", "classes",
    "sections", "subjects", "enrollments", "teacher-assignments", "class-feature-access",
    "live-classes", "attendance", "leave-requests", "assignments", "results", "documents",
    "recorded-courses", "fees", "recorded-course-purchases", "reports", "notices", "profile",
)


def menu_category(url):
    path = (url or "").split("?", 1)[0].split("#", 1)[0].rstrip("/")
    for category in MENU_ROUTES:
        prefix = "/college-admin/" + category
        if path == prefix or path.startswith(prefix + "/"):
            return category
    return "notifications"


def notify_college_admins(organization, *, title, message, route, event, notification_type=Notification.Type.GENERAL):
    """Use a stable event reference in the local URL for deduplication.
    These alerts are in-app only, including when backfilled.
    """
    if not organization or not organization.is_active:
        return 0
    related_url = f"{route}?notification_event={event}"
    created_count = 0
    for admin_id in User.objects.filter(
        organization=organization, role=User.Role.COLLEGE_ADMIN, is_active=True
    ).values_list("pk", flat=True).iterator():
        _, created = Notification.objects.get_or_create(
            organization=organization, user_id=admin_id, title=title,
            related_url=related_url, notification_type=notification_type,
            defaults={"message": message, "is_read": False},
        )
        created_count += int(created)
    return created_count


def notify_fee_proof(proof):
    if proof.status != "pending":
        return 0
    return notify_college_admins(
        proof.organization, title="Fee Payment Proof Submitted",
        message=f"Payment proof #{proof.pk} for {proof.student_fee.student} awaits verification. Amount: {proof.amount}.",
        route="/college-admin/fees", event=f"fee-proof-{proof.pk}",
    )


def notify_recorded_purchase(purchase, purchase_type, *, proof=False):
    if purchase.status != "pending":
        return 0
    label = "Recorded Course" if purchase_type == "course" else "Recorded Class"
    name = purchase.course.title if purchase_type == "course" else purchase.recording.title
    return notify_college_admins(
        purchase.organization,
        title=f"{label} Payment Proof Submitted" if proof else f"New {label} Purchase",
        message=f'{label} purchase #{purchase.pk} for "{name}" ({purchase.student}) awaits verification. Amount: {purchase.amount}.',
        route="/college-admin/recorded-course-purchases",
        event=f"{purchase_type}-purchase-{purchase.pk}" + ("-proof" if proof else ""),
    )
