import io
import os
from pathlib import Path
import tempfile
import pytest
from fastapi.testclient import TestClient

# Configure isolated test DB and upload directory before importing app
TEMP_DIR = tempfile.mkdtemp(prefix="fracsnet_test_")
os.environ["DATABASE_URL"] = f"sqlite:///{Path(TEMP_DIR) / 'test.db'}"
os.environ["UPLOAD_DIR"] = str(Path(TEMP_DIR) / "uploads")
os.environ["LLM_PROVIDER"] = "demo"
os.environ["LLM_API_KEY"] = ""

from app.main import app  # noqa: E402


@pytest.fixture(scope="module")
def client():
    with TestClient(app) as c:
        yield c


def _register_and_onboard(client: TestClient, email: str, company_payload: dict) -> str:
    reg = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": "Test Founder", "password": "Password123!"},
    )
    assert reg.status_code == 201, reg.text
    token = reg.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    onboard = client.post("/api/companies/onboard", json=company_payload, headers=headers)
    assert onboard.status_code == 201, onboard.text
    return token


def test_health_check(client: TestClient):
    res = client.get("/api/health")
    assert res.status_code == 200
    data = res.json()
    assert data["status"] == "ok"
    assert data["ai_mode"] == "demo"


def test_dynamic_questionnaires_differ_by_country_and_industry(client: TestClient):
    us_sw_token = _register_and_onboard(
        client,
        "founder@cloudpulse.example.com",
        {
            "company_name": "CloudPulse Inc.",
            "country": "United States",
            "industry": "Software / IT",
            "company_size": "Startup",
            "year_established": 2023,
            "employee_count": 18,
            "annual_revenue_range": "$1M - $5M",
            "business_model": "B2B SaaS Subscription",
            "website": "https://cloudpulse.example",
            "transaction_purpose": "Fundraising",
            "expected_timeline": "3-6 months",
            "additional_context": "Preparing for Series A",
        },
    )
    uk_mfg_token = _register_and_onboard(
        client,
        "director@albion.example.co.uk",
        {
            "company_name": "Albion Precision Engineering Ltd",
            "country": "United Kingdom",
            "industry": "Manufacturing",
            "company_size": "Large",
            "year_established": 1998,
            "employee_count": 320,
            "annual_revenue_range": "$50M+",
            "business_model": "Precision Industrial Components Manufacturing",
            "transaction_purpose": "Acquisition",
            "expected_timeline": "6-12 months",
        },
    )

    q_us = client.post("/api/questionnaires/generate", headers={"Authorization": f"Bearer {us_sw_token}"})
    assert q_us.status_code == 201, q_us.text
    us_codes = {q["question_code"]: q for q in q_us.json()["questions"]}
    assert "TECH-002" in us_codes  # OSS license audit
    assert "IND-SW-001" in us_codes
    assert "IND-MFG-001" not in us_codes
    assert "US GAAP" in (us_codes["FIN-001"]["country_context"] or "")

    q_uk = client.post("/api/questionnaires/generate", headers={"Authorization": f"Bearer {uk_mfg_token}"})
    assert q_uk.status_code == 201, q_uk.text
    uk_codes = {q["question_code"]: q for q in q_uk.json()["questions"]}
    assert "OPS-002" in uk_codes  # Machinery & fixed assets
    assert "IND-MFG-001" in uk_codes  # Environmental & HSE
    assert "FIN-006" in uk_codes  # Inventory valuation
    assert "TECH-002" not in uk_codes
    assert "FRS 102" in (uk_codes["FIN-001"]["country_context"] or "")


