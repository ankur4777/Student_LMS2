from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from academics.models import TeacherAssignment
from academics.duplicate_checks import lock_college, exam_conflicts
from accounts.models import StudentProfile
from accounts.qa_validators import valid_postal_code, valid_student_address
from institutions.models import Organization
from studentresults.models import Exam
from studentresults.integrity import exam_metadata_state, valid_exam_assignment


class Command(BaseCommand):
    help = "Audit incomplete exam and address records; optionally link a reviewed unused paper exam."

    def add_arguments(self, parser):
        parser.add_argument("--organization-id", type=int, required=True)
        parser.add_argument("--exam-id", type=int)
        parser.add_argument("--assignment-id", type=int)
        parser.add_argument("--apply", action="store_true")

    @transaction.atomic
    def handle(self, *args, **options):
        org = Organization.objects.filter(pk=options["organization_id"]).first()
        if not org:
            raise CommandError("Organization not found.")
        exams = Exam.objects.filter(
            organization=org, section__organization=org,
            section__classroom__organization=org,
            section__classroom__academic_session__organization=org,
        )
        if options["apply"]:
            if not options["exam_id"] or not options["assignment_id"]:
                raise CommandError("--apply requires reviewed --exam-id and --assignment-id.")
            lock_college(org.pk)
            exam = exams.select_for_update().filter(pk=options["exam_id"]).first()
            if not exam or exam.teacher_assignment_id or exam.online_teacher_assignment_id:
                raise CommandError("Only exams with no saved assignment can be repaired here.")
            if exam.is_published or exam.results.exists() or exam.attempts.exists() or exam.questions.exists():
                raise CommandError("Exam has historical work or publication; review manually without changing its history.")
            assignment = TeacherAssignment.objects.filter(pk=options["assignment_id"], is_active=True).first()
            if not valid_exam_assignment(exam, assignment):
                raise CommandError("Assignment must match the exam institution, section and subject's class.")
            conflict = exam_conflicts(org, exam.section, assignment.subject, exam.exam_date, exam.name, exclude_id=exam.pk)
            if conflict:
                raise CommandError(conflict)
            exam.teacher_assignment = assignment
            exam.save(update_fields=["teacher_assignment", "updated_at"])
            self.stdout.write(self.style.SUCCESS(f"Linked reviewed exam {exam.pk} to assignment {assignment.pk}."))
            return

        missing = 0
        if options["exam_id"]:
            exams = exams.filter(pk=options["exam_id"])
        for exam in exams.select_related(
            "teacher_assignment__subject", "teacher_assignment__teacher__user",
            "online_teacher_assignment__subject", "online_teacher_assignment__teacher__user",
            "section__classroom",
        ):
            if exam_metadata_state(exam) == "review_required":
                missing += 1
                self.stdout.write(f"Exam ID: {exam.pk} | Section ID: {exam.section_id} | Published: {exam.is_published}")
        self.stdout.write(f"Exams needing metadata review: {missing}")
        incomplete = 0
        for profile in StudentProfile.objects.filter(user__organization=org, user__role="student").exclude(address=""):
            if not valid_student_address(profile.address) or not valid_postal_code(profile.postal_code):
                incomplete += 1
                self.stdout.write(f"Student user ID: {profile.user_id} | Review full address/postal code")
        self.stdout.write(f"Student addresses needing review: {incomplete}")
        self.stdout.write("Read only. No data changed. Do not guess missing information.")
