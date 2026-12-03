from typing import Dict, List
from sqlalchemy.orm import Session

from ..models import Assessment, GapFinding, Recommendation


DEPARTMENT_MAP: Dict[str, str] = {
    "Financial Due Diligence": "Finance & Accounting",
    "Legal and Regulatory Compliance": "Legal & Corporate Counsel",
    "Operational Due Diligence": "Operations & Supply Chain",
    "Taxation": "Tax & Chartered Accountant",
    "Human Resources": "People & HR",
    "Technology and Cybersecurity": "Engineering & InfoSec",
    "Industry-Specific Compliance": "Regulatory & Compliance",
    "Corporate Governance": "Executive & Board",
    "Document Hygiene": "Finance & Operations",
}


class RecommendationActionAgent:
    """
    Agent 5: Generates a prioritized remediation roadmap from identified gaps,
    preserving user progress ('In Progress' / 'Completed') across recalculations.
    """

    def generate_roadmap(self, db: Session, assessment: Assessment) -> List[Recommendation]:
        gaps = (
            db.query(GapFinding)
            .filter(GapFinding.assessment_id == assessment.id, GapFinding.is_resolved == False)
            .all()
        )

        existing = (
            db.query(Recommendation)
            .filter(Recommendation.assessment_id == assessment.id)
            .all()
        )
        prior_status_by_key = {
            (r.question_code or r.title): r.status for r in existing
        }

        db.query(Recommendation).filter(Recommendation.assessment_id == assessment.id).delete()
        db.flush()

        priority_order = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}
        sorted_gaps = sorted(gaps, key=lambda g: priority_order.get(g.severity, 3))

        created: List[Recommendation] = []
        for gap in sorted_gaps:
            priority = "General" if gap.severity == "Low" else gap.severity
            dept = DEPARTMENT_MAP.get(gap.category, "Executive & Compliance")
            key = gap.question_code or gap.title
            preserved_status = prior_status_by_key.get(key, "Not Started")

            next_step = (
                f"Upload {gap.required_document} in Document Center and verify evidence."
                if gap.gap_type in ("Critical Missing", "Missing Document", "Expired Document")
                else f"Open Questionnaire item {gap.question_code or ''} and review/approve extracted evidence."
            )

            rec = Recommendation(
                assessment_id=assessment.id,
                gap_id=gap.id,
                question_code=gap.question_code,
                priority=priority,
                title=gap.title,
                what_is_missing=gap.what_is_missing,
                why_it_important=gap.why_it_matters,
                required_document=gap.required_document,
                resolution_steps=gap.recommended_resolution,
                responsible_department=dept,
                next_step=next_step,
                status=preserved_status,
            )
            db.add(rec)
            created.append(rec)

        db.commit()
        return created
