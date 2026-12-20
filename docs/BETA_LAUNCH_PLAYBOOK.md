# Phase 5 — Beta Launch Playbook (Real Pilot Companies)

This playbook guides your controlled beta rollout to **3–5 real pilot companies** and **1–2 real Chartered Accountants (CAs) / legal advisors** before opening public sign-ups.

---

## 1. Pre-Beta Technical Gate

Complete every item before inviting the first external company:

- [ ] Review and push Phases 2–4 changes to `main`; confirm GitHub Actions CI passes.
- [ ] Provision **staging** and **production** environments per [DEPLOYMENT_GUIDE.md](DEPLOYMENT_GUIDE.md).
- [ ] Configure managed **PostgreSQL**, run `alembic upgrade head`, and enable daily backups.
- [ ] Configure a private encrypted **S3 / Cloudflare R2** bucket (`STORAGE_BACKEND=s3`).
- [ ] Configure a live **LLM API key** (`LLM_PROVIDER`, `LLM_API_KEY`, `LLM_MODEL`) and verify `/api/health/ready` returns `ai_mode: "live_llm"` and `database: "ok"`.
- [ ] Run the automated smoke check against your live URL:
  ```bash
  python backend/scripts/smoke_check.py https://api.claridue.com --require-live-llm
  ```
- [ ] Confirm `SENTRY_DSN` captures a test exception and uptime alerts are active.
- [ ] Verify no fictional sample experts appear in production (`APP_ENV=production` disables auto-seeding).

---

## 2. Pilot Cohort Selection (Target: 3–5 Companies + 1–2 CAs)

Aim for diversity across jurisdictions and industries:

- 1–2 **Software / IT** startups preparing for Fundraising (US)
- 1 **Manufacturing** or **Retail / E-commerce** SME (UK or US)
- 1 **Healthcare** or **Finance** company (tests compliance-heavy questions)
- 1–2 real **CAs / Auditors / Corporate Lawyers** to review AI outputs side-by-side

---

## 3. Pilot Onboarding Flow

1. Share a short NDA / beta agreement confirming how uploaded files are stored, encrypted, and deleted on request.
2. Have each pilot founder:
   - Register and complete company onboarding (`/onboarding`).
   - Review the generated questionnaire and mark any irrelevant items **Non-applicable** with justification.
   - Upload 3–5 real documents (mix of financial statements, tax filings, contracts, cap table).
   - Inspect `Substantiated` vs `Summary-Only` badges and approve/edit AI-extracted answers.
   - Export the PDF Readiness Report and review Deal & Valuation + Clari AI citations.
3. Have a real CA/advisor independently score the same packet and compare findings against ClariDue.

---

## 4. Feedback Scorecard (Collect Weekly)

| Area | Question for Founder / CA | Target Bar for Public Launch |
| --- | --- | --- |
| Question relevance | Did any mandatory question feel clearly wrong for your company? | < 10% irrelevant mandatory items |
| Evidence accuracy | Did AI extract accurate quotes & numbers with correct page citations? | >= 90% grounded citations, 0 fabricated figures |
| Substantiation detection | Did thin write-ups correctly show `Summary-Only` and real packs `Substantiated`? | 100% on pilot packet checks |
| Gap & risk usefulness | Did ClariDue catch the top real risks the CA found? | >= 80% overlap on Critical/High risks |
| Performance & stability | Any upload timeouts, `5xx` errors, or UI crashes? | 0 data-loss bugs, < 1% failed uploads |
| Valuation & fees clarity | Were Deal & Valuation ranges and disclaimers easy to understand? | Plain-English rating >= 4/5 |

---

## 5. Golden Evaluation Dataset Protocol

Save **10–20 anonymized/synthetic company packets** (with expected metrics, expected `Substantiated`/`Summary-Only` grades, and key Critical gaps). Before changing any LLM model or prompt:

1. Run all packets through the current prompt and record accuracy.
2. Run all packets through the candidate prompt/model.
3. Ship the change **only** if accuracy improves or holds with zero regressions on critical risks or fabricated numbers.

---

## 6. Go / No-Go Criteria for Phase 6 (Public Launch)

- All **P0** items in [PRODUCTION_READINESS_AUDIT.md](PRODUCTION_READINESS_AUDIT.md) are closed.
- At least **3 pilot companies** completed onboarding → upload → approval → PDF export without manual DB fixes.
- At least **1 real CA** signed off that disclaimers, scores, and gap findings are responsible and useful.
- One backup restore drill into a fresh PostgreSQL database succeeded.
