from django.core.validators import FileExtensionValidator
from django.db import migrations, models
import django.db.models.deletion
import recordedcourses.models


class Migration(migrations.Migration):
    dependencies = [("recordedcourses", "0010_recorded_quiz_attempt")]
    operations = [
        migrations.CreateModel(
            name="RecordedModuleMaterial",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("title", models.CharField(max_length=180)),
                ("description", models.TextField(blank=True)),
                ("file", models.FileField(max_length=500, upload_to=recordedcourses.models.recorded_material_upload_path,
                     storage=recordedcourses.models.PrivateRecordedCourseStorage(), validators=[FileExtensionValidator(["pdf", "docx", "pptx"])])),
                ("original_filename", models.CharField(max_length=255)),
                ("size_bytes", models.PositiveBigIntegerField(default=0)),
                ("is_published", models.BooleanField(default=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("module", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="materials", to="recordedcourses.recordedmodule")),
            ],
            options={"ordering": ["created_at", "id"]},
        ),
    ]
