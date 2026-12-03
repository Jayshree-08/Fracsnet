import io
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from reportlab.lib import colors
from reportlab.lib.pagesizes import letter
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import inch
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
from sqlalchemy.orm import Session

from ..agents.orchestrator import orchestrator
from ..auth import require_company_user
from ..database import get_db
from ..models import (
    Answer,
    Assessment,
    Company,
    GapFinding,
    Question,
    Questionnaire,
    Recommendation,
    Score,
    User,
)

router = APIRouter(prefix="/api/reports", tags=["Reports"])

OLIVE = colors.HexColor("#4B5D38")
SAGE_BG = colors.HexColor("#EEF2E8")
CHARCOAL = colors.HexColor("#22261F")
MUTED = colors.HexColor("#5B6355")
RED = colors.HexColor("#B42318")
AMBER = colors.HexColor("#B54708")


@router.get("/pdf")
def generate_pdf_report(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    company = db.query(Company).filter(Company.id == current_user.company_id).first()
    assessment = (
        db.query(Assessment)
        .filter(Assessment.company_id == current_user.company_id)
        .order_by(Assessment.id.desc())
        .first()
    )
    if not company or not company.profile or not assessment:
        raise HTTPException(status_code=404, detail="Company or assessment not found.")

    score = (
        db.query(Score)
        .filter(Score.assessment_id == assessment.id)
        .order_by(Score.id.desc())
        .first()
    )
    if not score:
        score = orchestrator.recalculate_assessment(db, assessment)

    questionnaire = (
        db.query(Questionnaire)
        .filter(Questionnaire.assessment_id == assessment.id)
        .first()
    )
    questions = (
        db.query(Question)
        .filter(Question.questionnaire_id == questionnaire.id)
        .order_by(Question.id.asc())
        .all()
        if questionnaire
        else []
    )
    gaps = (
        db.query(GapFinding)
        .filter(GapFinding.assessment_id == assessment.id)
        .all()
    )
    recs = (
        db.query(Recommendation)
        .filter(Recommendation.assessment_id == assessment.id)
        .all()
    )

    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=letter,
        rightMargin=0.65 * inch,
        leftMargin=0.65 * inch,
        topMargin=0.65 * inch,
        bottomMargin=0.65 * inch,
        title=f"FRACSNET Due Diligence Readiness Report - {company.name}",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("TitleOlive", parent=styles["Heading1"], textColor=OLIVE, fontSize=20, spaceAfter=6)
    h2 = ParagraphStyle("H2Olive", parent=styles["Heading2"], textColor=OLIVE, fontSize=13, spaceBefore=12, spaceAfter=6)
    body = ParagraphStyle("BodyCharcoal", parent=styles["Normal"], textColor=CHARCOAL, fontSize=9.5, leading=13)
    small = ParagraphStyle("SmallMuted", parent=styles["Normal"], textColor=MUTED, fontSize=8.5, leading=11)

    story = []
    generated_at = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    # Header
    story.append(Paragraph("FRACSNET | Corporate Due Diligence Readiness Report", title_style))
    story.append(Paragraph(f"Generated: {generated_at} &nbsp;|&nbsp; Confidential Internal Readiness Assessment", small))
    story.append(Spacer(1, 10))

    # 1. Company Profile & 2. Assessment Overview
    story.append(Paragraph("1. Company Profile & Assessment Overview", h2))
    p = company.profile
    profile_rows = [
        ["Company Name", company.name, "Country", p.country],
        ["Industry", p.industry, "Company Size", f"{p.company_size} ({p.employee_count} employees)"],
        ["Established", str(p.year_established), "Annual Revenue", p.annual_revenue_range],
        ["Business Model", p.business_model, "Transaction Purpose", assessment.transaction_purpose],
        ["Target Timeline", assessment.expected_timeline, "Overall Readiness", f"{score.overall_score}%"],
    ]
    t = Table(profile_rows, colWidths=[1.4 * inch, 2.1 * inch, 1.4 * inch, 2.2 * inch])
    t.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), SAGE_BG),
                ("BACKGROUND", (2, 0), (2, -1), SAGE_BG),
                ("TEXTCOLOR", (0, 0), (-1, -1), CHARCOAL),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#D2D8CA")),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(t)
    story.append(Spacer(1, 8))

    # 3. Overall Readiness Score & Evidence Coverage
    story.append(Paragraph("2. Readiness Score & Evidence Coverage Summary", h2))
    stats = score.stats or {}
    story.append(
        Paragraph(
            f"<b>Overall Readiness Score:</b> {score.overall_score}% &nbsp;|&nbsp; "
            f"<b>Mandatory Completion:</b> {score.mandatory_completion_pct}% &nbsp;|&nbsp; "
            f"<b>Evidence Coverage:</b> {score.evidence_coverage_pct}%<br/>"
            f"<b>Questions Breakdown:</b> Total {stats.get('total', len(questions))}, "
            f"Answered {stats.get('answered', 0)}, Needs Review {stats.get('needs_review', 0)}, "
            f"Pending {stats.get('pending', 0)}, Critical Missing {stats.get('critical_missing', 0)}, "
            f"Non-applicable {stats.get('non_applicable', 0)}.",
            body,
        )
    )
    story.append(Spacer(1, 4))
    story.append(Paragraph(score.methodology_explanation, small))
    story.append(Spacer(1, 8))

    # 4. Category-wise Scores
    story.append(Paragraph("3. Category-Wise Performance", h2))
    cat_rows = [["Category", "Score", "Answered / Applicable", "Critical Missing"]]
    for cat, vals in (score.category_scores or {}).items():
        cat_rows.append(
            [
                cat,
                f"{vals.get('score', 0)}%",
                f"{vals.get('answered', 0)} / {vals.get('questions', 0)}",
                str(vals.get("critical_missing", 0)),
            ]
        )
    if len(cat_rows) > 1:
        ct = Table(cat_rows, colWidths=[2.9 * inch, 1.1 * inch, 1.6 * inch, 1.5 * inch])
        ct.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), OLIVE),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#D2D8CA")),
                    ("PADDING", (0, 0), (-1, -1), 5),
                ]
            )
        )
        story.append(ct)
    story.append(Spacer(1, 8))

    # 5. Completed Requirements with Source References
    story.append(Paragraph("4. Completed Requirements & Source References", h2))
    completed_qs = [q for q in questions if q.status == "Answered"]
    if not completed_qs:
        story.append(Paragraph("No verified completed requirements yet.", body))
    else:
        for q in completed_qs[:20]:
            ans = db.query(Answer).filter(Answer.question_id == q.id).first()
            src = (
                f" [Source: {ans.source_document_name} — {ans.page_or_section}]"
                if ans and ans.source_document_name
                else " [Manual verified entry]"
            )
            ans_txt = (ans.answer_text or "")[:180] if ans else ""
            story.append(Paragraph(f"<b>{q.question_code} ({q.category}):</b> {q.text}<br/><i>Answer:</i> {ans_txt}{src}", body))
            story.append(Spacer(1, 4))

    # 6 & 7. Critical Missing & Pending Questions
    story.append(Paragraph("5. Critical Missing & Pending Requirements", h2))
    missing_qs = [q for q in questions if q.status in ("Critical Missing", "Pending", "Needs Review")]
    if not missing_qs:
        story.append(Paragraph("All applicable requirements are verified.", body))
    else:
        for q in missing_qs[:25]:
            tag = "CRITICAL MISSING" if q.status == "Critical Missing" else q.status.upper()
            expected = ", ".join(q.expected_documents or [])
            story.append(
                Paragraph(
                    f"<b>[{tag}] {q.question_code} ({q.importance}):</b> {q.text}<br/>"
                    f"<i>Expected Docs:</i> {expected}",
                    body,
                )
            )
            story.append(Spacer(1, 4))

    # 9. Identified Risks & Gap Findings
    story.append(Paragraph("6. Identified Risks & Gap Findings", h2))
    if not gaps:
        story.append(Paragraph("No open compliance or documentation gaps identified.", body))
    else:
        for g in gaps[:20]:
            story.append(
                Paragraph(
                    f"<b>[{g.severity}] {g.title}:</b> {g.what_is_missing} <i>Impact:</i> {g.why_it_matters}",
                    body,
                )
            )
            story.append(Spacer(1, 4))

    # 10. Recommended Action Roadmap
    story.append(Paragraph("7. Prioritized Action Roadmap", h2))
    if not recs:
        story.append(Paragraph("No open remediation actions.", body))
    else:
        rec_rows = [["Priority", "Action", "Owner", "Status"]]
        for r in recs[:20]:
            rec_rows.append([r.priority, r.title[:58], r.responsible_department, r.status])
        rt = Table(rec_rows, colWidths=[0.9 * inch, 3.2 * inch, 1.8 * inch, 1.2 * inch])
        rt.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), OLIVE),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 8),
                    ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#D2D8CA")),
                    ("PADDING", (0, 0), (-1, -1), 4),
                ]
            )
        )
        story.append(rt)

    doc.build(story)
    buffer.seek(0)
    safe_company = "".join(ch if ch.isalnum() else "_" for ch in company.name)
    filename = f"FRACSNET_Readiness_Report_{safe_company}.pdf"
    return StreamingResponse(
        buffer,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
