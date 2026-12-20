from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from ..auth import require_company_user
from ..config import get_settings
from ..data.sample_experts import SAMPLE_EXPERTS
from ..database import get_db
from ..models import Assessment, ConsultationRequest, Expert, User
from ..schemas import ConsultationRequestCreate, ConsultationRequestOut, ExpertOut
from .companies import log_activity

router = APIRouter(prefix="/api/experts", tags=["Expert / CA Connection"])


def ensure_sample_experts_seeded(db: Session):
    settings = get_settings()
    if settings.APP_ENV.strip().lower() in {"prod", "production"}:
        # Never seed fictional sample experts in real production environments.
        return
    if db.query(Expert).count() == 0:
        for item in SAMPLE_EXPERTS:
            db.add(Expert(**item))
        db.commit()


@router.get("", response_model=List[ExpertOut])
def list_experts(
    country: Optional[str] = Query(None),
    specialty: Optional[str] = Query(None),
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    ensure_sample_experts_seeded(db)
    q = db.query(Expert)
    if country:
        q = q.filter(Expert.country == country)
    if specialty:
        q = q.filter(Expert.specialty == specialty)
    return [ExpertOut.model_validate(e) for e in q.order_by(Expert.id.asc()).all()]


@router.get("/consultations", response_model=List[ConsultationRequestOut])
def list_consultations(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    items = (
        db.query(ConsultationRequest)
        .filter(ConsultationRequest.company_id == current_user.company_id)
        .order_by(ConsultationRequest.created_at.desc())
        .all()
    )
    return [ConsultationRequestOut.model_validate(c) for c in items]


@router.post("/consultations", response_model=ConsultationRequestOut, status_code=status.HTTP_201_CREATED)
def submit_consultation_request(
    payload: ConsultationRequestCreate,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    ensure_sample_experts_seeded(db)
    expert = db.query(Expert).filter(Expert.id == payload.expert_id).first()
    if not expert:
        raise HTTPException(status_code=404, detail="Expert profile not found.")

    assessment = (
        db.query(Assessment)
        .filter(Assessment.company_id == current_user.company_id)
        .order_by(Assessment.id.desc())
        .first()
    )

    req = ConsultationRequest(
        company_id=current_user.company_id,
        expert_id=expert.id,
        assessment_id=assessment.id if assessment else None,
        contact_email=payload.contact_email,
        topic=payload.topic.strip(),
        gaps_summary=payload.gaps_summary.strip(),
        preferred_timeline=payload.preferred_timeline,
        status="Submitted (MVP Sample Workflow — Expert Not Externally Verified)",
    )
    db.add(req)
    db.commit()
    db.refresh(req)

    log_activity(
        db,
        company_id=current_user.company_id,
        assessment_id=assessment.id if assessment else None,
        event_type="consultation_requested",
        description=f"Submitted consultation request to {expert.name} ({expert.specialty}) on '{req.topic}'.",
    )
    return ConsultationRequestOut.model_validate(req)
