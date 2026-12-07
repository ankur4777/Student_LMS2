from datetime import datetime, time, timedelta

from django.utils import timezone


def assignment_deadline(assignment):
    if assignment.due_time:
        local = datetime.combine(assignment.due_date, assignment.due_time)
    else:
        local = datetime.combine(assignment.due_date + timedelta(days=1), time.min)
    return timezone.make_aware(local, timezone.get_current_timezone())


def session_deadline(assignment):
    end = assignment.teacher_assignment.section.classroom.academic_session.end_date
    return timezone.make_aware(datetime.combine(end + timedelta(days=1), time.min), timezone.get_current_timezone())


def submission_window(assignment, student, now=None):
    now = now or timezone.now()
    deadline = assignment_deadline(assignment)
    extension = assignment.reopen_requests.filter(student=student, status="approved").order_by("-extended_until").first()
    if extension and extension.extended_until:
        deadline = max(deadline, extension.extended_until)
    deadline = min(deadline, session_deadline(assignment))
    return deadline, now >= deadline


def serialize_reopen_request(item):
    if item is None:
        return None
    return {"id": item.id, "status": item.status, "reason": item.reason,
            "teacher_note": item.teacher_note, "extended_until": item.extended_until,
            "requested_at": item.requested_at, "reviewed_at": item.reviewed_at}
