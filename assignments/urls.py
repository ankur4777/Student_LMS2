from django.urls import path

from .reopen_views import StudentAssignmentReopenAPIView, TeacherAssignmentReopenAPIView

from .views import (
    TeacherAssignmentsAPIView,
    TeacherAssignmentCreateAPIView,
    TeacherAssignmentSetupAPIView,
    TeacherAssignmentDetailAPIView,
    StudentAssignmentsAPIView,
    StudentAssignmentAttachmentAPIView,
    StudentAssignmentSubmitAPIView,
    TeacherAssignmentSubmissionsAPIView,
    TeacherSubmissionAttachmentAPIView,
    TeacherGradeSubmissionAPIView,
    ParentStudentAssignmentsAPIView,
    CollegeAdminAssignmentsAPIView,
    CollegeAdminAssignmentSetupAPIView,
    CollegeAdminAssignmentDetailAPIView,
    CollegeAdminAssignmentDownloadAPIView,
)

urlpatterns = [
    path("student/<int:assignment_id>/reopen/", StudentAssignmentReopenAPIView.as_view(), name="student-assignment-reopen"),
    path("teacher/reopen-requests/", TeacherAssignmentReopenAPIView.as_view(), name="teacher-assignment-reopen-list"),
    path("teacher/reopen-requests/<int:request_id>/", TeacherAssignmentReopenAPIView.as_view(), name="teacher-assignment-reopen-review"),
    path(
        "teacher/",
        TeacherAssignmentsAPIView.as_view(),
        name="teacher-assignments"
    ),

    path(
        "teacher/create/",
        TeacherAssignmentCreateAPIView.as_view(),
        name="teacher-assignment-create"
    ),
    path(
    "teacher/setup/",
    TeacherAssignmentSetupAPIView.as_view(),
    name="teacher-assignment-setup"
),
    path(
    "teacher/<int:assignment_id>/",
    TeacherAssignmentDetailAPIView.as_view(),
    name="teacher-assignment-detail"
),
    path(
    "student/",
    StudentAssignmentsAPIView.as_view(),
    name="student-assignments"
),
    path(
    "student/<int:assignment_id>/attachment/",
    StudentAssignmentAttachmentAPIView.as_view(),
    name="student-assignment-attachment"
),
    path(
    "student/<int:assignment_id>/submit/",
    StudentAssignmentSubmitAPIView.as_view(),
    name="student-assignment-submit"
),
    path(
    "teacher/<int:assignment_id>/submissions/",
    TeacherAssignmentSubmissionsAPIView.as_view(),
    name="teacher-assignment-submissions"
),
    path(
    "teacher/submissions/<int:submission_id>/attachment/",
    TeacherSubmissionAttachmentAPIView.as_view(),
    name="teacher-submission-attachment"
),
    path(
    "teacher/submissions/<int:submission_id>/grade/",
    TeacherGradeSubmissionAPIView.as_view(),
    name="teacher-grade-submission"
),
    path(
    "parent/student/<int:student_id>/",
    ParentStudentAssignmentsAPIView.as_view(),
    name="parent-student-assignments",
),
    path(
        "college-admin/",
        CollegeAdminAssignmentsAPIView.as_view(),
        name="college-admin-assignments",
    ),
    path(
        "college-admin/setup/",
        CollegeAdminAssignmentSetupAPIView.as_view(),
        name="college-admin-assignment-setup",
    ),
    path(
        "college-admin/<int:assignment_id>/",
        CollegeAdminAssignmentDetailAPIView.as_view(),
        name="college-admin-assignment-detail",
    ),
    path(
        "college-admin/<int:assignment_id>/download/",
        CollegeAdminAssignmentDownloadAPIView.as_view(),
        name="college-admin-assignment-download",
    ),
    path(
        "college-admin/<int:assignment_id>/attachment/",
        CollegeAdminAssignmentDownloadAPIView.as_view(),
        {"document_type": "attachment"},
        name="college-admin-assignment-attachment",
    ),
]
