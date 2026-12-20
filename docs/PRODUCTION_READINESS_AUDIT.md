# ClariDue Production-Readiness Audit

This audit identifies every concrete gap between the **current working MVP** and a **production website where real companies upload confidential documents and receive valid, trustworthy reviews**.

Severity legend:
- **P0 (Blocker):** Must fix before any real company uploads confidential data or relies on reviews.
- **P1 (High):** Required for reliable multi-user SaaS operation, valid AI quality, and maintainability.
- **P2 (Medium):** Important for scale, polish, trust, and long-term operations.

---

## 1. AI Accuracy & "Valid Reviews" (Currently Demo Mode)

| ID | Severity | Current State (Verified in Code) | Production Gap & Risk | Required Fix |
| --- | --- | --- | --- | --- |
| AI-1 | **P0** | `LLM_PROVIDER=demo`, empty `LLM_API_KEY`; agents fall back to deterministic rules and `DemoLLMProvider`. | Companies cannot receive real nuanced document reviews while in demo mode. | Configure a production LLM provider (OpenAI / Gemini / Anthropic-compatible) in secret management; fail fast on boot in `production` if `LLM_PROVIDER=demo` is unintended. |
| AI-2 | **P0** | `OpenAICompatibleLLMProvider` uses `timeout=30.0`, no retries, no backoff, and `chat_agent.py` / `questionnaire_agent.py` silently fall back to demo text inside `except Exception: pass`. | Silent fallback could mix real AI answers with demo text or hide provider outages from users. | Add structured retries with exponential backoff, per-call latency/token logging, strict Pydantic JSON validation for structured outputs, and return an explicit degraded-status error instead of silently returning demo responses in production. |
| AI-3 | **P0** | `question_bank.py` has 32 questions (US/UK, 5 industries). | Real-world corporate diligence needs broader jurisdiction coverage, sector sub-rules (e.g., HIPAA, SOC 2, FCA, GDPR/CCPA, ISO 27001), and versioning. | Expand the question bank with domain experts (CAs/lawyers), add `bank_version` tracking, and run live LLM gap-checks grounded in the company's uploaded contracts and statements. |
| AI-4 | **P1** | `document_agent.py` classifies and extracts using keyword lists (`DOC_TYPE_RULES`, `KEYWORD_INDEX`), and `chat_agent.py` uses keyword-based chunk retrieval. | Misses synonyms, paraphrased clauses, nuanced risks, and cross-document contradictions. | Add vector embeddings (`pgvector` in PostgreSQL) + hybrid search (BM25 + semantic) + reranking, plus LLM-based contradiction and risk extraction with mandatory citation spans. |
| AI-5 | **P1** | No OCR pipeline (`pypdf` reads only embedded PDF text). | Scanned PDFs (signed incorporation docs, stamped bank statements, older audit reports) extract blank text. | Add OCR fallback (AWS Textract, Google Document AI, Azure AI Document Intelligence, or Tesseract worker) whenever PDF text yield per page is near zero. |
| AI-6 | **P1** | No human-in-the-loop expert sign-off workflow connecting real CAs/lawyers to company assessments. | AI reviews are preliminary indicators, **not** legally certified audit opinions or legal advice. | Pair AI findings with an explicit disclaimer everywhere, plus an assignable **External Reviewer / CA** role so real verified professionals can sign off findings (building on `Expert.verification_evidence` already added in `admin.py`). |

---

## 2. Security, Authentication & Data Privacy

| ID | Severity | Current State (Verified in Code) | Production Gap & Risk | Required Fix |
| --- | --- | --- | --- | --- |
| SEC-1 | **P0** | JWT stored in `localStorage` (`fracsnet_token` in `frontend/src/api/client.ts`) with 7-day expiry (`ACCESS_TOKEN_EXPIRE_MINUTES = 60 * 24 * 7`). | Vulnerable to XSS token theft; stolen tokens remain valid for 7 days with no revocation. | Move tokens to `HttpOnly`, `Secure`, `SameSite=Lax/Strict` cookies (with CSRF protection), shorten access tokens to 15–30 minutes, and add rotating refresh tokens stored hashed in the DB. |
| SEC-2 | **P0** | No rate limiting or account lockout on `/api/auth/login` and `/api/auth/register`. | Exposed to credential stuffing, brute-force attacks, and spam registrations. | Add rate limiting (`slowapi` / Redis or edge WAF like Cloudflare) plus exponential backoff on repeated failed logins. |
| SEC-3 | **P0** | Uploaded files are validated only by filename extension and size (`documents.py`), saved unencrypted on local disk (`./uploads`). | Renamed malicious files could slip through; local disk leaks across ephemeral instances and lacks encryption at rest. | Validate magic bytes/MIME types, run malware scanning (e.g., ClamAV container), encrypt at rest in private S3/R2 buckets, and keep access behind signed, short-lived, company-authorized backend endpoints. |
| SEC-4 | **P0** | No email verification, password reset, or MFA/2FA (`auth.py`). | Anyone can register unverified emails; locked-out founders cannot securely recover accounts. | Integrate transactional email (Resend / Postmark / SES) for email verification and password reset tokens; add optional/mandatory TOTP MFA for founders and admins. |
| SEC-5 | **P1** | `CORSMiddleware` uses `allow_methods=["*"]` and `allow_headers=["*"]`; no security headers middleware. | Overly permissive CORS config and missing `HSTS`, `CSP`, `X-Frame-Options`, `X-Content-Type-Options`. | Restrict CORS methods/headers explicitly, lock `CORS_ORIGINS` to your production domain(s), and add security headers at the reverse proxy/FastAPI middleware layer. |
| SEC-6 | **P1** | No prompt-injection defense around user-uploaded document content passed into LLM prompts. | Malicious text inside an uploaded PDF could try to instruct the LLM to approve risks or ignore gaps. | Wrap untrusted document excerpts in strict delimiters, enforce read-only tool boundaries, validate LLM JSON output server-side, and never let LLM output mutate `Answer`/`Score` without explicit user action. |
| SEC-7 | **P2** | No formal audit trail export, GDPR/CCPA data deletion flow, or Legal pages (`/privacy`, `/terms`, `/disclaimer`). | Required before enterprise companies upload confidential financial/HR records. | Add a "Delete Company & All Files" endpoint, retention policy, immutable audit logs for every view/download/approval, and published Terms/Privacy/AI Disclaimer pages. |

