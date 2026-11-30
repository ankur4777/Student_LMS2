from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0006_studentprofile_profile_picture")]

    operations = [
        migrations.AddField(
            model_name="studentprofile",
            name="postal_code",
            field=models.CharField(blank=True, max_length=12),
        ),
    ]
