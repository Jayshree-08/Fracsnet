import json
import logging

from fastapi.testclient import TestClient

from app.main import app
from app.observability import JsonLogFormatter, request_id_ctx


def test_request_id_generated_and_echoed():
    client = TestClient(app)

    r1 = client.get("/api/health")
    assert r1.status_code == 200
    assert r1.headers.get("x-request-id")

    r2 = client.get("/api/health", headers={"X-Request-ID": "custom-trace-123"})
    assert r2.status_code == 200
    assert r2.headers.get("x-request-id") == "custom-trace-123"


def test_liveness_and_readiness_endpoints():
    client = TestClient(app)

    live = client.get("/api/health/live")
    assert live.status_code == 200
    assert live.json() == {"status": "ok"}

    ready = client.get("/api/health/ready")
    assert ready.status_code == 200
    body = ready.json()
    assert body["status"] == "ok"
    assert body["database"] == "ok"
    assert body["storage_backend"] in {"local", "s3"}
    assert body["ai_mode"] in {"demo", "live_llm"}


def test_readiness_returns_503_when_db_fails(monkeypatch):
    from app import main as main_mod

    class _BrokenEngine:
        def connect(self):
            raise RuntimeError("DB unreachable")

    monkeypatch.setattr(main_mod, "engine", _BrokenEngine())
    client = TestClient(app)
    ready = client.get("/api/health/ready")
    assert ready.status_code == 503
    assert ready.json()["status"] == "degraded"
    assert ready.json()["database"] == "error"


def test_json_log_formatter_emits_valid_json_with_request_id():
    formatter = JsonLogFormatter()
    token = request_id_ctx.set("req-abc-999")
    try:
        record = logging.LogRecord(
            name="claridue.test",
            level=logging.INFO,
            pathname=__file__,
            lineno=1,
            msg="Test event %s",
            args=("ok",),
            exc_info=None,
        )
        raw = formatter.format(record)
        data = json.loads(raw)
        assert data["level"] == "INFO"
        assert data["logger"] == "claridue.test"
        assert data["message"] == "Test event ok"
        assert data["request_id"] == "req-abc-999"
        assert "timestamp" in data
    finally:
        request_id_ctx.reset(token)
