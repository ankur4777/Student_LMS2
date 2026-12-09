from django.test import TestCase
from django.urls import reverse


class PlatformAdminLoginDesignTests(TestCase):
    def test_admin_login_preserves_native_form(self):
        response = self.client.get(reverse("admin:login"), {"next": reverse("admin:index")})
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "mysls-admin-shell")
        self.assertContains(response, 'name="username"')
        self.assertContains(response, 'name="password"')
        self.assertContains(response, 'name="csrfmiddlewaretoken"')
        self.assertContains(response, 'name="next"')
