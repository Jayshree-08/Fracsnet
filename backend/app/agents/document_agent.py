import csv
import io
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Tuple

import openpyxl
from docx import Document as DocxDocument
from pypdf import PdfReader
from sqlalchemy.orm import Session

from ..data.question_bank import QUESTION_BANK
from ..models import (
    Answer,
    Assessment,
    Document,
    DocumentChunk,
    ExtractedEvidence,
    Question,
    Questionnaire,
)
from .llm_provider import get_llm_provider, try_parse_json


KEYWORD_INDEX: Dict[str, List[str]] = {
    item["code"]: item.get("keywords", []) for item in QUESTION_BANK
}

DOC_TYPE_RULES = [
    ("Financial Statements", ["balance sheet", "income statement", "cash flow", "ebitda", "profit and loss", "p&l", "revenue", "assets", "liabilities"]),
    ("Audit Report", ["independent auditor", "audit opinion", "unqualified", "gaap", "frs 102", "ifrs"]),
    ("Tax Filings", ["tax return", "irs", "hmrc", "ct600", "1120", "vat", "409a", "paye", "sales tax"]),
    ("Legal & IP Agreements", ["intellectual property", "ip assignment", "piia", "incorporation", "articles", "bylaws", "litigation", "contract", "indemnity", "gdpr", "ccpa"]),
    ("Cap Table & Governance", ["cap table", "shareholder", "board minutes", "resolution", "option pool", "safe", "warrant"]),
    ("Cybersecurity & Technology", ["soc 2", "iso 27001", "cybersecurity", "encryption", "mfa", "open source", "sbom", "penetration test", "architecture"]),
    ("HR & Employment", ["employment", "offer letter", "contractor", "ir35", "1099", "payroll", "employee"]),
    ("Operations & Assets", ["machinery", "fixed asset", "inventory", "supply chain", "production capacity", "insurance", "lease"]),
    ("Regulatory Compliance", ["fca", "sec", "hipaa", "osha", "hse", "environmental", "pci-dss", "aml", "kyc"]),
]


