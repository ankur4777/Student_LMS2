from datetime import date
from decimal import Decimal
from io import BytesIO
from types import SimpleNamespace

from django.http import HttpResponse
from django.test import SimpleTestCase
from pypdf import PdfReader

from fees.pdf_documents import build_fee_document


class FeePDFLayoutTests(SimpleTestCase):
    def organization(self, region="IN"):
        return SimpleNamespace(name="Verma's College & Academy <North>", region=region, address="Campus Road\nNew Delhi", phone="9876543210", email="office@example.com", website="https://example.com", logo=None)

    def test_invoice_contains_branding_currency_totals_and_wrapped_content(self):
        response = HttpResponse(content_type="application/pdf")
        rows = [["Invoice Number", "FEE-000001"], ["Student", "Aarav & Ananya <Singh>"], ["Admission Number", "VERM000001"], ["Fee Structure", "Annual tuition " * 40], ["Original Amount", "12000"], ["Discount", "500"], ["Fine", "100"], ["Payable", "11600"], ["Paid", "1600"], ["Outstanding", "10000"], ["Status", "Partially paid"]]
        build_fee_document(response, "Fee Invoice", self.organization(), rows)
        pdf = PdfReader(BytesIO(response.content))
        content = "\n".join(page.extract_text() for page in pdf.pages)
        for expected in ["Verma's College & Academy <North>", "Aarav & Ananya <Singh>", "FEE-000001", "VERM000001", "INR 12,000.00", "INR 10,000.00", "AMOUNT SUMMARY", "Page 1"]:
            self.assertIn(expected, content)

    def test_payment_history_paginates_and_keeps_references(self):
        response = HttpResponse(content_type="application/pdf")
        payments = [SimpleNamespace(payment_date=date(2026, 12, 5), amount=Decimal("100"), get_payment_method_display=lambda: "Bank Transfer", reference_number=f"REFERENCE-{index}-" + "A" * 70) for index in range(35)]
        build_fee_document(response, "Fee Invoice", self.organization("CA"), [["Invoice Number", "FEE-000002"], ["Student", "Aarav Singh"], ["Paid", "3500"]], payments)
        pdf = PdfReader(BytesIO(response.content))
        self.assertGreater(len(pdf.pages), 1)
        self.assertIn("CAD 3,500.00", pdf.pages[0].extract_text())
        self.assertIn("REFERENCE-34", pdf.pages[-1].extract_text())
        self.assertIn("Date", pdf.pages[-1].extract_text())

    def test_receipt_uses_same_layout_with_amount_paid(self):
        response = HttpResponse(content_type="application/pdf")
        build_fee_document(response, "Payment Receipt", self.organization("AU"), [["Receipt Number", "PAY-000001"], ["Student", "Aarav Singh"], ["Amount Paid", "250.50"]])
        text = PdfReader(BytesIO(response.content)).pages[0].extract_text()
        self.assertIn("PAYMENT RECEIPT", text)
        self.assertIn("AUD 250.50", text)
