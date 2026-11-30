from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("recordedcourses", "0004_recorded_class_purchase_access"),
    ]

    operations = [
        migrations.AddField(
            model_name="recordedcourse",
            name="instructor_name",
            field=models.CharField(max_length=160, blank=True),
        ),
        migrations.AddField(
            model_name="recordedcourse",
            name="thumbnail_url",
            field=models.URLField(max_length=500, blank=True),
        ),
    ]
