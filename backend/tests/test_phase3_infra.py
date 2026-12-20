import io
import uuid
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import app
from app.storage import LocalDiskStorageBackend


def test_local_storage_lifecycle_and_limits(tmp_path: Path):
    storage = LocalDiskStorageBackend(tmp_path)

    # Save valid file scoped to company_42
    ref, size = storage.save_stream(42, "audit_2025.txt", io.BytesIO(b"hello world"), max_bytes=1024)
    assert "company_42" in ref
    assert size == 11
    assert storage.exists(ref) is True

    # Delete cleans up cleanly
    storage.delete(ref)
    assert storage.exists(ref) is False

    # Reject empty stream
    with pytest.raises(ValueError, match="empty"):
        storage.save_stream(42, "empty.txt", io.BytesIO(b""), max_bytes=1024)

    # Reject oversized stream
    with pytest.raises(ValueError, match="exceeds"):
        storage.save_stream(42, "big.txt", io.BytesIO(b"x" * 2048), max_bytes=1024)


def test_production_requires_s3_bucket_when_s3_selected():
    with pytest.raises(ValueError, match="S3_BUCKET"):
        Settings(
            APP_ENV="production",
            SECRET_KEY="a" * 40,
            LLM_PROVIDER="openai",
            LLM_API_KEY="sk-test",
            STORAGE_BACKEND="s3",
            S3_BUCKET="",
        )


def test_async_document_upload_queues_and_completes():
    client = TestClient(app)
    email = f"async_{uuid.uuid4().hex[:8]}@example.com"
    r = client.post(
        "/api/auth/register",
        json={"email": email, "full_name": "Async Owner", "password": "Password123!"},
    )
    assert r.status_code == 201, r.text
    headers = {"Authorization": f"Bearer {r.json()['access_token']}"}
    ob = client.post(
        "/api/companies/onboard",
        headers=headers,
        json={
            "company_name": "AsyncCo",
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

    content = b"Financial statements for FY2024: Annual revenue $2,500,000 and EBITDA $400,000."
    up = client.post(
        "/api/documents/upload",
        headers=headers,
        files={"files": ("financials.txt", io.BytesIO(content), "text/plain")},
        data={"category": "Financial", "auto_analyze": "true", "async_process": "true"},
    )
    assert up.status_code == 201, up.text
    doc_payload = up.json()[0]
    assert doc_payload["processing_status"] == "Queued"

    # TestClient executes FastAPI BackgroundTasks before returning the next request
    fetched = client.get(f"/api/documents/{doc_payload['id']}", headers=headers)
    assert fetched.status_code == 200, fetched.text
    assert fetched.json()["processing_status"] in {"Processed", "Needs Review"}


def test_alembic_scaffolding_files_present():
    backend_root = Path(__file__).resolve().parents[1]
    assert (backend_root / "alembic.ini").is_file()
    assert (backend_root / "alembic" / "env.py").is_file()
    assert (backend_root / "alembic" / "script.py.mako").is_file()
    assert (backend_root / "alembic" / "versions" / "0001_initial_schema.py").is_file()
