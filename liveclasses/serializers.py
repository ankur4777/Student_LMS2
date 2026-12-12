from rest_framework import serializers
from .models import LiveClass, LiveClassRecording
from academics.expiry import live_effective_status, session_has_expired


class LiveClassSerializer(serializers.ModelSerializer):

    teacher_name = serializers.CharField(
        source='teacher_assignment.teacher.user.get_full_name',
        read_only=True
    )

    subject_name = serializers.CharField(
        source='teacher_assignment.subject.name',
        read_only=True
    )

    section_name = serializers.CharField(
        source='teacher_assignment.section.name',
        read_only=True
    )

    meeting_link = serializers.SerializerMethodField()
    status = serializers.SerializerMethodField()

    def get_status(self, obj):
        return live_effective_status(obj)

    # Unique ID of uploaded recording
    recording_public_id = serializers.UUIDField(
        source='recording.public_id',
        read_only=True
    )

    # Purchase-aware recording information
    recording_price = serializers.SerializerMethodField()
    recording_access_duration_days = serializers.SerializerMethodField()
    recording_price_configured = serializers.SerializerMethodField()
    recording_has_access = serializers.SerializerMethodField()
    recording_access_expires_at = serializers.SerializerMethodField()
    recording_purchase_status = serializers.SerializerMethodField()

    # Secure playback endpoint
    recording_playback_url = serializers.SerializerMethodField()

    # Students can join only after the assigned teacher starts the class.
    can_join = serializers.SerializerMethodField()

    def get_meeting_link(self, obj):
        if not self.get_can_join(obj):
            return ""

        return obj.meeting_link

    def get_can_join(self, obj):
        return bool(
            obj.meeting_link
            and live_effective_status(obj) == LiveClass.Status.LIVE
            and not session_has_expired(obj.teacher_assignment.section.classroom.academic_session)
        )

    def _recording(self, obj):
        try:
            return obj.recording
        except Exception:
            return None

    def _recording_state(self, obj):
        recording = self._recording(obj)
        student = self.context.get("student_profile")

        if not recording or not student:
            return {
                "has_access": False,
                "access_expires_at": None,
                "purchase_status": None,
            }

        cache = getattr(self, "_recording_state_cache", None)

        if cache is None:
            cache = {}
            self._recording_state_cache = cache

        cache_key = (recording.id, student.id)

        if cache_key in cache:
            return cache[cache_key]

        from recordedcourses.models import (
            RecordedClassAccess,
            RecordedClassPurchase,
        )

        access = RecordedClassAccess.objects.filter(
            organization=student.user.organization,
            recording=recording,
            student=student,
            is_active=True,
            revoked_at__isnull=True,
        ).first()

        has_access = bool(access and access.has_access)

        purchase = RecordedClassPurchase.objects.filter(
            organization=student.user.organization,
            recording=recording,
            student=student,
        ).order_by("-created_at").first()

        state = {
            "has_access": has_access,
            "access_expires_at": (
                access.expires_at if has_access else None
            ),
            "purchase_status": (
                purchase.status if purchase else None
            ),
        }

        cache[cache_key] = state
        return state

    def get_recording_price(self, obj):
        recording = self._recording(obj)
        return recording.price if recording else None

    def get_recording_access_duration_days(self, obj):
        recording = self._recording(obj)
        return recording.access_duration_days if recording else None

    def get_recording_price_configured(self, obj):
        recording = self._recording(obj)
        return bool(recording and recording.price is not None)

    def get_recording_has_access(self, obj):
        return self._recording_state(obj)["has_access"]

    def get_recording_access_expires_at(self, obj):
        return self._recording_state(obj)["access_expires_at"]

    def get_recording_purchase_status(self, obj):
        return self._recording_state(obj)["purchase_status"]

    def get_recording_playback_url(self, obj):
        recording = self._recording(obj)

        if not recording:
            return None

        if not self._recording_state(obj)["has_access"]:
            return None

        return (
            f'/api/live-classes/student/recordings/'
            f'{recording.public_id}/play/'
        )

    class Meta:
        model = LiveClass

        fields = [
            'id',
            'title',
            'description',
            'class_date',
            'start_time',
            'end_time',
            'meeting_link',
            'status',
            'can_join',

            'teacher_name',
            'subject_name',
            'section_name',

            'recording_public_id',
            'recording_price',
            'recording_access_duration_days',
            'recording_price_configured',
            'recording_has_access',
            'recording_access_expires_at',
            'recording_purchase_status',
            'recording_playback_url',

            'created_at',
            'updated_at',
        ]


TEACHER_RECORDING_MAX_BYTES = 500 * 1024 * 1024


def validate_teacher_recording_size(video):
    if video.size > TEACHER_RECORDING_MAX_BYTES:
        raise serializers.ValidationError("Video must be 500 MB or smaller.")
    return video


class VideoSourceMixin:
    def validate(self, attrs):
        file = attrs.get("video")
        url = attrs.get("video_url")
        if file and url:
            raise serializers.ValidationError({"video_url": "Choose either a file or a video link, not both."})
        if file:
            attrs["video_url"] = ""
        elif url:
            attrs["video"] = ""
        elif "video" in attrs or "video_url" in attrs:
            raise serializers.ValidationError({"video_url": "Select a replacement file or enter a video link."})
        elif not self.instance or not (self.instance.video or self.instance.video_url):
            raise serializers.ValidationError({"video": "Upload a video file or enter a video link."})
        return super().validate(attrs)


class TeacherRecordingUploadSerializer(VideoSourceMixin, serializers.ModelSerializer):
    def validate_video(self, video):
        return validate_teacher_recording_size(video)


    class Meta:
        model = LiveClassRecording

        fields = [
            'live_class',
            'title',
            'video',
            'video_url',
        ]
        
class TeacherRecordingUpdateSerializer(VideoSourceMixin, serializers.ModelSerializer):
    def validate_video(self, video):
        return validate_teacher_recording_size(video)


    class Meta:
        model = LiveClassRecording

        fields = [
            'title',
            'is_available',
            'video',
            'video_url',
        ]