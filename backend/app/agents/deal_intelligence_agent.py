from typing import Dict, List
from sqlalchemy.orm import Session

from ..models import Assessment, Company, Document, GapFinding, Question, Questionnaire, Score


INDUSTRY_MULTIPLES: Dict[str, Dict[str, float]] = {
    "Software / IT": {"low": 3.5, "base": 5.5, "high": 8.0},
    "Finance": {"low": 2.0, "base": 3.5, "high": 5.0},
    "Healthcare": {"low": 2.2, "base": 3.8, "high": 5.5},
    "Manufacturing": {"low": 1.0, "base": 1.8, "high": 2.6},
    "Retail / E-commerce": {"low": 0.8, "base": 1.4, "high": 2.2},
}

REVENUE_RANGE_MIDPOINTS: Dict[str, float] = {
    "Pre-revenue": 150_000.0,
    "Under $1M / £1M": 500_000.0,
    "$1M - $5M": 2_500_000.0,
    "$5M - $25M": 12_000_000.0,
    "$25M - $100M": 50_000_000.0,
    "$100M+": 120_000_000.0,
}


class DealIntelligenceAgent:
    """
    Computes document substantiation depth, extracted financial metrics,
    risk-adjusted true valuation vs 1x-2x upside, funding allocation recovery plan,
    complete transaction journey costs/charges, and Founder vs Investor views.
    """

    def analyze(self, db: Session, company: Company, assessment: Assessment) -> Dict:
        profile = company.profile
        docs = db.query(Document).filter(Document.company_id == company.id).all()
        score = (
            db.query(Score)
            .filter(Score.assessment_id == assessment.id)
            .order_by(Score.id.desc())
            .first()
        )
        questionnaire = (
            db.query(Questionnaire)
            .filter(Questionnaire.assessment_id == assessment.id)
            .first()
        )
        questions = (
            db.query(Question)
            .filter(Question.questionnaire_id == questionnaire.id)
            .all()
            if questionnaire
            else []
        )
        gaps = db.query(GapFinding).filter(GapFinding.assessment_id == assessment.id).all()

        readiness_score = score.overall_score if score else assessment.current_score
        currency = "GBP" if profile and profile.country == "United Kingdom" else "USD"
        sym = "£" if currency == "GBP" else "$"

        # 1. Aggregate real extracted financial metrics from uploaded docs
        extracted_financials = self._aggregate_doc_metrics(docs, currency)
        revenue_source = "Extracted from uploaded documents"
        annual_revenue = extracted_financials.get("annual_revenue")

        if not annual_revenue and profile:
            annual_revenue = REVENUE_RANGE_MIDPOINTS.get(profile.annual_revenue_range, 1_500_000.0)
            revenue_source = f"Profile estimate ({profile.annual_revenue_range}) — upload financial statements for exact doc-grounded valuation"

        # 2. Document Depth & Data Level Intelligence
        doc_intelligence = self._build_doc_level_intelligence(docs, questions, profile, assessment)

        # 3. True Value & 1x-2x Valuation Analysis
        valuation = self._calculate_valuation(
            annual_revenue=annual_revenue,
            revenue_source=revenue_source,
            extracted_financials=extracted_financials,
            profile=profile,
            assessment=assessment,
            readiness_score=readiness_score,
            gaps=gaps,
            doc_intelligence=doc_intelligence,
            currency=currency,
            sym=sym,
        )

        # 4. Funding Plan & Freeze Recovery Trajectory
        funding_journey = self._build_funding_journey(
            assessment=assessment,
            readiness_score=readiness_score,
            valuation=valuation,
            currency=currency,
            sym=sym,
        )

        # 5. Complete Transaction Process, Costs & Charges
        transaction_costs = self._estimate_transaction_costs(
            profile=profile,
            assessment=assessment,
            currency=currency,
            sym=sym,
        )

        # 6. Founder vs Investor Perspective
        perspectives = self._build_founder_investor_perspectives(
            readiness_score=readiness_score,
            gaps=gaps,
            doc_intelligence=doc_intelligence,
            valuation=valuation,
            assessment=assessment,
        )

        return {
            "company_name": company.name,
            "currency": currency,
            "currency_symbol": sym,
            "readiness_score": readiness_score,
            "extracted_financials": extracted_financials,
            "document_intelligence": doc_intelligence,
            "valuation": valuation,
            "funding_journey": funding_journey,
            "transaction_costs": transaction_costs,
            "perspectives": perspectives,
        }

    def _aggregate_doc_metrics(self, docs: List[Document], default_currency: str) -> Dict:
        agg: Dict = {"currency": default_currency, "sources": []}
        for d in docs:
            m = d.extracted_metrics or {}
            if not m:
                continue
            agg["sources"].append(d.filename)
            for k in ("annual_revenue", "deferred_revenue", "debt", "ebitda", "gross_margin_pct", "cash_runway_months"):
                if k in m and m[k] is not None and k not in agg:
                    agg[k] = m[k]
        return agg

    def _build_doc_level_intelligence(
        self, docs: List[Document], questions: List[Question], profile, assessment: Assessment
    ) -> Dict:
        applicable = [q for q in questions if q.applicable and q.status != "Non-applicable"]
        expected_doc_slots = sum(len(q.expected_documents or []) for q in applicable)
        uncovered_qs = [q for q in applicable if q.status in ("Pending", "Critical Missing")]
        missing_doc_slots = sum(len(q.expected_documents or []) for q in uncovered_qs)

        substantiated_docs = [d for d in docs if d.substantiation_level == "Substantiated"]
        summary_docs = [d for d in docs if d.substantiation_level == "Summary-Only"]
        insufficient_docs = [d for d in docs if d.substantiation_level == "Insufficient"]
        avg_depth = (
            round(sum((d.depth_score or 0.0) for d in docs) / len(docs), 1)
            if docs
            else 0.0
        )

        size = profile.company_size if profile else "Startup"
        purpose = assessment.transaction_purpose
        if size in ("Medium", "Large") or purpose in ("Acquisition", "Merger"):
            required_data_level = "Institutional / Audit-Grade Data Room (Level 3)"
            level_requirements = [
                "2–3 years audited financial statements (GAAP / FRS 102) in PDF/XLSX",
                "Signed customer/supplier MSAs, lease deeds & fixed asset schedules",
                "Official IRS/HMRC tax transcripts & 3-year filed returns",
                "SOC 2 / ISO 27001 / HSE / Environmental compliance certificates",
            ]
        else:
            required_data_level = "Venture / Seed-Series A Diligence Package (Level 2)"
            level_requirements = [
                "P&L, Balance Sheet & 18–36 month cash runway model (XLSX/CSV/PDF)",
                "Reconciled Cap Table, SAFE/Equity docs & 409A/EMI valuation",
                "Executed Founder/Contractor IP Assignments (PIIA) & Incorporation certificate",
                "Tax filings, privacy policy, and security/OSS compliance evidence",
            ]

        return {
            "required_data_level": required_data_level,
            "level_requirements": level_requirements,
            "uploaded_count": len(docs),
            "substantiated_count": len(substantiated_docs),
            "summary_only_count": len(summary_docs),
            "insufficient_count": len(insufficient_docs),
            "average_depth_score": avg_depth,
            "total_expected_document_items": expected_doc_slots,
            "remaining_missing_document_items": missing_doc_slots,
            "questions_needing_evidence": len(uncovered_qs),
            "verdict": (
                "Primary Evidence Verified"
                if docs and len(substantiated_docs) == len(docs) and len(uncovered_qs) == 0
                else "Primary Substantiation Incomplete — Summary or Missing Docs Detected"
            ),
        }

    def _calculate_valuation(
        self,
        annual_revenue: float,
        revenue_source: str,
        extracted_financials: Dict,
        profile,
        assessment: Assessment,
        readiness_score: float,
        gaps: List[GapFinding],
        doc_intelligence: Dict,
        currency: str,
        sym: str,
    ) -> Dict:
        industry = profile.industry if profile else "Software / IT"
        mults = INDUSTRY_MULTIPLES.get(industry, {"low": 2.0, "base": 3.5, "high": 5.5})

        margin = extracted_financials.get("gross_margin_pct")
        debt = extracted_financials.get("debt", 0.0) or 0.0

        # Adjust multiple slightly for gross margin quality if extracted
        quality_adj = 1.0
        if margin is not None:
            if margin >= 70:
                quality_adj = 1.12
            elif margin < 40:
                quality_adj = 0.85

        # Readiness risk discount / premium
        critical_gaps = sum(1 for g in gaps if g.severity == "Critical")
        summary_penalty = 0.08 if doc_intelligence["summary_only_count"] > 0 and doc_intelligence["substantiated_count"] == 0 else 0.0

        if readiness_score >= 85 and critical_gaps == 0:
            readiness_factor = 1.05 - summary_penalty
        elif readiness_score >= 60:
            readiness_factor = 0.85 - summary_penalty
        elif readiness_score >= 30:
            readiness_factor = 0.70 - summary_penalty
        else:
            readiness_factor = 0.58 - summary_penalty
        readiness_factor = max(0.45, round(readiness_factor, 2))

        gross_base_ev = annual_revenue * mults["base"] * quality_adj
        true_value = max(0.0, round((gross_base_ev * readiness_factor) - debt, 0))
        conservative_floor = max(0.0, round((annual_revenue * mults["low"] * readiness_factor) - debt, 0))
        upside_2x_value = max(0.0, round(true_value * 1.85, 0))
        full_ready_value = max(0.0, round((annual_revenue * mults["high"] * quality_adj) - debt, 0))

        # Compare against founder's expected valuation (if set) or headline ask
        expected = assessment.expected_valuation
        if expected and expected > 0:
            ratio = expected / max(true_value, 1.0)
            if ratio <= 1.15:
                stance = "Agree — Valuation Supported by Current Metrics & Readiness"
                stance_badge = "Agree"
                stance_reason = (
                    f"Founder expectation ({sym}{expected:,.0f}) aligns with true risk-adjusted value "
                    f"({sym}{true_value:,.0f}) based on {sym}{annual_revenue:,.0f} revenue."
                )
            elif ratio <= 1.65:
                stance = "Partial Agree (1.2x–1.6x Premium) — Conditional on Closing Diligence Gaps"
                stance_badge = "Conditional"
                stance_reason = (
                    f"Founder expectation ({sym}{expected:,.0f}) is {ratio:.2f}x current true value ({sym}{true_value:,.0f}). "
                    "Closing critical gaps & uploading primary financials can justify up to 1.85x–2.0x upside."
                )
            else:
                stance = "Disagree (Diligence Haircut Likely) — Expectation Exceeds Supported Range"
                stance_badge = "Discount Risk"
                stance_reason = (
                    f"Founder expectation ({sym}{expected:,.0f}) is {ratio:.2f}x current risk-adjusted value ({sym}{true_value:,.0f}). "
                    "Investors/acquirers will likely apply a diligence haircut until primary proof and revenue traction improve."
                )
        else:
            low_up, high_up = sorted([full_ready_value, upside_2x_value])
            stance = "Base True Value Established — Up to 1.85x–2.0x Upside Post-Readiness"
            stance_badge = "Calculated"
            stance_reason = (
                f"At {readiness_score}% readiness (risk factor {readiness_factor}x), true risk-adjusted value is "
                f"{sym}{true_value:,.0f}. Closing remaining gaps unlocks {sym}{low_up:,.0f}–{sym}{high_up:,.0f}."
            )

        return {
            "annual_revenue_basis": annual_revenue,
            "revenue_source": revenue_source,
            "industry_multiple_range": f"{mults['low']}x – {mults['high']}x Revenue ({industry})",
            "base_multiple_used": round(mults["base"] * quality_adj, 2),
            "readiness_adjustment_factor": readiness_factor,
            "debt_deducted": debt,
            "conservative_floor": conservative_floor,
            "true_risk_adjusted_value": true_value,
            "full_readiness_value": full_ready_value,
            "upside_2x_potential": upside_2x_value,
            "founder_expected_valuation": expected,
            "stance": stance,
            "stance_badge": stance_badge,
            "stance_reason": stance_reason,
            "disclaimer": "Indicative financial estimate based on extracted/profile metrics and industry benchmarks; NOT a certified 409A valuation or fairness opinion.",
        }

    def _build_funding_journey(
        self,
        assessment: Assessment,
        readiness_score: float,
        valuation: Dict,
        currency: str,
        sym: str,
    ) -> Dict:
        target_raise = assessment.target_raise_amount or round(valuation["true_risk_adjusted_value"] * 0.2, -4) or 1_000_000.0
        default_use = {
            "Product & Engineering": 35.0,
            "Sales, GTM & Growth": 30.0,
            "Compliance, Audit & Legal Cleanup": 15.0,
            "Working Capital & Talent": 20.0,
        }
        use_plan = assessment.funding_use_plan if assessment.funding_use_plan else default_use

        true_val = valuation["true_risk_adjusted_value"]
        post_fix_score = min(98.0, max(readiness_score, round(readiness_score + (100.0 - readiness_score) * 0.75, 1)))
        post_raise_val = round(true_val * 1.45, 0)
        growth_18m_val = valuation["upside_2x_potential"]

        return {
            "is_fundraising_frozen": bool(assessment.is_fundraising_frozen),
            "freeze_reason": assessment.freeze_reason or "Not marked frozen — planning proactive capital deployment.",
            "target_raise_amount": target_raise,
            "funding_use_plan": use_plan,
            "allocated_amounts": {
                k: round((float(v) / 100.0) * target_raise, 0) for k, v in use_plan.items()
            },
            "trajectory": [
                {
                    "stage": "1. Current Assessment",
                    "readiness_pct": readiness_score,
                    "estimated_value": true_val,
                    "note": f"Current baseline ({sym}{true_val:,.0f})",
                },
                {
                    "stage": "2. Fix Gaps & Primary Docs",
                    "readiness_pct": post_fix_score,
                    "estimated_value": valuation["full_readiness_value"],
                    "note": "Diligence discount removed",
                },
                {
                    "stage": "3. Raise & Deploy Capital",
                    "readiness_pct": min(100.0, round(post_fix_score + 2.0, 1)),
                    "estimated_value": post_raise_val,
                    "note": f"+{sym}{target_raise:,.0f} deployed across GTM & Product",
                },
                {
                    "stage": "4. 12–18M Scale Expansion",
                    "readiness_pct": 100.0,
                    "estimated_value": growth_18m_val,
                    "note": "Up to ~1.85x–2x valuation expansion",
                },
            ],
        }

    def _estimate_transaction_costs(
        self, profile, assessment: Assessment, currency: str, sym: str
    ) -> Dict:
        size = profile.company_size if profile else "Startup"
        purpose = assessment.transaction_purpose
        mult = {"Startup": 1.0, "Small": 1.3, "Medium": 2.2, "Large": 3.8}.get(size, 1.0)
        if purpose in ("Acquisition", "Merger"):
            mult *= 1.35

        stages = [
            {
                "stage": "Stage 1: Internal Readiness & Data Room Prep",
                "timeline_weeks": "1–2 weeks",
                "owner": "Founder / Finance Lead + FRACSNET",
                "activities": "Generate tailored checklist, index financial/legal docs, resolve summary-only gaps.",
                "estimated_cost_low": round(500 * mult, -2),
                "estimated_cost_high": round(1500 * mult, -2),
            },
            {
                "stage": "Stage 2: CA / Financial Audit & Tax Clearance",
                "timeline_weeks": "2–4 weeks",
                "owner": "Chartered Accountant / CPA",
                "activities": "GAAP/FRS 102 financial statements review/audit, 409A/EMI valuation, tax arrears clearance.",
                "estimated_cost_low": round(3500 * mult, -2),
                "estimated_cost_high": round(9000 * mult, -2),
            },
            {
                "stage": "Stage 3: Corporate Legal, IP & Compliance Clean-up",
                "timeline_weeks": "2–3 weeks",
                "owner": "Corporate & IP Counsel",
                "activities": "PIIA/IP assignment remediation, cap table cleanup, customer MSA/change-of-control review, SOC 2/privacy.",
                "estimated_cost_low": round(4000 * mult, -2),
                "estimated_cost_high": round(12000 * mult, -2),
            },
            {
                "stage": "Stage 4: Investor / Buyer Confirmatory Diligence",
                "timeline_weeks": "3–6 weeks",
                "owner": "Deal Team + Data Room",
                "activities": "Q&A responses, buyer/VC financial & tech audit walkthrough, disclosure schedules.",
                "estimated_cost_low": round(2500 * mult, -2),
                "estimated_cost_high": round(7500 * mult, -2),
            },
            {
                "stage": "Stage 5: Closing, Filings & Post-Deal Governance",
                "timeline_weeks": "1–2 weeks",
                "owner": "Legal + Board",
                "activities": "Definitive SPA/SHA execution, regulatory/Companies House/Delaware filings, wire & board setup.",
                "estimated_cost_low": round(2000 * mult, -2),
                "estimated_cost_high": round(6000 * mult, -2),
            },
        ]

        total_low = sum(s["estimated_cost_low"] for s in stages)
        total_high = sum(s["estimated_cost_high"] for s in stages)
        return {
            "currency": currency,
            "currency_symbol": sym,
            "total_estimated_cost_low": total_low,
            "total_estimated_cost_high": total_high,
            "estimated_total_timeline": "9–17 weeks" if size in ("Medium", "Large") or purpose in ("Acquisition", "Merger") else "6–12 weeks",
            "stages": stages,
            "note": "Indicative advisory, audit, legal, and statutory filing ranges; excludes success/brokerage fees (typically 1%–5% if investment banker is engaged).",
        }

    def _build_founder_investor_perspectives(
        self,
        readiness_score: float,
        gaps: List[GapFinding],
        doc_intelligence: Dict,
        valuation: Dict,
        assessment: Assessment,
    ) -> Dict:
        critical_titles = [g.title for g in gaps if g.severity == "Critical"][:5]
        high_titles = [g.title for g in gaps if g.severity == "High"][:5]

        if readiness_score >= 80 and not critical_titles and doc_intelligence["summary_only_count"] == 0:
            investor_verdict = "Investable / Ready for Term Sheet Diligence"
        elif readiness_score >= 50:
            investor_verdict = "Conditional Interest — Resolve Critical Gaps & Primary Docs Before Closing"
        else:
            investor_verdict = "High Risk / Likely Fundraising Freeze Until Core Diligence Is Remediated"

        return {
            "founder_view": {
                "headline": f"Readiness {readiness_score}% | Target: {assessment.transaction_purpose}",
                "strengths": [
                    f"{doc_intelligence['substantiated_count']} primary substantiated document(s) indexed",
                    f"Estimated risk-adjusted value: {valuation['true_risk_adjusted_value']:,.0f}",
                ],
                "immediate_focus": critical_titles or high_titles or ["Maintain verified data room and download PDF Readiness Report"],
            },
            "investor_view": {
                "verdict": investor_verdict,
                "deal_breakers_count": len(critical_titles),
                "deal_breakers": critical_titles,
                "diligence_concerns": [
                    *(
                        [f"{doc_intelligence['summary_only_count']} document(s) are Summary-Only (require primary schedules/statements)"]
                        if doc_intelligence["summary_only_count"] > 0
                        else []
                    ),
                    *high_titles[:3],
                ],
                "valuation_stance": valuation["stance"],
            },
        }


deal_intelligence_agent = DealIntelligenceAgent()
