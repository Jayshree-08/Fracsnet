from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from .config import get_settings
from .database import Base, SessionLocal, engine
from .observability import RequestContextMiddleware, configure_logging, init_sentry
from .security import SecurityHeadersMiddleware
from .routers import (
    admin,
    assessment,
    auth,
    chat,
    companies,
    documents,
    experts,
    questionnaires,
    reports,
)
from .routers.experts import ensure_sample_experts_seeded

settings = get_settings()
configure_logging(settings.LOG_LEVEL)
init_sentry(settings.SENTRY_DSN, settings.APP_ENV)


def _run_safe_sqlite_migrations():
    """Add new columns safely to existing databases without losing data."""
    migrations = {
        "assessments": [
            ("target_raise_amount", "FLOAT"),
            ("expected_valuation", "FLOAT"),
            ("is_fundraising_frozen", "BOOLEAN DEFAULT 0"),
            ("freeze_reason", "TEXT"),
            ("funding_use_plan", "JSON"),
        ],
        "documents": [
            ("substantiation_level", "VARCHAR(40) DEFAULT 'Pending'"),
            ("depth_score", "FLOAT DEFAULT 0.0"),
            ("depth_notes", "TEXT"),
            ("word_count", "INTEGER DEFAULT 0"),
            ("extracted_metrics", "JSON"),
        ],
        "experts": [
            ("verification_evidence", "TEXT"),
            ("verified_at", "DATETIME"),
            ("verified_by_user_id", "INTEGER"),
        ],
    }
    with engine.begin() as conn:
        if not settings.DATABASE_URL.startswith("sqlite"):
            postgres_types = {
                "verification_evidence": "TEXT",
                "verified_at": "TIMESTAMPTZ",
                "verified_by_user_id": "INTEGER",
            }
            for col_name, col_type in postgres_types.items():
                conn.execute(text(
                    f"ALTER TABLE experts ADD COLUMN IF NOT EXISTS {col_name} {col_type}"
                ))
            conn.execute(text(
                "UPDATE experts SET is_verified_partner = FALSE "
                "WHERE is_verified_partner = TRUE AND verification_evidence IS NULL"
            ))
            return
        for table, cols in migrations.items():
            existing = {
                row[1]
                for row in conn.execute(text(f"PRAGMA table_info({table})")).fetchall()
            }
            for col_name, col_type in cols:
                if col_name not in existing:
                    conn.execute(text(f"ALTER TABLE {table} ADD COLUMN {col_name} {col_type}"))
        # Backfill NULL defaults for previously created rows
        conn.execute(text("UPDATE assessments SET is_fundraising_frozen = 0 WHERE is_fundraising_frozen IS NULL"))
        conn.execute(text("UPDATE assessments SET funding_use_plan = '{}' WHERE funding_use_plan IS NULL"))
        conn.execute(text("UPDATE documents SET substantiation_level = 'Pending' WHERE substantiation_level IS NULL"))
        conn.execute(text("UPDATE documents SET depth_score = 0.0 WHERE depth_score IS NULL"))
        conn.execute(text("UPDATE documents SET word_count = 0 WHERE word_count IS NULL"))
        conn.execute(text("UPDATE documents SET extracted_metrics = '{}' WHERE extracted_metrics IS NULL"))
        # Old "verified" labels had no supporting review record, so remove them.
        conn.execute(text(
            "UPDATE experts SET is_verified_partner = 0 "
            "WHERE is_verified_partner = 1 AND verification_evidence IS NULL"
        ))


# Initialize database tables and apply safe column migrations
Base.metadata.create_all(bind=engine)
_run_safe_sqlite_migrations()

@asynccontextmanager
async def lifespan(app: FastAPI):
    db = SessionLocal()
    try:
        ensure_sample_experts_seeded(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="ClariDue Corporate Due Diligence API",
    version="1.0.0",
    description="Multi-agent AI-powered corporate due diligence and business readiness assessment platform.",
    lifespan=lifespan,
)

app.add_middleware(RequestContextMiddleware)
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type", "Accept", "X-Request-ID"],
)

app.include_router(auth.router)
app.include_router(companies.router)
app.include_router(questionnaires.router)
app.include_router(documents.router)
app.include_router(assessment.router)
app.include_router(experts.router)
app.include_router(reports.router)
app.include_router(chat.router)
app.include_router(admin.router)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "ai_mode": "live_llm" if settings.is_live_llm_configured else "demo",
    }


@app.get("/api/health/live")
def liveness_check():
    return {"status": "ok"}


@app.get("/api/health/ready")
def readiness_check():
    db_status = "ok"
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception:
        db_status = "error"

    payload = {
        "status": "ok" if db_status == "ok" else "degraded",
        "app": settings.APP_NAME,
        "database": db_status,
        "storage_backend": settings.STORAGE_BACKEND.strip().lower(),
        "ai_mode": "live_llm" if settings.is_live_llm_configured else "demo",
    }
    return JSONResponse(status_code=200 if db_status == "ok" else 503, content=payload)
