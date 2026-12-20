# ClariDue Production Deployment Guide

This runbook explains how to deploy ClariDue safely for real companies using managed cloud services.

## 1. Recommended Production Topology

```mermaid
flowchart TB
    USER["Users (HTTPS)"] --> CDN["Frontend Hosting (Vercel / Cloudflare Pages / Nginx)"]
    CDN -->|"HTTPS /api/*"| WAF["Reverse Proxy / WAF + Rate Limiter (Cloudflare / ALB)"]
    WAF --> API["Backend API (FastAPI + Gunicorn/Uvicorn Workers)"]
    API --> PG[("Managed PostgreSQL + pgvector")]
    API --> REDIS[("Managed Redis (Queue + Rate Limit)")]
    API --> S3[("Private S3 / Cloudflare R2 Bucket (Encrypted)")]
    API --> WORKER["Background Worker (Celery / ARQ)"]
    WORKER --> PG
    WORKER --> S3
    WORKER --> LLM["Live LLM API (OpenAI / Gemini / Compatible)"]
    API --> LLM
    API --> MAIL["Transactional Email (Resend / SES / Postmark)"]
    API --> SENTRY["Sentry + Structured Logs"]
```

### Simple Managed Cloud Option (Fastest to Launch)
- **Frontend:** Vercel or Cloudflare Pages (builds `frontend/` → `dist/`).
- **Backend API + Worker:** Render, Railway, or Fly.io (containerized FastAPI + worker).
- **Database:** Managed PostgreSQL (Neon, Supabase Postgres, Railway Postgres, or AWS RDS) with daily backups enabled.
- **Redis:** Upstash Redis or managed Redis on Render/Railway.
- **Object Storage:** Cloudflare R2 or AWS S3 (private bucket, encryption at rest, versioning on).
- **DNS / TLS / WAF:** Cloudflare.

---

## 2. Environment Variables Checklist

### Backend (`production` — store in platform Secret Manager, never commit `.env`)

| Variable | Example / Requirement | Notes |
| --- | --- | --- |
| `APP_NAME` | `ClariDue` | Display name |
| `APP_ENV` | `production` | Activates strict production `SECRET_KEY` check in `config.py` |
| `SECRET_KEY` | `<random 64-char hex>` | Generate with `python -c "import secrets; print(secrets.token_hex(32))"` |
| `ALGORITHM` | `HS256` | JWT signing algorithm (or move to `RS256` when scaling) |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | `30` | Use short-lived tokens + refresh rotation in production |
| `DATABASE_URL` | `postgresql+psycopg://...` | Managed PostgreSQL with SSL (`sslmode=require`) |
| `REDIS_URL` | `rediss://...` | Required once Celery/ARQ worker & rate limiter are enabled |
| `S3_BUCKET` / `S3_REGION` / `S3_ENDPOINT` | Private bucket name | Required once local disk storage is replaced with S3/R2 |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | IAM least-privilege creds | Scope only to the ClariDue uploads bucket |
| `MAX_UPLOAD_MB` | `20` | Adjust per plan tier |
| `LLM_PROVIDER` | `openai` / `gemini` / etc. | Must **not** be `demo` for real company reviews |
| `LLM_API_KEY` | `<provider secret key>` | Set spend cap/budget alert on provider dashboard |
| `LLM_MODEL` | e.g. `gpt-4o-mini` | Pin explicit model version |
| `LLM_BASE_URL` | Provider API base URL | Must use `https://` |
| `CORS_ORIGINS` | `https://app.claridue.com` | Exact frontend origin(s), no wildcards |
| `SENTRY_DSN` | `<sentry backend dsn>` | Error monitoring |
| `EMAIL_API_KEY` / `EMAIL_FROM` | Transactional mail key | Verification & password reset emails |

### Frontend (Build-Time Variables)

| Variable | Example | Notes |
| --- | --- | --- |
| `VITE_API_URL` | `https://api.claridue.com` | Must point to HTTPS backend domain (empty only for local Vite proxy) |
| `VITE_SENTRY_DSN` | `<sentry frontend dsn>` | Client-side error monitoring |

---

## 3. Container Build & Process Commands

### Backend Build & Run (Example)
```bash
# Install dependencies
pip install --no-cache-dir -r backend/requirements.txt

# Run database migrations BEFORE starting new API version (once Alembic is added)
alembic upgrade head

# Start API server (production)
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 2 --proxy-headers
```

### Frontend Build
```bash
cd frontend
npm ci
npm run build
# Serve frontend/dist via Vercel / Cloudflare Pages / Nginx with SPA fallback to index.html
```

---

## 4. Database Migrations & Backup Policy

1. **Never rely on ad-hoc startup `ALTER TABLE` scripts in production.** Run `alembic upgrade head` as a dedicated release step before traffic switches to the new container.
2. **Backups:**
   - Enable automated **daily PostgreSQL snapshots** + **Point-in-Time Recovery (PITR)** (minimum 7–30 days retention).
   - Enable **S3/R2 object versioning** and lifecycle rules for deleted/replaced files.
   - Perform a documented **restore test** into a staging database at least once per quarter.

---

## 5. Pre-Launch Security & Smoke-Test Checklist

Run this checklist on **staging** first, then on **production** after every major release:

- [ ] `GET /api/health` returns `{"status": "ok", "app": "ClariDue", "ai_mode": "live_llm"}` (confirm **not** `"demo"`).
- [ ] HTTPS enforced everywhere (HTTP redirects to HTTPS; HSTS enabled).
- [ ] `CORS_ORIGINS` contains only your real frontend domain(s).
- [ ] Register a brand-new test company account → verify email → complete onboarding.
- [ ] Confirm dynamic questionnaire generates properly for both US and UK profiles.
- [ ] Upload a real PDF, a scanned PDF (OCR), an XLSX, and a thin summary DOCX → confirm background processing completes and `Substantiated` vs `Summary-Only` badges match reality.
- [ ] Confirm AI answers show exact source citations and remain `Needs Review` until approved.
- [ ] Confirm approving answers recalculates score, gaps, recommendations, and deal valuation.
- [ ] Export the PDF readiness report and verify layout, score, and citations.
- [ ] Ask Clari AI a question citing an uploaded file and test a confirmation-gated action.
- [ ] Verify a second test company **cannot** access the first company's documents, questions, chat, or report (`403` / `404`).
- [ ] Verify `/admin` rejects non-admin accounts (`403`) and loads cleanly for an admin account.
- [ ] Verify Sentry receives a test exception and uptime alert fires when `/api/health/ready` is simulated down.
- [ ] Delete all synthetic test companies/files from production after smoke testing.

---

## 6. Rollback Plan

1. **App / API rollback:** Re-deploy the previous immutable container image tag / Vercel deployment.
2. **Database rollback:** Prefer forward-compatible migrations (add new nullable columns first, deploy code, drop old columns in a later release). Only run `alembic downgrade` or restore from snapshot if data integrity requires it.
3. **LLM outage fallback:** If the primary LLM provider has an outage, fail gracefully with clear `"AI review temporarily unavailable — retry queued"` messaging (do **not** silently show fake Demo Mode answers to paying companies).
4. **Incident record:** Log root cause, affected time window, fix PR, and follow-up test in your issue tracker.
