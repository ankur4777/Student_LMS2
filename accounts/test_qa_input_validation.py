from django.test import SimpleTestCase

from accounts.qa_validators import (
    valid_admission_number,
    valid_person_name,
    valid_phone,
    valid_qualification,
)


class CollegeAdminInputValidationTests(SimpleTestCase):
    def test_phone_validation_indian_and_international(self):
        for raw in ("1111111111", "8888888888", "12345", "123456789", "12345678", "1234567890123456", "22222222222", "11234567890", "91987654321", "614123456789", "999999999999", "abc1234567", "+14165551234", "98765-43210", "98765 43210"):
            with self.subTest(raw=raw):
                self.assertFalse(valid_phone(raw))
        for raw in ("9876543210", "14165551234", "61412345678", "919876543210", "61298765432", "0412345678", "0123456789"):
            with self.subTest(raw=raw):
                self.assertTrue(valid_phone(raw))
        self.assertFalse(valid_phone("", required=True))
        self.assertTrue(valid_phone(""))

    def test_name_and_qualification_validation(self):
        self.assertFalse(valid_person_name("11 11", required=True))
        self.assertFalse(valid_person_name("dddddd", required=True))
        self.assertTrue(valid_person_name("Aarav Singh", required=True))
        self.assertTrue(valid_person_name("O'Neil", required=True))
        self.assertFalse(valid_qualification("fail"))
        self.assertTrue(valid_qualification("B.Tech Computer Science"))

    def test_admission_number_validation(self):
        self.assertFalse(valid_admission_number("`1234567"))
        self.assertFalse(valid_admission_number("a b c"))
        self.assertTrue(valid_admission_number("ADM-2026/101"))
