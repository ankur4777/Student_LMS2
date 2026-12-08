from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("recordedcourses", "0013_recorded_course_certificate")]

    operations = [
        migrations.RemoveConstraint(
            model_name="recordedlesson",
            name="unique_recorded_lesson_position",
        ),
        migrations.AddConstraint(
            model_name="recordedlesson",
            constraint=models.UniqueConstraint(
                fields=["module", "position"], name="unique_module_lesson_position"
            ),
        ),
        migrations.AddConstraint(
            model_name="recordedlesson",
            constraint=models.UniqueConstraint(
                fields=["course", "position"],
                condition=models.Q(module__isnull=True),
                name="unique_unassigned_lesson_position",
            ),
        ),
    ]
