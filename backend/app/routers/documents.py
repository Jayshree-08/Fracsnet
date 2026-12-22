import logging
import uuid
from pathlib import Path
from typing import List
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy.orm import Session

from ..agents.deal_intelligence_agent import deal_intelligence_agent
from ..agents.orchestrator import orchestrator
from ..auth import require_company_user
from ..config import get_settings
from ..database import SessionLocal, get_db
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
from ..security import validate_uploaded_file_content
from ..storage import get_storage_backend
from .companies import log_activity

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/documents", tags=["Document Center"])


def _run_background_analysis(doc_id: int, assessment_id: int) -> None:
    """
    Process an uploaded document in a fresh DB session after returning from the upload request.
    Note: For multi-replica production deployments, move this task to a durable Celery/ARQ worker.
    """
    db = SessionLocal()
    try:
        doc = db.query(Document).filter(Document.id == doc_id).first()
        assessment = db.query(Assessment).filter(Assessment.id == assessment_id).first()
        if not doc or not assessment:
            return
        orchestrator.analyze_document_and_reassess(db, doc, assessment)
    except Exception as exc:
        logger.exception("Background document analysis failed for doc_id=%s: %s", doc_id, exc)
        doc = db.query(Document).filter(Document.id == doc_id).first()
        if doc:
            doc.processing_status = "Failed"
            history = list(doc.processing_history or [])
            history.append({"status": "Failed", "note": f"Background processing error: {type(exc).__name__}"})
            doc.processing_history = history
            db.commit()
    finally:
        db.close()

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


async def _save_upload_to_disk(company_id: int, file: UploadFile, max_bytes: int) -> tuple[Path, int]:
    storage = get_storage_backend()
    try:
        ref, size = storage.save_stream(company_id, file.filename or "document.txt", file.file, max_bytes)
        return Path(ref), size
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/upload", response_model=List[DocumentOut], status_code=status.HTTP_201_CREATED)
async def upload_documents(
    background_tasks: BackgroundTasks,
    files: List[UploadFile] = File(...),
    category: str = Form("General"),
    auto_analyze: bool = Form(True),
    async_process: bool = Form(False),
    current_user: User = Depends(require_company_user),
    db: Session = Depends(get_db),
):
    settings = get_settings()
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    assessment = _get_active_assessment(db, current_user.company_id)

    # Phase 1: Validate ALL files before creating any DB rows or background tasks.
    staged: List[tuple[str, Path, str, int]] = []
    try:
        for f in files:
            filename = Path(f.filename or "upload").name
            ext = Path(filename).suffix.lower()
            if ext not in ALLOWED_EXTENSIONS:
                raise HTTPException(
                    status_code=400,
                    detail=f"Unsupported file type '{ext}' for {filename}. Allowed: PDF, DOCX, XLSX, CSV, TXT.",
                )
            dest, file_size = await _save_upload_to_disk(current_user.company_id, f, max_bytes)
            try:
                validate_uploaded_file_content(dest, ext)
            except Exception:
                dest.unlink(missing_ok=True)
                raise
            staged.append((filename, dest, ext, file_size))
    except Exception:
        # Clean up any valid files already staged in this batch so nothing is orphaned.
        for _, staged_dest, _, _ in staged:
            staged_dest.unlink(missing_ok=True)
        raise

    # Phase 2: All files passed validation — persist DB rows and enqueue analysis.
    created_docs: List[Document] = []
    for filename, dest, ext, file_size in staged:
        doc = Document(
            company_id=current_user.company_id,
            filename=filename,
            stored_filename=str(dest),
            file_type=ext.lstrip("."),
            file_size=file_size,
            category=category,
            processing_status="Uploaded",
            processing_history=[{"status": "Uploaded", "note": f"Uploaded ({file_size} bytes)."}],
        )
        db.add(doc)
        db.commit()
        db.refresh(doc)

        if auto_analyze and async_process:
            doc.processing_status = "Queued"
            history = list(doc.processing_history or [])
            history.append({"status": "Queued", "note": "Scheduled for background analysis."})
            doc.processing_history = history
            db.commit()
            db.refresh(doc)
            background_tasks.add_task(_run_background_analysis, doc.id, assessment.id)
        elif auto_analyze:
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

    old_path = Path(doc.stored_filename)
    old_values = {key: getattr(doc, key) for key in ("filename", "stored_filename", "file_type", "file_size", "is_expired", "processing_status")}
    new_path, file_size = await _save_upload_to_disk(
        current_user.company_id, file, settings.MAX_UPLOAD_MB * 1024 * 1024
    )
    try:
        validate_uploaded_file_content(new_path, ext)
    except Exception:
        new_path.unlink(missing_ok=True)
        raise
    try:
        doc.filename = filename
        doc.stored_filename = str(new_path)
        doc.file_type = ext.lstrip(".")
        doc.file_size = file_size
        doc.is_expired = False
        db.commit()
        assessment = _get_active_assessment(db, current_user.company_id)
        result = orchestrator.analyze_document_and_reassess(db, doc, assessment)
        if result.get("status") == "Failed":
            raise RuntimeError("Replacement document could not be processed.")
    except Exception:
        db.rollback()
        restored = db.query(Document).filter(
            Document.id == doc_id, Document.company_id == current_user.company_id
        ).first()
        if restored:
            for key, value in old_values.items():
                setattr(restored, key, value)
            db.commit()
        new_path.unlink(missing_ok=True)
        raise HTTPException(status_code=422, detail="Could not process replacement; the previous document was kept.")
    if old_path.exists() and old_path != new_path:
        old_path.unlink(missing_ok=True)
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

    # Clear source_document_id references on answers pointing to this doc while preserving manual / user-edited answers
    answers = db.query(Answer).filter(Answer.source_document_id == doc.id).all()
    for a in answers:
        a.source_document_id = None
        is_unedited_ai = (
            a.is_ai_generated
            and (a.answer_text or "").strip() == (a.ai_generated_answer or "").strip()
        )
        if is_unedited_ai and a.verification_status == "Pending Verification":
            a.answer_text = None
            a.ai_generated_answer = None
            a.evidence_snippet = None
            a.verification_status = "Unverified"

    # Collect questions whose evidence came from this doc so conflict-flagged manual answers
    # can cleanly recover once the conflicting document is deleted.
    affected_qids = [
        row[0]
        for row in db.query(ExtractedEvidence.question_id)
        .filter(ExtractedEvidence.document_id == doc.id)
        .distinct()
        .all()
    ]

    file_path = Path(doc.stored_filename)
    if file_path.exists():
        file_path.unlink(missing_ok=True)

    filename = doc.filename
    db.delete(doc)
    db.commit()

    # Restore manual answers that were only paused due to the now-deleted conflicting doc
    if affected_qids:
        for qid in affected_qids:
            ans = db.query(Answer).filter(Answer.question_id == qid).first()
            if ans and not ans.is_ai_generated and ans.verification_status == "Pending Verification" and ans.answer_text:
                remaining_evs = db.query(ExtractedEvidence).filter(ExtractedEvidence.question_id == qid).all()
                if not orchestrator.validation_agent._detect_answer_evidence_conflict(ans, remaining_evs):
                    ans.verification_status = "Manual"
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
