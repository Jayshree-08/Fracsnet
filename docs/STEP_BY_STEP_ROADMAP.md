# Step-by-Step Production Roadmap

Follow these phases in exact order so you go safely from the current local MVP to a deployed, reliable SaaS platform providing **real, validated reviews** to companies.

---

## Phase 0 — Stabilize Current Baseline (1–2 Days)

**Goal:** Lock in a clean, tested Git baseline before refactoring for production.

1. Run backend tests and frontend build/lint locally:
   - `cd backend; .\.venv\Scripts\python.exe -m pytest -v`
   - `cd frontend; npm run build; npm run lint`
2. Review and commit the 15 currently modified files in Git, then push to `main`.
3. Add a `.github/workflows/ci.yml` pipeline that automatically runs `pytest`, `tsc -b`, `vite build`, and `oxlint` on every push and pull request.
4. Create `backend/Dockerfile`, `frontend/Dockerfile`, and `docker-compose.yml` (API + Frontend + PostgreSQL + Redis).

**Done when:** CI passes on GitHub and the entire app boots cleanly via `docker compose up`.

---

## Phase 1 — Move from Demo AI to Real, Valid Reviews (1–2 Weeks)

**Goal:** Replace deterministic demo output with real, reliable, cited LLM reviews and clear accuracy safeguards.

1. **Configure Live LLM Provider** (`backend/app/config.py`, `backend/app/agents/llm_provider.py`):
   - Set `LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`, and `LLM_BASE_URL` in environment secrets (never commit keys).
   - Add startup validation in `config.py` so `APP_ENV=production` refuses to boot silently in `demo` mode unless explicitly opted in.
   - Add retry with exponential backoff, per-call timeout handling, and strict Pydantic schema validation for JSON outputs.
   - Remove silent `except Exception: pass` fallbacks in `chat_agent.py` and `questionnaire_agent.py` — surface an honest error or `"analysis_failed"` status instead of mixing demo text with live reviews.
2. **Add Real Document Parsing & OCR** (`backend/app/agents/document_agent.py`):
   - Add OCR fallback (e.g., AWS Textract / Google Document AI / Tesseract) when a PDF page yields little/no embedded text.
   - Preserve exact page/section/cell coordinates for every extracted claim.
3. **Upgrade RAG to Hybrid Semantic Search** (`backend/app/models.py`, `backend/app/agents/chat_agent.py`):
   - Enable `pgvector` in PostgreSQL and store embeddings for every `DocumentChunk`.
   - Combine vector similarity + keyword matching so Clari AI finds paraphrased liabilities, clauses, and covenants.
4. **Harden Review Quality & Prompt-Injection Safety**:
   - Wrap uploaded document text in strict delimiters so malicious document text cannot override system instructions.
   - Build a **Golden Evaluation Dataset** (10–20 anonymized real-style corporate packets across US/UK and all 5 industries with ground-truth answers, gaps, and extracted revenue/EBITDA) and run automated accuracy checks before every prompt/model change.
5. **Expand Question Bank & Real Expert Workflow** (`backend/app/data/question_bank.py`, `backend/app/routers/experts.py`, `backend/app/routers/admin.py`):
   - Have a Chartered Accountant / corporate lawyer review and expand questions beyond the initial 32 items (add version numbers and jurisdiction tags).
   - Remove sample experts in production (`APP_ENV=production`) and onboard real verified professionals using the existing `verification_evidence` workflow in `/api/admin/experts/{id}/verify`.
   - Keep prominent disclaimers everywhere: AI readiness & valuation outputs are **preliminary internal indicators**, not certified audits, 409A valuations, or legal opinions.

**Done when:** Uploading real multi-page (including scanned) PDFs in `live_llm` mode produces accurate, cited, human-reviewable answers with zero silent demo fallbacks and >= target accuracy on the golden eval set.

---

## Phase 2 — Security & Auth Hardening (1 Week)

**Goal:** Protect confidential corporate documents and user accounts to enterprise standards.

1. **Auth Overhaul** (`backend/app/auth.py`, `backend/app/routers/auth.py`, `frontend/src/api/client.ts`):
   - Replace 7-day `localStorage` JWTs with `HttpOnly`, `Secure`, `SameSite=Lax` cookies + CSRF protection (or 15–30 min access tokens + hashed rotating refresh tokens).
   - Add email verification, password reset flow (Resend/Postmark/SES), and optional/mandatory TOTP MFA (especially for `admin` accounts).
   - Add rate limiting & temporary lockout on `/api/auth/login` and `/api/auth/register`.
2. **Upload Security** (`backend/app/routers/documents.py`):
   - Verify actual MIME type / magic bytes (not just file extension).
   - Scan uploads with ClamAV (or cloud malware scanning) before parsing.
