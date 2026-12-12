import csv
from collections import defaultdict

from django.db.models import Prefetch, Q
from django.http import StreamingHttpResponse
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import (
    RecordedCourse, RecordedCourseAccess, RecordedLessonProgress,
    RecordedQuizAttempt, RecordedFinalExamAttempt, RecordedModuleQuiz,
)
from .progress import progress_payload
from liveclasses.video_sources import video_provider
from .progression import build_module_states


def assessment_result(attempt, now):
    total = len(attempt.questions)
    submitted = attempt.submitted_at
    correct, passed = attempt.correct_count, attempt.passed
    if not submitted and attempt.deadline <= now:
        submitted = attempt.deadline
        correct = sum(attempt.answers.get(str(i)) == q["correct_index"]
                      for i, q in enumerate(attempt.questions))
        passed = bool(total and correct * 100 >= total * attempt.passing_percent)
    return {
        "number": attempt.number, "title": attempt.title, "started_at": attempt.started_at,
        "submitted_at": submitted, "deadline": attempt.deadline,
        "total_questions": total, "correct_count": correct if submitted else None,
        "score_percent": round(100 * correct / max(1, total), 2) if submitted else None,
        "status": ("passed" if passed else "failed") if submitted else "in_progress",
    }


def best_score(results):
    return max((r["score_percent"] for r in results if r["score_percent"] is not None), default=None)


def assessment_status(results):
    if any(r["status"] == "passed" for r in results):
        return "passed"
    if any(r["status"] == "in_progress" for r in results):
        return "in_progress"
    return "failed" if results else "not_started"


def access_status(access, now):
    if access.revoked_at:
        return "revoked"
    if not access.is_active:
        return "inactive"
    if access.expires_at and access.expires_at <= now:
        return "expired"
    if access.starts_at > now:
        return "scheduled"
    return "active"


class CourseReport:
    def __init__(self, course, organization):
        self.course, self.organization = course, organization
        self.now = timezone.now()
        self.lessons = list(course.lessons.filter(is_active=True))
        self.lesson_ids = {lesson.id for lesson in self.lessons}
        self.modules = list(course.modules.order_by("position", "id"))
        self.lessons_by_module = defaultdict(list)
        for lesson in self.lessons:
            if lesson.module_id:
                self.lessons_by_module[lesson.module_id].append(lesson.id)
        self.quizzes = {q.module_id: q for q in RecordedModuleQuiz.objects.filter(module__course=course)}

    def accesses(self):
        course = self.course
        return RecordedCourseAccess.objects.filter(
            course=course, organization=self.organization,
            student__user__organization=self.organization,
        ).select_related("student__user", "certificate").order_by(
            "student__user__first_name", "student__user__last_name", "pk",
        ).prefetch_related(
            Prefetch("lesson_progress", queryset=RecordedLessonProgress.objects.filter(lesson__course=course, lesson__is_active=True), to_attr="report_progress"),
            Prefetch("quiz_attempts", queryset=RecordedQuizAttempt.objects.filter(quiz__module__course=course).select_related("quiz"), to_attr="report_quizzes"),
            Prefetch("final_exam_attempts", queryset=RecordedFinalExamAttempt.objects.filter(quiz__course=course), to_attr="report_exams"),
        )

    def row(self, access, detail=False):
        progress = {p.lesson_id: p for p in access.report_progress}
        completed = {p.lesson_id for p in progress.values() if p.completed_at}
        started = set(progress)
        quiz_results = defaultdict(list)
        passed_quizzes = set()
        for attempt in access.report_quizzes:
            result = assessment_result(attempt, self.now)
            quiz_results[attempt.quiz.module_id].append(result)
            if result["status"] == "passed":
                passed_quizzes.add(attempt.quiz_id)
        states = build_module_states(self.modules, self.lessons_by_module, self.quizzes,
                                     completed, started, passed_quizzes)
        exams = [assessment_result(a, self.now) for a in access.report_exams]
        complete_modules = sum(s["status"] == "completed" for s in states)
        total_lessons = len(self.lessons)
        tracked_lessons = [l for l in self.lessons if video_provider(l.video_url) != 'drive']
        lessons_complete = bool(total_lessons and len(completed) == total_lessons)
        learning_complete = lessons_complete and complete_modules == len(states)
        cert = getattr(access, "certificate", None)
        user = access.student.user
        row = {
            "access_id": access.pk, "student_id": access.student_id,
            "student_name": user.get_full_name().strip() or user.username,
            "admission_number": access.student.admission_number,
            "access_status": access_status(access, self.now), "access_expires_at": access.expires_at,
            "lesson_count": total_lessons, "completed_lessons": len(completed),
            "lesson_percent": int(100 * len(completed) / total_lessons) if total_lessons else 0,
            "self_reported_completed_lessons": sum(l.id in completed for l in self.lessons if video_provider(l.video_url) == "drive"),
            "average_watched_percent": round(sum(progress_payload(progress.get(l.id))["watched_percent"] for l in tracked_lessons) / len(tracked_lessons), 1) if tracked_lessons else None,
            "module_count": len(states), "completed_modules": complete_modules,
            "learning_status": "completed" if learning_complete else "in_progress" if started or exams or quiz_results else "not_started",
            "required_quizzes": sum(s["quiz_required"] for s in states),
            "passed_required_quizzes": sum(s["quiz_required"] and s["quiz_passed"] for s in states),
            "exam_status": assessment_status(exams), "exam_best_score": best_score(exams),
            "exam_attempts": len(exams), "certificate_id": str(cert.public_id) if cert else None,
            "certificate_issued_at": cert.issued_at if cert else None,
            "certificate_status": "issued" if cert else "eligible" if learning_complete and assessment_status(exams) == "passed" else "not_eligible",
            "last_activity": max(
                [p.updated_at for p in progress.values()] +
                [a.submitted_at or a.started_at for a in access.report_quizzes + access.report_exams],
                default=None,
            ),
        }
        if detail:
            modules = {m.id: m for m in self.modules}
            row["modules"] = [{**state, "title": modules[state["module_id"]].title,
                               "position": modules[state["module_id"]].position,
                               "lesson_count": len(self.lessons_by_module[state["module_id"]]),
                               "completed_lessons": sum(l in completed for l in self.lessons_by_module[state["module_id"]]),
                               "quiz_attempts": quiz_results[state["module_id"]]}
                              for state in states]
            row["lessons"] = [{"id": l.id, "title": l.title, "module_id": l.module_id, "video_provider": video_provider(l.video_url),
                               **progress_payload(progress.get(l.id))} for l in self.lessons]
            row["final_exam_results"] = exams
        return row


