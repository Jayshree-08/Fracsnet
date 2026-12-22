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
    email = f"audit_{tag}_{uuid.uuid4().hex[:8]}@example.com"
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
            "company_name": f"AuditCo {tag}",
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


def test_revenue_parsing_handles_word_multipliers():
    agent = DocumentIntelligenceAgent()

    m1 = agent.extract_financial_metrics("Annual Revenue: $4.2 million in FY2025")
    assert m1["annual_revenue"] == 4_200_000.0

    m2 = agent.extract_financial_metrics("Total revenue: $750 thousand in FY2024")
    assert m2["annual_revenue"] == 750_000.0

    m3 = agent.extract_financial_metrics("Annual Revenue: $1.5 billion in FY2025")
    assert m3["annual_revenue"] == 1_500_000_000.0

    m4 = agent.extract_financial_metrics("Turnover: £2.4 mn in FY2025")
    assert m4["annual_revenue"] == 2_400_000.0

    amounts = agent.extract_currency_amounts("Raised $4.2 million and debt $900 thousand")
    assert "$4.2 million" in amounts
    assert "$900 thousand" in amounts


def test_gross_margin_does_not_match_net_profit_margin():
    agent = DocumentIntelligenceAgent()

    both = "Net profit margin: 12.5%\nGross margin: 74.0%\n"
    m_both = agent.extract_financial_metrics(both)
    assert m_both["gross_margin_pct"] == 74.0

    net_only = "Net profit margin: 12.5%\nOperating margin: 18.0%\n"
    m_net = agent.extract_financial_metrics(net_only)
    assert "gross_margin_pct" not in m_net


def test_conflicting_debt_evidence_flags_approved_zero_debt_answer():
    client = TestClient(app)
    ctx = _register_and_onboard(client, "DebtConflict")
    h = ctx["headers"]

    q_data = client.get("/api/questionnaires/current", headers=h).json()
    fin004 = next(q for q in q_data["questions"] if q["question_code"] == "FIN-004")

    # Approve a manual answer asserting no outstanding debt
    appr = client.put(
        f"/api/questionnaires/questions/{fin004['id']}/answer",
        headers=h,
        json={"action": "approve", "answer_text": "No outstanding debt"},
    )
    assert appr.status_code == 200, appr.text
    assert appr.json()["status"] == "Answered"

    # Upload a document citing $900,000 debt
    doc_bytes = b"Debt schedule: Outstanding debt and credit facility balance of $900,000 as of FY2025."
    up = client.post(
        "/api/documents/upload",
        headers=h,
        files={"files": ("debt_schedule.txt", io.BytesIO(doc_bytes), "text/plain")},
        data={"category": "Financial", "auto_analyze": "true", "async_process": "false"},
    )
    assert up.status_code == 201, up.text

    q_after = client.get("/api/questionnaires/current", headers=h).json()
    fin004_after = next(q for q in q_after["questions"] if q["question_code"] == "FIN-004")
    assert fin004_after["status"] == "Needs Review"
    assert fin004_after["answer"]["verification_status"] == "Pending Verification"

    gaps = client.get("/api/assessment/gaps", headers=h).json()
    assert any(
        g["question_code"] == "FIN-004" and g["gap_type"] == "Conflicting Evidence"
        for g in gaps
    )


def test_seven_char_approved_answer_stays_answered():
    client = TestClient(app)
    ctx = _register_and_onboard(client, "ShortApprove")
    h = ctx["headers"]

    q_data = client.get("/api/questionnaires/current", headers=h).json()
    target = next(q for q in q_data["questions"] if q["question_code"] == "FIN-001")

    appr = client.put(
        f"/api/questionnaires/questions/{target['id']}/answer",
        headers=h,
        json={"action": "approve", "answer_text": "No debt"},  # exactly 7 characters
    )
    assert appr.status_code == 200, appr.text
    assert appr.json()["status"] == "Answered"

    # Re-run validation explicitly to confirm it is NOT downgraded to Critical Missing
    client.post("/api/assessment/validate", headers=h)
    q_after = client.get("/api/questionnaires/current", headers=h).json()
    target_after = next(q for q in q_after["questions"] if q["question_code"] == "FIN-001")
    assert target_after["status"] == "Answered"


def test_multifile_upload_rejects_entire_batch_when_one_file_invalid():
    client = TestClient(app)
    ctx = _register_and_onboard(client, "AtomicBatch")
    h = ctx["headers"]

    valid_txt = ("valid.txt", io.BytesIO(b"Valid annual revenue $1,200,000."), "text/plain")
    invalid_pdf = ("spoof.pdf", io.BytesIO(b"not a real pdf"), "application/pdf")

    res = client.post(
        "/api/documents/upload",
        headers=h,
        files=[("files", valid_txt), ("files", invalid_pdf)],
        data={"category": "Financial", "auto_analyze": "true", "async_process": "true"},
    )
    assert res.status_code == 400

    # Zero documents should have been persisted or left Queued
    docs = client.get("/api/documents", headers=h).json()
    assert docs == []


def test_non_applicable_justification_validation_consistent_across_routes():
    client = TestClient(app)
    ctx = _register_and_onboard(client, "NAConsistency")
    h = ctx["headers"]

    q_data = client.get("/api/questionnaires/current", headers=h).json()
    target = q_data["questions"][0]

    for bad_just in ("", "   ", "abc"):
        r_patch = client.patch(
            f"/api/questionnaires/questions/{target['id']}",
            headers=h,
            json={"applicable": False, "non_applicable_justification": bad_just},
        )
        assert r_patch.status_code == 400, f"PATCH allowed {bad_just!r}"

        r_put = client.put(
            f"/api/questionnaires/questions/{target['id']}/answer",
            headers=h,
            json={"action": "mark_na", "non_applicable_justification": bad_just},
        )
        assert r_put.status_code == 400, f"PUT allowed {bad_just!r}"

    # Valid >= 5-char justification succeeds on PATCH
    ok_patch = client.patch(
        f"/api/questionnaires/questions/{target['id']}",
        headers=h,
        json={"applicable": False, "non_applicable_justification": "Not applicable yet"},
    )
    assert ok_patch.status_code == 200
    assert ok_patch.json()["status"] == "Non-applicable"
