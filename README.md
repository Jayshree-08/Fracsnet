# ClariDue — Multi-Agent AI Corporate Due Diligence Platform

ClariDue is a full-stack corporate due diligence and transaction readiness intelligence platform built with **FastAPI**, **SQLAlchemy (SQLite / PostgreSQL-ready)**, **React**, **TypeScript**, **Tailwind CSS**, and **Recharts**.

## Architecture Overview

1. **Central AI Orchestrator (`backend/app/agents/orchestrator.py`)** coordinates five specialized agents:
   - **Agent 1 — Questionnaire Generation Agent**: Dynamically builds customized due diligence scopes across 8 domains based on jurisdiction (United States / United Kingdom), industry (Finance, Manufacturing, Healthcare, Software/IT, Retail/E-commerce), company size, age, business model, and transaction purpose.
   - **Agent 2 — Document Intelligence Agent**: Extracts text and page/sheet-indexed chunks from PDF, DOCX, XLSX, CSV, and TXT files, classifies documents, evaluates substantiation depth (`Substantiated` vs `Summary-Only`), extracts financial metrics, flags expired items, and maps cited evidence to questionnaire answers without fabricating missing facts.
   - **Agent 3 — Validation & Gap Analysis Agent**: Identifies critical missing mandatory items, missing documents, expired files, summary-only proof gaps, low-confidence extractions, and cross-document numerical conflicts.
   - **Agent 4 — Readiness Scoring Engine**: Computes a transparent weighted readiness score (`Critical=5`, `High=4`, `Medium=2`, `Low=1`), excluding justified Non-applicable requirements from the denominator.
   - **Agent 5 — Recommendation & Action Plan Agent**: Produces a department-assigned remediation roadmap with live recalculation.
   - **Agent 6 — Deal Intelligence & Valuation Agent (`backend/app/agents/deal_intelligence_agent.py`)**: Produces an indicative, evidence-labeled revenue-multiple estimate, a clearly qualified 2x revenue scenario, gap-linked readiness steps, illustrative transaction-cost ranges, and Founder vs. Investor diligence views.
2. **Clari AI Assistant (`backend/app/agents/chat_agent.py`)**: Context-aware conversational interface with structured Markdown formatting, company-isolated RAG citations, valuation/cost/depth Q&A, and confirmation-gated state changes.
3. **Demo Mode vs Live LLM Mode**: Configure `LLM_API_KEY` and `LLM_PROVIDER` in `backend/.env` (presets for Gemini, OpenAI, and Groq are in `backend/.env.example`). When no API key is set, ClariDue runs in clearly labeled **Demo AI Mode** using deterministic evidence retrieval and rule-based orchestration.

## Running Locally

### 1. Start the Backend (FastAPI)
```powershell
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --port 8005
```
API docs will be available at `http://127.0.0.1:8005/docs`.

### 2. Start the Frontend (Vite + React)
```powershell
cd frontend
npm run dev -- --port 5173
```
Open `http://localhost:5173` in your browser. Vite proxies `/api/*` requests directly to `http://127.0.0.1:8005`.

## Running Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```

## Production & Process Documentation
See the **[docs/](docs/README.md)** directory for complete engineering and deployment documentation:
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) — Current system design, multi-agent flow, 18 DB entities, and API map.
- [docs/PRODUCTION_READINESS_AUDIT.md](docs/PRODUCTION_READINESS_AUDIT.md) — Gap analysis from local demo to real company production (`P0` / `P1` / `P2`).
- [docs/STEP_BY_STEP_ROADMAP.md](docs/STEP_BY_STEP_ROADMAP.md) — Phased implementation plan (Phase 0 → Phase 6).
- [docs/DEPLOYMENT_GUIDE.md](docs/DEPLOYMENT_GUIDE.md) — Cloud topology, env vars, PostgreSQL/Alembic, S3/R2, CI/CD, backups, smoke tests, and rollback.