def test_full_end_to_end_workflow_and_isolation(client: TestClient):
    # Log in as US SaaS company
    login = client.post(
        "/api/auth/login",
        json={"email": "founder@cloudpulse.example.com", "password": "Password123!"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Baseline score check before uploading docs
    score_before = client.get("/api/assessment/score", headers=headers)
    assert score_before.status_code == 200
    assert score_before.json()["latest"]["overall_score"] == 0.0

    # Upload a financial & IP summary text document
    sample_doc = (
        "CloudPulse Inc. FY2024 Financial Statements & Corporate Governance Summary\n"
        "Income Statement & Balance Sheet (US GAAP): Annual recurring revenue (ARR) reached $3.4M in 2024.\n"
        "Revenue recognition follows ASC 606 over subscription terms with deferred revenue of $420,000.\n"
        "Outstanding debt: $250,000 venture credit facility with Silicon Valley Bank; no UCC liens.\n"
        "Cap table is reconciled on Carta with 10,000,000 authorized shares, SAFE notes, and 15% option pool.\n"
        "All founders and contractors executed PIIA intellectual property assignment agreements upon hire.\n"
    ).encode("utf-8")

    up = client.post(
        "/api/documents/upload",
        headers=headers,
        files={"files": ("FY2024_Financial_and_IP_Package.txt", io.BytesIO(sample_doc), "text/plain")},
        data={"category": "Financial", "auto_analyze": "true"},
    )
    assert up.status_code == 201, up.text
    doc_id = up.json()[0]["id"]
    assert up.json()[0]["processing_status"] == "Processed"

    # Verify questionnaire now has auto-populated answers awaiting review
    curr = client.get("/api/questionnaires/current", headers=headers)
    assert curr.status_code == 200
    questions = curr.json()["questions"]
    needs_review = [q for q in questions if q["status"] == "Needs Review"]
    assert len(needs_review) >= 2

    # Unverified AI answers are tracked as Needs Review but earn no readiness points.
    score_mid = client.get("/api/assessment/score", headers=headers).json()["latest"]["overall_score"]
    assert score_mid == 0.0

    # Approve first AI-extracted answer and confirm score increases
    first_nr = needs_review[0]
    approve = client.put(
        f"/api/questionnaires/questions/{first_nr['id']}/answer",
        headers=headers,
        json={"action": "approve"},
    )
    assert approve.status_code == 200
    assert approve.json()["status"] == "Answered"

    score_after = client.get("/api/assessment/score", headers=headers).json()["latest"]["overall_score"]
    assert score_after > score_mid

    # Company isolation check: UK company must NOT see US company's document
    uk_login = client.post(
        "/api/auth/login",
        json={"email": "director@albion.example.co.uk", "password": "Password123!"},
    )
    uk_headers = {"Authorization": f"Bearer {uk_login.json()['access_token']}"}
    uk_doc_get = client.get(f"/api/documents/{doc_id}", headers=uk_headers)
    assert uk_doc_get.status_code == 404

    # Gaps & Recommendations
    gaps = client.get("/api/assessment/gaps", headers=headers)
    assert gaps.status_code == 200
    assert len(gaps.json()) > 0

    recs = client.get("/api/assessment/recommendations", headers=headers)
    assert recs.status_code == 200
    recs_list = recs.json()
    assert len(recs_list) > 0
    rec_upd = client.patch(
        f"/api/assessment/recommendations/{recs_list[0]['id']}",
        headers=headers,
        json={"status": "In Progress"},
    )
    assert rec_upd.status_code == 200
    assert rec_upd.json()["status"] == "In Progress"

    # Experts & Consultation Request
    experts = client.get("/api/experts?country=United+States", headers=headers)
    assert experts.status_code == 200
    exp_list = experts.json()
    assert len(exp_list) >= 1
    assert all(e["is_sample_profile"] is True and e["is_verified_partner"] is False for e in exp_list)

    consult = client.post(
        "/api/experts/consultations",
        headers=headers,
        json={
            "expert_id": exp_list[0]["id"],
            "contact_email": "founder@cloudpulse.example.com",
            "topic": "Series A Financial & ASC 606 Review",
            "gaps_summary": "Need CPA review of deferred revenue schedule and audit readiness.",
            "preferred_timeline": "Next 2 weeks",
        },
    )
    assert consult.status_code == 201

    # PDF Report Generation
    pdf_res = client.get("/api/reports/pdf", headers=headers)
    assert pdf_res.status_code == 200
    assert pdf_res.headers["content-type"] == "application/pdf"
    assert pdf_res.content[:4] == b"%PDF"

    # FRACS AI Chatbot RAG + Confirmation-Gated Action
    conv = client.post("/api/chat/conversations", headers=headers, json={"title": "Readiness Check"})
    assert conv.status_code == 201
    conv_id = conv.json()["id"]

    rag_msg = client.post(
        f"/api/chat/conversations/{conv_id}/messages",
        headers=headers,
        json={"content": "Find the revenue figures and outstanding liabilities from my uploaded document."},
    )
    assert rag_msg.status_code == 200
    ai_reply = rag_msg.json()[1]
    assert "FY2024_Financial_and_IP_Package.txt" in ai_reply["content"]
    assert len(ai_reply["citations"]) >= 1

    # Action proposal requires confirmation
    act_msg = client.post(
        f"/api/chat/conversations/{conv_id}/messages",
        headers=headers,
        json={"content": "I have uploaded the missing documents, please analyze my documents."},
    )
    assert act_msg.status_code == 200
    act_reply = act_msg.json()[1]
    assert act_reply["pending_action"] is not None
    assert act_reply["pending_action"]["type"] == "analyze_documents"

    confirm_res = client.post(
        "/api/chat/confirm",
        headers=headers,
        json={"message_id": act_reply["id"], "confirm": True},
    )
    assert confirm_res.status_code == 200
    assert "recalculated" in confirm_res.json()["content"].lower()


def test_multiformat_parsing_and_na_scoring_exclusion(client: TestClient):
    import openpyxl
    from docx import Document as DocxDoc
    from reportlab.pdfgen import canvas

    login = client.post(
        "/api/auth/login",
        json={"email": "founder@cloudpulse.example.com", "password": "Password123!"},
    )
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    # 1. Generate a real PDF in-memory
    pdf_buf = io.BytesIO()
    c = canvas.Canvas(pdf_buf)
    c.drawString(72, 720, "SOC 2 Type II Cybersecurity Policy, MFA, Encryption and Penetration Test Report 2025")
    c.save()
    pdf_bytes = pdf_buf.getvalue()

    # 2. Generate a real DOCX in-memory
    docx_buf = io.BytesIO()
    d = DocxDoc()
    d.add_paragraph("IRS Form 1120 Federal Corporate Tax Return and Delaware Franchise Tax Filings 2024.")
    d.save(docx_buf)
    docx_bytes = docx_buf.getvalue()

    # 3. Generate a real XLSX in-memory
    xlsx_buf = io.BytesIO()
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "CapTable"
    ws.append(["Shareholder", "Shares", "Class"])
    ws.append(["Founders", 8000000, "Common"])
    wb.save(xlsx_buf)
    xlsx_bytes = xlsx_buf.getvalue()

    # 4. CSV in-memory
    csv_bytes = b"Employee,ContractStatus,PIIA\nJane Doe,Signed Employment Contract,Signed\n"

    for fname, content, mime in [
        ("SOC2_Security_Policy.pdf", pdf_bytes, "application/pdf"),
        ("Tax_Returns_2024.docx", docx_bytes, "application/vnd.openxmlformats-officedocument.wordprocessingml.document"),
        ("Cap_Table_2025.xlsx", xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"),
        ("HR_Contracts.csv", csv_bytes, "text/csv"),
    ]:
        up = client.post(
            "/api/documents/upload",
            headers=headers,
            files={"files": (fname, io.BytesIO(content), mime)},
            data={"category": "General", "auto_analyze": "true"},
        )
        assert up.status_code == 201, f"Failed uploading {fname}: {up.text}"
        assert up.json()[0]["processing_status"] == "Processed"

    # Verify Non-applicable excludes weight from denominator
    score_before = client.get("/api/assessment/score", headers=headers).json()["latest"]
    curr_qs = client.get("/api/questionnaires/current", headers=headers).json()["questions"]
    target_q = next(q for q in curr_qs if q["status"] in ("Pending", "Critical Missing"))

    na_res = client.put(
        f"/api/questionnaires/questions/{target_q['id']}/answer",
        headers=headers,
        json={"action": "mark_na", "non_applicable_justification": "Not applicable for pure B2B SaaS entity."},
    )
    assert na_res.status_code == 200
    assert na_res.json()["status"] == "Non-applicable"

    score_after = client.get("/api/assessment/score", headers=headers).json()["latest"]
    assert score_after["total_applicable_weight"] < score_before["total_applicable_weight"]

    # Company owner cannot add custom questions (advisor/admin only)
    custom_payload = {
        "text": "Are AI training data licenses documented for model outputs?",
        "category": "Technology and Cybersecurity",
        "importance": "High",
        "requirement_type": "Recommended",
        "expected_documents": ["AI Data License Register"],
    }
    forbidden_res = client.post(
        "/api/questionnaires/questions",
        headers=headers,
        json=custom_payload,
    )
    assert forbidden_res.status_code == 403

    # Advisor role CAN add custom questions
    from app.auth import create_access_token
    from app.database import SessionLocal
    from app.models import User

    db = SessionLocal()
    try:
        owner = db.query(User).filter(User.email == "founder@cloudpulse.example.com").first()
        advisor = User(
            email="advisor.ukfactory@example.com",
            full_name="UK Advisor",
            hashed_password=owner.hashed_password,
            role="advisor",
            company_id=owner.company_id,
        )
        db.add(advisor)
        db.commit()
        db.refresh(advisor)
        adv_token = create_access_token({"sub": str(advisor.id), "email": advisor.email})
    finally:
        db.close()

    custom_res = client.post(
        "/api/questionnaires/questions",
        headers={"Authorization": f"Bearer {adv_token}"},
        json=custom_payload,
    )
    assert custom_res.status_code == 201
    assert custom_res.json()["question_code"] == "CUS-001"


def test_deal_intelligence_valuation_depth_funding_and_costs(client: TestClient):
    login = client.post(
        "/api/auth/login",
        json={"email": "founder@cloudpulse.example.com", "password": "Password123!"},
    )
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    # Verify document depth metadata on existing processed docs
    docs = client.get("/api/documents", headers=headers).json()
    assert len(docs) >= 1
    assert docs[0]["substantiation_level"] in ("Summary-Only", "Substantiated", "Insufficient")
    assert "depth_score" in docs[0]

    # Verify missing docs endpoint also returns document_intelligence
    missing = client.get("/api/documents/missing", headers=headers).json()
    assert "document_intelligence" in missing
    assert "required_data_level" in missing["document_intelligence"]

    # Update funding plan & freeze status
    fp = client.put(
        "/api/assessment/funding-plan",
        headers=headers,
        json={
            "target_raise_amount": 3000000,
            "expected_valuation": 18000000,
            "is_fundraising_frozen": True,
            "freeze_reason": "Investors paused pending audited GAAP statements and SOC 2 evidence",
            "funding_use_plan": {
                "Product & Engineering": 40,
                "Sales, GTM & Growth": 30,
                "Compliance, Audit & Legal Cleanup": 15,
                "Working Capital & Talent": 15,
            },
        },
    )
    assert fp.status_code == 200, fp.text
    intel = fp.json()
    assert intel["valuation"]["true_risk_adjusted_value"] > 0
    assert intel["valuation"]["upside_2x_potential"] > intel["valuation"]["true_risk_adjusted_value"]
    assert intel["funding_journey"]["is_fundraising_frozen"] is True
    assert len(intel["funding_journey"]["trajectory"]) >= 2
    assert len(intel["funding_journey"]["roadmap_steps"]) >= 1
    assert len(intel["transaction_costs"]["stages"]) == 5
    assert "investor_view" in intel["perspectives"]

    # Verify FRACS AI answers valuation & doc-depth queries cleanly
    conv = client.post("/api/chat/conversations", headers=headers, json={"title": "Valuation Query"}).json()
    val_reply = client.post(
        f"/api/chat/conversations/{conv['id']}/messages",
        headers=headers,
        json={"content": "What is my potential valuation and true value?"},
    ).json()[1]
    assert "true risk-adjusted value" in val_reply["content"].lower()

    depth_reply = client.post(
        f"/api/chat/conversations/{conv['id']}/messages",
        headers=headers,
        json={"content": "Check what level of data is needed and how much doc is needed."},
    ).json()[1]
    assert "required data level" in depth_reply["content"].lower()


def test_admin_console_rbac_and_workflow(client: TestClient):
    from app.database import SessionLocal
    from app.models import User

    # Regular owner must receive 403 Forbidden
    owner_login = client.post(
        "/api/auth/login",
        json={"email": "founder@cloudpulse.example.com", "password": "Password123!"},
    )
    owner_headers = {"Authorization": f"Bearer {owner_login.json()['access_token']}"}
    forbidden = client.get("/api/admin/overview", headers=owner_headers)
    assert forbidden.status_code == 403

    # Register & promote an admin user
    reg = client.post(
        "/api/auth/register",
        json={"email": "platform.admin@example.com", "full_name": "Platform Admin", "password": "Password123!"},
    )
    assert reg.status_code == 201
    admin_headers = {"Authorization": f"Bearer {reg.json()['access_token']}"}

    db = SessionLocal()
    try:
        u = db.query(User).filter(User.email == "platform.admin@example.com").first()
        u.role = "admin"
        db.commit()
    finally:
        db.close()

    ov = client.get("/api/admin/overview", headers=admin_headers)
    assert ov.status_code == 200, ov.text
    data = ov.json()
    assert data["stats"]["total_companies"] >= 2
    assert len(data["companies"]) >= 2
    assert len(data["consultations"]) >= 1

    # Admin updates consultation status
    cid = data["consultations"][0]["id"]
    upd = client.patch(
        f"/api/admin/consultations/{cid}",
        headers=admin_headers,
        json={"status": "Assigned to CA"},
    )
    assert upd.status_code == 200
    assert upd.json()["status"] == "Assigned to CA"

    # Admin adds a verified expert partner
    exp = client.post(
        "/api/admin/experts",
        headers=admin_headers,
        json={
            "name": "Rohan Mehta, CA",
            "title": "Partner, Cross-Border M&A",
            "specialty": "Chartered Accountant",
            "country": "United States",
            "qualifications": "FCA, CPA",
            "years_experience": 15,
            "industries": ["Software / IT"],
            "bio": "Verified corporate finance partner for SaaS fundraising.",
        },
    )
    assert exp.status_code == 201
    assert exp.json()["is_verified_partner"] is False
    verify_exp = client.patch(
        f"/api/admin/experts/{exp.json()['id']}/verify",
        headers=admin_headers,
        json={
            "is_verified_partner": True,
            "verification_evidence": "Checked credential register and current professional membership listing.",
        },
    )
    assert verify_exp.status_code == 200
    assert verify_exp.json()["is_verified_partner"] is True
    assert verify_exp.json()["verification_evidence"]

    # Admin inspects full read-only company view; owner gets 403
    cid_target = data["companies"][0]["company_id"]
    detail_admin = client.get(f"/api/admin/companies/{cid_target}", headers=admin_headers)
    assert detail_admin.status_code == 200
    assert "deal_intelligence" in detail_admin.json()
    assert "documents" in detail_admin.json()
    detail_owner = client.get(f"/api/admin/companies/{cid_target}", headers=owner_headers)
    assert detail_owner.status_code == 403

