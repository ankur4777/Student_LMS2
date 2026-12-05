"""Assignment instructions exported without exposing private attachment URLs."""
from io import BytesIO
from pathlib import Path
from xml.sax.saxutils import escape

import reportlab
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer


_FONTS = Path(reportlab.__file__).parent / "fonts"
pdfmetrics.registerFont(TTFont("MySLSAssignment", str(_FONTS / "Vera.ttf")))
pdfmetrics.registerFont(TTFont("MySLSAssignmentBold", str(_FONTS / "VeraBd.ttf")))


def assignment_pdf(assignment):
    output = BytesIO()
    styles = getSampleStyleSheet()
    for name in ("Normal", "BodyText"):
        styles[name].fontName = "MySLSAssignment"
        styles[name].fontSize = 10
        styles[name].leading = 15
    for name in ("Title", "Heading2"):
        styles[name].fontName = "MySLSAssignmentBold"

    def paragraph(value, style="BodyText"):
        return Paragraph(escape(str(value or "-")).replace("\n", "<br/>"), styles[style])

    teaching = assignment.teacher_assignment
    section = teaching.section
    teacher = teaching.teacher.user
    due = assignment.due_date.strftime("%d %b %Y")
    if assignment.due_time:
        due += f" {assignment.due_time:%I:%M %p}"
    story = [paragraph(assignment.organization.name, "Heading2"),
             paragraph(assignment.title, "Title"), Spacer(1, 4 * mm)]
    for label, value in [
        ("Teacher", teacher.get_full_name().strip() or teacher.username),
        ("Subject", teaching.subject.name),
        ("Class / Section", f"{section.classroom.name} / {section.name}"),
        ("Academic Session", section.classroom.academic_session.name),
        ("Due", due),
    ]:
        story.append(paragraph(f"{label}: {value}"))
    story.extend([Spacer(1, 5 * mm), paragraph("Assignment Instructions", "Heading2")])
    for line in (assignment.instructions or "No additional instructions provided.").splitlines():
        story.append(paragraph(line) if line.strip() else Spacer(1, 3 * mm))
    if assignment.attachment:
        story.extend([Spacer(1, 5 * mm), paragraph(f"Attached file: {Path(assignment.attachment.name).name}"),
                      paragraph("Download the original attached file separately from the assignment page.")])

    def footer(canvas, document):
        canvas.saveState()
        canvas.setFont("MySLSAssignment", 8)
        canvas.setFillColor(colors.HexColor("#667085"))
        canvas.drawString(18 * mm, 10 * mm, "MySLS | Assignment")
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, f"Page {document.page}")
        canvas.restoreState()

    SimpleDocTemplate(output, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm,
                      topMargin=16 * mm, bottomMargin=20 * mm).build(story, onFirstPage=footer, onLaterPages=footer)
    output.seek(0)
    return output
