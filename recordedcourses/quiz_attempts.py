from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.feature_access import StudentClassFeaturePermission
from .models import RecordedCourseAccess, RecordedModuleQuiz, RecordedQuizAttempt, RecordedFinalExam, RecordedFinalExamAttempt
from .progression import module_is_unlocked, module_states, final_exam_eligible


def finalize_attempt(attempt, now):
    if attempt.submitted_at:
        return
    total = len(attempt.questions)
    attempt.correct_count = sum(
        attempt.answers.get(str(index)) == question["correct_index"]
        for index, question in enumerate(attempt.questions)
    )
    attempt.passed = bool(total and attempt.correct_count * 100 >= total * attempt.passing_percent)
    attempt.submitted_at = min(now, attempt.deadline)
    attempt.save(update_fields=["correct_count", "passed", "submitted_at"])


def attempt_payload(attempt):
    result = {
        "id": attempt.id, "number": attempt.number, "title": attempt.title,
        "deadline": attempt.deadline, "submitted_at": attempt.submitted_at,
        "total_questions": len(attempt.questions),
        "passing_percent": attempt.passing_percent,
    }
    if attempt.submitted_at:
        result.update(correct_count=attempt.correct_count, passed=attempt.passed,
                      score_percent=round(100 * attempt.correct_count / max(1, len(attempt.questions)), 2))
    else:
        result.update(questions=[{"prompt": q["prompt"], "options": q["options"]} for q in attempt.questions],
                      answers=attempt.answers)
    return result


