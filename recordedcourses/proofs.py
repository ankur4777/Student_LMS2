from notifications.admin_events import notify_recorded_purchase
from pathlib import Path
from io import BytesIO
from PIL import Image, UnidentifiedImageError
from django.db import transaction
from django.http import FileResponse
from rest_framework.parsers import MultiPartParser, FormParser
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from academics.feature_access import parent_child_feature_is_enabled, student_feature_is_enabled
from .models import RecordedCoursePurchase, RecordedClassPurchase

MAX_PROOF_SIZE = 5 * 1024 * 1024
CONTENT_TYPES = {".pdf": "application/pdf", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg"}


def validate_proof(file):
    if not file or not file.size or file.size > MAX_PROOF_SIZE:
        return "Upload a non-empty payment proof of at most 5 MB."
    suffix = Path(file.name).suffix.lower()
    if suffix not in CONTENT_TYPES:
        return "Only PDF, PNG and JPEG files are accepted."
    try:
        if suffix == ".pdf":
            if not file.read(8).startswith(b"%PDF-"):
                return "Invalid PDF file."
        else:
            with Image.open(BytesIO(file.read())) as image:
                expected = "PNG" if suffix == ".png" else "JPEG"
                if image.format != expected or image.width * image.height > 25_000_000:
                    return "Invalid or oversized image."
                image.verify()
    except (OSError, ValueError, UnidentifiedImageError, Image.DecompressionBombError):
        return "Invalid payment proof file."
    finally:
        file.seek(0)
    return None


def purchase_queryset(user, purchase_type):
    model = {"course": RecordedCoursePurchase, "class": RecordedClassPurchase}.get(purchase_type)
    if not model:
        return None
    rows = model.objects.filter(organization_id=user.organization_id,
        student__user__organization_id=user.organization_id)
    if purchase_type == "course":
        rows = rows.filter(course__organization_id=user.organization_id)
    else:
        rows = rows.filter(recording__live_class__organization_id=user.organization_id)
    return rows


class RecordedPurchaseProofAPIView(APIView):
    permission_classes = [IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    @transaction.atomic
    def post(self, request, purchase_type, purchase_id):
        user = request.user
        if not user.is_active or not user.organization_id or not user.organization.is_active or user.role not in ("student", "parent"):
            return Response({"detail": "Buyer access required."}, status=403)
        rows = purchase_queryset(user, purchase_type)
        if rows is None:
            return Response({"detail": "Purchase not found."}, status=404)
        if user.role == "student":
            rows = rows.filter(buyer_type="student", purchased_by_student__user=user, student__user=user)
        else:
            rows = rows.filter(buyer_type="parent", purchased_by_parent__user=user,
                               student__parent_links__parent__user=user)
        purchase = rows.select_for_update().filter(pk=purchase_id).first()
        if not purchase:
            return Response({"detail": "Purchase not found."}, status=404)
        feature = "recorded_courses" if purchase_type == "course" else "recorded_classes"
        enabled = student_feature_is_enabled(user, feature) if user.role == "student" else parent_child_feature_is_enabled(user, purchase.student_id, feature)
        if enabled is False:
            return Response({"detail": "This feature is restricted for this class."}, status=403)
        if purchase.status != "pending":
            return Response({"detail": "Only pending purchases accept proof uploads."}, status=409)
        if purchase.proof_document:
            return Response({"detail": "Payment proof is already submitted. Contact your college to correct it."}, status=409)
        file = request.FILES.get("proof_document")
        error = validate_proof(file)
        if error:
            return Response({"detail": error}, status=400)
        purchase.proof_document = file
        purchase.save(update_fields=["proof_document", "updated_at"])
        notify_recorded_purchase(purchase, purchase_type, proof=True)
        return Response({"message": "Payment proof submitted for review.", "has_payment_proof": True})

    def get(self, request, purchase_type, purchase_id):
        user = request.user
        if user.role != "college_admin" or not user.is_active or not user.organization_id or not user.organization.is_active:
            return Response({"detail": "College Admin access required."}, status=403)
        rows = purchase_queryset(user, purchase_type)
        purchase = rows.filter(pk=purchase_id).first() if rows is not None else None
        if not purchase or not purchase.proof_document:
            return Response({"detail": "Payment proof not found."}, status=404)
        suffix = Path(purchase.proof_document.name).suffix.lower()
        if suffix not in CONTENT_TYPES:
            return Response({"detail": "Unsupported payment proof."}, status=404)
        try:
            stream = purchase.proof_document.open("rb")
        except OSError:
            return Response({"detail": "Payment proof file unavailable."}, status=404)
        response = FileResponse(stream, content_type=CONTENT_TYPES[suffix],
                                filename="payment-proof" + suffix, as_attachment=False)
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        response["Content-Security-Policy"] = "sandbox; default-src 'none'"
        return response
