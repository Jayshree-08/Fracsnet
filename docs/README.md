# ClariDue Documentation Index

This `docs/` folder documents the full ClariDue system architecture, current production-readiness audit, step-by-step improvement roadmap, and deployment runbook to take ClariDue from local MVP/demo to a real production SaaS platform for companies.

## Reading Order

1. **[ARCHITECTURE.md](ARCHITECTURE.md)** — How ClariDue works today: multi-agent orchestration, database schema (18 models), API routers, document pipeline, and frontend routes.
2. **[PRODUCTION_READINESS_AUDIT.md](PRODUCTION_READINESS_AUDIT.md)** — Honest gap analysis comparing the current codebase against what is required for real companies and valid, non-demo reviews (rated `P0` / `P1` / `P2`).
3. **[STEP_BY_STEP_ROADMAP.md](STEP_BY_STEP_ROADMAP.md)** — Actionable Phase 0 → Phase 6 plan with exact files to update, concrete deliverables, and verification gates.
4. **[DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md)** — Production deployment checklist covering environment variables, PostgreSQL + Alembic, private object storage (S3/R2), live LLM configuration, Docker/cloud hosting, CI/CD, backups, monitoring, and rollback.
5. **[BETA_LAUNCH_PLAYBOOK.md](BETA_LAUNCH_PLAYBOOK.md)** — Phase 5 beta rollout checklist for piloting ClariDue with 3–5 real companies and 1–2 CAs, feedback scorecard, golden eval protocol, and public launch go/no-go criteria.

## Related Project Files

- [Project README](../README.md) — Quick local setup and overview.
- [Backend Settings](../backend/app/config.py) — Environment variables and production `SECRET_KEY` check.
- [Backend Entry Point](../backend/app/main.py) — FastAPI app, CORS, startup seeding, and `/api/health`.
- [Backend Models](../backend/app/models.py) — SQLAlchemy schema definitions.
- [Frontend Entry Point](../frontend/src/App.tsx) — React Router routes and auth/admin guards.
