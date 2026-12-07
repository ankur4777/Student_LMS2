from django.urls import path
from .proofs import RecordedPurchaseProofAPIView
from .progress import StudentRecordedLessonProgressAPIView
from .quizzes import CollegeAdminModuleQuizAPIView, CollegeAdminFinalExamAPIView
from .quiz_attempts import StudentModuleQuizAPIView, StudentFinalExamAPIView
from .certificates import StudentCertificatesAPIView, PublicCertificateVerificationAPIView
from .progress_reports import CollegeAdminCourseProgressAPIView
from .materials import AdminModuleMaterialsAPIView, AdminModuleMaterialDetailAPIView, StudentModuleMaterialsAPIView

from .views import (
    CollegeAdminRecordedCourseDetailAPIView,
    CollegeAdminRecordedCourseLessonsAPIView,
    CollegeAdminRecordedModulesAPIView,
    CollegeAdminRecordedModuleDetailAPIView,
    CollegeAdminRecordedCoursesAPIView,
    CollegeAdminRecordedLessonDetailAPIView,
    CollegeAdminRecordedClassPurchaseSettingsAPIView,
    CollegeAdminRecordedClassPurchasesAPIView,
    CollegeAdminRecordedCoursePurchasesAPIView,
    CollegeAdminVerifyRecordedClassPurchaseAPIView,
    CollegeAdminVerifyRecordedCoursePurchaseAPIView,
    CollegeAdminRejectRecordedPurchaseAPIView,
    ParentRecordedCourseCatalogAPIView,
    ParentRecordedCoursePurchasesAPIView,
    StudentRecordedClassPurchasesAPIView,
    StudentRecordedCourseCatalogAPIView,
    StudentRecordedCoursePurchasesAPIView,
    StudentPurchasedRecordedCoursesAPIView,
    StudentPurchasedRecordedCourseDetailAPIView,
    StudentRecordedLessonPlaybackAPIView,
)

