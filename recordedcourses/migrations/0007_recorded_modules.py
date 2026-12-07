from django.core.validators import MinValueValidator
from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):
    dependencies = [("recordedcourses", "0006_purchase_proof_document")]
    operations = [
        migrations.CreateModel(
            name="RecordedModule",
            fields=[
                ("id", models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name="ID")),
                ("title", models.CharField(max_length=180)),
                ("description", models.TextField(blank=True)),
                ("position", models.PositiveIntegerField(validators=[MinValueValidator(1)])),
                ("course", models.ForeignKey(on_delete=django.db.models.deletion.CASCADE, related_name="modules", to="recordedcourses.recordedcourse")),
            ],
            options={"ordering": ["position", "id"]},
        ),
        migrations.AddConstraint(
            model_name="recordedmodule",
            constraint=models.UniqueConstraint(fields=("course", "position"), name="unique_recorded_module_position"),
        ),
        migrations.AddField(
            model_name="recordedlesson",
            name="module",
            field=models.ForeignKey(blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL, related_name="lessons", to="recordedcourses.recordedmodule"),
        ),
    ]
