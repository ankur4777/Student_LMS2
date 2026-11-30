from studentresults.models import StudentResult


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
