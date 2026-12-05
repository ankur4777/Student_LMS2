"""Printable fee invoices and receipts with wrapped, escaped user content."""
from decimal import Decimal
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape

import reportlab
from django.utils import timezone
from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from institutions.regions import organization_region

_FONT_DIRECTORY = Path(reportlab.__file__).parent / "fonts"
pdfmetrics.registerFont(TTFont("MySLSFee", str(_FONT_DIRECTORY / "Vera.ttf")))
pdfmetrics.registerFont(TTFont("MySLSFeeBold", str(_FONT_DIRECTORY / "VeraBd.ttf")))


def build_fee_document(response, title, organization, rows, payments=None):
    width = A4[0] - 36 * mm
    styles = getSampleStyleSheet()
    styles["Heading2"].fontName = "MySLSFeeBold"
    styles.add(ParagraphStyle("FeeBody", fontName="MySLSFee", fontSize=9, leading=13, textColor=colors.HexColor("#344054"), splitLongWords=True))
    styles.add(ParagraphStyle("FeeLabel", parent=styles["FeeBody"], fontName="MySLSFeeBold"))
    styles.add(ParagraphStyle("FeeRight", parent=styles["FeeBody"], alignment=TA_RIGHT))
    styles.add(ParagraphStyle("FeeAmount", parent=styles["FeeRight"], fontName="MySLSFeeBold"))

    def text(value, style="FeeBody"):
        return Paragraph(escape(str(value or "-")).replace("\n", "<br/>"), styles[style])

    currency = organization_region(organization)["display_currency"]

    def money(value):
        return f"{currency} {Decimal(str(value)):,.2f}"

    doc = SimpleDocTemplate(response, pagesize=A4, rightMargin=18 * mm, leftMargin=18 * mm, topMargin=16 * mm, bottomMargin=20 * mm)
    org_name = organization.name
    contact = "\n".join(filter(None, [organization.address, organization.phone, organization.email, organization.website]))
    company = [text(org_name, "Heading2"), Spacer(1, 2 * mm), text(contact)]
    if organization.logo:
        try:
            with organization.logo.open("rb") as logo:
                data = logo.read(2 * 1024 * 1024 + 1)
            if len(data) <= 2 * 1024 * 1024:
                company.insert(0, Image(BytesIO(data), width=16 * mm, height=16 * mm, kind="proportional", hAlign="LEFT", lazy=0))
        except (OSError, ValueError):
            pass  # A missing logo must not prevent an authorized document download.

    values = dict(rows)
    number = values.get("Invoice Number", values.get("Receipt Number", "-"))
    heading = Table([[company, [text(title.upper(), "Heading2"), text(number, "FeeAmount"), Spacer(1, 3 * mm), text(f"Generated: {timezone.localdate():%d %b %Y}", "FeeRight")]]], colWidths=[width * .62, width * .38])
    heading.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 0), ("LINEBELOW", (0, 0), (-1, -1), 1.5, colors.HexColor("#ef4444")), ("BOTTOMPADDING", (0, 0), (-1, -1), 14)]))
    story = [heading, Spacer(1, 7 * mm), text("STUDENT & FEE DETAILS", "FeeLabel"), Spacer(1, 3 * mm)]
    amount_labels = {"Original Amount", "Discount", "Fine", "Payable", "Paid", "Outstanding", "Amount Paid"}
    details = [[text(label, "FeeLabel"), text(value)] for label, value in rows if label not in amount_labels and label not in {"Invoice Number", "Receipt Number"}]
    detail_table = Table(details, colWidths=[48 * mm, width - 48 * mm], hAlign="LEFT")
    detail_table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("BACKGROUND", (0, 0), (0, -1), colors.HexColor("#f7f8fa")), ("LINEBELOW", (0, 0), (-1, -1), .4, colors.HexColor("#e4e7ec")), ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
    story.extend([detail_table, Spacer(1, 7 * mm), text("AMOUNT SUMMARY", "FeeLabel"), Spacer(1, 3 * mm)])
    summary = [[text(label, "FeeLabel"), text(money(value), "FeeAmount")] for label, value in rows if label in amount_labels]
    if summary:
        totals = Table(summary, colWidths=[width * .62, width * .38])
        totals.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("BACKGROUND", (0, -1), (-1, -1), colors.HexColor("#fff1f2")), ("LINEABOVE", (0, -1), (-1, -1), .7, colors.HexColor("#ef4444")), ("TOPPADDING", (0, 0), (-1, -1), 7), ("BOTTOMPADDING", (0, 0), (-1, -1), 7)]))
        story.append(totals)
    payment_rows = list(payments) if payments is not None else []
    if payment_rows:
        story.extend([Spacer(1, 7 * mm), text("PAYMENT HISTORY", "FeeLabel"), Spacer(1, 3 * mm)])
        history = [[text(v, "FeeLabel") for v in ["Date", "Amount", "Method", "Reference"]]]
        for payment in payment_rows:
            history.append([text(payment.payment_date.strftime("%d %b %Y")), text(money(payment.amount), "FeeRight"), text(payment.get_payment_method_display()), text(payment.reference_number)])
        table = Table(history, colWidths=[width * .20, width * .24, width * .22, width * .34], repeatRows=1)
        table.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f2f4f7")), ("LINEBELOW", (0, 0), (-1, -1), .4, colors.HexColor("#e4e7ec")), ("TOPPADDING", (0, 0), (-1, -1), 6), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
        story.append(table)

    def footer(canvas, document):
        canvas.saveState()
        canvas.setStrokeColor(colors.HexColor("#e4e7ec"))
        canvas.line(18 * mm, 15 * mm, A4[0] - 18 * mm, 15 * mm)
        canvas.setFont("MySLSFee", 8)
        canvas.setFillColor(colors.HexColor("#667085"))
        canvas.drawString(18 * mm, 10 * mm, "Generated by MySLS | For payment queries, contact your institution.")
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Page {document.page}")
        canvas.restoreState()

    doc.build(story, onFirstPage=footer, onLaterPages=footer)
