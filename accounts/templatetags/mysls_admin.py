from django import template
from django.contrib.auth import get_user_model
from django.db.models import Count, Q

from institutions.models import Organization

register = template.Library()


@register.simple_tag(takes_context=True)
def platform_metrics(context):
    """Global dashboard totals are only visible to actual active superusers."""
    request = context.get("request")
    user = getattr(request, "user", None)
    if not user or not user.is_authenticated or not user.is_active or not user.is_superuser:
        return []
    orgs = Organization.objects.aggregate(total=Count("pk"), active=Count("pk", filter=Q(is_active=True)))
    users = get_user_model().objects.aggregate(
        total=Count("pk"),
        teachers=Count("pk", filter=Q(role="teacher")),
        students=Count("pk", filter=Q(role="student")),
        parents=Count("pk", filter=Q(role="parent")),
    )
    return [
        {"label": "Institutions", "value": orgs["total"], "tone": "blue", "icon": "▦"},
        {"label": "Active Institutions", "value": orgs["active"], "tone": "green", "icon": "✓"},
        {"label": "Total Users", "value": users["total"], "tone": "blue", "icon": "◎"},
        {"label": "Teachers", "value": users["teachers"], "tone": "purple", "icon": "T"},
        {"label": "Students", "value": users["students"], "tone": "blue", "icon": "S"},
        {"label": "Parents", "value": users["parents"], "tone": "amber", "icon": "P"},
    ]
