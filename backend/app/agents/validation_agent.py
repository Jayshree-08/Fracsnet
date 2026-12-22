import re
from typing import Dict, List
from sqlalchemy.orm import Session

from ..models import (
    Answer,
    Assessment,
    Document,
    ExtractedEvidence,
    GapFinding,
    Question,
    Questionnaire,
    Recommendation,
)


class ValidationAndGapAgent:
    """
    Agent 3: Validates answer statuses, checks mandatory completeness, flags expired
    documents, low-confidence AI answers, missing documents, and conflicting numerical evidence.
    """

    def run_validation(self, db: Session, assessment: Assessment) -> List[GapFinding]:
        questionnaire = (
            db.query(Questionnaire)
            .filter(Questionnaire.assessment_id == assessment.id)
            .first()
        )
        if not questionnaire:
            return []

        questions = (
            db.query(Question)
            .filter(Question.questionnaire_id == questionnaire.id)
            .all()
        )
        docs = (
            db.query(Document)
            .filter(Document.company_id == assessment.company_id)
            .all()
        )

        # Preserve a user's addressed state when the same finding is regenerated.
        prior_resolutions = {
            (g.question_code, g.gap_type, g.title, g.required_document): bool(g.is_resolved)
            for g in db.query(GapFinding).filter(GapFinding.assessment_id == assessment.id).all()
            if g.is_resolved
        }
        # Unlink Recommendation.gap_id before deleting GapFinding rows so PostgreSQL
        # foreign-key constraints do not fail while RecommendationActionAgent preserves
        # each recommendation's prior status in the next step.
        db.query(Recommendation).filter(Recommendation.assessment_id == assessment.id).update(
            {Recommendation.gap_id: None}, synchronize_session=False
        )
        # Recompute findings from current evidence while retaining matching resolutions.
        db.query(GapFinding).filter(GapFinding.assessment_id == assessment.id).delete(
            synchronize_session=False
        )
        db.flush()

        findings: List[GapFinding] = []

        # 1. Expired & Substantiation Depth document checks
        for d in docs:
            if d.is_expired:
                findings.append(
                    GapFinding(
                        assessment_id=assessment.id,
                        category="Document Hygiene",
                        gap_type="Expired Document",
                        severity="High",
                        requirement_type="Mandatory",
                        title=f"Potentially outdated or expired document: {d.filename}",
                        what_is_missing=f"{d.filename} appears to reference older dates ({d.document_date or 'unspecified'}) or expired status.",
                        why_it_matters="Buyers and investors require current-period filings, active policies, and up-to-date valuations.",
                        required_document=f"Updated version of {d.filename}",
                        recommended_resolution="Replace the outdated file in Document Center with the current fiscal year or active policy document.",
                    )
                )
            if d.processing_status == "Processed" and d.substantiation_level in ("Summary-Only", "Insufficient"):
                findings.append(
                    GapFinding(
                        assessment_id=assessment.id,
                        category="Document Hygiene",
                        gap_type="Incomplete Answer",
                        severity="Medium",
                        requirement_type="Recommended",
                        title=f"Primary substantiation needed for {d.filename} ({d.substantiation_level})",
                        what_is_missing=d.depth_notes or "Document is a high-level summary without full primary tables or schedules.",
                        why_it_matters="Investors and acquirers require primary signed agreements, multi-year financial tables, and official tax/regulatory filings rather than narrative summaries alone.",
                        required_document=f"Primary source backup for {d.detected_doc_type or d.filename}",
                        recommended_resolution="Upload full primary schedules (XLSX/PDF statements, signed contracts, or official tax transcripts) alongside summaries.",
                    )
                )

        # 2. Question-level validation (batch-loaded to avoid N+1 remote DB round-trips)
        question_ids = [q.id for q in questions]
        answers_by_qid: Dict[int, Answer] = (
            {
                a.question_id: a
                for a in db.query(Answer).filter(Answer.question_id.in_(question_ids)).all()
            }
            if question_ids
            else {}
        )
        evs_by_qid: Dict[int, List[ExtractedEvidence]] = {}
        if question_ids:
            for ev in (
                db.query(ExtractedEvidence)
                .filter(ExtractedEvidence.question_id.in_(question_ids))
                .all()
            ):
                evs_by_qid.setdefault(ev.question_id, []).append(ev)

        for q in questions:
            if not q.applicable:
                q.status = "Non-applicable"
                continue

            ans = answers_by_qid.get(q.id)
            evs = evs_by_qid.get(q.id, [])

            # Check conflicting evidence across multiple documents for the same question
            if len(evs) >= 2:
                conflict_note = self._detect_numeric_conflict(evs)
                if conflict_note:
                    findings.append(
                        GapFinding(
                            assessment_id=assessment.id,
                            question_id=q.id,
                            question_code=q.question_code,
                            category=q.category,
                            gap_type="Conflicting Evidence",
                            severity="High",
                            requirement_type=q.requirement_type,
                            title=f"Potential discrepancy across documents for {q.question_code}",
                            what_is_missing=conflict_note,
                            why_it_matters="Conflicting figures or statements between uploaded documents trigger immediate diligence red flags.",
                            required_document=", ".join(q.expected_documents or ["Reconciled schedule"]),
                            recommended_resolution="Review the cited documents in Questionnaire and upload a reconciled authoritative statement.",
                        )
                    )

            # Check conflict between a manual/verified/pending-review zero-balance assertion
            # (e.g. "no outstanding debt", "debt-free") and uploaded documentary evidence
            # reporting a positive monetary balance in debt/liability/litigation context.
            # Running this for Pending Verification too keeps Conflicting Evidence intact
            # across recalculations instead of replacing it with Low Confidence.
            answer_doc_conflict = (
                self._detect_answer_evidence_conflict(ans, evs)
                if ans and evs and ans.verification_status in ("Verified", "Manual", "Pending Verification") and ans.answer_text
                else ""
            )
            if answer_doc_conflict:
                q.status = "Needs Review"
                ans.verification_status = "Pending Verification"
                findings.append(
                    GapFinding(
                        assessment_id=assessment.id,
                        question_id=q.id,
                        question_code=q.question_code,
                        category=q.category,
                        gap_type="Conflicting Evidence",
                        severity="High",
                        requirement_type=q.requirement_type,
                        title=f"Approved answer conflicts with uploaded document for {q.question_code}",
                        what_is_missing=answer_doc_conflict,
                        why_it_matters="Material contradictions between management representations and documentary evidence require explicit reconciliation and re-approval before counting toward readiness.",
                        required_document=", ".join(q.expected_documents or ["Reconciled schedule"]),
                        recommended_resolution=f"Inspect the conflicting evidence for {q.question_code} in Questionnaire, edit/reconcile your answer, and re-approve.",
                    )
                )
            elif ans and ans.verification_status in ("Verified", "Manual") and ans.answer_text and len(ans.answer_text.strip()) >= 5:
                q.status = "Answered"
                # Check if verified manual answer still lacks supporting document when mandatory
                if q.requirement_type == "Mandatory" and not evs and not ans.source_document_id:
                    findings.append(
                        GapFinding(
                            assessment_id=assessment.id,
                            question_id=q.id,
                            question_code=q.question_code,
                            category=q.category,
                            gap_type="Missing Document",
                            severity="Medium" if q.importance != "Critical" else "High",
                            requirement_type=q.requirement_type,
                            title=f"Supporting document missing for {q.question_code}",
                            what_is_missing=f"Answer is entered manually, but no supporting document is attached for: {q.text}",
                            why_it_matters="Counterparties verify written assertions against primary source documents in the data room.",
                            required_document=", ".join(q.expected_documents or ["Supporting document"]),
                            recommended_resolution=f"Upload {', '.join(q.expected_documents or ['supporting documentation'])} in Document Center.",
                        )
                    )
            elif ans and ans.verification_status == "Pending Verification":
                q.status = "Needs Review"
                if ans.ai_confidence < 0.72 or q.importance in ("Critical", "High"):
                    gap_type = "Low Confidence" if ans.ai_confidence < 0.72 else "Incomplete Answer"
                    findings.append(
                        GapFinding(
                            assessment_id=assessment.id,
                            question_id=q.id,
                            question_code=q.question_code,
                            category=q.category,
                            gap_type=gap_type,
                            severity="High" if q.importance == "Critical" else "Medium",
                            requirement_type=q.requirement_type,
                            title=f"Verify AI-extracted answer for {q.question_code} (match indicator: {int(ans.ai_confidence * 100)}%)",
                            what_is_missing=f"AI located evidence in {ans.source_document_name or 'uploaded file'}, awaiting human verification.",
                            why_it_matters="Unverified AI extractions do not count as confirmed diligence representations. The match indicator is a heuristic, not a probability.",
                            required_document=", ".join(q.expected_documents or []),
                            recommended_resolution=f"Inspect the cited snippet in Questionnaire for {q.question_code}, edit if needed, and click Approve.",
                        )
                    )
            else:
                # Unanswered or Rejected
                if q.requirement_type == "Mandatory":
                    q.status = "Critical Missing"
                    findings.append(
                        GapFinding(
                            assessment_id=assessment.id,
                            question_id=q.id,
                            question_code=q.question_code,
                            category=q.category,
                            gap_type="Critical Missing",
                            severity="Critical" if q.importance == "Critical" else "High",
                            requirement_type="Mandatory",
                            title=f"Mandatory requirement missing: {q.question_code}",
                            what_is_missing=q.text,
                            why_it_matters=q.description,
                            required_document=", ".join(q.expected_documents or ["Supporting documentation"]),
                            recommended_resolution=f"Upload {', '.join(q.expected_documents or ['required evidence'])} or provide a verified response in Questionnaire.",
                        )
                    )
                else:
                    q.status = "Pending"
                    findings.append(
                        GapFinding(
                            assessment_id=assessment.id,
                            question_id=q.id,
                            question_code=q.question_code,
                            category=q.category,
                            gap_type="Missing Document",
                            severity="Medium" if q.importance == "High" else "Low",
                            requirement_type="Recommended",
                            title=f"Recommended item pending: {q.question_code}",
                            what_is_missing=q.text,
                            why_it_matters=q.description,
                            required_document=", ".join(q.expected_documents or ["Supporting documentation"]),
                            recommended_resolution=f"Provide documentation ({', '.join(q.expected_documents or [])}) or mark Non-applicable with justification if irrelevant.",
                        )
                    )

        for f in findings:
            f.is_resolved = (f.question_code, f.gap_type, f.title, f.required_document) in prior_resolutions
            db.add(f)
        db.commit()
        return findings

    def _detect_answer_evidence_conflict(
        self, ans: Answer, evidences: List[ExtractedEvidence]
    ) -> str:
        """
        Flag when an answer claims zero/no debt, liabilities, or litigation,
        but uploaded evidence reports a positive monetary amount (> 0) specifically
        in a debt/liability/litigation clause (ignoring unrelated cash/revenue/asset figures).
        """
        ans_l = (ans.answer_text or "").lower()
        claims_zero = bool(
            re.search(
                r"\b(?:no|zero|none|without\s+any|free\s+of|do\s+not\s+have\s+any|don'?t\s+have\s+any)\s+"
                r"(?:outstanding\s+|active\s+|pending\s+|current\s+|material\s+)?"
                r"(?:debts?|loans?|borrowings?|credit\s+facilit(?:y|ies)|liabilit(?:y|ies)|litigation|claims?|lawsuits?)\b"
                r"|\bdebt[\s-]+free\b",
                ans_l,
            )
        )
        if not claims_zero:
            return ""

        debt_context_re = re.compile(
            r"\b(?:debt|outstanding\s+debt|loans?|borrowings?|credit\s+facilit(?:y|ies)|"
            r"drawn|liabilit(?:y|ies)|litigation|lawsuit|settlement|claim)\b",
            re.IGNORECASE,
        )
        unrelated_context_re = re.compile(
            r"\b(?:cash|revenue|arr|mrr|sales|turnover|assets?|ebitda|profit|runway|valuation)\b",
            re.IGNORECASE,
        )
        amount_pattern = re.compile(
            r"(?:[$£€]|\b(?:USD|GBP|EUR)\s+)\s*(\d{1,3}(?:,\d{3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*"
            r"(?:thousands?|millions?|billions?|mm|mn|bn|[kKmMbB])?(?!\w)",
            re.IGNORECASE,
        )

        for ev in evidences:
            snippet = ev.snippet or ""
            # Inspect clause-by-clause without splitting decimal amounts (e.g. $0.5M, $0.9M, GBP 0.75 million).
            clauses = re.split(r"(?:[;\n]+|(?<!\d)\.|\.(?!\d))+", snippet)
            for clause in clauses:
                clause = clause.strip()
                if not clause or not debt_context_re.search(clause):
                    continue
                for m in amount_pattern.finditer(clause):
                    try:
                        val = float(m.group(1).replace(",", ""))
                    except ValueError:
                        continue
                    if val <= 0:
                        continue
                    # Check immediate local window around the amount to reject cash/revenue figures
                    # sharing the same sentence (e.g. "no debt and $2,000,000 cash").
                    after = clause[m.end() : m.end() + 20].lower()
                    before = clause[max(0, m.start() - 25) : m.start()].lower()
                    if unrelated_context_re.search(after) and not debt_context_re.search(after):
                        continue
                    if unrelated_context_re.search(before) and not debt_context_re.search(before):
                        continue
                    return (
                        f"Answer states '{ans.answer_text.strip()[:120]}', "
                        f"but uploaded evidence ({ev.page_or_section}) cites {m.group(0).strip()} in a debt/liability context. "
                        "Human review, reconciliation, and re-approval are required."
                    )
        return ""

    def _detect_numeric_conflict(self, evidences: List[ExtractedEvidence]) -> str:
        # Compare distinct currency/large numbers across different documents for same question
        doc_numbers: Dict[int, set] = {}
        for ev in evidences:
            nums = set(re.findall(r"[-−]?\s*(?:[$£€])\s*\d{1,3}(?:,\d{3})*(?:\.\d+)?[kKmMbB]?|[-−]?\s*(?:[$£€])\s*\d+(?:\.\d+)?[kKmMbB]?", ev.snippet))
            if nums:
                doc_numbers.setdefault(ev.document_id, set()).update(nums)
        if len(doc_numbers) >= 2:
            sets = list(doc_numbers.values())
            if sets[0] and sets[1] and sets[0].isdisjoint(sets[1]):
                return (
                    f"Different monetary figures detected across uploaded documents "
                    f"({', '.join(sorted(sets[0])[:2])} vs {', '.join(sorted(sets[1])[:2])})."
                )
        return ""
