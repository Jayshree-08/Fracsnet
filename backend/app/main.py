from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .database import Base, SessionLocal, engine
from .routers import (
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

# Initialize database tables
Base.metadata.create_all(bind=engine)

@asynccontextmanager
async def lifespan(app: FastAPI):
    db = SessionLocal()
    try:
        ensure_sample_experts_seeded(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="FRACSNET Corporate Due Diligence API",
    version="1.0.0",
    description="Multi-agent AI-powered corporate due diligence and business readiness assessment platform.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(companies.router)
app.include_router(questionnaires.router)
app.include_router(documents.router)
app.include_router(assessment.router)
app.include_router(experts.router)
app.include_router(reports.router)
app.include_router(chat.router)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "ai_mode": "live_llm" if settings.is_live_llm_configured else "demo",
    }
