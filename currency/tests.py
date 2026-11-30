from decimal import Decimal
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from .services import (
    CurrencyServiceError,
    convert_amount,
    get_client_ip,
    get_currency_context,
    is_public_ip,
)


class CurrencyServiceTests(TestCase):
    def setUp(self):
        cache.clear()
        self.client = APIClient()

    def tearDown(self):
        cache.clear()

    def test_public_ip_detection(self):
        self.assertTrue(is_public_ip("8.8.8.8"))
        self.assertTrue(is_public_ip("2001:4860:4860::8888"))
        self.assertFalse(is_public_ip("127.0.0.1"))
        self.assertFalse(is_public_ip("10.0.0.5"))
        self.assertFalse(is_public_ip("not-an-ip"))

    def test_client_ip_uses_remote_addr_by_default(self):
        request = self.client.get("/api/currency/").wsgi_request
        request.META["REMOTE_ADDR"] = "8.8.8.8"
        request.META["HTTP_X_FORWARDED_FOR"] = "1.1.1.1"
        self.assertEqual(get_client_ip(request), "8.8.8.8")

    @override_settings(CURRENCY_TRUST_PROXY_HEADERS=True)
    def test_client_ip_can_use_cloudflare_header_when_trusted(self):
        request = self.client.get("/api/currency/").wsgi_request
        request.META["REMOTE_ADDR"] = "10.0.0.10"
        request.META["HTTP_CF_CONNECTING_IP"] = "8.8.8.8"
        self.assertEqual(get_client_ip(request), "8.8.8.8")

    def test_convert_amount_rounds_to_two_decimal_places(self):
        self.assertEqual(
            convert_amount("20000", Decimal("0.01125")),
            Decimal("225.00"),
        )

    def test_context_falls_back_to_base_currency_for_private_ip(self):
        request = self.client.get("/api/currency/").wsgi_request

        with patch("currency.services.get_exchange_rates") as rates:
            context = get_currency_context(request)
            rates.assert_not_called()

        self.assertEqual(context["currency"], "INR")
        self.assertEqual(context["rate"], Decimal("1"))
        self.assertEqual(context["source"], "fallback")

    @patch("currency.services._http_get_json")
    def test_context_uses_ip_currency_and_exchange_rate(self, http_get):
        http_get.side_effect = [
            {
                "country_code": "US",
                "country_name": "United States",
                "currency": "USD",
            },
            {
                "result": "success",
                "base_code": "INR",
                "time_last_update_utc": "Sat, 26 Sep 2026 00:00:00 +0000",
                "time_next_update_utc": "Sun, 27 Sep 2026 00:00:00 +0000",
                "rates": {"INR": 1, "USD": 0.01125},
            },
        ]
        request = self.client.get("/api/currency/").wsgi_request

        context = get_currency_context(request, override_ip="8.8.8.8")

        self.assertEqual(context["country_code"], "US")
        self.assertEqual(context["currency"], "USD")
        self.assertEqual(context["currency_symbol"], "$")
        self.assertEqual(context["rate"], Decimal("0.01125"))
        self.assertEqual(context["source"], "ip")
        self.assertEqual(http_get.call_count, 2)

    @patch("currency.services._http_get_json")
    def test_invalid_exchange_response_raises_service_error(self, http_get):
        http_get.side_effect = [
            {
                "country_code": "GB",
                "country_name": "United Kingdom",
                "currency": "GBP",
            },
            {"result": "error", "error-type": "quota-reached"},
        ]
        request = self.client.get("/api/currency/").wsgi_request

        with self.assertRaises(CurrencyServiceError):
            get_currency_context(request, override_ip="8.8.8.8")

    @override_settings(DEBUG=True)
    @patch("currency.services._http_get_json")
    def test_currency_api_returns_conversion_for_debug_ip_override(self, http_get):
        http_get.side_effect = [
            {
                "country_code": "GB",
                "country_name": "United Kingdom",
                "currency": "GBP",
            },
            {
                "result": "success",
                "base_code": "INR",
                "rates": {"INR": 1, "GBP": 0.0095},
            },
        ]

        response = self.client.get(
            "/api/currency/",
            {"ip": "1.1.1.1", "amount": "20000"},
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["country_code"], "GB")
        self.assertEqual(response.data["currency"], "GBP")
        self.assertEqual(response.data["converted_amount"], "190.00")
        self.assertEqual(response.data["rate"], "0.0095")

    @override_settings(CURRENCY_BASE_CODE="INR")
    @patch("currency.services.get_ip_location")
    @patch("currency.services.get_exchange_rates")
    def test_authenticated_currency_follows_institution_not_ip(self, rates, ip):
        from accounts.models import User
        from institutions.models import Organization
        org = Organization.objects.create(name="Australian College", code="AU-TEST", region="AU")
        student = User.objects.create_user(username="au-student", role="student", organization=org)
        rates.return_value = {"rates": {"AUD": "0.018", "CAD": "0.016"}}
        self.client.force_authenticate(student)
        response = self.client.get("/api/currency/", {"amount": "20000"}, REMOTE_ADDR="8.8.8.8")
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data["currency"], "AUD")
        self.assertEqual(response.data["locale"], "en-AU")
        self.assertEqual(response.data["converted_amount"], "360.00")
        self.assertEqual(response.data["source"], "institution")
        self.assertEqual(response["Cache-Control"], "private, no-store")
        ip.assert_not_called()
        org.region = "CA"
        org.save(update_fields=["region"])
        student.refresh_from_db()
        response = self.client.get("/api/currency/")
        self.assertEqual(response.data["currency"], "CAD")
        self.assertEqual(response.data["locale"], "en-CA")

    @override_settings(CURRENCY_BASE_CODE="INR")
    @patch("currency.services.get_exchange_rates", side_effect=CurrencyServiceError("Unavailable"))
    def test_institution_currency_fallback_is_not_mislabeled(self, rates):
        from accounts.models import User
        from institutions.models import Organization
        org = Organization.objects.create(name="Australian College", code="AU-FALLBACK", region="AU")
        student = User.objects.create_user(username="au-fallback", role="student", organization=org)
        self.client.force_authenticate(student)
        response = self.client.get("/api/currency/", {"amount": "20000"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data["preferred_currency"], "AUD")
        self.assertEqual(response.data["currency"], "INR")
        self.assertEqual(response.data["converted_amount"], "20000.00")
        self.assertEqual(response.data["source"], "institution_fallback")

    def test_institution_region_edit_is_role_scoped(self):
        from accounts.models import User
        from institutions.models import Organization
        org = Organization.objects.create(name="College", code="REGION")
        other = Organization.objects.create(name="Other", code="REGION-OTHER")
        student = User.objects.create_user(username="region-student", role="student", organization=org)
        admin = User.objects.create_user(username="region-admin", role="college_admin", organization=org)
        url = "/api/accounts/college-admin/institution-settings/"
        self.client.force_authenticate(student)
        self.assertEqual(self.client.patch(url, {"region": "AU"}, format="json").status_code, 403)
        self.client.force_authenticate(admin)
        self.assertEqual(self.client.patch(url, {"region": "XX"}, format="json").status_code, 400)
        response = self.client.patch(url, {"region": "AU"}, format="json")
        self.assertEqual(response.status_code, 200, response.data)
        org.refresh_from_db()
        other.refresh_from_db()
        self.assertEqual(org.region, "AU")
        self.assertEqual(other.region, "IN")