---

## 3. Database, Storage & Background Processing

| ID | Severity | Current State (Verified in Code) | Production Gap & Risk | Required Fix |
| --- | --- | --- | --- | --- |
| INFRA-1 | **P0** | Default DB is SQLite (`sqlite:///./fracsnet.db`) with ad-hoc startup SQL in `_run_safe_sqlite_migrations()` (`main.py`). | SQLite cannot handle concurrent multi-user writes reliably in production; ad-hoc migrations fail on Postgres schema evolution (the Postgres branch in `main.py` only alters `experts`). | Provision managed **PostgreSQL** and replace `_run_safe_sqlite_migrations()` with **Alembic** versioned migrations run during deploy. |
| INFRA-2 | **P0** | Local filesystem storage (`./uploads`). | Files are lost on container restart/redeploy and cannot be shared across multiple backend replicas. | Switch to **S3 / Cloudflare R2 / GCS** object storage using `boto3` (keep `UPLOAD_DIR` only for local dev). |
| INFRA-3 | **P1** | `POST /api/documents/upload` runs `orchestrator.analyze_document_and_reassess(...)` synchronously inside the HTTP request. | Large PDFs or live LLM calls will cause HTTP timeouts (`502`/`504`) and freeze the user experience. | Offload parsing, OCR, embedding, and LLM analysis to a durable worker queue (**Celery + Redis** or **RQ / ARQ**) and poll or stream job progress (`Queued` → `Parsing` → `Analyzing` → `Completed` / `Failed`). |
| INFRA-4 | **P1** | No automated DB/object backups or restore drills. | Accidental corruption or deletion would permanently lose customer diligence data rooms. | Enable daily automated Postgres backups + point-in-time recovery (PITR) and S3 bucket versioning; test restore quarterly. |

---

## 4. Code Hygiene, Testing & Operations

| ID | Severity | Current State (Verified in Code) | Production Gap & Risk | Required Fix |
| --- | --- | --- | --- | --- |
| OPS-1 | **P0** | 15 locally modified files are currently uncommitted/unpushed relative to `origin/main` (`32ca087`). | Deployed builds would miss the latest verification evidence, scoring, and UI fixes. | Verify tests/build and commit + push all pending changes before starting production work. |
| OPS-2 | **P1** | No `Dockerfile`, `docker-compose.yml`, or `.github/workflows/` CI/CD pipeline. | Deployments are manual and error-prone. | Add backend/frontend Dockerfiles, a local Compose stack (Postgres + Redis + API + Web), and GitHub Actions running `pytest`, `tsc -b`, `vite build`, and `oxlint` on every PR. |
| OPS-3 | **P1** | No structured logging, request IDs, Sentry error tracking, or uptime/cost alerting. | Hard to diagnose production failures or detect runaway LLM API bills. | Add JSON structured logs, Sentry (backend + frontend), `/api/health/ready` (checking DB + Redis + storage), and LLM token/cost tracking per company. |
| OPS-4 | **P2** | Leftover legacy identifiers (`fracsnet_token`, `fracsnet.db`, `FracsAIAgent`, `fracsnet-dev-secret-key...`). | Minor confusion during onboarding and maintenance. | Cleanly rename legacy strings to `claridue_*` after adding safe migration/logout handling. |
| OPS-5 | **P2** | No billing, plan limits, or usage quotas (e.g., max docs/LLM tokens per month). | Unbounded LLM/storage costs if open to public sign-ups. | Add Stripe subscriptions + per-tenant quotas for document count, file size, and AI queries. |
