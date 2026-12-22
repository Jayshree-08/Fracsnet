import io
import uuid

import pytest
from fastapi.testclient import TestClient

from app.agents.document_agent import DocumentIntelligenceAgent
from app.main import app
from app.security import login_rate_limiter, register_rate_limiter


@pytest.fixture(autouse=True)
def _reset_auth_rate_limiters():
    login_rate_limiter.reset()
    register_rate_limiter.reset()
    yield
    login_rate_limiter.reset()
    register_rate_limiter.reset()


def _register_and_onboard(client: TestClient, tag: str) -> dict:
    email = f"review_{tag}_{uuid.uuid4().hex[:8]}@example.com"
    r = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": f"Owner {tag}", "password": "Password123!"},
    )
    assert r.status_code == 201, r.text
    headers = {"Authorization": f"Bearer {r.json()['access_token']}"}
    ob = client.post(
        "/api/companies/onboard",
        headers=headers,
        json={
            "company_name": f"ReviewCo {tag}",
            "country": "United States",
            "industry": "Software / IT",
            "company_size": "Startup",
            "year_established": 2023,
            "employee_count": 12,
            "annual_revenue_range": "$1M - $5M",
            "business_model": "B2B SaaS",
            "transaction_purpose": "Fundraising",
            "expected_timeline": "3-6 months",
        },
    )
    assert ob.status_code == 201, ob.text
    gen = client.post("/api/questionnaires/generate", headers=headers)
    assert gen.status_code == 201, gen.text
    return {"headers": headers}


def test_conflict_preserved_blocks_silent_reapprove_and_recovers_after_edit():
    client = TestClient(app)
    h = _register_and_onboard(client, "ConflictRecover")["headers"]
    q_data = client.get("/api/questionnaires/current", headers=h).json()
    fin004 = next(q for q in q_data["questions"] if q["question_code"] == "FIN-004")

    # Save a manual answer claiming no debt
    saved = client.put(
        f"/api/questionnaires/questions/{fin004['id']}/answer",
        headers=h,
        json={"action": "save", "answer_text": "We have no debts at this time."},
    )
    assert saved.status_code == 200
    assert saved.json()["status"] == "Answered"

    # Upload doc citing USD 900,000 debt
    doc_bytes = b"Debt schedule: Outstanding debt and credit facility balance is USD 900,000 drawn."
    up = client.post(
        "/api/documents/upload",
        headers=h,
        files={"files": ("debt_usd.txt", io.BytesIO(doc_bytes), "text/plain")},
        data={"category": "Financial", "auto_analyze": "true", "async_process": "false"},
    )
    assert up.status_code == 201, up.text

    # Re-run validation and verify Conflicting Evidence is preserved (NOT replaced by Low Confidence)
    client.post("/api/assessment/validate", headers=h)
    gaps = client.get("/api/assessment/gaps", headers=h).json()
    fin004_gaps = [g for g in gaps if g["question_code"] == "FIN-004"]
    assert any(g["gap_type"] == "Conflicting Evidence" for g in fin004_gaps)
    assert not any(g["gap_type"] == "Low Confidence" for g in fin004_gaps)

    # Re-approving unchanged conflicting answer MUST fail with 409 Conflict
    bad_approve = client.put(
        f"/api/questionnaires/questions/{fin004['id']}/answer",
        headers=h,
        json={"action": "approve"},
    )
    assert bad_approve.status_code == 409

    # Reconcile / edit text and re-approve -> persists across subsequent recalculation
    reconciled = client.put(
        f"/api/questionnaires/questions/{fin004['id']}/answer",
        headers=h,
        json={
            "action": "approve",
            "answer_text": "Reconciled: Company has a USD 900,000 credit facility per debt schedule.",
        },
    )
    assert reconciled.status_code == 200, reconciled.text
    assert reconciled.json()["status"] == "Answered"

    client.post("/api/assessment/validate", headers=h)
    q_after = client.get("/api/questionnaires/current", headers=h).json()
    fin004_after = next(q for q in q_after["questions"] if q["question_code"] == "FIN-004")
    assert fin004_after["status"] == "Answered"
    assert fin004_after["answer"]["verification_status"] == "Verified"


def test_false_positive_cash_and_revenue_do_not_conflict_with_zero_debt():
    client = TestClient(app)
    h = _register_and_onboard(client, "NoFalsePos")["headers"]
    q_data = client.get("/api/questionnaires/current", headers=h).json()
    fin004 = next(q for q in q_data["questions"] if q["question_code"] == "FIN-004")

    saved = client.put(
        f"/api/questionnaires/questions/{fin004['id']}/answer",
        headers=h,
        json={"action": "save", "answer_text": "No debt at all; company is debt-free."},
    )
    assert saved.status_code == 200

    # Document explicitly states no debt / $0 drawn alongside large cash & revenue figures
    doc_bytes = (
        b"Balance sheet debt schedule: The company has no debt and $0 drawn on its credit facility. "
        b"Cash balance is $2,000,000 and annual revenue is $4,200,000 with total assets $5,000,000."
    )
    up = client.post(
        "/api/documents/upload",
        headers=h,
        files={"files": ("cash_and_zero_debt.txt", io.BytesIO(doc_bytes), "text/plain")},
        data={"category": "Financial", "auto_analyze": "true", "async_process": "false"},
    )
    assert up.status_code == 201, up.text

    q_after = client.get("/api/questionnaires/current", headers=h).json()
    fin004_after = next(q for q in q_after["questions"] if q["question_code"] == "FIN-004")
    assert fin004_after["status"] == "Answered"

    gaps = client.get("/api/assessment/gaps", headers=h).json()
    assert not any(
        g["question_code"] == "FIN-004" and g["gap_type"] == "Conflicting Evidence"
        for g in gaps
    )


