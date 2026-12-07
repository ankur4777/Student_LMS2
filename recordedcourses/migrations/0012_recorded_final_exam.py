from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone


class Migration(migrations.Migration):
    dependencies = [("recordedcourses", "0011_recorded_module_material")]
    operations = [
        migrations.CreateModel(
            name="RecordedFinalExam",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("title", models.CharField(max_length=180)),
                ("passing_percent", models.PositiveSmallIntegerField(default=70, validators=[MinValueValidator(1), MaxValueValidator(100)])),
                ("duration_minutes", models.PositiveSmallIntegerField(default=60, validators=[MinValueValidator(1), MaxValueValidator(240)])),
                ("max_attempts", models.PositiveSmallIntegerField(default=3, validators=[MinValueValidator(1), MaxValueValidator(100)])),
                ("questions", models.JSONField(default=list, blank=True)),
                ("is_published", models.BooleanField(default=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("course", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="final_exam", to="recordedcourses.recordedcourse")),
            ],
        ),
        migrations.CreateModel(
            name="RecordedFinalExamAttempt",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("number", models.PositiveIntegerField()),
                ("title", models.CharField(max_length=180)),
                ("questions", models.JSONField(default=list)),
                ("passing_percent", models.PositiveSmallIntegerField()),
                ("answers", models.JSONField(blank=True, default=dict)),
                ("started_at", models.DateTimeField(default=django.utils.timezone.now)),
                ("deadline", models.DateTimeField()),
                ("submitted_at", models.DateTimeField(blank=True, null=True)),
                ("correct_count", models.PositiveIntegerField(default=0)),
                ("passed", models.BooleanField(default=False)),
                ("access", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="final_exam_attempts", to="recordedcourses.recordedcourseaccess")),
                ("quiz", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="attempts", to="recordedcourses.recordedfinalexam")),
            ],
            options={"ordering": ["number"]},
        ),
        migrations.AddConstraint(
            model_name="recordedfinalexamattempt",
            constraint=models.UniqueConstraint(fields=("access", "quiz", "number"), name="unique_recorded_final_attempt"),
        ),
    ]
