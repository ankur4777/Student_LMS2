from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("academics", "0013_add_missing_class_features")]
    operations = [
        migrations.AlterField(
            model_name="parentstudent",
            name="relationship",
            field=models.CharField(max_length=20, default="guardian", choices=[
                ("father", "Father"), ("mother", "Mother"), ("guardian", "Guardian"),
                ("legal_guardian", "Legal Guardian"), ("other", "Other"),
            ]),
        ),
    ]
