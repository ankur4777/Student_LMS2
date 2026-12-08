from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ("academics", "0014_parentstudent_legal_guardian"),
    ]

    operations = [
        migrations.AlterField(
            model_name="classfeatureaccess",
            name="feature_key",
            field=models.CharField(
                choices=[
                    ("classes", "My Classes"),
                    ("live_classes", "Live Classes"),
                    ("leave_requests", "Leave Requests"),
                    ("notices", "Notices"),
                    ("recorded_classes", "Recorded Classes"),
                    ("recorded_courses", "Recorded Courses"),
                    ("attendance", "Attendance"),
                    ("assignments", "Assignments"),
                    ("assignment_reopen", "Assignment Reopen"),
                    ("results", "Results"),
                    ("documents", "Documents"),
                    ("fees", "Fees"),
                    ("notifications", "Notifications"),
                    ("ai_assistant", "AI Assistant"),
                ],
                max_length=50,
            ),
        ),
    ]
