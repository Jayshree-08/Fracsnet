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
    "Pre-revenue": 0.0,
    "Under $1M / £1M": 500_000.0,
    "$1M - $5M": 2_500_000.0,
    "$5M - $25M": 12_000_000.0,
    "$25M - $100M": 50_000_000.0,
    "$100M+": 120_000_000.0,
}

REVENUE_RANGE_BOUNDS: Dict[str, tuple] = {
    "Pre-revenue": (0.0, 0.0),
    "Under $1M / £1M": (0.0, 1_000_000.0),
    "$1M - $5M": (1_000_000.0, 5_000_000.0),
    "$5M - $25M": (5_000_000.0, 25_000_000.0),
    "$25M - $100M": (25_000_000.0, 100_000_000.0),
    "$100M+": (100_000_000.0, None),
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
        gaps = db.query(GapFinding).filter(
            GapFinding.assessment_id == assessment.id, GapFinding.is_resolved == False
        ).all()

        readiness_score = score.overall_score if score else assessment.current_score
        profile_currency = "GBP" if profile and profile.country == "United Kingdom" else "USD"

        # 1. Aggregate real extracted financial metrics from uploaded docs
        extracted_financials = self._aggregate_doc_metrics(docs, profile_currency)
        currency = extracted_financials.get("currency", profile_currency)
        if currency not in ("GBP", "USD"):
            currency = profile_currency
        sym = "£" if currency == "GBP" else "$"
        revenue_source = "Extracted from uploaded documents"
        annual_revenue = extracted_financials.get("annual_revenue")

        if not annual_revenue and profile:
            annual_revenue = REVENUE_RANGE_MIDPOINTS.get(profile.annual_revenue_range)
            revenue_source = f"Profile estimate ({profile.annual_revenue_range}) — upload financial statements for exact doc-grounded valuation"
        elif annual_revenue:
            revenue_source = "Extracted from uploaded documents: " + ", ".join(extracted_financials.get("annual_revenue_sources", []))
        if any(c["metric"] == "annual_revenue" for c in extracted_financials.get("conflicts", [])):
            annual_revenue = None
            revenue_source = "Multiple revenue figures for the same or unclear reporting period — reconcile before valuation"
        if extracted_financials.get("revenue_currency_conflict"):
            annual_revenue = None
            revenue_source = "Revenue currency is mixed or unsupported across uploaded documents — reconcile before valuation"

        # 2. Document Depth & Data Level Intelligence
        doc_intelligence = self._build_doc_level_intelligence(docs, questions, profile, assessment)

        # 3. True Value & 1x-2x Valuation Analysis
        valuation = self._calculate_valuation(
            annual_revenue=annual_revenue or 0.0,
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
            gaps=gaps,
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
        agg: Dict = {"currency": default_currency, "sources": [], "conflicts": []}
        candidates: Dict[str, List] = {}
        revenue_currencies = set()
        revenue_evidence = []
        for d in docs:
            if d.processing_status != "Processed":
                continue
            m = d.extracted_metrics or {}
            if not m:
                continue
            agg["sources"].append(d.filename)
            for k in ("annual_revenue", "deferred_revenue", "debt", "ebitda", "gross_margin_pct", "cash_runway_months"):
                if k in m and m[k] is not None:
                    candidates.setdefault(k, []).append((
                        float(m[k]), d.filename,
                        m.get("annual_revenue_period") if k == "annual_revenue" else None,
                        m.get("currency") if k == "annual_revenue" else None,
                        m.get("annual_revenue_evidence") if k == "annual_revenue" else None,
                    ))
        for key, values in candidates.items():
            selected_values = values
            if key == "annual_revenue" and len(values) > 1 and all(v[2] is not None for v in values):
                latest_period = max(v[2] for v in values)
                selected_values = [v for v in values if v[2] == latest_period]
            nums = [v[0] for v in selected_values]
            if max(nums) - min(nums) <= max(1.0, max(abs(n) for n in nums) * 0.05):
                agg[key] = nums[-1]
                agg[f"{key}_sources"] = [v[1] for v in selected_values]
                if key == "annual_revenue":
                    revenue_currencies = {v[3] for v in selected_values if v[3]}
                    revenue_evidence = [{"source": v[1], "period": v[2], "excerpt": v[4]} for v in selected_values]
            else:
                agg["conflicts"].append({"metric": key, "values": [{"value": v[0], "source": v[1], "period": v[2]} for v in selected_values]})
        if len(revenue_currencies) == 1:
            agg["currency"] = next(iter(revenue_currencies))
            agg["revenue_currency_conflict"] = agg["currency"] not in ("USD", "GBP")
        elif len(revenue_currencies) > 1:
            agg["currency"] = "MIXED"
            agg["revenue_currency_conflict"] = True
        if revenue_evidence:
            agg["annual_revenue_evidence"] = revenue_evidence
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
        profile_revenue_range = REVENUE_RANGE_BOUNDS.get(profile.annual_revenue_range) if profile else None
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
        revenue_low = profile_revenue_range[0] if profile_revenue_range and revenue_source.startswith("Profile estimate") else annual_revenue
        revenue_high = profile_revenue_range[1] if profile_revenue_range and revenue_source.startswith("Profile estimate") else annual_revenue
        valuation_range_low = max(0.0, round((revenue_low * mults["low"] * quality_adj * readiness_factor) - debt, 0))
        valuation_range_high = max(0.0, round((revenue_high * mults["high"] * quality_adj * readiness_factor) - debt, 0)) if revenue_high is not None else None
        conservative_floor = valuation_range_low
        upside_2x_value = max(0.0, round(true_value * 2.0, 0))
        full_ready_value = max(0.0, round((annual_revenue * mults["high"] * quality_adj) - debt, 0))
        base_multiple_used = round(mults["base"] * quality_adj, 2)
        revenue_target_for_2x = (
            round(((true_value * 2) + debt) / max(base_multiple_used * readiness_factor, 0.01), 0)
            if annual_revenue > 0 and true_value > 0
            else None
        )

        # Compare against founder's expected valuation (if set) or headline ask
        expected = assessment.expected_valuation
        if annual_revenue <= 0 or true_value <= 0:
            stance = "Insufficient financial evidence"
            stance_badge = "Unavailable"
            stance_reason = "Upload or reconcile reliable annual revenue and debt figures before comparing an asking price to this estimate."
        elif expected and expected > 0:
            ratio = expected / max(true_value, 1.0)
            if ratio <= 1.15:
                stance = "Asking price is close to this internal estimate"
                stance_badge = "Within 15%"
                stance_reason = (
                    f"Your asking price ({sym}{expected:,.0f}) is within 15% of the indicative model estimate "
                    f"({sym}{true_value:,.0f}) based on a {sym}{annual_revenue:,.0f}/yr revenue basis. This is not evidence of market acceptance."
                )
            elif ratio <= 1.65:
                stance = "Asking price is above this internal estimate"
                stance_badge = "Above estimate"
                stance_reason = (
                    f"Your asking price ({sym}{expected:,.0f}) is higher than today's value ({sym}{true_value:,.0f}). "
                    "The gap is a model comparison only. Resolve the open evidence issues and obtain independent market advice before relying on a price."
                )
            else:
                stance = "Asking price is materially above this internal estimate"
                stance_badge = "Material gap"
                stance_reason = (
                    f"Your asking price ({sym}{expected:,.0f}) is {ratio:.1f}x this internal model estimate ({sym}{true_value:,.0f}). "
                    "This model cannot predict a buyer or investor response. Review the evidence, assumptions and comparable transactions with an adviser."
                )
        else:
            stance = "Enter Your Asking Price Below to Check If Investors Will Agree"
            stance_badge = "Ready to Check"
            stance_reason = (
                f"The current indicative estimate is {sym}{true_value:,.0f}. "
                f"The illustrative 2× scenario is {sym}{upside_2x_value:,.0f} and assumes revenue growth with the same multiple, readiness factor and debt; closing gaps alone does not produce that value."
            )

        return {
            "annual_revenue_basis": annual_revenue,
            "annual_revenue_range_low": profile_revenue_range[0] if profile_revenue_range and revenue_source.startswith("Profile estimate") else annual_revenue,
            "annual_revenue_range_high": profile_revenue_range[1] if profile_revenue_range and revenue_source.startswith("Profile estimate") else annual_revenue,
            "revenue_source": revenue_source,
            "calculation": "Revenue × industry revenue multiple × readiness adjustment − debt",
            "estimate_quality": "Document-based" if revenue_source.startswith("Extracted from uploaded documents") else ("Unavailable: conflicting evidence" if "revenue figures" in revenue_source or "currency" in revenue_source else ("Profile-range estimate" if annual_revenue > 0 else "Unavailable: revenue evidence needed")),
            "industry_multiple_range": f"{mults['low']}x – {mults['high']}x Revenue ({industry})",
            "base_multiple_used": round(mults["base"] * quality_adj, 2),
            "revenue_target_for_2x": revenue_target_for_2x,
            "readiness_adjustment_factor": readiness_factor,
            "debt_deducted": debt,
            "conservative_floor": conservative_floor,
            "valuation_range_low": valuation_range_low,
            "valuation_range_high": valuation_range_high,
            "valuation_range_basis": (
                "Profile revenue range × low/high industry multiples, adjusted for readiness and debt"
                if revenue_source.startswith("Profile estimate")
                else "Reported revenue × low/high industry multiples, adjusted for readiness and debt"
            ),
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
        gaps: List[GapFinding],
        currency: str,
        sym: str,
    ) -> Dict:
        target_raise = assessment.target_raise_amount
        default_use = {
            "Product & Engineering": 35.0,
            "Sales, GTM & Growth": 30.0,
            "Compliance, Audit & Legal Cleanup": 15.0,
            "Working Capital & Talent": 20.0,
        }
        use_plan = assessment.funding_use_plan if assessment.funding_use_plan else default_use

        true_val = valuation["true_risk_adjusted_value"]
        target_value = round(true_val * 2, 0) if true_val else None
        revenue_target = valuation.get("revenue_target_for_2x")
        priority = {"Critical": 0, "High": 1, "Medium": 2, "Low": 3}
        ordered_gaps = sorted(gaps, key=lambda g: (priority.get(g.severity, 4), g.title))
        roadmap_steps = [
            {
                "title": f"{g.severity}: {g.title}",
                "action": g.recommended_resolution,
                "evidence": g.required_document,
                "category": g.category,
                "question_code": g.question_code,
            }
            for g in ordered_gaps[:5]
        ]
        if not roadmap_steps:
            roadmap_steps = [{
                "title": "Maintain the verified data room",
                "action": "Keep source financial statements current and reconcile future reporting periods before sharing with investors or buyers.",
                "evidence": "Current financial statements and supporting schedules",
                "category": "Financial Due Diligence",
                "question_code": None,
            }]

        return {
            "is_fundraising_frozen": bool(assessment.is_fundraising_frozen),
            "freeze_reason": assessment.freeze_reason or "Not marked frozen — planning proactive capital deployment.",
            "target_raise_amount": target_raise,
            "roadmap_steps": roadmap_steps,
            "two_x_scenario": {
                "target_value": target_value,
                "current_annual_revenue": valuation.get("annual_revenue_basis"),
                "required_annual_revenue": revenue_target,
                "additional_annual_revenue_required": (
                    max(0.0, round(revenue_target - valuation["annual_revenue_basis"], 0))
                    if revenue_target is not None and valuation.get("annual_revenue_basis") is not None
                    else None
                ),
                "revenue_multiple_required": (
                    round(revenue_target / valuation["annual_revenue_basis"], 2)
                    if revenue_target is not None and valuation.get("annual_revenue_basis", 0) > 0
                    else None
                ),
                "assumption": "Illustrative scenario only: current industry multiple, readiness factor and debt are held constant; no probability or timeline is implied.",
            },
            "funding_use_plan": use_plan,
            "allocated_amounts": {
                k: round((float(v) / 100.0) * (target_raise or 0.0), 0) for k, v in use_plan.items()
            },
            "trajectory": [
                {
                    "stage": "Current estimate",
                    "readiness_pct": readiness_score,
                    "estimated_value": true_val,
                    "note": "Based on the current evidence and stated assumptions.",
                },
                {
                    "stage": "Close readiness gaps",
                    "readiness_pct": readiness_score,
                    "estimated_value": true_val,
                    "note": "Evidence quality may improve; no automatic valuation uplift is assumed.",
                },
                {
                    "stage": "Reach scenario revenue target",
                    "readiness_pct": readiness_score,
                    "estimated_value": target_value or 0,
                    "note": "Assumes revenue reaches the calculated target while multiple, readiness factor and debt stay constant.",
                },
                {
                    "stage": "Illustrative 2× target",
                    "readiness_pct": readiness_score,
                    "estimated_value": target_value or 0,
                    "note": f"Revenue required under unchanged assumptions: {sym}{revenue_target:,.0f}/yr" if revenue_target else "Add reliable revenue evidence to calculate this scenario.",
                },
            ],
        }

    def _estimate_transaction_costs(
        self, profile, assessment: Assessment, currency: str, sym: str
    ) -> Dict:
        size = profile.company_size if profile else "Startup"
        country = profile.country if profile else "United States"
        accountant_role = "Chartered Accountant" if country == "United Kingdom" else "CPA"
        purpose = assessment.transaction_purpose
        mult = {"Startup": 1.0, "Small": 1.3, "Medium": 2.2, "Large": 3.8}.get(size, 1.0)
        if purpose in ("Acquisition", "Merger"):
            mult *= 1.35

        stages = [
            {
                "stage": "Stage 1: Internal Readiness & Data Room Prep",
                "timeline_weeks": "1–2 weeks",
                "owner": "Founder / Finance Lead + ClariDue",
                "activities": "Generate tailored checklist, index financial/legal docs, resolve summary-only gaps.",
                "estimated_cost_low": round(500 * mult, -2),
                "estimated_cost_high": round(1500 * mult, -2),
            },
            {
                "stage": "Stage 2: CA / Financial Audit & Tax Clearance",
                "timeline_weeks": "2–4 weeks",
                "owner": accountant_role,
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
                "activities": "Definitive SPA/SHA execution, applicable local corporate and regulatory filings, funds transfer, and board setup.",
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
            "estimate_basis": "Illustrative planning range in the company profile currency, scaled only by company size and transaction type; it is not country-calibrated and is not a provider quote.",
            "note": "Excludes success or brokerage fees, taxes, filing fees, and unusual regulatory or cross-border work. Obtain local adviser quotes before budgeting.",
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
            investor_verdict = "Readiness indicators support proceeding to diligence review"
        elif readiness_score >= 50:
            investor_verdict = "Resolve critical gaps and obtain primary evidence before diligence"
        else:
            investor_verdict = "Material readiness gaps remain; fundraising outcome cannot be inferred"

        return {
            "founder_view": {
                "headline": f"Readiness {readiness_score}% | Target: {assessment.transaction_purpose}",
                "strengths": [
                    f"{doc_intelligence['substantiated_count']} primary substantiated document(s) indexed",
                    (f"Indicative risk-adjusted value: {valuation['true_risk_adjusted_value']:,.0f}"
                     if valuation["annual_revenue_basis"] > 0 else "No reliable annual revenue basis for valuation yet"),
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