urlpatterns = [
    path("student/certificates/", StudentCertificatesAPIView.as_view(), name="student-recorded-certificates"),
    path("student/certificates/<uuid:certificate_id>/download/", StudentCertificatesAPIView.as_view(), name="student-recorded-certificate-download"),
    path("certificates/verify/<uuid:certificate_id>/", PublicCertificateVerificationAPIView.as_view(), name="recorded-certificate-verify"),
    path("purchase-proofs/<str:purchase_type>/<int:purchase_id>/", RecordedPurchaseProofAPIView.as_view(), name="recorded-purchase-proof"),
    path("college-admin/courses/", CollegeAdminRecordedCoursesAPIView.as_view(), name="college-admin-recorded-courses"),
    path("college-admin/courses/<int:course_id>/", CollegeAdminRecordedCourseDetailAPIView.as_view(), name="college-admin-recorded-course-detail"),
    path("college-admin/courses/<int:course_id>/progress/", CollegeAdminCourseProgressAPIView.as_view(), name="college-admin-recorded-course-progress"),
    path("college-admin/courses/<int:course_id>/progress/<int:access_id>/", CollegeAdminCourseProgressAPIView.as_view(), name="college-admin-recorded-student-progress"),
    path("college-admin/courses/<int:course_id>/final-exam/", CollegeAdminFinalExamAPIView.as_view(), name="college-admin-recorded-final-exam"),
    path("college-admin/courses/<int:course_id>/modules/", CollegeAdminRecordedModulesAPIView.as_view(), name="college-admin-recorded-modules"),
    path("college-admin/courses/<int:course_id>/modules/<int:module_id>/materials/", AdminModuleMaterialsAPIView.as_view(), name="college-admin-recorded-materials"),
    path("college-admin/courses/<int:course_id>/modules/<int:module_id>/materials/<int:material_id>/", AdminModuleMaterialDetailAPIView.as_view(), name="college-admin-recorded-material-detail"),
    path("college-admin/courses/<int:course_id>/modules/<int:module_id>/quiz/", CollegeAdminModuleQuizAPIView.as_view(), name="college-admin-recorded-module-quiz"),
    path("college-admin/courses/<int:course_id>/modules/<int:module_id>/", CollegeAdminRecordedModuleDetailAPIView.as_view(), name="college-admin-recorded-module-detail"),
    path("college-admin/courses/<int:course_id>/lessons/", CollegeAdminRecordedCourseLessonsAPIView.as_view(), name="college-admin-recorded-course-lessons"),
    path("college-admin/lessons/<int:lesson_id>/", CollegeAdminRecordedLessonDetailAPIView.as_view(), name="college-admin-recorded-lesson-detail"),
    path("college-admin/purchases/", CollegeAdminRecordedCoursePurchasesAPIView.as_view(), name="college-admin-recorded-purchases"),
    path(
        "college-admin/recorded-class-purchases/",
        CollegeAdminRecordedClassPurchasesAPIView.as_view(),
        name="college-admin-recorded-class-purchases",
    ),
    path(
        "college-admin/recorded-classes/<uuid:public_id>/purchase-settings/",
        CollegeAdminRecordedClassPurchaseSettingsAPIView.as_view(),
        name="college-admin-recorded-class-purchase-settings",
    ),
    path(
        "college-admin/recorded-class-purchases/<int:purchase_id>/verify/",
        CollegeAdminVerifyRecordedClassPurchaseAPIView.as_view(),
        name="college-admin-verify-recorded-class-purchase",
    ),
    path("college-admin/purchases/<int:purchase_id>/verify/", CollegeAdminVerifyRecordedCoursePurchaseAPIView.as_view(), name="college-admin-verify-recorded-purchase"),
    path("college-admin/purchases/<int:purchase_id>/reject/", CollegeAdminRejectRecordedPurchaseAPIView.as_view(), {"purchase_type": "course"}, name="college-admin-reject-recorded-purchase"),
    path("college-admin/recorded-class-purchases/<int:purchase_id>/reject/", CollegeAdminRejectRecordedPurchaseAPIView.as_view(), {"purchase_type": "class"}, name="college-admin-reject-recorded-class-purchase"),
    path("student/catalog/", StudentRecordedCourseCatalogAPIView.as_view(), name="student-recorded-course-catalog"),
    path("student/purchases/", StudentRecordedCoursePurchasesAPIView.as_view(), name="student-recorded-course-purchases"),
    path(
        "student/recorded-class-purchases/",
        StudentRecordedClassPurchasesAPIView.as_view(),
        name="student-recorded-class-purchases",
    ),
    path("student/my-courses/", StudentPurchasedRecordedCoursesAPIView.as_view(), name="student-purchased-recorded-courses"),
    path("student/my-courses/<int:course_id>/final-exam/", StudentFinalExamAPIView.as_view(), name="student-recorded-final-exam"),
    path("student/my-courses/<int:course_id>/modules/<int:module_id>/materials/", StudentModuleMaterialsAPIView.as_view(), name="student-recorded-materials"),
    path("student/my-courses/<int:course_id>/modules/<int:module_id>/materials/<int:material_id>/", StudentModuleMaterialsAPIView.as_view(), name="student-recorded-material-download"),
    path("student/my-courses/<int:course_id>/modules/<int:module_id>/quiz/", StudentModuleQuizAPIView.as_view(), name="student-recorded-module-quiz"),
    path("student/my-courses/<int:course_id>/", StudentPurchasedRecordedCourseDetailAPIView.as_view(), name="student-purchased-recorded-course-detail"),
    path("student/lessons/<int:lesson_id>/progress/", StudentRecordedLessonProgressAPIView.as_view(), name="student-recorded-lesson-progress"),
    path("student/lessons/<int:lesson_id>/play/", StudentRecordedLessonPlaybackAPIView.as_view(), name="student-recorded-lesson-playback"),
    path("parent/catalog/", ParentRecordedCourseCatalogAPIView.as_view(), name="parent-recorded-course-catalog"),
    path("parent/purchases/", ParentRecordedCoursePurchasesAPIView.as_view(), name="parent-recorded-course-purchases"),
]
