from typing import Dict
from sqlalchemy.orm import Session

from ..data.question_bank import CATEGORIES
from ..models import Answer, Assessment, ExtractedEvidence, Question, Questionnaire, Score


IMPORTANCE_WEIGHTS: Dict[str, float] = {
    "Critical": 5.0,
    "High": 4.0,
    "Medium": 2.0,
    "Low": 1.0,
}


class ReadinessScoringEngine:
    """
    Agent 4: Transparent, explainable weighted due diligence readiness scoring engine.
    Approved non-applicable items are excluded from the denominator.
    Critical missing items remain flagged regardless of overall score.
    """

    def calculate_score(self, db: Session, assessment: Assessment) -> Score:
        questionnaire = (
            db.query(Questionnaire)
            .filter(Questionnaire.assessment_id == assessment.id)
            .first()
        )
        questions = (
            db.query(Question)
            .filter(Question.questionnaire_id == questionnaire.id)
            .all()
            if questionnaire
            else []
        )
        question_ids = [q.id for q in questions]
        answers_by_question = {
            answer.question_id: answer
            for answer in db.query(Answer).filter(Answer.question_id.in_(question_ids)).all()
        } if question_ids else {}
        evidence_question_ids = set(
            db.query(ExtractedEvidence.question_id)
            .filter(ExtractedEvidence.question_id.in_(question_ids))
            .distinct()
            .all()
        ) if question_ids else set()
        evidence_question_ids = {row[0] for row in evidence_question_ids}

        total_applicable_weight = 0.0
        total_earned_weight = 0.0
        mandatory_total = 0
        mandatory_answered = 0
        applicable_count = 0
        evidence_backed_count = 0

        cat_totals: Dict[str, Dict[str, float]] = {
            c: {"applicable": 0.0, "earned": 0.0, "questions": 0, "answered": 0, "critical_missing": 0}
            for c in CATEGORIES
        }

        counts = {
            "total": len(questions),
            "answered": 0,
            "needs_review": 0,
            "pending": 0,
            "critical_missing": 0,
            "non_applicable": 0,
        }

        for q in questions:
            cat_bucket = cat_totals.setdefault(
                q.category,
                {"applicable": 0.0, "earned": 0.0, "questions": 0, "answered": 0, "critical_missing": 0},
            )

            if not q.applicable or q.status == "Non-applicable":
                counts["non_applicable"] += 1
                continue

            applicable_count += 1
            cat_bucket["questions"] += 1
            weight = IMPORTANCE_WEIGHTS.get(q.importance, 2.0)
            total_applicable_weight += weight
            cat_bucket["applicable"] += weight

            if q.requirement_type == "Mandatory":
                mandatory_total += 1

            has_evidence = q.id in evidence_question_ids
            ans = answers_by_question.get(q.id)
            verified_with_source = bool(
                ans
                and ans.verification_status in ("Verified", "Manual")
                and ans.answer_text
                and (has_evidence or ans.source_document_id)
            )
            if verified_with_source:
                evidence_backed_count += 1

            if q.status == "Answered":
                counts["answered"] += 1
                cat_bucket["answered"] += 1
                if q.requirement_type == "Mandatory":
                    mandatory_answered += 1
                # Verified answer with evidence = 100%, manual verified without doc = 85%
                factor = 1.0 if (has_evidence or (ans and ans.source_document_id)) else 0.85
                earned = weight * factor
                total_earned_weight += earned
                cat_bucket["earned"] += earned
            elif q.status == "Needs Review":
                counts["needs_review"] += 1
                # Unverified AI suggestions are tracked, but never increase readiness.
            elif q.status == "Critical Missing":
                counts["critical_missing"] += 1
                cat_bucket["critical_missing"] += 1
            else:
                counts["pending"] += 1

        overall = (
            round((total_earned_weight / total_applicable_weight) * 100.0, 1)
            if total_applicable_weight > 0
            else 0.0
        )
        mandatory_pct = (
            round((mandatory_answered / mandatory_total) * 100.0, 1)
            if mandatory_total > 0
            else 100.0
        )
        evidence_pct = (
            round((evidence_backed_count / applicable_count) * 100.0, 1)
            if applicable_count > 0
            else 0.0
        )

        category_scores: Dict[str, Dict] = {}
        for cat, b in cat_totals.items():
            if b["questions"] == 0:
                continue
            pct = round((b["earned"] / b["applicable"]) * 100.0, 1) if b["applicable"] > 0 else 0.0
            category_scores[cat] = {
                "score": pct,
                "questions": int(b["questions"]),
                "answered": int(b["answered"]),
                "critical_missing": int(b["critical_missing"]),
                "earned_weight": round(b["earned"], 2),
                "applicable_weight": round(b["applicable"], 2),
            }

        prev_score = assessment.current_score if assessment.scores else assessment.previous_score
        assessment.previous_score = prev_score
        assessment.current_score = overall

        methodology = (
            f"Formula: (Total Earned Weighted Points {round(total_earned_weight, 2)} / "
            f"Total Applicable Weighted Points {round(total_applicable_weight, 2)}) × 100 = {overall}%. "
            "Weights: Critical=5, High=4, Medium=2, Low=1. "
            "Scoring rules: Verified answer with document evidence = 100% weight; Verified manual answer without uploaded doc = 85%; "
            "AI-extracted awaiting verification = 0% until human approval; Unanswered/Critical Missing = 0%; "
            "Justified Non-applicable items are excluded from the denominator. "
            "DISCLAIMER: This score is a preliminary internal readiness indicator, NOT a legally certified due diligence opinion, audit opinion, credit rating, or investment recommendation."
        )

        score_obj = Score(
            assessment_id=assessment.id,
            overall_score=overall,
            previous_score=prev_score,
            total_applicable_weight=round(total_applicable_weight, 2),
            total_earned_weight=round(total_earned_weight, 2),
            mandatory_completion_pct=mandatory_pct,
            evidence_coverage_pct=evidence_pct,
            category_scores=category_scores,
            stats=counts,
            methodology_explanation=methodology,
        )
        db.add(score_obj)
        db.commit()
        db.refresh(score_obj)
        return score_obj
