from decimal import Decimal
from io import BytesIO
from xml.sax.saxutils import escape

from django.db import transaction
from django.http import FileResponse
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.enums import TA_CENTER
from reportlab.lib.pagesizes import A4, landscape
from reportlab.lib.styles import ParagraphStyle
from reportlab.pdfgen import canvas
from reportlab.platypus import Paragraph
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from .models import RecordedCourseCertificate, RecordedCourseAccess
from .progression import final_exam_eligible


@transaction.atomic
def issue_certificate(access, now=None):
    """Issue at most one certificate per student/course access, from a passed exam."""
    now = now or timezone.now()
    access = RecordedCourseAccess.objects.select_for_update().select_related(
        "student__user", "course", "organization",
    ).get(pk=access.pk)
    existing = RecordedCourseCertificate.objects.filter(access=access).first()
    if existing:
        return existing
    if not access.has_access or not access.course.is_active or not final_exam_eligible(access, now):
        return None
    attempt = access.final_exam_attempts.filter(
        quiz__course_id=access.course_id, passed=True, submitted_at__isnull=False,
    ).order_by("submitted_at", "pk").first()
    if not attempt or not attempt.questions:
        return None
    # Do not use a login name or email as a publicly displayed identity.
    name = access.student.user.get_full_name().strip()
    if not name:
        return None
    return RecordedCourseCertificate.objects.create(
        access=access, exam_attempt=attempt, student_name=name[:300],
        course_name=access.course.title, college_name=access.organization.name[:255],
        completion_date=attempt.submitted_at,
        score_percent=(Decimal(attempt.correct_count) * 100 / len(attempt.questions)).quantize(Decimal("0.01")),
    )


def certificate_payload(cert, public=False):
    data = {
        "certificate_id": str(cert.public_id),
        "student_name": cert.student_name,
        "course_name": cert.course_name,
        "college_name": cert.college_name,
        "completion_date": cert.completion_date,
        "verification_path": f"/verify-certificate/{cert.public_id}",
    }
    if not public:
        data.update(score_percent=str(cert.score_percent), issued_at=cert.issued_at,
                    course_id=cert.access.course_id)
    return data


def certificate_pdf(cert):
    buffer = BytesIO()
    width, height = landscape(A4)
    pdf = canvas.Canvas(buffer, pagesize=(width, height))
    pdf.setTitle("MySLS Certificate of Completion")
    pdf.setAuthor(cert.college_name)
    navy, gold = colors.HexColor("#18354D"), colors.HexColor("#B58A42")
    pdf.setFillColor(colors.HexColor("#FCFAF5"))
    pdf.rect(0, 0, width, height, stroke=0, fill=1)
    pdf.setStrokeColor(navy)
    pdf.setLineWidth(3)
    pdf.rect(24, 24, width - 48, height - 48)
    pdf.setStrokeColor(gold)
    pdf.setLineWidth(1)
    pdf.rect(32, 32, width - 64, height - 64)

    def centered(text, y, size, bold=False, max_height=70):
        font = "Helvetica-Bold" if bold else "Helvetica"
        # Fit longer names/titles without clipping or injecting paragraph markup.
        while size > 8:
            style = ParagraphStyle("certificate", fontName=font, fontSize=size,
                                   leading=size * 1.18, alignment=TA_CENTER, textColor=navy)
            p = Paragraph(escape(str(text)), style)
            _, ph = p.wrap(width - 130, max_height)
            if ph <= max_height:
                p.drawOn(pdf, 65, y - ph)
                return
            size -= 1
        style = ParagraphStyle("certificate-small", fontName=font, fontSize=8, leading=9,
                               alignment=TA_CENTER, textColor=navy)
        p = Paragraph(escape(str(text)), style)
        _, ph = p.wrap(width - 130, max_height)
        p.drawOn(pdf, 65, y - ph)

    centered("MySLS  |  Shabdd Learning Solution", height - 57, 15, True, 28)
    centered("CERTIFICATE OF COMPLETION", height - 103, 32, True, 44)
    centered("This certifies that", height - 167, 15, max_height=25)
    centered(cert.student_name, height - 204, 33, True, 78)
    centered("has successfully completed the recorded course", height - 289, 14, max_height=25)
    centered(cert.course_name, height - 322, 23, True, 63)
    centered(cert.college_name, height - 390, 16, True, 43)
    date = timezone.localtime(cert.completion_date).strftime("%d %B %Y")
    centered(f"Completed: {date}    |    Final examination score: {cert.score_percent}%", height - 440, 12, max_height=28)
    pdf.setStrokeColor(gold)
    pdf.line(90, 106, width - 90, 106)
    centered(f"Certificate ID: {cert.public_id}", 94, 11, max_height=20)
    centered("Verify this certificate on the MySLS certificate verification page using the ID above.", 68, 10, max_height=28)
    pdf.showPage()
    pdf.save()
    buffer.seek(0)
    return buffer


def own_certificates(user):
    if not user.is_authenticated or not user.is_active or user.role != "student" or not user.organization_id:
        return RecordedCourseCertificate.objects.none()
    return RecordedCourseCertificate.objects.select_related("access").filter(
        access__student__user=user, access__organization_id=user.organization_id,
        access__course__organization_id=user.organization_id,
    )


class StudentCertificatesAPIView(APIView):
    permission_classes = [IsAuthenticated]

    def get(self, request, certificate_id=None):
        if request.user.role != "student":
            return Response({"detail": "Student access required."}, status=403)
        certificates = own_certificates(request.user)
        if certificate_id is None:
            response = Response({"certificates": [certificate_payload(cert) for cert in certificates]})
        else:
            cert = certificates.filter(public_id=certificate_id).first()
            if not cert:
                return Response({"detail": "Certificate not found."}, status=404)
            response = FileResponse(certificate_pdf(cert), as_attachment=True,
                                    filename=f"MySLS-certificate-{cert.public_id}.pdf", content_type="application/pdf")
        response["Cache-Control"] = "private, no-store"
        response["X-Content-Type-Options"] = "nosniff"
        return response


class CertificateVerificationThrottle(SimpleRateThrottle):
    scope = "recorded_certificate_verification"
    rate = "30/min"

    def get_cache_key(self, request, view):
        return self.cache_format % {"scope": self.scope, "ident": self.get_ident(request)}


class PublicCertificateVerificationAPIView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [CertificateVerificationThrottle]

    def get(self, request, certificate_id):
        cert = RecordedCourseCertificate.objects.filter(public_id=certificate_id).first()
        if not cert:
            return Response({"valid": False, "detail": "Certificate not found."}, status=404)
        response = Response({"valid": True, "certificate": certificate_payload(cert, public=True)})
        response["Cache-Control"] = "no-store"
        response["X-Robots-Tag"] = "noindex, nofollow"
        return response
