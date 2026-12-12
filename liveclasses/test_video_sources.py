from django.core.exceptions import ValidationError
from django.test import SimpleTestCase
from .video_sources import validate_video_url
from .serializers import TeacherRecordingUploadSerializer, TeacherRecordingUpdateSerializer
from .models import LiveClassRecording
from recordedcourses.models import RecordedLesson
from recordedcourses.progress import video_revision
from django.core.files.uploadedfile import SimpleUploadedFile

class VideoSourceTests(SimpleTestCase):
    def test_direct_https_url(self):
        validate_video_url("https://media.example.com/lesson.mp4?token=example")
        validate_video_url("https://media.example.com/lesson.WEBM")

    def test_reject_invalid_or_share_urls(self):
        for value in ["http://example.com/video.mp4", "https://localhost/video.mp4", "https://127.0.0.1/video.mp4", "https://192.168.1.1/video.mp4", "https://example.com/watch?v=1", "https://user:pass@example.com/video.mp4"]:
            with self.subTest(value=value), self.assertRaises(ValidationError):
                validate_video_url(value)

    def test_update_link_replaces_file(self):
        serializer = TeacherRecordingUpdateSerializer(LiveClassRecording(video="old.mp4"), data={"video_url":"https://media.example.com/new.mp4"}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data["video"], "")

    def test_update_file_replaces_link(self):
        serializer = TeacherRecordingUpdateSerializer(LiveClassRecording(video_url="https://media.example.com/old.mp4"), data={"video":SimpleUploadedFile("new.mp4", b"video", content_type="video/mp4")}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertEqual(serializer.validated_data["video_url"], "")

    def test_reject_both_sources(self):
        serializer = TeacherRecordingUpdateSerializer(LiveClassRecording(video="old.mp4"), data={"video":SimpleUploadedFile("new.mp4", b"video"),"video_url":"https://media.example.com/new.mp4"}, partial=True)
        self.assertFalse(serializer.is_valid())

    def test_metadata_only_edit_keeps_source(self):
        serializer = TeacherRecordingUpdateSerializer(LiveClassRecording(video_url="https://media.example.com/old.mp4"), data={"title":"New title"}, partial=True)
        self.assertTrue(serializer.is_valid(), serializer.errors)
        self.assertNotIn("video_url", serializer.validated_data)

    def test_external_video_revision_changes(self):
        lesson = RecordedLesson(video_url="https://media.example.com/a.mp4")
        first = video_revision(lesson)
        lesson.video_url = "https://media.example.com/b.mp4"
        self.assertNotEqual(first, video_revision(lesson))
