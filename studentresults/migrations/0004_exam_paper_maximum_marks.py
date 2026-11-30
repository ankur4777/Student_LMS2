from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("studentresults", "0003_paper_exam_teacher_assignment")]

    operations = [
        migrations.AddField(
            model_name="exam",
            name="paper_maximum_marks",
            field=models.DecimalField(max_digits=6, decimal_places=2, null=True, blank=True),
        ),
    ]