FILTERS = {
    "access_status": {"active", "expired", "revoked", "inactive", "scheduled"},
    "learning_status": {"not_started", "in_progress", "completed"},
    "exam_status": {"not_started", "in_progress", "passed", "failed"},
    "certificate_status": {"issued", "eligible", "not_eligible"},
}


def csv_safe(value):
    # Spreadsheet formula injection protection for user-controlled text.
    if value is None:
        return ""
    if isinstance(value, str) and (value.lstrip().startswith(("=", "+", "-", "@")) or value.startswith(("\t", "\r", "\n"))):
        return "'" + value
    return value


CSV_COLUMNS = [
    ("student_name", "Student"), ("admission_number", "Admission number"),
    ("access_status", "Access status"), ("access_expires_at", "Access expires"),
    ("learning_status", "Learning status"), ("completed_lessons", "Completed lessons"),
    ("lesson_count", "Total lessons"), ("lesson_percent", "Lesson completion %"),
    ("average_watched_percent", "Average tracked video watched %"),
    ("self_reported_completed_lessons", "Self-reported completed lessons"),
    ("completed_modules", "Completed modules"), ("module_count", "Total modules"),
    ("passed_required_quizzes", "Passed required quizzes"), ("required_quizzes", "Required quizzes"),
    ("exam_status", "Final exam status"), ("exam_best_score", "Best final exam score %"),
    ("exam_attempts", "Final exam attempts"), ("certificate_status", "Certificate status"),
    ("certificate_id", "Certificate ID"), ("certificate_issued_at", "Certificate issued"),
    ("last_activity", "Last activity"),
]


class Echo:
    def write(self, value):
        return value


class CollegeAdminCourseProgressAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, course_id, access_id=None):
        from .views import college_admin_organization

        org = college_admin_organization(request.user)
        if not org:
            return Response({"detail": "College Admin access required."}, status=403)
        course = RecordedCourse.objects.filter(pk=course_id, organization=org).first()
        if not course:
            return Response({"detail": "Course not found."}, status=404)
        report = CourseReport(course, org)
        accesses = report.accesses()
        if access_id is not None:
            access = accesses.filter(pk=access_id).first()
            if not access:
                return Response({"detail": "Student course access not found."}, status=404)
            response = Response({"student": report.row(access, detail=True)})
            response["Cache-Control"] = "private, no-store"
            return response

        filters = {}
        for field, choices in FILTERS.items():
            value = request.query_params.get(field, "")
            if value and value not in choices:
                return Response({"detail": f"Invalid {field} filter."}, status=400)
            if value:
                filters[field] = value
        search = request.query_params.get("search", "").strip()[:150]
        for term in search.split():
            accesses = accesses.filter(
                Q(student__user__first_name__icontains=term) |
                Q(student__user__last_name__icontains=term) |
                Q(student__user__username__icontains=term) |
                Q(student__admission_number__icontains=term)
            )

        def rows():
            for access in accesses.iterator(chunk_size=100):
                row = report.row(access)
                if all(row[field] == value for field, value in filters.items()):
                    yield row

        if request.query_params.get("export") == "csv":
            writer = csv.writer(Echo())
            def export():
                yield "\ufeff"
                yield writer.writerow([label for _, label in CSV_COLUMNS])
                for row in rows():
                    yield writer.writerow([csv_safe(row[key]) for key, _ in CSV_COLUMNS])
            response = StreamingHttpResponse(export(), content_type="text/csv; charset=utf-8")
            response["Content-Disposition"] = f'attachment; filename="course-{course.pk}-progress.csv"'
        else:
            try:
                page = int(request.query_params.get("page", "1"))
                if page < 1:
                    raise ValueError()
            except (TypeError, ValueError):
                return Response({"detail": "Page must be a positive integer."}, status=400)
            page_size = 25
            start = (page - 1) * page_size
            summary = {"students": 0, "active_access": 0, "learning_completed": 0,
                       "final_exam_passed": 0, "certificates_issued": 0, "average_lesson_percent": 0}
            page_rows = []
            total_percent = 0
            for index, row in enumerate(rows()):
                summary["students"] += 1
                summary["active_access"] += row["access_status"] == "active"
                summary["learning_completed"] += row["learning_status"] == "completed"
                summary["final_exam_passed"] += row["exam_status"] == "passed"
                summary["certificates_issued"] += row["certificate_status"] == "issued"
                total_percent += row["lesson_percent"]
                if start <= index < start + page_size:
                    page_rows.append(row)
            if summary["students"]:
                summary["average_lesson_percent"] = round(total_percent / summary["students"], 1)
            response = Response({"course": {"id": course.id, "title": course.title},
                                 "summary": summary, "students": page_rows,
                                 "page": page, "page_size": page_size})
        response["Cache-Control"] = "private, no-store"
        return response
