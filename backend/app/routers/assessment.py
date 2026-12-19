from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..agents.deal_intelligence_agent import deal_intelligence_agent
from ..agents.orchestrator import orchestrator
from ..auth import require_company_user
from ..database import get_db
from ..models import Assessment, Company, GapFinding, Recommendation, Score, User
from ..schemas import (
    FundingPlanUpdate,
    GapFindingOut,
    GapResolutionUpdate,
    RecommendationOut,
    RecommendationStatusUpdate,
    ScoreOut,
)
from .companies import log_activity

router = APIRouter(prefix="/api/assessment", tags=["Validation, Scoring & Recommendations"])


def _get_active_assessment(db: Session, company_id: int) -> Assessment:
    assessment = (
        db.query(Assessment)
        .filter(Assessment.company_id == company_id)
        .order_by(Assessment.id.desc())
        .first()
    )
    if not assessment:
        raise HTTPException(status_code=404, detail="No active assessment found.")
    return assessment


@router.post("/validate", response_model=ScoreOut)
def run_full_validation(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    assessment = _get_active_assessment(db, current_user.company_id)
    score = orchestrator.recalculate_assessment(db, assessment)
    log_activity(
        db,
        company_id=current_user.company_id,
        assessment_id=assessment.id,
        event_type="assessment_validated",
        description=f"Ran validation & readiness scoring: {score.overall_score}%.",
    )
    return ScoreOut.model_validate(score)


@router.get("/gaps", response_model=List[GapFindingOut])
def get_gaps(
    category: Optional[str] = Query(None),
    severity: Optional[str] = Query(None),
    requirement_type: Optional[str] = Query(None),
    gap_type: Optional[str] = Query(None),
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    assessment = _get_active_assessment(db, current_user.company_id)
    q = db.query(GapFinding).filter(GapFinding.assessment_id == assessment.id)
    if category:
        q = q.filter(GapFinding.category == category)
    if severity:
        q = q.filter(GapFinding.severity == severity)
    if requirement_type:
        q = q.filter(GapFinding.requirement_type == requirement_type)
    if gap_type:
        q = q.filter(GapFinding.gap_type == gap_type)

    items = q.order_by(GapFinding.id.asc()).all()
    severity_rank = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}
    items.sort(key=lambda g: severity_rank.get(g.severity, 3))
    return [GapFindingOut.model_validate(i) for i in items]


@router.patch("/gaps/{gap_id}", response_model=GapFindingOut)
def update_gap_resolution(
    gap_id: int,
    payload: GapResolutionUpdate,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    assessment = _get_active_assessment(db, current_user.company_id)
    gap = db.query(GapFinding).filter(
        GapFinding.id == gap_id, GapFinding.assessment_id == assessment.id
    ).first()
    if not gap:
        raise HTTPException(status_code=404, detail="Gap not found.")
    gap.is_resolved = payload.is_resolved
    linked_recommendations = db.query(Recommendation).filter(Recommendation.gap_id == gap.id).all()
    for recommendation in linked_recommendations:
        recommendation.status = "Completed" if payload.is_resolved else "Not Started"
    db.commit()
    db.refresh(gap)
    log_activity(
        db, company_id=current_user.company_id, assessment_id=assessment.id,
        event_type="gap_resolution_updated",
        description=f"Marked gap '{gap.title}' as {'addressed' if gap.is_resolved else 'open'}.",
    )
    return GapFindingOut.model_validate(gap)


@router.get("/score")
def get_readiness_score(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    assessment = _get_active_assessment(db, current_user.company_id)
    scores = (
        db.query(Score)
        .filter(Score.assessment_id == assessment.id)
        .order_by(Score.id.desc())
        .limit(10)
        .all()
    )
    if not scores:
        latest = orchestrator.recalculate_assessment(db, assessment)
        scores = [latest]

    return {
        "latest": ScoreOut.model_validate(scores[0]),
        "history": [
            {
                "id": s.id,
                "overall_score": s.overall_score,
                "mandatory_completion_pct": s.mandatory_completion_pct,
                "evidence_coverage_pct": s.evidence_coverage_pct,
                "calculated_at": s.calculated_at,
            }
            for s in reversed(scores)
        ],
    }


@router.get("/recommendations", response_model=List[RecommendationOut])
def get_recommendations(
    priority: Optional[str] = Query(None),
    status_filter: Optional[str] = Query(None, alias="status"),
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    assessment = _get_active_assessment(db, current_user.company_id)
    q = db.query(Recommendation).filter(Recommendation.assessment_id == assessment.id)
    if priority:
        q = q.filter(Recommendation.priority == priority)
    if status_filter:
        q = q.filter(Recommendation.status == status_filter)
    items = q.order_by(Recommendation.id.asc()).all()
    return [RecommendationOut.model_validate(r) for r in items]


@router.patch("/recommendations/{rec_id}", response_model=RecommendationOut)
def update_recommendation_status(
    rec_id: int,
    payload: RecommendationStatusUpdate,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    allowed = {"Not Started", "In Progress", "Completed"}
    if payload.status not in allowed:
        raise HTTPException(status_code=400, detail=f"Status must be one of {sorted(allowed)}.")

    assessment = _get_active_assessment(db, current_user.company_id)
    rec = (
        db.query(Recommendation)
        .filter(Recommendation.id == rec_id, Recommendation.assessment_id == assessment.id)
        .first()
    )
    if not rec:
        raise HTTPException(status_code=404, detail="Recommendation not found.")

    rec.status = payload.status
    db.commit()
    db.refresh(rec)
    log_activity(
        db,
        company_id=current_user.company_id,
        assessment_id=assessment.id,
        event_type="recommendation_updated",
        description=f"Marked action '{rec.title}' as {rec.status}.",
    )
    return RecommendationOut.model_validate(rec)


@router.get("/deal-intelligence")
def get_deal_intelligence(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    company = db.query(Company).filter(Company.id == current_user.company_id).first()
    assessment = _get_active_assessment(db, current_user.company_id)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")
    return deal_intelligence_agent.analyze(db, company, assessment)


@router.put("/funding-plan")
def update_funding_plan(
    payload: FundingPlanUpdate,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    company = db.query(Company).filter(Company.id == current_user.company_id).first()
    assessment = _get_active_assessment(db, current_user.company_id)
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")

    assessment.target_raise_amount = payload.target_raise_amount
    assessment.expected_valuation = payload.expected_valuation
    assessment.is_fundraising_frozen = payload.is_fundraising_frozen
    assessment.freeze_reason = payload.freeze_reason
    assessment.funding_use_plan = payload.funding_use_plan
    db.commit()
    db.refresh(assessment)

    log_activity(
        db,
        company_id=current_user.company_id,
        assessment_id=assessment.id,
        event_type="funding_plan_updated",
        description="Updated capital raise target, expected valuation, and funding deployment plan.",
    )
    return deal_intelligence_agent.analyze(db, company, assessment)
