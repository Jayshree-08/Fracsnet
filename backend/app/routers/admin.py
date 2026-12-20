from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..agents.deal_intelligence_agent import deal_intelligence_agent
from ..auth import require_admin_user
from ..config import get_settings
from ..database import get_db
from ..models import (
    Assessment,
    Company,
    ConsultationRequest,
    Document,
    Expert,
    GapFinding,
    Question,
    Questionnaire,
    Recommendation,
    Score,
    User,
)
from ..routers.experts import ensure_sample_experts_seeded
from ..schemas import ExpertOut

router = APIRouter(prefix="/api/admin", tags=["Platform Admin"])


class AdminConsultationStatusUpdate(BaseModel):
    status: str


class AdminExpertCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    title: str = Field(min_length=2, max_length=200)
    specialty: str
    country: str
    qualifications: str
    years_experience: int = Field(ge=1, le=70)
    industries: List[str] = ["Software / IT"]
    bio: str = Field(min_length=5)
    hourly_rate_indicative: Optional[str] = None


class AdminExpertVerificationUpdate(BaseModel):
    is_verified_partner: bool
    verification_evidence: Optional[str] = Field(default=None, min_length=20, max_length=2000)


@router.get("/overview")
def get_admin_overview(
    _: User = Depends(require_admin_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    ensure_sample_experts_seeded(db)

    companies = db.query(Company).order_by(Company.id.desc()).all()
    users = db.query(User).all()
    total_docs = db.query(Document).count()

    company_rows = []
    scores = []
    frozen_count = 0

    for c in companies:
        owner = next((u for u in users if u.company_id == c.id), None)
        profile = c.profile
        latest_assessment = (
            db.query(Assessment)
            .filter(Assessment.company_id == c.id)
            .order_by(Assessment.id.desc())
            .first()
        )
        doc_count = db.query(Document).filter(Document.company_id == c.id).count()
        crit_gaps = (
            db.query(GapFinding)
            .filter(
                GapFinding.assessment_id == latest_assessment.id,
                GapFinding.severity == "Critical",
                GapFinding.is_resolved == False,
            )
            .count()
            if latest_assessment
            else 0
        )

        score_val = latest_assessment.current_score if latest_assessment else 0.0
        is_frozen = bool(latest_assessment.is_fundraising_frozen) if latest_assessment else False
        if latest_assessment:
            scores.append(score_val)
        if is_frozen:
            frozen_count += 1

        company_rows.append(
            {
                "company_id": c.id,
                "company_name": c.name,
                "owner_name": owner.full_name if owner else "—",
                "owner_email": owner.email if owner else "—",
                "country": profile.country if profile else "—",
                "industry": profile.industry if profile else "—",
                "company_size": profile.company_size if profile else "—",
                "transaction_purpose": latest_assessment.transaction_purpose if latest_assessment else "Not started",
                "readiness_score": score_val,
                "critical_gaps": crit_gaps,
                "documents_count": doc_count,
                "is_fundraising_frozen": is_frozen,
                "updated_at": latest_assessment.updated_at if latest_assessment else c.updated_at,
            }
        )

    consultations_raw = (
        db.query(ConsultationRequest)
        .order_by(ConsultationRequest.created_at.desc())
        .all()
    )
    expert_map = {e.id: e for e in db.query(Expert).all()}
    company_map = {c.id: c.name for c in companies}

    consultations = [
        {
            "id": cr.id,
            "company_id": cr.company_id,
            "company_name": company_map.get(cr.company_id, f"Company #{cr.company_id}"),
            "expert_id": cr.expert_id,
            "expert_name": expert_map[cr.expert_id].name if cr.expert_id in expert_map else "Advisor",
            "expert_specialty": expert_map[cr.expert_id].specialty if cr.expert_id in expert_map else "",
            "contact_email": cr.contact_email,
            "topic": cr.topic,
            "gaps_summary": cr.gaps_summary,
            "preferred_timeline": cr.preferred_timeline,
            "status": cr.status,
            "created_at": cr.created_at,
        }
        for cr in consultations_raw
    ]

    experts = [ExpertOut.model_validate(e) for e in db.query(Expert).order_by(Expert.id.asc()).all()]
    avg_score = round(sum(scores) / len(scores), 1) if scores else 0.0

    return {
        "stats": {
            "total_companies": len(companies),
            "total_users": len(users),
            "total_documents": total_docs,
            "total_consultations": len(consultations),
            "average_readiness_score": avg_score,
            "frozen_deals_count": frozen_count,
            "ai_mode": "live_llm" if settings.is_live_llm_configured else "demo",
        },
        "companies": company_rows,
        "consultations": consultations,
        "experts": experts,
    }


@router.patch("/consultations/{req_id}")
def update_consultation_status(
    req_id: int,
    payload: AdminConsultationStatusUpdate,
    _: User = Depends(require_admin_user),
    db: Session = Depends(get_db),
):
    allowed = {"Submitted", "In Review", "Assigned to CA", "Completed"}
    if payload.status not in allowed:
        raise HTTPException(
            status_code=400,
            detail=f"Status must be one of {sorted(allowed)}.",
        )
    req = db.query(ConsultationRequest).filter(ConsultationRequest.id == req_id).first()
    if not req:
        raise HTTPException(status_code=404, detail="Consultation request not found.")
    req.status = payload.status
    db.commit()
    db.refresh(req)
    return {"id": req.id, "status": req.status}


@router.post("/experts", response_model=ExpertOut, status_code=status.HTTP_201_CREATED)
def add_expert_profile(
    payload: AdminExpertCreate,
    _: User = Depends(require_admin_user),
    db: Session = Depends(get_db),
):
    expert = Expert(
        name=payload.name.strip(),
        title=payload.title.strip(),
        specialty=payload.specialty,
        country=payload.country,
        qualifications=payload.qualifications.strip(),
        years_experience=payload.years_experience,
        industries=payload.industries,
        bio=payload.bio.strip(),
        hourly_rate_indicative=payload.hourly_rate_indicative,
        is_sample_profile=False,
        is_verified_partner=False,
    )
    db.add(expert)
    db.commit()
    db.refresh(expert)
    return ExpertOut.model_validate(expert)


@router.patch("/experts/{expert_id}/verify", response_model=ExpertOut)
def toggle_expert_verification(
    expert_id: int,
    payload: AdminExpertVerificationUpdate,
    current_user: User = Depends(require_admin_user),
    db: Session = Depends(get_db),
):
    expert = db.query(Expert).filter(Expert.id == expert_id).first()
    if not expert:
        raise HTTPException(status_code=404, detail="Expert not found.")
    if payload.is_verified_partner:
        evidence = (payload.verification_evidence or "").strip()
        if len(evidence) < 20:
            raise HTTPException(
                status_code=400,
                detail="Record at least 20 characters describing the credentials and source independently checked.",
            )
        expert.is_verified_partner = True
        expert.verification_evidence = evidence
        expert.verified_at = datetime.now(timezone.utc)
        expert.verified_by_user_id = current_user.id
    else:
        expert.is_verified_partner = False
    db.commit()
    db.refresh(expert)
    return ExpertOut.model_validate(expert)


@router.get("/companies/{company_id}")
def get_admin_company_detail(
    company_id: int,
    _: User = Depends(require_admin_user),
    db: Session = Depends(get_db),
):
    company = db.query(Company).filter(Company.id == company_id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")

    owner = db.query(User).filter(User.company_id == company.id).first()
    profile = company.profile
    assessment = (
        db.query(Assessment)
        .filter(Assessment.company_id == company.id)
        .order_by(Assessment.id.desc())
        .first()
    )
    score = (
        db.query(Score)
        .filter(Score.assessment_id == assessment.id)
        .order_by(Score.id.desc())
        .first()
        if assessment
        else None
    )
    questionnaire = (
        db.query(Questionnaire)
        .filter(Questionnaire.assessment_id == assessment.id)
        .first()
        if assessment
        else None
    )
    questions = (
        db.query(Question)
        .filter(Question.questionnaire_id == questionnaire.id)
        .all()
        if questionnaire
        else []
    )
    docs = (
        db.query(Document)
        .filter(Document.company_id == company.id)
        .order_by(Document.uploaded_at.desc())
        .all()
    )
    gaps = (
        db.query(GapFinding)
        .filter(GapFinding.assessment_id == assessment.id)
        .all()
        if assessment
        else []
    )
    recs = (
        db.query(Recommendation)
        .filter(Recommendation.assessment_id == assessment.id)
        .all()
        if assessment
        else []
    )
    deal_intel = (
        deal_intelligence_agent.analyze(db, company, assessment)
        if assessment
        else None
    )

    return {
        "company": {
            "id": company.id,
            "name": company.name,
            "owner_name": owner.full_name if owner else "—",
            "owner_email": owner.email if owner else "—",
            "country": profile.country if profile else "—",
            "industry": profile.industry if profile else "—",
            "company_size": profile.company_size if profile else "—",
            "employee_count": profile.employee_count if profile else None,
            "annual_revenue_range": profile.annual_revenue_range if profile else "—",
            "business_model": profile.business_model if profile else "—",
            "year_established": profile.year_established if profile else None,
        },
        "assessment": {
            "id": assessment.id if assessment else None,
            "title": assessment.title if assessment else "No Assessment",
            "transaction_purpose": assessment.transaction_purpose if assessment else "—",
            "expected_timeline": assessment.expected_timeline if assessment else "—",
            "readiness_score": assessment.current_score if assessment else 0.0,
            "previous_score": assessment.previous_score if assessment else None,
            "mandatory_completion_pct": score.mandatory_completion_pct if score else 0.0,
            "evidence_coverage_pct": score.evidence_coverage_pct if score else 0.0,
            "category_scores": score.category_scores if score else {},
            "question_stats": {
                "total": len(questions),
                "answered": sum(1 for q in questions if q.status == "Answered"),
                "needs_review": sum(1 for q in questions if q.status == "Needs Review"),
                "pending": sum(1 for q in questions if q.status == "Pending"),
                "critical_missing": sum(1 for q in questions if q.status == "Critical Missing"),
                "non_applicable": sum(1 for q in questions if q.status == "Non-applicable"),
            },
        },
        "documents": [
            {
                "id": d.id,
                "filename": d.filename,
                "file_type": d.file_type,
                "detected_doc_type": d.detected_doc_type or d.category,
                "processing_status": d.processing_status,
                "substantiation_level": d.substantiation_level or "Pending",
                "depth_score": d.depth_score or 0.0,
                "word_count": d.word_count or 0,
                "is_expired": d.is_expired,
                "uploaded_at": d.uploaded_at,
            }
            for d in docs
        ],
        "gaps": [
            {
                "id": g.id,
                "severity": g.severity,
                "gap_type": g.gap_type,
                "category": g.category,
                "title": g.title,
                "what_is_missing": g.what_is_missing,
            }
            for g in gaps[:12]
        ],
        "recommendations": [
            {
                "id": r.id,
                "priority": r.priority,
                "title": r.title,
                "responsible_department": r.responsible_department,
                "status": r.status,
            }
            for r in recs[:12]
        ],
        "deal_intelligence": deal_intel,
    }
