import io
import uuid

import pytest
from fastapi.testclient import TestClient

from app.agents.chat_agent import FracsAIAgent
from app.agents.validation_agent import ValidationAndGapAgent
from app.database import SessionLocal
from app.main import app
from app.models import Answer, ExtractedEvidence, Question, Questionnaire
from app.security import login_rate_limiter, register_rate_limiter


@pytest.fixture(autouse=True)
def _reset_auth_rate_limiters():
    login_rate_limiter.reset()
    register_rate_limiter.reset()
    yield
    login_rate_limiter.reset()
    register_rate_limiter.reset()


def _register_and_onboard(client: TestClient, tag: str) -> dict:
    email = f"fix4e_{tag}_{uuid.uuid4().hex[:8]}@example.com"
    r = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": f"Owner {tag}", "password": "Password123!"},
    )
    assert r.status_code == 201, r.text
    token = r.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}
    ob = client.post(
        "/api/companies/onboard",
        headers=headers,
        json={
            "company_name": f"FixCo {tag}",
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
    return {"headers": headers, "company_id": ob.json()["company"]["id"]}


def test_edited_ai_draft_preserved_after_analyze_all_and_delete():
    client = TestClient(app)
    h = _register_and_onboard(client, "EditedAI")["headers"]

    # 1. Upload initial debt-related doc so AI drafts an answer on FIN-004
    d1 = client.post(
        "/api/documents/upload",
        headers=h,
        files={
            "files": (
                "initial_debt.txt",
                io.BytesIO(b"Credit facility overview: no outstanding debt drawn at year end ($0)."),
                "text/plain",
            )
        },
        data={"category": "Financial", "auto_analyze": "true", "async_process": "false"},
    )
    assert d1.status_code == 201, d1.text
    d1_id = d1.json()[0]["id"]

    q_data = client.get("/api/questionnaires/current", headers=h).json()
    fin004 = next(q for q in q_data["questions"] if q["question_code"] == "FIN-004")
    assert fin004["answer"] is not None
    assert fin004["answer"]["is_ai_generated"] is True

    # 2. User edits AI draft to "No outstanding debt" and approves it
    edited_text = "No outstanding debt"
    appr = client.put(
        f"/api/questionnaires/questions/{fin004['id']}/answer",
        headers=h,
        json={"action": "approve", "answer_text": edited_text},
    )
    assert appr.status_code == 200, appr.text
    assert appr.json()["status"] == "Answered"
    assert appr.json()["answer"]["is_ai_generated"] is False

    # 3. Upload a conflicting document and run Analyze All
    d2 = client.post(
        "/api/documents/upload",
        headers=h,
        files={
            "files": (
                "new_debt.txt",
                io.BytesIO(b"Debt schedule: Outstanding debt balance is $0.9M drawn on credit facility."),
                "text/plain",
            )
        },
        data={"category": "Financial", "auto_analyze": "true", "async_process": "false"},
    )
    assert d2.status_code == 201, d2.text
    d2_id = d2.json()[0]["id"]

    re_all = client.post("/api/documents/analyze-all", headers=h)
    assert re_all.status_code == 200, re_all.text

    # Exact user-edited text MUST be preserved, while flagged Needs Review due to conflict
    q_after = next(
        q for q in client.get("/api/questionnaires/current", headers=h).json()["questions"]
        if q["question_code"] == "FIN-004"
    )
    assert q_after["answer"]["answer_text"] == edited_text
    assert q_after["status"] == "Needs Review"

    # 4. Deleting both documents MUST preserve the user-edited text
    assert client.delete(f"/api/documents/{d1_id}", headers=h).status_code == 204
    assert client.delete(f"/api/documents/{d2_id}", headers=h).status_code == 204
    q_final = next(
        q for q in client.get("/api/questionnaires/current", headers=h).json()["questions"]
        if q["question_code"] == "FIN-004"
    )
    assert q_final["answer"]["answer_text"] == edited_text
    assert q_final["status"] == "Answered"


@pytest.mark.parametrize(
    "snippet",
    [
        "Debt schedule: outstanding debt is $0.5M drawn on credit facility.",
        "Total borrowings and loan balance: $0.9M as of FY2025.",
        "Credit facility: outstanding debt GBP 0.75 million.",
    ],
)
def test_decimal_amounts_detected_in_debt_conflict(snippet: str):
    validator = ValidationAndGapAgent()
    ans = Answer(question_id=1, answer_text="No outstanding debt", verification_status="Manual")
    ev = ExtractedEvidence(document_id=1, question_id=1, page_or_section="Page 1", snippet=snippet)
    conflict = validator._detect_answer_evidence_conflict(ans, [ev])
    assert conflict != "", f"Expected conflict for snippet: {snippet}"


def test_clari_ai_and_bulk_approval_never_falsely_approve_conflicted_answers():
    client = TestClient(app)
    ctx = _register_and_onboard(client, "NoFalseApprove")
    h = ctx["headers"]
    company_id = ctx["company_id"]

    # Upload a doc that triggers AI draft on FIN-001 (non-conflicted) and FIN-004 (debt)
    up = client.post(
        "/api/documents/upload",
        headers=h,
        files={
            "files": (
                "fin_and_debt.txt",
                io.BytesIO(
                    b"Audited financial statements: Income Statement, Balance Sheet, Cash Flow for FY2023-FY2025. "
                    b"Outstanding debt and credit facility balance: $0.9M drawn."
                ),
                "text/plain",
            )
        },
        data={"category": "Financial", "auto_analyze": "true", "async_process": "false"},
    )
    assert up.status_code == 201, up.text

    # Force FIN-004's pending answer text to assert "No outstanding debt" (conflicting with $0.9M)
    db = SessionLocal()
    try:
        q4 = (
            db.query(Question)
            .join(Questionnaire)
            .filter(Question.question_code == "FIN-004")
            .order_by(Question.id.desc())
            .first()
        )
        ans4 = db.query(Answer).filter(Answer.question_id == q4.id).first()
        if not ans4:
            ans4 = Answer(question_id=q4.id, verification_status="Pending Verification")
            db.add(ans4)
        ans4.answer_text = "No outstanding debt"
        ans4.is_ai_generated = False
        ans4.verification_status = "Pending Verification"
        q4.status = "Needs Review"
        db.commit()

        # 1. Clari AI confirmation MUST refuse and NOT claim "Approved and verified"
        agent = FracsAIAgent()
        reply = agent.execute_confirmed_action(
            db, company_id, {"type": "approve_answer", "question_code": "FIN-004"}
        )
        assert "approved and verified" not in reply.lower()
        assert "conflict" in reply.lower() or "cannot approve" in reply.lower()
    finally:
        db.close()

    # 2. Bulk approval MUST skip FIN-004 and report accurate approved vs skipped counts
    bulk = client.post("/api/questionnaires/approve-all-ai", headers=h)
    assert bulk.status_code == 200, bulk.text
    body = bulk.json()
    assert body["skipped_count"] >= 1
    assert any(item["question_code"] == "FIN-004" for item in body["skipped"])

    q_after = client.get("/api/questionnaires/current", headers=h).json()["questions"]
    fin004_after = next(q for q in q_after if q["question_code"] == "FIN-004")
    assert fin004_after["status"] == "Needs Review"
    actual_answered = sum(1 for q in q_after if q["status"] == "Answered")
    assert body["approved_count"] == actual_answered
