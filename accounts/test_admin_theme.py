from django.contrib.auth import get_user_model
from django.test import TestCase
from django.urls import reverse

from institutions.models import Organization


class PlatformAdminThemeTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.admin = get_user_model().objects.create_superuser(username="theme-admin", password="LocalTestPass123!")
        cls.staff = get_user_model().objects.create_user(username="theme-staff", password="LocalTestPass123!", role="college_admin", is_staff=True)
        cls.organization = Organization.objects.create(name="Theme test institution", code="THEME-TEST")

    def test_dashboard_uses_theme_and_real_metrics(self):
        self.client.force_login(self.admin)
        response = self.client.get(reverse("admin:index"))
        self.assertContains(response, "Platform Overview")
        self.assertContains(response, "mysls-admin-nav")
        self.assertContains(response, "Active Institutions")
        self.assertContains(response, "Recent Activity")
        self.assertContains(response, reverse("admin:institutions_organization_changelist"))

    def test_global_metrics_not_exposed_to_limited_staff(self):
        self.client.force_login(self.staff)
        response = self.client.get(reverse("admin:index"))
        self.assertEqual(response.status_code, 200)
        self.assertNotContains(response, "Active Institutions")
        self.assertNotContains(response, reverse("admin:institutions_organization_changelist"))

    def test_list_and_edit_keep_native_admin_forms(self):
        self.client.force_login(self.admin)
        response = self.client.get(reverse("admin:institutions_organization_changelist"))
        self.assertContains(response, "result_list")
        self.assertContains(response, "mysls-admin-nav")
        response = self.client.get(reverse("admin:institutions_organization_change", args=[self.organization.pk]))
        self.assertContains(response, 'name="csrfmiddlewaretoken"')
        self.assertContains(response, 'name="_save"')
        self.assertContains(response, "Theme test institution")

    def test_unauthenticated_dashboard_requires_login(self):
        response = self.client.get(reverse("admin:index"))
        self.assertRedirects(response, reverse("admin:login") + "?next=/admin/", fetch_redirect_response=False)
