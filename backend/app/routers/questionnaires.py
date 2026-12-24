from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session, joinedload

from ..agents.orchestrator import orchestrator
from ..auth import require_company_user
from ..database import get_db
from ..models import (
    Answer,
    Assessment,
    Company,
    Question,
    Questionnaire,
    User,
)
from ..schemas import (
    AnswerUpdateRequest,
    QuestionCreate,
    QuestionOut,
    QuestionUpdate,
    QuestionnaireOut,
)
from .companies import log_activity

router = APIRouter(prefix="/api/questionnaires", tags=["Questionnaires"])


def _get_active_company_assessment(db: Session, company_id: int) -> tuple[Company, Assessment]:
    company = db.query(Company).filter(Company.id == company_id).first()
    assessment = (
        db.query(Assessment)
        .filter(Assessment.company_id == company_id)
        .order_by(Assessment.id.desc())
        .first()
    )
    if not company or not company.profile or not assessment:
        raise HTTPException(status_code=404, detail="Company profile or active assessment not found.")
    return company, assessment


@router.post("/generate", response_model=QuestionnaireOut, status_code=status.HTTP_201_CREATED)
def generate_questionnaire(
    response: Response,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    company, assessment = _get_active_company_assessment(db, current_user.company_id)
    existing = (
        db.query(Questionnaire)
        .options(
            joinedload(Questionnaire.questions).joinedload(Question.answer),
            joinedload(Questionnaire.questions).joinedload(Question.evidences),
        )
        .filter(Questionnaire.assessment_id == assessment.id)
        .first()
    )
    if existing:
        response.status_code = status.HTTP_200_OK
        return QuestionnaireOut.model_validate(existing)

    questionnaire = orchestrator.generate_questionnaire_and_assess(db, company, company.profile, assessment)

    log_activity(
        db,
        company_id=company.id,
        assessment_id=assessment.id,
        event_type="questionnaire_generated",
        description=f"Generated {len(questionnaire.questions)} customized questions ({questionnaire.generation_mode} mode).",
    )

    loaded = (
        db.query(Questionnaire)
        .options(
            joinedload(Questionnaire.questions).joinedload(Question.answer),
            joinedload(Questionnaire.questions).joinedload(Question.evidences),
        )
        .filter(Questionnaire.id == questionnaire.id)
        .first()
    )
    return QuestionnaireOut.model_validate(loaded)


@router.get("/current", response_model=QuestionnaireOut)
def get_current_questionnaire(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    _, assessment = _get_active_company_assessment(db, current_user.company_id)
    questionnaire = (
        db.query(Questionnaire)
        .options(
            joinedload(Questionnaire.questions).joinedload(Question.answer),
            joinedload(Questionnaire.questions).joinedload(Question.evidences),
        )
        .filter(Questionnaire.assessment_id == assessment.id)
        .first()
    )
    if not questionnaire:
        raise HTTPException(status_code=404, detail="Questionnaire has not been generated yet.")
    return QuestionnaireOut.model_validate(questionnaire)


@router.post("/questions", response_model=QuestionOut, status_code=status.HTTP_201_CREATED)
def add_custom_question(
    payload: QuestionCreate,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    if current_user.role not in ("advisor", "admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only advisors or platform admins can add custom due diligence questions.",
        )
    company, assessment = _get_active_company_assessment(db, current_user.company_id)
    questionnaire = (
        db.query(Questionnaire)
        .filter(Questionnaire.assessment_id == assessment.id)
        .first()
    )
    if not questionnaire:
        raise HTTPException(status_code=404, detail="Generate a questionnaire first.")

    custom_count = (
        db.query(Question)
        .filter(Question.questionnaire_id == questionnaire.id, Question.is_custom == True)
        .count()
    )
    code = f"CUS-{custom_count + 1:03d}"
    q = Question(
        questionnaire_id=questionnaire.id,
        question_code=code,
        text=payload.text.strip(),
        category=payload.category,
        description=payload.description.strip() or "Custom due diligence requirement added by advisor.",
        importance=payload.importance,
        requirement_type=payload.requirement_type,
        applicable=True,
        expected_documents=payload.expected_documents,
        status="Critical Missing" if payload.requirement_type == "Mandatory" else "Pending",
        is_custom=True,
    )
    db.add(q)
    db.commit()
    db.refresh(q)
    orchestrator.recalculate_assessment(db, assessment)
    log_activity(
        db,
        company_id=company.id,
        assessment_id=assessment.id,
        event_type="question_added",
        description=f"Added custom question {code} under {payload.category}.",
    )
    return QuestionOut.model_validate(q)


@router.patch("/questions/{question_id}", response_model=QuestionOut)
def update_question_details(
    question_id: int,
    payload: QuestionUpdate,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    company, assessment = _get_active_company_assessment(db, current_user.company_id)
    q = (
        db.query(Question)
        .join(Questionnaire)
        .filter(Question.id == question_id, Questionnaire.assessment_id == assessment.id)
        .first()
    )
    if not q:
        raise HTTPException(status_code=404, detail="Question not found.")

    if payload.text is not None:
        q.text = payload.text.strip()
    if payload.description is not None:
        q.description = payload.description.strip()
    if payload.importance is not None:
        q.importance = payload.importance
    if payload.requirement_type is not None:
        q.requirement_type = payload.requirement_type
    if payload.expected_documents is not None:
        q.expected_documents = payload.expected_documents
    if payload.applicable is not None:
        if not payload.applicable:
            just = (payload.non_applicable_justification or q.non_applicable_justification or "").strip()
            if len(just) < 5:
                raise HTTPException(
                    status_code=400,
                    detail="Please provide a clear justification (at least 5 characters) for marking Non-applicable.",
                )
            q.applicable = False
            q.non_applicable_justification = just
            q.status = "Non-applicable"
        else:
            q.applicable = True
            q.non_applicable_justification = None

    db.commit()
    orchestrator.recalculate_assessment(db, assessment)
    db.refresh(q)
    return QuestionOut.model_validate(q)


@router.put("/questions/{question_id}/answer", response_model=QuestionOut)
def update_question_answer(
    question_id: int,
    payload: AnswerUpdateRequest,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    company, assessment = _get_active_company_assessment(db, current_user.company_id)
    q = (
        db.query(Question)
        .join(Questionnaire)
        .filter(Question.id == question_id, Questionnaire.assessment_id == assessment.id)
        .first()
    )
    if not q:
        raise HTTPException(status_code=404, detail="Question not found.")

    action = (payload.action or "save").lower()

    if action == "mark_na":
        just = (payload.non_applicable_justification or "").strip()
        if len(just) < 5:
            raise HTTPException(
                status_code=400,
                detail="Please provide a clear justification (at least 5 characters) for marking Non-applicable.",
            )
        q.applicable = False
        q.non_applicable_justification = just
        q.status = "Non-applicable"
        db.commit()
        orchestrator.recalculate_assessment(db, assessment)
        log_activity(
            db,
            company_id=company.id,
            assessment_id=assessment.id,
            event_type="question_marked_na",
            description=f"Marked {q.question_code} as Non-applicable.",
        )
        db.refresh(q)
        return QuestionOut.model_validate(q)

    if action == "mark_applicable":
        q.applicable = True
        q.non_applicable_justification = None
        db.commit()
        orchestrator.recalculate_assessment(db, assessment)
        db.refresh(q)
        return QuestionOut.model_validate(q)

    ans = db.query(Answer).filter(Answer.question_id == q.id).first()
    if not ans:
        ans = Answer(question_id=q.id, is_ai_generated=False, verification_status="Manual")
        db.add(ans)

    if action == "approve":
        if payload.answer_text and payload.answer_text.strip():
            new_text = payload.answer_text.strip()
            if new_text != (ans.ai_generated_answer or "").strip():
                ans.is_ai_generated = False
            ans.answer_text = new_text
        elif ans.ai_generated_answer and not ans.answer_text:
            ans.answer_text = ans.ai_generated_answer
        if not ans.answer_text or len(ans.answer_text.strip()) < 5:
            raise HTTPException(status_code=400, detail="Cannot approve an empty answer.")
        # Prevent silent success when approving an answer that still directly contradicts
        # uploaded debt/liability evidence — require the user to reconcile/edit the text first.
        from ..models import ExtractedEvidence
        evs = db.query(ExtractedEvidence).filter(ExtractedEvidence.question_id == q.id).all()
        conflict = orchestrator.validation_agent._detect_answer_evidence_conflict(ans, evs)
        if conflict:
            raise HTTPException(
                status_code=409,
                detail=f"Cannot approve conflicting answer yet: {conflict}",
            )
        ans.verification_status = "Verified"
        log_msg = f"Verified answer for {q.question_code}."
    elif action == "reject":
        ans.verification_status = "Rejected"
        ans.answer_text = None
        log_msg = f"Rejected AI-extracted answer for {q.question_code}."
    else:  # save manual edit
        text = (payload.answer_text or "").strip()
        if len(text) < 15:
            raise HTTPException(status_code=400, detail="Answer must be at least 15 characters long.")
        ans.answer_text = text
        ans.verification_status = "Manual"
        ans.is_ai_generated = False
        log_msg = f"Saved manual answer for {q.question_code}."

    db.commit()
    score = orchestrator.recalculate_assessment(db, assessment)
    log_activity(
        db,
        company_id=company.id,
        assessment_id=assessment.id,
        event_type="answer_updated",
        description=f"{log_msg} Readiness score is now {score.overall_score}%.",
    )
    db.refresh(q)
    return QuestionOut.model_validate(q)


@router.post("/approve-all-ai")
def approve_all_ai_answers(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    company, assessment = _get_active_company_assessment(db, current_user.company_id)
    questionnaire = (
        db.query(Questionnaire)
        .filter(Questionnaire.assessment_id == assessment.id)
        .first()
    )
    if not questionnaire:
        raise HTTPException(status_code=404, detail="Questionnaire not found.")

    questions = (
        db.query(Question)
        .filter(
            Question.questionnaire_id == questionnaire.id,
            Question.applicable == True,
            Question.status == "Needs Review",
        )
        .all()
    )
    from ..models import ExtractedEvidence

    attempted_ids = []
    skipped = []
    for q in questions:
        ans = db.query(Answer).filter(Answer.question_id == q.id).first()
        if not ans:
            continue
        if not ans.answer_text and ans.ai_generated_answer:
            ans.answer_text = ans.ai_generated_answer
        if not ans.answer_text or len(ans.answer_text.strip()) < 5:
            skipped.append({"question_code": q.question_code, "reason": "Answer text is empty or too short."})
            continue
        evs = db.query(ExtractedEvidence).filter(ExtractedEvidence.question_id == q.id).all()
        conflict = orchestrator.validation_agent._detect_answer_evidence_conflict(ans, evs)
        if conflict:
            skipped.append({"question_code": q.question_code, "reason": conflict})
            continue
        ans.verification_status = "Verified"
        attempted_ids.append(q.id)

    db.commit()
    score = orchestrator.recalculate_assessment(db, assessment)
    # Count only answers that actually remained Answered/Verified in the DB after recalculation.
    approved_count = (
        db.query(Question)
        .filter(Question.id.in_(attempted_ids), Question.status == "Answered")
        .count()
        if attempted_ids
        else 0
    )
    skip_note = f" Skipped {len(skipped)} conflicted/invalid answer(s)." if skipped else ""
    log_activity(
        db,
        company_id=company.id,
        assessment_id=assessment.id,
        event_type="bulk_answers_verified",
        description=f"Verified {approved_count} AI-extracted answer(s).{skip_note} Readiness score is now {score.overall_score}%.",
    )
    return {
        "approved_count": approved_count,
        "skipped_count": len(skipped),
        "skipped": skipped,
        "updated_score": score.overall_score,
    }
