from django.db import migrations, models
import recordedcourses.models


class Migration(migrations.Migration):
    dependencies = [("recordedcourses", "0014_module_lesson_positions")]

    operations = [
        migrations.AddField(
            model_name="recordedcourse",
            name="thumbnail_image",
            field=models.ImageField(blank=True, max_length=500, upload_to=recordedcourses.models.recorded_course_thumbnail_path),
        ),
    ]
