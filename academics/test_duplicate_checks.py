from datetime import date
from io import StringIO

from django.core.management import call_command
from django.test import TestCase

from accounts.models import User, StudentProfile, TeacherProfile
from academics.models import AcademicSession, ClassRoom, Section, Subject, TeacherAssignment
from academics.duplicate_checks import student_duplicate_candidates, exam_conflicts
from institutions.models import Organization
from studentresults.models import Exam


class DuplicateChecksTests(TestCase):
    def setUp(self):
        self.org = Organization.objects.create(name="Duplicate College", code="DUP-QA")
        self.other = Organization.objects.create(name="Other College", code="DUP-OTHER")
        self.session = AcademicSession.objects.create(
            organization=self.org, name="2026", start_date=date(2026, 1, 1), end_date=date(2026, 12, 31),
        )
        self.classroom = ClassRoom.objects.create(organization=self.org, academic_session=self.session, name="Class 10")
        self.section = Section.objects.create(organization=self.org, classroom=self.classroom, name="A")
        self.subject = Subject.objects.create(organization=self.org, classroom=self.classroom, name="Science")
        teacher = TeacherProfile.objects.create(
            user=User.objects.create_user(username="dup-teacher", role="teacher", organization=self.org),
            employee_id="DUP-T",
        )
        self.assignment = TeacherAssignment.objects.create(teacher=teacher, section=self.section, subject=self.subject)
        self.day = date(2026, 10, 1)

    def student(self, username, dob):
        user = User.objects.create_user(
            username=username, role="student", organization=self.org, first_name="Aarav", last_name="Singh",
        )
        return StudentProfile.objects.create(user=user, admission_number=username, address="12 Main Road", date_of_birth=dob)

    def test_student_match_normalizes_and_respects_distinguishing_birth_date(self):
        student = self.student("dup-student", date(2011, 1, 1))
        args = (" aarav ", "SINGH", "12   main road")
        self.assertEqual(student_duplicate_candidates(self.org, *args), [student.user_id])
        self.assertEqual(student_duplicate_candidates(self.other, *args), [])
        self.assertEqual(student_duplicate_candidates(self.org, *args, date(2012, 1, 1)), [])
        self.assertEqual(student_duplicate_candidates(self.org, *args, exclude_user_id=student.user_id), [])

    def test_cross_format_exam_conflict_and_self_exclusion(self):
        exam = Exam.objects.create(
            organization=self.org, section=self.section, name="Paper Science",
            exam_date=self.day, teacher_assignment=self.assignment,
        )
        self.assertTrue(exam_conflicts(self.org, self.section, self.subject, self.day, "Online Science"))
        self.assertTrue(exam_conflicts(self.org, self.section, self.subject, date(2026, 10, 2), "paper science"))
        self.assertFalse(exam_conflicts(self.org, self.section, self.subject, self.day, exam.name, exclude_id=exam.pk))
        self.assertFalse(exam_conflicts(self.org, self.section, self.subject, date(2026, 10, 2), "Online Science"))

    def test_audit_identifies_existing_conflicts_without_modifying_records(self):
        first = self.student("dup-one", None)
        second = self.student("dup-two", None)
        exam = Exam.objects.create(
            organization=self.org, section=self.section, name="Paper Science",
            exam_date=self.day, teacher_assignment=self.assignment,
        )
        online = Exam.objects.create(
            organization=self.org, section=self.section, name="Online Science",
            exam_date=self.day, online_teacher_assignment=self.assignment,
        )
        output = StringIO()
        call_command("audit_college_data_integrity", organization_id=self.org.pk, stdout=output)
        self.assertIn(f"Review student user IDs: {sorted([first.user_id, second.user_id])}", output.getvalue())
        self.assertIn(f"'exam_ids': {sorted([exam.pk, online.pk])}", output.getvalue())
        self.assertEqual(Exam.objects.filter(organization=self.org).count(), 2)
        self.assertEqual(StudentProfile.objects.filter(user__organization=self.org).count(), 2)
