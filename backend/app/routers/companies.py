from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..auth import get_current_user, require_company_user
from ..config import get_settings
from ..database import get_db
from ..models import (
    ActivityLog,
    Assessment,
    Company,
    CompanyProfile,
    Question,
    Questionnaire,
    Score,
    User,
)
from ..schemas import (
    ActivityLogOut,
    AssessmentCreate,
    AssessmentOut,
    CompanyOut,
    OnboardingRequest,
)

router = APIRouter(prefix="/api/companies", tags=["Companies & Dashboard"])


def log_activity(
    db: Session,
    company_id: int,
    event_type: str,
    description: str,
    assessment_id: int | None = None,
    meta_data: dict | None = None,
):
    entry = ActivityLog(
        company_id=company_id,
        assessment_id=assessment_id,
        event_type=event_type,
        description=description,
        meta_data=meta_data or {},
    )
    db.add(entry)
    db.commit()


@router.post("/onboard", response_model=dict, status_code=status.HTTP_201_CREATED)
def onboard_company(
    payload: OnboardingRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.company_id:
        company = db.query(Company).filter(Company.id == current_user.company_id).first()
        if company:
            company.name = payload.company_name.strip()
            if company.profile:
                company.profile.country = payload.country
                company.profile.industry = payload.industry
                company.profile.company_size = payload.company_size
                company.profile.year_established = payload.year_established
                company.profile.employee_count = payload.employee_count
                company.profile.annual_revenue_range = payload.annual_revenue_range
                company.profile.business_model = payload.business_model.strip()
                company.profile.website = payload.website
            db.commit()
            db.refresh(company)
            assessment = (
                db.query(Assessment)
                .filter(Assessment.company_id == company.id)
                .order_by(Assessment.id.desc())
                .first()
            )
            return {
                "company": CompanyOut.model_validate(company),
                "assessment": AssessmentOut.model_validate(assessment) if assessment else None,
            }

    company = Company(name=payload.company_name.strip())
    db.add(company)
    db.flush()

    profile = CompanyProfile(
        company_id=company.id,
        country=payload.country,
        industry=payload.industry,
        company_size=payload.company_size,
        year_established=payload.year_established,
        employee_count=payload.employee_count,
        annual_revenue_range=payload.annual_revenue_range,
        business_model=payload.business_model.strip(),
        website=payload.website,
    )
    db.add(profile)

    current_user.company_id = company.id

    assessment = Assessment(
        company_id=company.id,
        title=f"{payload.transaction_purpose} Readiness Assessment",
        transaction_purpose=payload.transaction_purpose,
        expected_timeline=payload.expected_timeline,
        additional_context=payload.additional_context,
        status="initialized",
        current_score=0.0,
    )
    db.add(assessment)
    db.commit()
    db.refresh(company)
    db.refresh(assessment)

    log_activity(
        db,
        company_id=company.id,
        assessment_id=assessment.id,
        event_type="company_onboarded",
        description=f"Registered {company.name} ({payload.country}, {payload.industry}) for {payload.transaction_purpose}.",
    )

    return {
        "company": CompanyOut.model_validate(company),
        "assessment": AssessmentOut.model_validate(assessment),
    }


@router.get("/me", response_model=CompanyOut)
def get_my_company(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    company = db.query(Company).filter(Company.id == current_user.company_id).first()
    if not company:
        raise HTTPException(status_code=404, detail="Company not found.")
    return CompanyOut.model_validate(company)


@router.get("/assessments", response_model=List[AssessmentOut])
def list_assessments(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    items = (
        db.query(Assessment)
        .filter(Assessment.company_id == current_user.company_id)
        .order_by(Assessment.id.desc())
        .all()
    )
    return [AssessmentOut.model_validate(a) for a in items]


@router.post("/assessments", response_model=AssessmentOut, status_code=status.HTTP_201_CREATED)
def create_assessment(
    payload: AssessmentCreate,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    prev = (
        db.query(Assessment)
        .filter(Assessment.company_id == current_user.company_id)
        .order_by(Assessment.id.desc())
        .first()
    )
    assessment = Assessment(
        company_id=current_user.company_id,
        title=payload.title or f"{payload.transaction_purpose} Readiness Assessment",
        transaction_purpose=payload.transaction_purpose,
        expected_timeline=payload.expected_timeline,
        additional_context=payload.additional_context,
        status="initialized",
        previous_score=prev.current_score if prev else None,
        current_score=0.0,
    )
    db.add(assessment)
    db.commit()
    db.refresh(assessment)

    log_activity(
        db,
        company_id=current_user.company_id,
        assessment_id=assessment.id,
        event_type="assessment_created",
        description=f"Started new assessment: {assessment.title}.",
    )
    return AssessmentOut.model_validate(assessment)


@router.get("/dashboard")
def get_dashboard(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    company = db.query(Company).filter(Company.id == current_user.company_id).first()
    assessment = (
        db.query(Assessment)
        .filter(Assessment.company_id == current_user.company_id)
        .order_by(Assessment.id.desc())
        .first()
    )
    if not company or not assessment:
        raise HTTPException(status_code=404, detail="Company or assessment not found.")

    latest_score = (
        db.query(Score)
        .filter(Score.assessment_id == assessment.id)
        .order_by(Score.id.desc())
        .first()
    )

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

    stats = {
        "total_questions": len(questions),
        "answered": sum(1 for q in questions if q.status == "Answered"),
        "needs_review": sum(1 for q in questions if q.status == "Needs Review"),
        "pending": sum(1 for q in questions if q.status == "Pending"),
        "critical_missing": sum(1 for q in questions if q.status == "Critical Missing"),
        "non_applicable": sum(1 for q in questions if q.status == "Non-applicable"),
    }

    activities = (
        db.query(ActivityLog)
        .filter(ActivityLog.company_id == company.id)
        .order_by(ActivityLog.id.desc())
        .limit(12)
        .all()
    )

    return {
        "ai_mode": "live_llm" if settings.is_live_llm_configured else "demo",
        "company": CompanyOut.model_validate(company),
        "assessment": AssessmentOut.model_validate(assessment),
        "has_questionnaire": questionnaire is not None,
        "stats": stats,
        "category_scores": latest_score.category_scores if latest_score else {},
        "mandatory_completion_pct": latest_score.mandatory_completion_pct if latest_score else 0.0,
        "evidence_coverage_pct": latest_score.evidence_coverage_pct if latest_score else 0.0,
        "previous_score": latest_score.previous_score if latest_score else assessment.previous_score,
        "last_updated": (latest_score.calculated_at if latest_score else assessment.updated_at),
        "recent_activity": [ActivityLogOut.model_validate(a) for a in activities],
    }


@router.get("/activity", response_model=List[ActivityLogOut])
def get_activity(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    logs = (
        db.query(ActivityLog)
        .filter(ActivityLog.company_id == current_user.company_id)
        .order_by(ActivityLog.id.desc())
        .limit(50)
        .all()
    )
    return [ActivityLogOut.model_validate(l) for l in logs]
