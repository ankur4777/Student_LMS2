from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [
        ("studentresults", "0002_mixed_online_exams"),
        ("academics", "0013_add_missing_class_features"),
    ]

    operations = [
        migrations.AddField(
            model_name="exam",
            name="teacher_assignment",
            field=models.ForeignKey(
                to="academics.teacherassignment",
                on_delete=django.db.models.deletion.PROTECT,
                related_name="paper_exams",
                null=True,
                blank=True,
            ),
        ),
    ]
