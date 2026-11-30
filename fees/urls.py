from django.urls import path

from .views import (
    CollegeAdminFeeSetupAPIView,
    CollegeAdminFeeStructureDetailAPIView,
    CollegeAdminFeeStructuresAPIView,
    CollegeAdminAssignClassFeesAPIView,
    CollegeAdminClassStudentsAPIView,
    CollegeAdminStudentFeeDetailAPIView,
    CollegeAdminStudentFeeInstallmentsAPIView,
    CollegeAdminStudentFeePaymentsAPIView,
    CollegeAdminStudentFeeReminderAPIView,
    CollegeAdminStudentFeesAPIView,
    StudentFeesAPIView,
    ParentStudentFeesAPIView,
    ParentFeePaymentProofAPIView,
    FeeInvoicePDFAPIView,
    FeeReceiptPDFAPIView,
    StudentFeePaymentProofAPIView,
    CollegeAdminFeePaymentProofsAPIView,
    CollegeAdminFeePaymentProofReviewAPIView,
    CollegeAdminFeePaymentProofPreviewAPIView,
)


urlpatterns = [
    path("documents/invoice/<int:student_fee_id>/", FeeInvoicePDFAPIView.as_view(), name="fee-invoice-pdf"),
    path("documents/receipt/<int:payment_id>/", FeeReceiptPDFAPIView.as_view(), name="fee-receipt-pdf"),
    path("student/", StudentFeesAPIView.as_view(), name="student-fees"),
    path(
        "student/<int:student_fee_id>/payment-proof/",
        StudentFeePaymentProofAPIView.as_view(),
        name="student-fee-payment-proof",
    ),
    path(
        "college-admin/payment-proofs/",
        CollegeAdminFeePaymentProofsAPIView.as_view(),
        name="college-admin-fee-payment-proofs",
    ),
    path(
        "college-admin/payment-proofs/<int:proof_id>/preview/",
        CollegeAdminFeePaymentProofPreviewAPIView.as_view(),
        name="college-admin-fee-payment-proof-preview",
    ),
    path(
        "college-admin/payment-proofs/<int:proof_id>/review/",
        CollegeAdminFeePaymentProofReviewAPIView.as_view(),
        name="college-admin-fee-payment-proof-review",
    ),
    path("parent/student/<int:student_id>/", ParentStudentFeesAPIView.as_view(), name="parent-student-fees"),
    path(
        "parent/student/<int:student_id>/fee/<int:student_fee_id>/payment-proof/",
        ParentFeePaymentProofAPIView.as_view(),
        name="parent-fee-payment-proof",
    ),
    path(
        "college-admin/setup/",
        CollegeAdminFeeSetupAPIView.as_view(),
        name="college-admin-fee-setup",
    ),
    path(
        "college-admin/structures/",
        CollegeAdminFeeStructuresAPIView.as_view(),
        name="college-admin-fee-structures",
    ),
    path(
        "college-admin/structures/<int:structure_id>/",
        CollegeAdminFeeStructureDetailAPIView.as_view(),
        name="college-admin-fee-structure-detail",
    ),
    path(
        "college-admin/student-fees/",
        CollegeAdminStudentFeesAPIView.as_view(),
        name="college-admin-student-fees",
    ),
    path(
        "college-admin/class-students/",
        CollegeAdminClassStudentsAPIView.as_view(),
        name="college-admin-class-students",
    ),
    path(
        "college-admin/assign-class/",
        CollegeAdminAssignClassFeesAPIView.as_view(),
        name="college-admin-assign-class-fees",
    ),
    path(
        "college-admin/student-fees/<int:student_fee_id>/",
        CollegeAdminStudentFeeDetailAPIView.as_view(),
        name="college-admin-student-fee-detail",
    ),
    path(
        "college-admin/student-fees/<int:student_fee_id>/installments/",
        CollegeAdminStudentFeeInstallmentsAPIView.as_view(),
        name="college-admin-student-fee-installments",
    ),
    path(
        "college-admin/student-fees/<int:student_fee_id>/remind/",
        CollegeAdminStudentFeeReminderAPIView.as_view(),
        name="college-admin-student-fee-reminder",
    ),
    path(
        "college-admin/student-fees/<int:student_fee_id>/payments/",
        CollegeAdminStudentFeePaymentsAPIView.as_view(),
        name="college-admin-student-fee-payments",
    ),
]