3. **Network & HTTP Hardening** (`backend/app/main.py`):
   - Lock `CORS_ORIGINS`, `allow_methods`, and `allow_headers` strictly to production requirements.
   - Add security headers middleware (`HSTS`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Content-Security-Policy`).
4. **Tenant Isolation & Audit Logs**:
   - Add automated pytest tests asserting User A can never read, download, analyze, chat against, or delete Company B's records (`documents`, `chunks`, `answers`, `gaps`, `scores`, `reports`, `chat`).
   - Add an immutable `audit_logs` record for sensitive actions (document view/download/delete, expert verification, admin company inspection).
5. **Legal & Compliance Pages**:
   - Publish `/privacy`, `/terms`, `/security`, and `/ai-disclaimer` pages in the frontend.
   - Add self-serve **Export My Data** and **Delete Company & All Files** endpoints for GDPR/CCPA compliance.

**Done when:** Security checklist passes (no `localStorage` bearer tokens, rate limiting active, MIME + malware scan active, cross-tenant tests green, HTTPS + headers verified).

---

## Phase 3 — Production Database, Storage & Async Workers (1–2 Weeks)

**Goal:** Make data persistence durable, scalable, and non-blocking.

1. **PostgreSQL + Alembic** (`backend/app/database.py`, `backend/app/main.py`):
   - Replace SQLite in staging/production with managed PostgreSQL (e.g., RDS, Supabase Postgres, Neon, or Railway Postgres).
   - Install **Alembic**, generate the baseline migration matching all 18 models in `backend/app/models.py`, and remove `_run_safe_sqlite_migrations()` for production deploys.
2. **Private Object Storage** (`backend/app/routers/documents.py`):
   - Create an S3-compatible abstraction (`StorageService`: local disk for dev, **AWS S3 / Cloudflare R2 / GCS** for staging/prod).
   - Enable bucket encryption at rest, block all public access, and turn on versioning.
3. **Background Job Queue** (`backend/app/routers/documents.py`, `backend/app/agents/orchestrator.py`):
   - Move `analyze_document_and_reassess(...)` out of the synchronous HTTP upload request into a worker queue (**Celery + Redis** or **ARQ**).
   - Return `202 Accepted` immediately with `processing_status="Queued"`; update status through `Parsing` → `Extracting` → `Analyzing` → `Completed` / `Failed`.
   - Frontend polls status (or subscribes via SSE/WebSocket) so large PDFs never cause `504` timeouts.

**Done when:** Redeploying/restarting containers loses zero database rows or uploaded files, and multi-file uploads return immediately and process reliably in background workers.

---

## Phase 4 — Observability, Testing & Reliability (1 Week)

**Goal:** Catch bugs, outages, and cost spikes before customers notice.

1. Add **structured JSON logging** with per-request correlation IDs (`X-Request-ID`).
2. Add **Sentry** (both FastAPI backend and React frontend) for error tracking.
3. Upgrade health checks:
   - `/api/health/live` — process is alive.
   - `/api/health/ready` — verifies PostgreSQL, Redis, and object storage connectivity.
4. Track **LLM token usage & cost per company/assessment** in the DB with daily spend alerts and per-plan quotas.
5. Expand test coverage:
   - Unit tests for scoring math, conflict detection, and valuation calculations.
   - Integration tests against real **PostgreSQL** (not only SQLite).
   - Playwright E2E smoke test covering Register → Onboard → Upload → Approve → Score → PDF Report → Admin View.
6. Enable automated daily Postgres backups and perform one real restore drill into a fresh database.

**Done when:** Sentry captures test errors, `/api/health/ready` validates all dependencies, E2E test passes in CI, and a backup restore has been tested once.

---

## Phase 5 — Beta Launch with Real Companies (2–4 Weeks)

**Goal:** Validate real-world usefulness before opening wide public sign-ups.

1. Deploy **staging** and **production** environments using [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).
2. Invite 3–5 friendly pilot companies (and 1–2 real CAs/advisors to review AI outputs alongside founders).
3. Collect feedback on:
   - Question relevance and clarity
   - Missed facts or false-positive gaps
   - Document upload speed and OCR accuracy
   - Whether valuation/cost ranges feel realistic and clearly labeled
4. Fix issues, tighten prompts/rubrics, and re-run the golden evaluation set.

**Done when:** Pilot founders and CAs confirm the reviews are genuinely useful, accurate, and trustworthy.

---

## Phase 6 — Public Launch, Billing & Cleanup (Ongoing)

1. Rename remaining legacy code identifiers (`fracsnet_token`, `fracsnet.db`, `FracsAIAgent`) to `claridue_*`.
2. Add **Stripe** billing and tenant quotas (max assessments, docs, storage MB, AI queries/month).
3. Add React `ErrorBoundary`, pagination for large document/question tables, and onboarding emails.
4. Set up external uptime monitoring (Better Stack / UptimeRobot) and on-call alert routing.
