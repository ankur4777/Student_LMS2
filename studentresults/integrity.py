from studentresults.models import StudentResult
from academics.models import StudentEnrollment, Subject
from academics.subject_access import eligible_enrollments_for_subject


def historical_exam_results(exam):
    return StudentResult.objects.filter(
        exam=exam, student__user__organization_id=exam.organization_id,
        subject__organization_id=exam.organization_id,
        subject__classroom_id=exam.section.classroom_id,
        teacher__user__organization_id=exam.organization_id,
    )


def valid_exam_assignment(exam, assignment):
    return bool(assignment and
        assignment.section_id == exam.section_id and
        assignment.subject.organization_id == exam.organization_id and
        assignment.subject.classroom_id == exam.section.classroom_id and
        assignment.teacher.user.organization_id == exam.organization_id and
        assignment.teacher.user.role == "teacher"
    )


def exam_metadata_state(exam):
    assignment = exam.teacher_assignment or exam.online_teacher_assignment
    if assignment:
        return "complete" if valid_exam_assignment(exam, assignment) else "review_required"
    return "historical" if historical_exam_results(exam).exists() else "review_required"


def exam_eligible_enrollments(exam):
    """Use the same subject selection as assignments, including legacy exams."""
    assignment = exam.teacher_assignment or exam.online_teacher_assignment
    subject = assignment.subject if valid_exam_assignment(exam, assignment) else None
    if subject is None and not assignment:
        ids = list(historical_exam_results(exam).values_list("subject_id", flat=True).distinct())
        if len(ids) == 1:
            subject = Subject.objects.filter(pk=ids[0], organization=exam.organization).first()
    if subject is not None:
        return eligible_enrollments_for_subject(subject, section=exam.section, organization=exam.organization)
    # Incomplete metadata and historical multi-subject exams retain the
    # section roster until reviewed; never guess a subject for these exams.
    return StudentEnrollment.objects.filter(
        section=exam.section, section__organization=exam.organization,
        is_active=True, student__user__organization=exam.organization,
        student__user__role="student", student__user__is_staff=False,
        student__user__is_superuser=False,
    )