class StudentModuleQuizAPIView(APIView):
    permission_classes = [IsAuthenticated, StudentClassFeaturePermission]
    student_feature_key = "recorded_courses"
    quiz_model = RecordedModuleQuiz
    attempt_model = RecordedQuizAttempt

    def context(self, request, course_id, module_id):
        from .views import active_recorded_course_access

        _, access = active_recorded_course_access(request.user, course_id)
        if not access:
            return None, None, Response({"detail": "Active course access is required."}, status=403)
        access = RecordedCourseAccess.objects.select_for_update().select_related("course").get(pk=access.pk)
        if not access.has_access or not access.course.is_active:
            return None, None, Response({"detail": "Active course access is required."}, status=403)
        quiz = RecordedModuleQuiz.objects.select_related("module").filter(
            module_id=module_id, module__course_id=course_id,
            module__course__organization=request.user.organization,
        ).first()
        if quiz and not module_is_unlocked(access, module_id):
            return None, None, Response({"detail": "This module is locked. Complete the previous module first."}, status=403)
        return access, quiz, None

    def eligible(self, access, quiz, now):
        lesson_ids = list(quiz.module.lessons.filter(course_id=access.course_id, is_active=True).values_list("id", flat=True))
        complete_count = access.lesson_progress.filter(lesson_id__in=lesson_ids, completed_at__isnull=False).count()
        return bool(lesson_ids) and complete_count == len(lesson_ids)

    def state(self, access, quiz, now):
        attempts = list(self.attempt_model.objects.filter(access=access, quiz=quiz).order_by("number"))
        for attempt in attempts:
            if not attempt.submitted_at and attempt.deadline <= now:
                finalize_attempt(attempt, now)
        eligible = self.eligible(access, quiz, now)
        active = next((a for a in attempts if not a.submitted_at), None)
        passed = any(a.passed for a in attempts)
        return attempts, active, passed, eligible

    def payload(self, access, quiz, now):
        attempts, active, passed, eligible = self.state(access, quiz, now)
        if not quiz.is_published and not attempts:
            return {"quiz": None, "server_now": now, "module_states": module_states(access, now)}
        remaining = max(0, quiz.max_attempts - len(attempts))
        return {
            "server_now": now,
            "module_states": module_states(access, now),
            "quiz": {
                "title": quiz.title, "duration_minutes": quiz.duration_minutes,
                "passing_percent": quiz.passing_percent, "question_count": len(quiz.questions),
                "max_attempts": quiz.max_attempts, "remaining_attempts": remaining,
                "eligible": eligible, "passed": passed,
                "can_start": bool(quiz.is_published and quiz.questions and eligible and not passed and not active and remaining),
                "active_attempt": attempt_payload(active) if active else None,
                "results": [attempt_payload(a) for a in attempts if a.submitted_at],
            },
        }

    @transaction.atomic
    def get(self, request, course_id, module_id=None):
        access, quiz, error = self.context(request, course_id, module_id)
        if error is not None:
            return error
        now = timezone.now()
        return Response(self.payload(access, quiz, now) if quiz else {"quiz": None, "server_now": now, "module_states": module_states(access, now)})

    @transaction.atomic
    def post(self, request, course_id, module_id=None):
        access, quiz, error = self.context(request, course_id, module_id)
        if error is not None:
            return error
        if not quiz:
            return Response({"detail": "Quiz not available."}, status=404)
        # Lock the quiz as well, so the saved question snapshot and settings are consistent.
        quiz = self.quiz_model.objects.select_for_update().filter(pk=quiz.pk).first()
        if not quiz:
            return Response({"detail": "Assessment not available."}, status=404)
        now = timezone.now()
        attempts, active, passed, eligible = self.state(access, quiz, now)
        action = request.data.get("action")
        if action == "start":
            if active:
                return Response(self.payload(access, quiz, now))
            if not quiz.is_published or not quiz.questions or not eligible or passed or len(attempts) >= quiz.max_attempts:
                return Response({"detail": "Quiz is locked, unavailable or no attempts remain."}, status=403)
            deadline = now + timedelta(minutes=quiz.duration_minutes)
            if access.expires_at:
                deadline = min(deadline, access.expires_at)
            self.attempt_model.objects.create(
                access=access, quiz=quiz, number=len(attempts) + 1,
                title=quiz.title, questions=quiz.questions, passing_percent=quiz.passing_percent,
                started_at=now, deadline=deadline,
            )
            return Response(self.payload(access, quiz, now), status=201)
        if action not in ("answer", "submit"):
            return Response({"detail": "Invalid quiz action."}, status=400)
        attempt_id = request.data.get("attempt_id")
        if type(attempt_id) is not int:
            return Response({"detail": "Invalid attempt."}, status=400)
        attempt = next((a for a in attempts if a.id == attempt_id), None)
        if not attempt:
            return Response({"detail": "Attempt not found."}, status=404)
        if attempt.submitted_at:
            return Response(self.payload(access, quiz, now))
        if action == "answer":
            index, option = request.data.get("question_index"), request.data.get("option_index")
            if type(index) is not int or type(option) is not int or not 0 <= index < len(attempt.questions) or not 0 <= option < 4:
                return Response({"detail": "Invalid answer."}, status=400)
            attempt.answers[str(index)] = option
            attempt.save(update_fields=["answers"])
        else:
            finalize_attempt(attempt, now)
        return Response(self.payload(access, quiz, now))


class StudentFinalExamAPIView(StudentModuleQuizAPIView):
    quiz_model = RecordedFinalExam
    attempt_model = RecordedFinalExamAttempt

    def context(self, request, course_id, module_id=None):
        from .views import active_recorded_course_access

        _, access = active_recorded_course_access(request.user, course_id)
        if not access:
            return None, None, Response({"detail": "Active course access is required."}, status=403)
        access = RecordedCourseAccess.objects.select_for_update().select_related("course").get(pk=access.pk)
        if not access.has_access or not access.course.is_active:
            return None, None, Response({"detail": "Active course access is required."}, status=403)
        exam = self.quiz_model.objects.filter(course_id=course_id, course__organization=request.user.organization).first()
        return access, exam, None

    def eligible(self, access, quiz, now):
        return final_exam_eligible(access, now)

    def payload(self, access, quiz, now):
        data = super().payload(access, quiz, now)
        if data["quiz"]:
            data["quiz"]["certificate_eligible"] = bool(data["quiz"]["passed"] and data["quiz"]["eligible"])
            from .certificates import issue_certificate, certificate_payload
            cert = issue_certificate(access, now) if data["quiz"]["certificate_eligible"] else None
            data["quiz"]["certificate"] = certificate_payload(cert) if cert else None
            data["quiz"]["certificate_name_required"] = bool(data["quiz"]["certificate_eligible"] and not cert)
        return data
