import uuid
from pathlib import Path
from typing import List
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from ..agents.deal_intelligence_agent import deal_intelligence_agent
from ..agents.orchestrator import orchestrator
from ..auth import require_company_user
from ..config import get_settings
from ..database import get_db
from ..models import (
    Answer,
    Assessment,
    Company,
    Document,
    ExtractedEvidence,
    Question,
    Questionnaire,
    User,
)
from ..schemas import DocumentDetailOut, DocumentOut
from .companies import log_activity

router = APIRouter(prefix="/api/documents", tags=["Document Center"])

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".xlsx", ".csv", ".txt"}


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


def _save_upload_to_disk(company_id: int, file: UploadFile, content: bytes) -> Path:
    settings = get_settings()
    company_dir = settings.upload_path / f"company_{company_id}"
    company_dir.mkdir(parents=True, exist_ok=True)
    safe_name = Path(file.filename or "document.txt").name
    unique_name = f"{uuid.uuid4().hex}_{safe_name}"
    dest = company_dir / unique_name
    dest.write_bytes(content)
    return dest


@router.post("/upload", response_model=List[DocumentOut], status_code=status.HTTP_201_CREATED)
async def upload_documents(
    files: List[UploadFile] = File(...),
    category: str = Form("General"),
    auto_analyze: bool = Form(True),
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    assessment = _get_active_assessment(db, current_user.company_id)

    created_docs: List[Document] = []
    for f in files:
        filename = Path(f.filename or "upload").name
        ext = Path(filename).suffix.lower()
        if ext not in ALLOWED_EXTENSIONS:
            raise HTTPException(
                status_code=400,
                detail=f"Unsupported file type '{ext}' for {filename}. Allowed: PDF, DOCX, XLSX, CSV, TXT.",
            )
        content = await f.read()
        if len(content) == 0:
            raise HTTPException(status_code=400, detail=f"File {filename} is empty.")
        if len(content) > max_bytes:
            raise HTTPException(
                status_code=400,
                detail=f"File {filename} exceeds the {settings.MAX_UPLOAD_MB} MB limit.",
            )

        dest = _save_upload_to_disk(current_user.company_id, f, content)
        doc = Document(
            company_id=current_user.company_id,
            filename=filename,
            stored_filename=str(dest),
            file_type=ext.lstrip("."),
            file_size=len(content),
            category=category,
            processing_status="Uploaded",
            processing_history=[{"status": "Uploaded", "note": f"Uploaded ({len(content)} bytes)."}],
        )
        db.add(doc)
        db.commit()
        db.refresh(doc)

        if auto_analyze:
            orchestrator.analyze_document_and_reassess(db, doc, assessment)
            db.refresh(doc)

        created_docs.append(doc)
        log_activity(
            db,
            company_id=current_user.company_id,
            assessment_id=assessment.id,
            event_type="document_uploaded",
            description=f"Uploaded and processed {doc.filename} ({doc.detected_doc_type or category}).",
        )

    return [DocumentOut.model_validate(d) for d in created_docs]


@router.get("", response_model=List[DocumentOut])
def list_documents(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    docs = (
        db.query(Document)
        .filter(Document.company_id == current_user.company_id)
        .order_by(Document.uploaded_at.desc())
        .all()
    )
    return [DocumentOut.model_validate(d) for d in docs]


@router.get("/missing")
def list_missing_documents(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    assessment = _get_active_assessment(db, current_user.company_id)
    questionnaire = (
        db.query(Questionnaire)
        .filter(Questionnaire.assessment_id == assessment.id)
        .first()
    )
    if not questionnaire:
        return {"missing_documents": []}

    questions = (
        db.query(Question)
        .filter(
            Question.questionnaire_id == questionnaire.id,
            Question.applicable == True,
            Question.status.in_(["Pending", "Critical Missing"]),
        )
        .all()
    )
    missing = []
    for q in questions:
        for doc_name in q.expected_documents or []:
            missing.append(
                {
                    "document_name": doc_name,
                    "question_code": q.question_code,
                    "category": q.category,
                    "requirement_type": q.requirement_type,
                    "importance": q.importance,
                }
            )
    company = db.query(Company).filter(Company.id == current_user.company_id).first()
    docs = db.query(Document).filter(Document.company_id == current_user.company_id).all()
    all_qs = db.query(Question).filter(Question.questionnaire_id == questionnaire.id).all()
    doc_intel = deal_intelligence_agent._build_doc_level_intelligence(
        docs, all_qs, company.profile if company else None, assessment
    )
    return {"missing_documents": missing, "document_intelligence": doc_intel}


@router.get("/{doc_id}", response_model=DocumentDetailOut)
def get_document_detail(
    doc_id: int,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    doc = (
        db.query(Document)
        .filter(Document.id == doc_id, Document.company_id == current_user.company_id)
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    evs = (
        db.query(ExtractedEvidence)
        .filter(ExtractedEvidence.document_id == doc.id)
        .all()
    )
    related = []
    for ev in evs:
        q = db.query(Question).filter(Question.id == ev.question_id).first()
        if q:
            related.append(
                {
                    "question_id": q.id,
                    "question_code": q.question_code,
                    "question_text": q.text,
                    "page_or_section": ev.page_or_section,
                    "confidence": ev.confidence,
                    "snippet": ev.snippet,
                }
            )

    out = DocumentDetailOut.model_validate(doc)
    out.related_questions = related
    return out


@router.post("/{doc_id}/analyze")
def analyze_single_document(
    doc_id: int,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    doc = (
        db.query(Document)
        .filter(Document.id == doc_id, Document.company_id == current_user.company_id)
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")
    assessment = _get_active_assessment(db, current_user.company_id)
    res = orchestrator.analyze_document_and_reassess(db, doc, assessment)
    log_activity(
        db,
        company_id=current_user.company_id,
        assessment_id=assessment.id,
        event_type="document_analyzed",
        description=f"Analyzed {doc.filename}: matched {res['matched_questions']} question(s). Score: {res['updated_score']}%.",
    )
    return res


@router.post("/analyze-all")
def analyze_all_documents(
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    assessment = _get_active_assessment(db, current_user.company_id)
    docs = db.query(Document).filter(Document.company_id == current_user.company_id).all()
    total_matched = 0
    for d in docs:
        res = orchestrator.document_agent.process_document(db, d, assessment)
        total_matched += res.get("matched_questions", 0)
    score = orchestrator.recalculate_assessment(db, assessment)
    log_activity(
        db,
        company_id=current_user.company_id,
        assessment_id=assessment.id,
        event_type="documents_batch_analyzed",
        description=f"Re-analyzed {len(docs)} document(s); matched {total_matched} evidence items. Score: {score.overall_score}%.",
    )
    return {"documents_processed": len(docs), "matched_questions": total_matched, "updated_score": score.overall_score}


@router.put("/{doc_id}/replace", response_model=DocumentOut)
async def replace_document(
    doc_id: int,
    file: UploadFile = File(...),
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    doc = (
        db.query(Document)
        .filter(Document.id == doc_id, Document.company_id == current_user.company_id)
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    filename = Path(file.filename or "upload").name
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(status_code=400, detail=f"Unsupported file type '{ext}'.")

    content = await file.read()
    if len(content) > settings.MAX_UPLOAD_MB * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File exceeds maximum allowed size.")

    old_path = Path(doc.stored_filename)
    if old_path.exists():
        old_path.unlink(missing_ok=True)

    new_path = _save_upload_to_disk(current_user.company_id, file, content)
    doc.filename = filename
    doc.stored_filename = str(new_path)
    doc.file_type = ext.lstrip(".")
    doc.file_size = len(content)
    doc.is_expired = False
    db.commit()

    assessment = _get_active_assessment(db, current_user.company_id)
    orchestrator.analyze_document_and_reassess(db, doc, assessment)
    log_activity(
        db,
        company_id=current_user.company_id,
        assessment_id=assessment.id,
        event_type="document_replaced",
        description=f"Replaced document with {doc.filename} and recalculated assessment.",
    )
    db.refresh(doc)
    return DocumentOut.model_validate(doc)


@router.delete("/{doc_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_document(
    doc_id: int,
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    doc = (
        db.query(Document)
        .filter(Document.id == doc_id, Document.company_id == current_user.company_id)
        .first()
    )
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found.")

    # Clear source_document_id references on answers pointing to this doc
    answers = db.query(Answer).filter(Answer.source_document_id == doc.id).all()
    for a in answers:
        a.source_document_id = None
        if a.is_ai_generated and a.verification_status == "Pending Verification":
            a.answer_text = None
            a.ai_generated_answer = None
            a.evidence_snippet = None
            a.verification_status = "Unverified"

    file_path = Path(doc.stored_filename)
    if file_path.exists():
        file_path.unlink(missing_ok=True)

    filename = doc.filename
    db.delete(doc)
    db.commit()

    assessment = (
        db.query(Assessment)
        .filter(Assessment.company_id == current_user.company_id)
        .order_by(Assessment.id.desc())
        .first()
    )
    if assessment:
        orchestrator.recalculate_assessment(db, assessment)
        log_activity(
            db,
            company_id=current_user.company_id,
            assessment_id=assessment.id,
            event_type="document_deleted",
            description=f"Deleted document {filename} and updated gap analysis.",
        )
