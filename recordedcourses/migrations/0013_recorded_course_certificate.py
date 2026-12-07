import uuid
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("recordedcourses", "0012_recorded_final_exam")]
    operations = [
        migrations.CreateModel(
            name="RecordedCourseCertificate",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("public_id", models.UUIDField(default=uuid.uuid4, editable=False, unique=True)),
                ("student_name", models.CharField(max_length=300)),
                ("course_name", models.CharField(max_length=180)),
                ("college_name", models.CharField(max_length=255)),
                ("completion_date", models.DateTimeField()),
                ("score_percent", models.DecimalField(max_digits=5, decimal_places=2)),
                ("issued_at", models.DateTimeField(auto_now_add=True)),
                ("access", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="certificate", to="recordedcourses.recordedcourseaccess")),
                ("exam_attempt", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="certificate", to="recordedcourses.recordedfinalexamattempt")),
            ],
            options={"ordering": ["-issued_at"]},
        ),
    ]
