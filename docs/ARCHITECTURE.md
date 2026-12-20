# ClariDue System Architecture

This document reflects the actual implemented codebase in `backend/app/` and `frontend/src/`.

## 1. High-Level Request & Agent Flow

```mermaid
flowchart LR
    U["User Browser (React + Vite :5173)"] -->|"JWT Bearer / REST (/api/*)"| API["FastAPI Backend (:8005)"]
    API --> AUTH["JWT + bcrypt Auth (auth.py)"]
    API --> DB[("SQLAlchemy DB (SQLite dev / PostgreSQL target)")]
    API --> FS[("Local Disk Uploads (./uploads/company_{id})")]
    API --> ORCH["CentralAIOrchestrator (orchestrator.py)"]
    ORCH --> A1["Agent 1: QuestionnaireGenerationAgent"]
    ORCH --> A2["Agent 2: DocumentIntelligenceAgent"]
    ORCH --> A3["Agent 3: ValidationAndGapAgent"]
    ORCH --> A4["Agent 4: ReadinessScoringEngine"]
    ORCH --> A5["Agent 5: RecommendationActionAgent"]
    API --> A6["Agent 6: DealIntelligenceAgent"]
    API --> CHAT["Clari AI (chat_agent.py)"]
    A1 --> LLM["LLMProvider (DemoLLMProvider / OpenAICompatibleLLMProvider)"]
    A2 --> LLM
    CHAT --> LLM
```

## 2. Backend Module Structure

| Path | Responsibility |
| --- | --- |
| `backend/app/main.py` | FastAPI initialization, CORS middleware, table creation, safe SQLite column migrations, sample expert seeding, `/api/health`. |
| `backend/app/config.py` | Pydantic settings (`APP_ENV`, `SECRET_KEY`, `DATABASE_URL`, `UPLOAD_DIR`, `MAX_UPLOAD_MB`, `LLM_*`, `CORS_ORIGINS`). Enforces >= 32-char non-default `SECRET_KEY` when `APP_ENV` is `prod`/`production`. |
| `backend/app/database.py` | SQLAlchemy engine, `SessionLocal`, `Base`, and `get_db()` dependency. |
| `backend/app/auth.py` | `bcrypt` hashing, `PyJWT` (`HS256`, 7-day expiry), `get_current_user`, `require_company_user`, `require_admin_user`. |
| `backend/app/models.py` | 18 SQLAlchemy ORM tables (listed below). |
| `backend/app/schemas.py` | Pydantic request/response schemas. |
| `backend/app/data/question_bank.py` | 32 curated questions across 8 diligence categories, 2 countries (US/UK), and 5 industries. |
| `backend/app/data/sample_experts.py` | Sample MVP expert profiles seeded when the `experts` table is empty. |

### API Routers (`backend/app/routers/`)

| Router File | Prefix / Key Endpoints |
| --- | --- |
| `auth.py` | `/api/auth/register`, `/api/auth/login`, `/api/auth/me` |
| `companies.py` | `/api/companies/onboard`, `/me`, `/assessments`, `/dashboard`, `/activity` |
| `questionnaires.py` | `/api/questionnaires/generate`, `/current`, question & answer updates, bulk approvals |
| `documents.py` | `/api/documents/upload`, `""`, `/missing`, `/{doc_id}`, `/{doc_id}/analyze`, `/analyze-all`, `/{doc_id}/replace`, delete |
| `assessment.py` | `/api/assessment/validate`, `/gaps`, `/score`, `/recommendations`, `/deal-intelligence`, `/funding-plan` |
| `experts.py` | `/api/experts`, `/consultations` |
| `reports.py` | PDF report generation via ReportLab |
| `chat.py` | `/api/chat/conversations`, messages, `/confirm` (explicit confirmation gate for state changes) |
| `admin.py` | `/api/admin/overview`, `/consultations/{req_id}`, `/experts`, `/experts/{expert_id}/verify`, `/companies/{company_id}` |

### Database Entities (`backend/app/models.py`)

1. `User`
2. `Company`
3. `CompanyProfile`
4. `Assessment`
5. `Questionnaire`
6. `Question`
7. `Document`
8. `DocumentChunk`
9. `ExtractedEvidence`
10. `Answer`
11. `GapFinding`
12. `Score`
13. `Recommendation`
14. `Expert`
15. `ConsultationRequest`
16. `ActivityLog`
17. `ChatConversation`
18. `ChatMessage`

## 3. Document Processing & AI Modes

- **Supported Formats:** `.pdf` (`pypdf`), `.docx` (`python-docx`), `.xlsx` (`openpyxl`), `.csv`, `.txt`.
- **Upload Limits:** Configured via `MAX_UPLOAD_MB` (default `20` MB), saved under `UPLOAD_DIR/company_{company_id}/{uuid}_{filename}`.
- **Substantiation Check:** Evaluates uploaded files as `Substantiated` vs `Summary-Only` with `depth_score`, `word_count`, and `extracted_metrics`.
- **LLM Modes (`backend/app/agents/llm_provider.py`):**
  - `demo`: `DemoLLMProvider` (deterministic fallback when `LLM_API_KEY` is blank or `LLM_PROVIDER=demo`).
  - `live_llm`: `OpenAICompatibleLLMProvider` calling `{LLM_BASE_URL}/chat/completions` with `httpx`.

## 4. Frontend Structure (`frontend/src/`)

- **Stack:** React 19, TypeScript, Vite 8, Tailwind CSS 4, React Router 7, Recharts 3, Lucide icons, `oxlint`.
- **API Client:** `frontend/src/api/client.ts` reads `VITE_API_URL` (empty string in dev so Vite proxies `/api` to `http://127.0.0.1:8005`) and attaches JWT from `localStorage` (`fracsnet_token`).
- **Role-Based Routes:**
  - Public: `/`, `/login`, `/register`, `/onboarding`
  - Company Users (`owner`): `/dashboard`, `/questionnaire`, `/documents`, `/gaps`, `/score`, `/recommendations`, `/deal-hub`, `/experts`, `/assistant`
  - Platform Admins (`admin`): `/admin` (read-only company inspection, expert verification with evidence, consultation request status management)
