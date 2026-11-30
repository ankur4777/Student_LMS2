from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("institutions", "0002_roll_number_settings")]
    operations = [
        migrations.AddField(
            model_name="organization",
            name="region",
            field=models.CharField(max_length=2, default="IN", choices=[
                ("IN", "India"), ("AU", "Australia"), ("CA", "Canada"),
                ("US", "United States"), ("GB", "United Kingdom"),
            ]),
        ),
    ]
