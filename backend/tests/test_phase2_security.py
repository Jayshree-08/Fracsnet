import io
import uuid
import zipfile
from pathlib import Path

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app.main import app
from app.security import (
    login_rate_limiter,
    register_rate_limiter,
    validate_uploaded_file_content,
)


@pytest.fixture(autouse=True)
def _reset_limiters():
    login_rate_limiter.reset()
    register_rate_limiter.reset()
    yield
    login_rate_limiter.reset()
    register_rate_limiter.reset()


def _register_and_onboard(client: TestClient, tag: str) -> dict:
    email = f"sec_{tag}_{uuid.uuid4().hex[:8]}@example.com"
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
            "company_name": f"SecCo {tag}",
            "country": "United States",
            "industry": "Software / IT",
            "company_size": "Startup",
            "year_established": 2023,
            "employee_count": 10,
            "annual_revenue_range": "$1M - $5M",
            "business_model": "B2B SaaS",
            "transaction_purpose": "Fundraising",
            "expected_timeline": "3-6 months",
        },
    )
    assert ob.status_code == 201, ob.text
    return {"email": email, "headers": headers}


def test_security_headers_present():
    client = TestClient(app)
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.headers.get("x-content-type-options") == "nosniff"
    assert r.headers.get("x-frame-options") == "DENY"
    assert r.headers.get("referrer-policy") == "strict-origin-when-cross-origin"
    assert "camera=()" in (r.headers.get("permissions-policy") or "")


def test_magic_byte_validation_accepts_valid_and_rejects_spoofed(tmp_path: Path):
    # Valid PDF
    valid_pdf = tmp_path / "good.pdf"
    valid_pdf.write_bytes(b"%PDF-1.4\n%sample\n")
    validate_uploaded_file_content(valid_pdf, ".pdf")

    # Spoofed PDF
    fake_pdf = tmp_path / "fake.pdf"
    fake_pdf.write_bytes(b"not really a pdf at all")
    with pytest.raises(HTTPException) as exc:
        validate_uploaded_file_content(fake_pdf, ".pdf")
    assert exc.value.status_code == 400

    # Valid minimal DOCX zip structure
    valid_docx = tmp_path / "good.docx"
    with zipfile.ZipFile(valid_docx, "w") as zf:
        zf.writestr("word/document.xml", "<w:document/>")
    validate_uploaded_file_content(valid_docx, ".docx")

    # Spoofed DOCX (zip without word/)
    fake_docx = tmp_path / "fake.docx"
    with zipfile.ZipFile(fake_docx, "w") as zf:
        zf.writestr("evil/payload.txt", "nope")
    with pytest.raises(HTTPException) as exc:
        validate_uploaded_file_content(fake_docx, ".docx")
    assert exc.value.status_code == 400

    # Spoofed TXT with binary null byte
    fake_txt = tmp_path / "fake.txt"
    fake_txt.write_bytes(b"MZ\x00\x00binary")
    with pytest.raises(HTTPException) as exc:
        validate_uploaded_file_content(fake_txt, ".txt")
    assert exc.value.status_code == 400


def test_upload_endpoint_rejects_spoofed_pdf():
    client = TestClient(app)
    a = _register_and_onboard(client, "SpoofA")
    files = {"files": ("evil_renamed.pdf", io.BytesIO(b"plain text pretending to be pdf"), "application/pdf")}
    r = client.post("/api/documents/upload", headers=a["headers"], files=files, data={"category": "General"})
    assert r.status_code == 400
    assert "Invalid PDF" in r.json()["detail"]
    docs = client.get("/api/documents", headers=a["headers"]).json()
    assert docs == []


def test_login_rate_limit_triggers_429():
    client = TestClient(app)
    email = f"bruteforce_{uuid.uuid4().hex[:6]}@example.com"
    for _ in range(10):
        r = client.post("/api/auth/login", json={"email": email, "password": "wrong"})
        assert r.status_code == 401
    blocked = client.post("/api/auth/login", json={"email": email, "password": "wrong"})
    assert blocked.status_code == 429
    assert blocked.headers.get("retry-after") is not None


def test_cross_tenant_document_and_chat_isolation():
    client = TestClient(app)
    a = _register_and_onboard(client, "TenantA")
    b = _register_and_onboard(client, "TenantB")

    # Tenant B uploads a confidential TXT doc
    up = client.post(
        "/api/documents/upload",
        headers=b["headers"],
        files={"files": ("secret_b.txt", io.BytesIO(b"Annual revenue is $9,000,000 for Tenant B."), "text/plain")},
        data={"category": "Financial", "auto_analyze": "false"},
    )
    assert up.status_code == 201, up.text
    b_doc_id = up.json()[0]["id"]

    # Tenant B creates a chat conversation
    conv = client.post("/api/chat/conversations", headers=b["headers"], json={"title": "B Private"})
    assert conv.status_code == 201, conv.text
    b_conv_id = conv.json()["id"]

    # Tenant A cannot view, delete, or read Tenant B's document or chat
    assert client.get(f"/api/documents/{b_doc_id}", headers=a["headers"]).status_code == 404
    assert client.delete(f"/api/documents/{b_doc_id}", headers=a["headers"]).status_code == 404
    assert client.get(f"/api/chat/conversations/{b_conv_id}", headers=a["headers"]).status_code == 404
    assert client.delete(f"/api/chat/conversations/{b_conv_id}", headers=a["headers"]).status_code == 404
