from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("recordedcourses", "0008_recorded_lesson_progress")]
    operations = [
        migrations.CreateModel(
            name="RecordedModuleQuiz",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("title", models.CharField(max_length=180)),
                ("passing_percent", models.PositiveSmallIntegerField(default=70, validators=[MinValueValidator(1), MaxValueValidator(100)])),
                ("duration_minutes", models.PositiveSmallIntegerField(default=15, validators=[MinValueValidator(1), MaxValueValidator(240)])),
                ("max_attempts", models.PositiveSmallIntegerField(default=3, validators=[MinValueValidator(1), MaxValueValidator(100)])),
                ("questions", models.JSONField(blank=True, default=list)),
                ("is_published", models.BooleanField(default=False)),
                ("created_at", models.DateTimeField(auto_now_add=True)),
                ("updated_at", models.DateTimeField(auto_now=True)),
                ("module", models.OneToOneField(on_delete=django.db.models.deletion.CASCADE, related_name="quiz", to="recordedcourses.recordedmodule")),
            ],
        ),
    ]
