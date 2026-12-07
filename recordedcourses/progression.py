"""Shared server-side rules for sequential recorded course access."""
from collections import defaultdict

from django.utils import timezone

from .models import RecordedLesson, RecordedModule, RecordedModuleQuiz


def module_states(access, now=None):
    now = now or timezone.now()
    lessons_by_module = defaultdict(list)
    for lesson_id, module_id in RecordedLesson.objects.filter(
        course_id=access.course_id, is_active=True, module_id__isnull=False,
    ).values_list("id", "module_id"):
        lessons_by_module[module_id].append(lesson_id)
    modules = list(RecordedModule.objects.filter(course_id=access.course_id).order_by("position", "id"))
    quizzes = {quiz.module_id: quiz for quiz in RecordedModuleQuiz.objects.filter(module__course_id=access.course_id)}
    completed = set(access.lesson_progress.filter(
        lesson__course_id=access.course_id, lesson__is_active=True, completed_at__isnull=False,
    ).values_list("lesson_id", flat=True))
    started = set(access.lesson_progress.filter(
        lesson__course_id=access.course_id, lesson__is_active=True,
    ).values_list("lesson_id", flat=True))
    passed_quizzes = set()
    # Expired attempts are logically graded from saved answers, even if the
    # student has not reopened the quiz API to persist the final result yet.
    for attempt in access.quiz_attempts.filter(quiz__module__course_id=access.course_id):
        if attempt.submitted_at:
            if attempt.passed:
                passed_quizzes.add(attempt.quiz_id)
        elif attempt.deadline <= now:
            total = len(attempt.questions)
            correct = sum(attempt.answers.get(str(i)) == question["correct_index"]
                          for i, question in enumerate(attempt.questions))
            if total and correct * 100 >= total * attempt.passing_percent:
                passed_quizzes.add(attempt.quiz_id)

    return build_module_states(modules, lessons_by_module, quizzes, completed, started, passed_quizzes)


def build_module_states(modules, lessons_by_module, quizzes, completed, started, passed_quizzes):
    """Calculate progression using preloaded data (also used by admin reports)."""
    states = []
    unlocked = True
    for module in modules:
        lesson_ids = lessons_by_module[module.id]
        if not lesson_ids:
            continue
        quiz = quizzes.get(module.id)
        quiz_required = bool(quiz and quiz.is_published)
        quiz_passed = bool(quiz and quiz.id in passed_quizzes)
        lessons_complete = all(lesson_id in completed for lesson_id in lesson_ids)
        complete = lessons_complete and (not quiz_required or quiz_passed)
        if not unlocked:
            status = "locked"
        elif complete:
            status = "completed"
        elif any(lesson_id in started for lesson_id in lesson_ids):
            status = "in_progress"
        else:
            status = "available"
        states.append({
            "module_id": module.id, "locked": not unlocked, "status": status,
            "quiz_required": quiz_required, "quiz_passed": quiz_passed,
            "lessons_complete": lessons_complete,
        })
        unlocked = unlocked and complete
    return states


def module_is_unlocked(access, module_id):
    # Legacy lessons that have not been assigned to a module stay accessible.
    if module_id is None:
        return True
    return any(state["module_id"] == module_id and not state["locked"] for state in module_states(access))


def final_exam_eligible(access, now=None):
    lesson_ids = list(RecordedLesson.objects.filter(
        course_id=access.course_id, is_active=True,
    ).values_list("id", flat=True))
    if not lesson_ids:
        return False
    completed_count = access.lesson_progress.filter(
        lesson_id__in=lesson_ids, completed_at__isnull=False,
    ).count()
    return completed_count == len(lesson_ids) and all(
        state["status"] == "completed" for state in module_states(access, now)
    )
