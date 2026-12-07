from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone


class Migration(migrations.Migration):
    dependencies = [("recordedcourses", "0009_recorded_module_quiz")]
    operations = [
        migrations.CreateModel(
            name="RecordedQuizAttempt",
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
                ("access", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="quiz_attempts", to="recordedcourses.recordedcourseaccess")),
                ("quiz", models.ForeignKey(on_delete=django.db.models.deletion.PROTECT, related_name="attempts", to="recordedcourses.recordedmodulequiz")),
            ],
            options={"ordering": ["number"]},
        ),
        migrations.AddConstraint(
            model_name="recordedquizattempt",
            constraint=models.UniqueConstraint(fields=("access", "quiz", "number"), name="unique_recorded_quiz_attempt"),
        ),
    ]
