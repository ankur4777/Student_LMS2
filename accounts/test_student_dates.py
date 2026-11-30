from datetime import date

from django.test import SimpleTestCase, override_settings

from accounts.student_dates import validate_student_dates


@override_settings(STUDENT_MINIMUM_ADMISSION_AGE=3)
class StudentDateValidationTests(SimpleTestCase):
    def test_reject_birth_after_admission_and_under_age(self):
        for birth in ("2026-11-13", "2024-11-13", "2023-11-13"):
            with self.subTest(birth=birth), self.assertRaises(ValueError):
                validate_student_dates(birth, "2026-11-12", today=date(2026, 11, 30))

    def test_reject_invalid_calendar_dates(self):
        for value in ("2026-02-30", "not-a-date", 123):
            with self.subTest(value=value), self.assertRaises(ValueError):
                validate_student_dates(value, "2026-11-12", today=date(2026, 11, 30))

    def test_later_class_enrollment_is_valid(self):
        self.assertEqual(validate_student_dates(
            "2006-11-13", "2026-11-12", first_enrolled="2026-11-30",
            today=date(2026, 11, 30),
        ), (date(2006, 11, 13), date(2026, 11, 12)))

    def test_admission_after_recorded_enrollment_is_invalid(self):
        with self.assertRaises(ValueError):
            validate_student_dates("2006-01-01", "2026-11-30",
                first_enrolled="2026-11-12", today=date(2026, 11, 30))

    def test_optional_dates_preserved(self):
        self.assertEqual(validate_student_dates(None, None), (None, None))
