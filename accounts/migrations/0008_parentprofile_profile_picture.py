from django.db import migrations, models
import accounts.models


class Migration(migrations.Migration):
    dependencies = [("accounts", "0007_studentprofile_postal_code")]
    operations = [
        migrations.AddField(
            model_name="parentprofile",
            name="profile_picture",
            field=models.ImageField(blank=True, null=True, upload_to=accounts.models.parent_picture_path),
        ),
    ]
