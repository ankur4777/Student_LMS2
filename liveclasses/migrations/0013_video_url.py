from django.db import migrations, models
import django.core.validators
import liveclasses.models
import liveclasses.video_sources

class Migration(migrations.Migration):
    dependencies = [("liveclasses", "0012_liveclassrecording_purchase_settings")]
    operations = [
        migrations.AddField(model_name="liveclassrecording", name="video_url", field=models.URLField(blank=True, max_length=2000, validators=[liveclasses.video_sources.validate_video_url])),
        migrations.AlterField(model_name="liveclassrecording", name="video", field=models.FileField(blank=True, storage=liveclasses.models.PrivateRecordingStorage(), upload_to=liveclasses.models.live_class_recording_upload_path, validators=[django.core.validators.FileExtensionValidator(allowed_extensions=["mp4","webm","mov"])])),
    ]