class DocumentIntelligenceAgent:
    """
    Agent 2: Extracts text & chunks from uploaded PDF/DOCX/XLSX/CSV/TXT documents,
    identifies document type & potential expiry, maps evidence to questionnaire questions,
    and populates AI-generated answers with source citations (without inventing missing facts).
    """

    def parse_and_chunk(self, file_path: Path, file_type: str) -> Tuple[str, List[Tuple[str, str]], int]:
        ext = file_type.lower().lstrip(".")
        chunks: List[Tuple[str, str]] = []
        full_parts: List[str] = []
        page_count = 1

        if ext == "pdf":
            reader = PdfReader(str(file_path))
            page_count = max(1, len(reader.pages))
            for idx, page in enumerate(reader.pages, start=1):
                txt = (page.extract_text() or "").strip()
                if txt:
                    full_parts.append(f"[Page {idx}]\n{txt}")
                    for sub in self._split_text(txt, max_len=1200):
                        chunks.append((f"Page {idx}", sub))

        elif ext == "docx":
            doc = DocxDocument(str(file_path))
            sections: List[str] = []
            for p in doc.paragraphs:
                if p.text.strip():
                    sections.append(p.text.strip())
            for t_idx, table in enumerate(doc.tables, start=1):
                rows_txt = []
                for row in table.rows:
                    cells = [c.text.strip() for c in row.cells if c.text.strip()]
                    if cells:
                        rows_txt.append(" | ".join(cells))
                if rows_txt:
                    sections.append(f"[Table {t_idx}]\n" + "\n".join(rows_txt))
            joined = "\n".join(sections)
            page_count = max(1, (len(joined) // 2500) + 1)
            full_parts.append(joined)
            for idx, sub in enumerate(self._split_text(joined, max_len=1200), start=1):
                chunks.append((f"Section {idx}", sub))

        elif ext == "xlsx":
            wb = openpyxl.load_workbook(str(file_path), data_only=True)
            page_count = max(1, len(wb.sheetnames))
            for sheet_name in wb.sheetnames:
                ws = wb[sheet_name]
                rows_txt = []
                for row in ws.iter_rows(values_only=True):
                    vals = [str(v).strip() for v in row if v is not None and str(v).strip()]
                    if vals:
                        rows_txt.append(" | ".join(vals))
                if rows_txt:
                    sheet_body = "\n".join(rows_txt)
                    full_parts.append(f"[Sheet: {sheet_name}]\n{sheet_body}")
                    for sub in self._split_text(sheet_body, max_len=1200):
                        chunks.append((f"Sheet: {sheet_name}", sub))

        elif ext == "csv":
            raw = file_path.read_text(encoding="utf-8", errors="replace")
            reader = csv.reader(io.StringIO(raw))
            lines = [" | ".join(c.strip() for c in r if c.strip()) for r in reader]
            lines = [l for l in lines if l]
            joined = "\n".join(lines)
            page_count = max(1, (len(joined) // 2500) + 1)
            full_parts.append(joined)
            for idx, sub in enumerate(self._split_text(joined, max_len=1200), start=1):
                chunks.append((f"Rows Block {idx}", sub))

        else:  # txt
            raw = file_path.read_text(encoding="utf-8", errors="replace").strip()
            page_count = max(1, (len(raw) // 2500) + 1)
            full_parts.append(raw)
            for idx, sub in enumerate(self._split_text(raw, max_len=1200), start=1):
                chunks.append((f"Section {idx}", sub))

        full_text = "\n\n".join(full_parts).strip()
        if not chunks and full_text:
            chunks = [("Page 1", full_text[:1200])]
        return full_text, chunks, page_count

    def _split_text(self, text: str, max_len: int = 1200) -> List[str]:
        if len(text) <= max_len:
            return [text] if text.strip() else []
        out: List[str] = []
        start = 0
        while start < len(text):
            end = min(len(text), start + max_len)
            if end < len(text):
                nl = text.rfind("\n", start, end)
                if nl > start + 300:
                    end = nl
            piece = text[start:end].strip()
            if piece:
                out.append(piece)
            start = end
        return out

    def detect_doc_type_and_expiry(self, filename: str, text: str) -> Tuple[str, bool, str]:
        combined = f"{filename}\n{text[:4000]}".lower()
        best_type = "General Corporate Document"
        best_hits = 0
        for doc_type, kws in DOC_TYPE_RULES:
            hits = sum(1 for kw in kws if kw in combined)
            if hits > best_hits:
                best_hits = hits
                best_type = doc_type

        # Detect document year / potential expiry
        years = [int(y) for y in re.findall(r"\b(20[1-2][0-9])\b", combined)]
        current_year = datetime.now(timezone.utc).year
        doc_date = str(max(years)) if years else None
        is_expired = False
        if "expired" in combined or "superseded" in combined:
            is_expired = True
        elif years and max(years) <= current_year - 3:
            # Flag documents whose latest referenced year is 3+ years old as potentially stale/expired
            if any(w in combined for w in ["certificate", "policy", "409a", "valuation", "insurance", "soc 2", "permit"]):
                is_expired = True

        return best_type, is_expired, doc_date or ""

    def process_document(
        self,
        db: Session,
        document: Document,
        assessment: Assessment,
    ) -> Dict:
        file_path = Path(document.stored_filename)
        if not file_path.exists():
            document.processing_status = "Failed"
            history = list(document.processing_history or [])
            history.append({"at": datetime.now(timezone.utc).isoformat(), "status": "Failed", "note": "File missing on disk."})
            document.processing_history = history
            db.commit()
            return {"matched_questions": 0, "status": "Failed"}

        document.processing_status = "Processing"
        db.commit()

        full_text, chunks, page_count = self.parse_and_chunk(file_path, document.file_type)
        doc_type, is_expired, doc_date = self.detect_doc_type_and_expiry(document.filename, full_text)

        # Replace old chunks & evidence for this document cleanly (supports re-processing / replace)
        db.query(DocumentChunk).filter(DocumentChunk.document_id == document.id).delete()
        db.query(ExtractedEvidence).filter(ExtractedEvidence.document_id == document.id).delete()

        chunk_objs: List[DocumentChunk] = []
        for idx, (loc, body) in enumerate(chunks):
            c = DocumentChunk(
                document_id=document.id,
                chunk_index=idx,
                page_or_section=loc,
                content=body,
            )
            db.add(c)
            chunk_objs.append(c)
        db.flush()

        document.extracted_text = full_text[:100000]
        document.page_count = page_count
        document.detected_doc_type = doc_type
        document.is_expired = is_expired
        document.document_date = doc_date or None
        document.summary = self._build_summary(document.filename, doc_type, full_text, page_count)
        document.processing_status = "Processed"
        document.processed_at = datetime.now(timezone.utc)
        history = list(document.processing_history or [])
        history.append(
            {
                "at": datetime.now(timezone.utc).isoformat(),
                "status": "Processed",
                "note": f"Extracted {len(chunk_objs)} chunks ({page_count} pages/sheets). Classified as {doc_type}.",
            }
        )
        document.processing_history = history

        # Map evidence to questionnaire questions
        matched = self._match_evidence_to_questions(db, document, chunk_objs, assessment)
        db.commit()
        db.refresh(document)
        return {"matched_questions": matched, "status": "Processed", "detected_doc_type": doc_type}

    def _build_summary(self, filename: str, doc_type: str, full_text: str, page_count: int) -> str:
        if not full_text.strip():
            return f"No extractable text found in {filename} (scanned image PDF or empty file)."
        preview = " ".join(full_text.split())[:320]
        return f"{doc_type} ({page_count} page(s)/sheet(s)). Key excerpt: {preview}..."

    def _match_evidence_to_questions(
        self,
        db: Session,
        document: Document,
        chunks: List[DocumentChunk],
        assessment: Assessment,
    ) -> int:
        questionnaire = (
            db.query(Questionnaire)
            .filter(Questionnaire.assessment_id == assessment.id)
            .first()
        )
        if not questionnaire or not chunks:
            return 0

        llm = get_llm_provider()
        questions = (
            db.query(Question)
            .filter(Question.questionnaire_id == questionnaire.id, Question.applicable == True)
            .all()
        )

        matched_count = 0
        for q in questions:
            best_chunk = None
            best_score = 0.0
            best_hits: List[str] = []

            kws = list(KEYWORD_INDEX.get(q.question_code, []))
            # Add significant words from expected docs and question text
            extra_terms = [
                w.lower()
                for w in re.findall(r"[a-zA-Z0-9\-]{4,}", q.text + " " + " ".join(q.expected_documents or []))
                if w.lower() not in {"company", "applicable", "documented", "properly", "available", "have", "with", "that", "this", "from", "there", "their", "years", "past", "does", "been"}
            ]
            search_terms = list(dict.fromkeys([k.lower() for k in kws] + extra_terms[:12]))

            for c in chunks:
                c_lower = c.content.lower()
                hits = [t for t in search_terms if t in c_lower]
                kw_hits = [k for k in kws if k.lower() in c_lower]
                score = len(kw_hits) * 2.0 + len(hits) * 0.6
                if score > best_score:
                    best_score = score
                    best_chunk = c
                    best_hits = hits

            # Require strong evidence threshold so we never invent answers
            if best_chunk and best_score >= 2.6:
                snippet = self._extract_best_snippet(best_chunk.content, best_hits)
                confidence = min(0.94, round(0.52 + (best_score * 0.07), 2))
                extracted_answer = self._synthesize_answer(q, document, best_chunk.page_or_section, snippet, llm)

                ev = ExtractedEvidence(
                    document_id=document.id,
                    question_id=q.id,
                    page_or_section=best_chunk.page_or_section,
                    snippet=snippet,
                    extracted_facts=extracted_answer,
                    confidence=confidence,
                )
                db.add(ev)

                existing_ans = db.query(Answer).filter(Answer.question_id == q.id).first()
                # Do not overwrite human-verified answers silently
                if existing_ans and existing_ans.verification_status in ("Verified", "Manual"):
                    continue

                if not existing_ans:
                    existing_ans = Answer(question_id=q.id)
                    db.add(existing_ans)

                existing_ans.ai_generated_answer = extracted_answer
                if not existing_ans.answer_text or existing_ans.is_ai_generated:
                    existing_ans.answer_text = extracted_answer
                existing_ans.source_document_id = document.id
                existing_ans.source_document_name = document.filename
                existing_ans.page_or_section = best_chunk.page_or_section
                existing_ans.evidence_snippet = snippet
                existing_ans.ai_confidence = confidence
                existing_ans.verification_status = "Pending Verification"
                existing_ans.is_ai_generated = True

                q.status = "Needs Review"
                matched_count += 1

        return matched_count

    def _extract_best_snippet(self, content: str, hits: List[str]) -> str:
        lines = [l.strip() for l in content.splitlines() if l.strip()]
        if not lines:
            return content[:350]
        scored = []
        for idx, line in enumerate(lines):
            ll = line.lower()
            s = sum(1 for h in hits if h in ll)
            scored.append((s, idx, line))
        scored.sort(key=lambda x: x[0], reverse=True)
        top_idx = scored[0][1]
        window = lines[max(0, top_idx - 1) : min(len(lines), top_idx + 3)]
        snippet = " ".join(window)
        return snippet[:480]

    def _synthesize_answer(
        self,
        question: Question,
        document: Document,
        location: str,
        snippet: str,
        llm,
    ) -> str:
        if llm.mode_label == "live_llm":
            try:
                prompt = (
                    f"Question: {question.text}\n"
                    f"Source: {document.filename} ({location})\n"
                    f"Evidence snippet: {snippet}\n"
                    "Summarize strictly what the evidence supports in 2 concise sentences. "
                    "If incomplete, note what still requires confirmation."
                )
                return llm.complete(
                    "You are an evidence-strict corporate due diligence analyst. Never fabricate numbers or facts.",
                    [{"role": "user", "content": prompt}],
                ).strip()
            except Exception:
                pass

        return (
            f"Evidence located in {document.filename} ({location}): \"{snippet[:280]}\" "
            f"— Extracted automatically; please verify completeness against expected documentation ({', '.join(question.expected_documents or [])})."
        )
