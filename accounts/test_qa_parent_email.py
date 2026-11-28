from django.test import SimpleTestCase

from accounts.views import valid_parent_email


class ParentEmailValidationTests(SimpleTestCase):
    def test_rejects_missing_domain_dot_and_invalid_addresses(self):
        for email in ("xyz@gmailcom", "not-an-email", "abc@", "@example.com", ""):
            with self.subTest(email=email):
                self.assertFalse(valid_parent_email(email))

    def test_accepts_valid_parent_email(self):
        for email in ("parent@gmail.com", "teacher+parent@school.edu.au"):
            with self.subTest(email=email):
                self.assertTrue(valid_parent_email(email))
