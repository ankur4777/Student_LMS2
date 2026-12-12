from django.db import migrations, models
import django.core.validators
import recordedcourses.models
import liveclasses.video_sources

class Migration(migrations.Migration):
    dependencies = [("recordedcourses", "0015_recordedcourse_thumbnail_image")]
    operations = [
        migrations.AddField(model_name="recordedlesson", name="video_url", field=models.URLField(blank=True, max_length=2000, validators=[liveclasses.video_sources.validate_video_url])),
        migrations.AlterField(model_name="recordedlesson", name="video", field=models.FileField(max_length=500, blank=True, storage=recordedcourses.models.PrivateRecordedCourseStorage(), upload_to=recordedcourses.models.recorded_lesson_upload_path, validators=[django.core.validators.FileExtensionValidator(allowed_extensions=["mp4","webm","mov"])])),
    ]
