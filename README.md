# FRACSNET — Multi-Agent AI Corporate Due Diligence Platform

FRACSNET is a full-stack corporate due diligence and transaction readiness intelligence platform built with **FastAPI**, **SQLAlchemy (SQLite / PostgreSQL-ready)**, **React**, **TypeScript**, **Tailwind CSS**, and **Recharts**.

## Architecture Overview

1. **Central AI Orchestrator (`backend/app/agents/orchestrator.py`)** coordinates five specialized agents:
   - **Agent 1 — Questionnaire Generation Agent**: Dynamically builds customized due diligence scopes across 8 domains based on jurisdiction (United States / United Kingdom), industry (Finance, Manufacturing, Healthcare, Software/IT, Retail/E-commerce), company size, age, business model, and transaction purpose.
   - **Agent 2 — Document Intelligence Agent**: Extracts text and page/sheet-indexed chunks from PDF, DOCX, XLSX, CSV, and TXT files, classifies documents, flags expired items, and maps cited evidence to questionnaire answers without fabricating missing facts.
   - **Agent 3 — Validation & Gap Analysis Agent**: Identifies critical missing mandatory items, missing documents, expired files, low-confidence extractions, and cross-document numerical conflicts.
   - **Agent 4 — Readiness Scoring Engine**: Computes a transparent weighted readiness score (`Critical=5`, `High=4`, `Medium=2`, `Low=1`), excluding justified Non-applicable requirements from the denominator.
   - **Agent 5 — Recommendation & Action Plan Agent**: Produces a department-assigned remediation roadmap with live recalculation.
2. **FRACS AI Assistant (`backend/app/agents/chat_agent.py`)**: Context-aware conversational interface with company-isolated RAG citations and confirmation-gated state changes.
3. **Demo Mode vs Live LLM Mode**: Configure `LLM_API_KEY` and `LLM_PROVIDER` in `backend/.env`. When no API key is set, FRACSNET runs in clearly labeled **Demo AI Mode** using deterministic evidence retrieval and rule-based orchestration.

## Running Locally

### 1. Start the Backend (FastAPI)
```powershell
cd backend
.\.venv\Scripts\activate
uvicorn app.main:app --reload --port 8000
```
API docs will be available at `http://127.0.0.1:8000/docs`.

### 2. Start the Frontend (Vite + React)
```powershell
cd frontend
npm run dev
```
Open `http://localhost:5173` in your browser. Vite proxies `/api/*` requests directly to `http://127.0.0.1:8000`.

## Running Tests
```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest -v
```
