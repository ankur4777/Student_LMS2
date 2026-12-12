import math
from hashlib import sha256

from django.db import transaction
from django.utils import timezone
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.feature_access import StudentClassFeaturePermission
from liveclasses.video_sources import video_provider
from .models import RecordedLesson, RecordedLessonProgress
from .progression import module_is_unlocked, module_states

COMPLETION_RATIO = 0.95
MAX_DURATION = 7 * 24 * 60 * 60
MAX_RANGES = 500


def video_revision(lesson):
    # Private storage path stays on the server; clients receive only a revision hash.
    source = ('url:' + lesson.video_url) if lesson.video_url else (lesson.video.name or '')
    return sha256(source.encode('utf-8')).hexdigest()


def progress_payload(progress):
    if not progress:
        return {"position_seconds": 0, "watched_percent": 0, "completed": False, "updated_at": None}
    manual = progress.duration_seconds == 0 and bool(progress.completed_at) and video_provider(progress.lesson.video_url) == "drive"
    watched = sum(end - start for start, end in progress.watched_ranges)
    percent = min(100, int(100 * watched / progress.duration_seconds)) if progress.duration_seconds else 0
    return {
        "position_seconds": progress.position_seconds,
        "watched_percent": 0 if manual else (100 if progress.completed_at else min(94, percent)),
        "completion_method": "self_reported" if manual else "tracked",
        "completed": bool(progress.completed_at),
        "updated_at": progress.updated_at,
    }


def finite_number(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError("Expected a number.")
    try:
        if not math.isfinite(value):
            raise ValueError("Expected a finite number.")
    except OverflowError:
        raise ValueError("Number out of range.")
    return float(value)


def normalize_ranges(ranges, duration):
    if not isinstance(ranges, list) or len(ranges) > MAX_RANGES:
        raise ValueError("Invalid watched ranges.")
    result = []
    for item in ranges:
        if not isinstance(item, list) or len(item) != 2:
            raise ValueError("Invalid watched range.")
        start, end = (finite_number(value) for value in item)
        if start < 0 or end <= start or end > duration + 0.1:
            raise ValueError("Watched range is outside the video.")
        if start < duration:
            result.append([start, min(end, duration)])
    return result


def merge_ranges(ranges):
    merged = []
    for start, end in sorted(ranges):
        if merged and start <= merged[-1][1]:
            merged[-1][1] = max(merged[-1][1], end)
        else:
            merged.append([start, end])
    if len(merged) > MAX_RANGES:
        raise ValueError("Too many separate watched ranges.")
    return merged


class StudentRecordedLessonProgressAPIView(APIView):
    permission_classes = [IsAuthenticated, StudentClassFeaturePermission]
    student_feature_key = "recorded_courses"

    def post(self, request, lesson_id):
        # Import locally so the course-detail view can reuse the serializer.
        from .views import active_recorded_course_access, student_profile_for_user

        if not student_profile_for_user(request.user):
            return Response({"detail": "Only students can save progress."}, status=403)
        lesson = RecordedLesson.objects.filter(
            id=lesson_id, is_active=True, course__is_active=True,
            course__organization=request.user.organization,
        ).first()
        if not lesson:
            return Response({"detail": "Recorded lesson not found."}, status=404)
        _, access = active_recorded_course_access(request.user, lesson.course_id)
        if not access:
            return Response({"detail": "You do not have active access to this lesson."}, status=403)

        if not module_is_unlocked(access, lesson.module_id):
            return Response({"detail": "This module is locked. Complete the previous module first."}, status=403)

        # Drive preview does not expose watch events. Explicit self-report only;
        # never fabricate duration or watched intervals.
        if video_provider(lesson.video_url) == "drive":
            if request.data.get("action") != "confirm_watched":
                return Response({"detail": "Google Drive lessons require manual watch confirmation."}, status=400)
            with transaction.atomic():
                current = RecordedLesson.objects.select_for_update().filter(pk=lesson.pk, is_active=True).first()
                if not current or request.data.get("video_revision") != video_revision(current):
                    return Response({"detail": "This video has changed. Reopen the course to continue."}, status=409)
                if video_provider(current.video_url) != "drive":
                    return Response({"detail": "Manual confirmation is not available for this video."}, status=400)
                progress, _ = RecordedLessonProgress.objects.select_for_update().get_or_create(access=access, lesson=current)
                if not progress.completed_at:
                    progress.duration_seconds = 0
                    progress.position_seconds = 0
                    progress.watched_ranges = []
                    progress.completed_at = timezone.now()
                    progress.save()
            return Response({"progress": progress_payload(progress), "module_states": module_states(access)})
        if request.data.get("action") == "confirm_watched":
            return Response({"detail": "This video requires tracked playback."}, status=400)

        try:
            duration = finite_number(request.data.get("duration_seconds"))
            position = finite_number(request.data.get("position_seconds"))
            if not 0 < duration <= MAX_DURATION or not 0 <= position <= duration + 0.1:
                raise ValueError("Invalid video duration or position.")
            incoming = normalize_ranges(request.data.get("watched_ranges"), duration)
            with transaction.atomic():
                # Lock the lesson so a replaced video cannot receive stale progress.
                current = RecordedLesson.objects.select_for_update().filter(pk=lesson.pk, is_active=True).first()
                if not current or request.data.get("video_revision") != video_revision(current):
                    return Response({"detail": "This video has changed. Reopen the course to continue."}, status=409)
                # Serialize writes for a single access/lesson, including first creation.
                progress, _ = RecordedLessonProgress.objects.select_for_update().get_or_create(
                    access=access, lesson=lesson, defaults={"duration_seconds": duration}
                )
                if abs(progress.duration_seconds - duration) > 0.5:
                    raise ValueError("Video duration changed. Please reload the lesson.")
                duration = progress.duration_seconds
                clipped = [[start, min(end, duration)] for start, end in incoming if start < duration]
                progress.watched_ranges = merge_ranges(progress.watched_ranges + clipped)
                progress.position_seconds = min(position, duration)
                watched = sum(end - start for start, end in progress.watched_ranges)
                if not progress.completed_at and watched >= duration * COMPLETION_RATIO:
                    progress.completed_at = timezone.now()
                progress.save()
        except (ValueError, TypeError):
            return Response({"detail": "Invalid video progress or duration. Please reload if the video changed."}, status=400)
        return Response({"progress": progress_payload(progress), "module_states": module_states(access)})
