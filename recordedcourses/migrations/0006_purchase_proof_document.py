from django.db import migrations, models
import recordedcourses.models


class Migration(migrations.Migration):
    dependencies = [("recordedcourses", "0005_recordedcourse_instructor_thumbnail")]
    operations = [
        migrations.AddField(
            model_name=model_name,
            name="proof_document",
            field=models.FileField(blank=True, max_length=500,
                storage=recordedcourses.models.PrivateRecordedCourseStorage(),
                upload_to=recordedcourses.models.recorded_purchase_proof_path),
        )
        for model_name in ("recordedcoursepurchase", "recordedclasspurchase")
    ]