def test_zero_debt_phrases_and_manual_preservation_on_reanalyze_and_delete():
    from app.models import Answer, ExtractedEvidence
    from app.agents.validation_agent import ValidationAndGapAgent

    validator = ValidationAndGapAgent()
    ev = ExtractedEvidence(
        document_id=1,
        question_id=1,
        page_or_section="Page 1",
        snippet="Outstanding debt facility: USD 900,000 drawn.",
    )
    for phrase in (
        "We have no debts.",
        "We do not have any debt.",
        "Debt-free.",
        "No material debt.",
    ):
        ans = Answer(question_id=1, answer_text=phrase, verification_status="Manual")
        assert validator._detect_answer_evidence_conflict(ans, [ev]) != "", f"Missed phrase: {phrase}"

    # End-to-end preservation during re-analyze and deletion
    client = TestClient(app)
    h = _register_and_onboard(client, "PreserveManual")["headers"]
    q_data = client.get("/api/questionnaires/current", headers=h).json()
    fin004 = next(q for q in q_data["questions"] if q["question_code"] == "FIN-004")
    manual_text = "We do not have any debt outstanding."

    client.put(
        f"/api/questionnaires/questions/{fin004['id']}/answer",
        headers=h,
        json={"action": "save", "answer_text": manual_text},
    )
    up = client.post(
        "/api/documents/upload",
        headers=h,
        files={"files": ("conflict.txt", io.BytesIO(b"Credit facility: outstanding debt USD 900,000."), "text/plain")},
        data={"category": "Financial", "auto_analyze": "true", "async_process": "false"},
    )
    doc_id = up.json()[0]["id"]

    # Re-analyze preserves exact manual answer text
    client.post(f"/api/documents/{doc_id}/analyze", headers=h)
    q_re = next(
        q for q in client.get("/api/questionnaires/current", headers=h).json()["questions"]
        if q["question_code"] == "FIN-004"
    )
    assert q_re["answer"]["answer_text"] == manual_text
    assert q_re["status"] == "Needs Review"

    # Deleting conflicting doc preserves manual answer text and restores Answered status
    del_res = client.delete(f"/api/documents/{doc_id}", headers=h)
    assert del_res.status_code == 204
    q_del = next(
        q for q in client.get("/api/questionnaires/current", headers=h).json()["questions"]
        if q["question_code"] == "FIN-004"
    )
    assert q_del["answer"]["answer_text"] == manual_text
    assert q_del["status"] == "Answered"


def test_corrupt_pdf_marked_failed_without_crashing_valid_doc():
    client = TestClient(app)
    h = _register_and_onboard(client, "CorruptPDF")["headers"]

    # Passes %PDF- magic-byte check, but body is damaged/unreadable
    corrupt_pdf = ("corrupt.pdf", io.BytesIO(b"%PDF-1.4\n%%corrupted garbage bytes%%%"), "application/pdf")
    valid_txt = ("good.txt", io.BytesIO(b"Financial statements: Annual revenue $3,000,000."), "text/plain")

    up = client.post(
        "/api/documents/upload",
        headers=h,
        files=[("files", corrupt_pdf), ("files", valid_txt)],
        data={"category": "Financial", "auto_analyze": "true", "async_process": "false"},
    )
    assert up.status_code == 201, up.text
    by_name = {d["filename"]: d for d in up.json()}
    assert by_name["corrupt.pdf"]["processing_status"] == "Failed"
    assert by_name["corrupt.pdf"]["summary"]
    assert by_name["good.txt"]["processing_status"] == "Processed"

    # analyze-all also succeeds without crashing
    batch = client.post("/api/documents/analyze-all", headers=h)
    assert batch.status_code == 200, batch.text
    assert batch.json()["documents_processed"] == 2


def test_deferred_revenue_before_annual_revenue_suffixes_and_hyphen():
    agent = DocumentIntelligenceAgent()

    text = "Deferred revenue: $520,000\nAnnual revenue: $4.2 millions\n"
    m = agent.extract_financial_metrics(text)
    assert m["deferred_revenue"] == 520_000.0
    assert m["annual_revenue"] == 4_200_000.0

    m_mm = agent.extract_financial_metrics("Total Revenue: $6.5 MM in FY2025")
    assert m_mm["annual_revenue"] == 6_500_000.0

    # Label-value hyphen separator must NOT be parsed as negative
    m_hyph = agent.extract_financial_metrics("Revenue - $4.2M")
    assert m_hyph["annual_revenue"] == 4_200_000.0

    # Attached minus sign MUST still be parsed as negative
    m_neg = agent.extract_financial_metrics("EBITDA: -$450,000 in FY2025")
    assert m_neg["ebitda"] == -450_000.0
