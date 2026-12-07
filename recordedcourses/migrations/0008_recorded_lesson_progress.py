from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("recordedcourses", "0007_recorded_modules")]
    operations = [
        migrations.CreateModel(
            name="RecordedLessonProgress",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("duration_seconds", models.FloatField(default=0)),
                ("position_seconds", models.FloatField(default=0)),
                ("watched_ranges", models.JSONField(blank=True, default=list)),
                ("completed_at", models.DateTimeField(blank=True, null=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("access", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="lesson_progress", to="recordedcourses.recordedcourseaccess")),
                ("lesson", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="student_progress", to="recordedcourses.recordedlesson")),
            ],
        ),
        migrations.AddConstraint(
            model_name="recordedlessonprogress",
            constraint=models.UniqueConstraint(fields=("access", "lesson"), name="unique_recorded_lesson_progress"),
        ),
    ]
