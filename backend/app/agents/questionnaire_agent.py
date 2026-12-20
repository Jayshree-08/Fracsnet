import logging
from datetime import datetime, timezone
from typing import Dict, List
from sqlalchemy.orm import Session

from ..data.question_bank import QUESTION_BANK
from ..models import Assessment, Company, CompanyProfile, Question, Questionnaire
from .llm_provider import get_llm_provider, try_parse_json

logger = logging.getLogger(__name__)


class QuestionnaireGenerationAgent:
    """
    Agent 1: Selects and tailors due diligence questions based on
    country, industry, company size, age, business model, and transaction purpose.
    """

    def generate_for_assessment(
        self,
        db: Session,
        company: Company,
        profile: CompanyProfile,
        assessment: Assessment,
    ) -> Questionnaire:
        existing = (
            db.query(Questionnaire)
            .filter(Questionnaire.assessment_id == assessment.id)
            .first()
        )
        if existing:
            # A generated questionnaire owns answers and evidence. Never delete it
            # implicitly; a new scope belongs to a new assessment/version.
            return existing

        llm = get_llm_provider()
        selected = self._select_applicable_questions(profile, assessment)
        tailored_notes = self._tailor_context_summary(company, profile, assessment, selected, llm)

        questionnaire = Questionnaire(
            assessment_id=assessment.id,
            generation_mode=llm.mode_label,
            customization_summary=tailored_notes,
        )
        db.add(questionnaire)
        db.flush()

        for item in selected:
            country_ctx = ""
            if isinstance(item.get("country_context"), dict):
                country_ctx = item["country_context"].get(profile.country, "")
            industry_ctx = ""
            if isinstance(item.get("industry_context"), dict):
                industry_ctx = item["industry_context"].get(profile.industry, "")

            requirement_type = self._resolve_requirement_type(item, profile, assessment)
            importance = self._resolve_importance(item, profile, assessment)

            q = Question(
                questionnaire_id=questionnaire.id,
                question_code=item["code"],
                text=item["text"],
                category=item["category"],
                description=item["description"],
                importance=importance,
                requirement_type=requirement_type,
                applicable=True,
                expected_documents=item.get("expected_documents", []),
                country_context=country_ctx,
                industry_context=industry_ctx,
                status="Pending",
                is_custom=False,
            )
            db.add(q)

        # Optional live LLM dynamic bonus question when live key is configured
        if llm.mode_label == "live_llm":
            extra = self._generate_live_llm_bonus_questions(company, profile, assessment, llm)
            for idx, ex in enumerate(extra, start=1):
                db.add(
                    Question(
                        questionnaire_id=questionnaire.id,
                        question_code=f"AI-{idx:03d}",
                        text=ex.get("text", "Additional tailored compliance check"),
                        category=ex.get("category", "Corporate Governance"),
                        description=ex.get("description", "AI-tailored question based on company context."),
                        importance=ex.get("importance", "Medium"),
                        requirement_type=ex.get("requirement_type", "Recommended"),
                        applicable=True,
                        expected_documents=ex.get("expected_documents", []),
                        country_context=f"Tailored for {profile.country}",
                        industry_context=f"Tailored for {profile.industry} ({assessment.transaction_purpose})",
                        status="Pending",
                        is_custom=True,
                    )
                )

        assessment.status = "active"
        db.commit()
        db.refresh(questionnaire)
        return questionnaire

    def _select_applicable_questions(
        self,
        profile: CompanyProfile,
        assessment: Assessment,
    ) -> List[Dict]:
        selected: List[Dict] = []
        for item in QUESTION_BANK:
            countries = item.get("countries", ["All"])
            industries = item.get("industries", ["All"])
            sizes = item.get("sizes", ["All"])
            purposes = item.get("purposes", ["All"])

            if "All" not in countries and profile.country not in countries:
                continue
            if "All" not in industries and profile.industry not in industries:
                continue
            if "All" not in sizes and profile.company_size not in sizes:
                continue
            if "All" not in purposes and assessment.transaction_purpose not in purposes:
                continue

            selected.append(item)

        # Startup/age nuance: if company is established <= 2 years ago, add a note or adjust
        company_age = max(0, datetime.now(timezone.utc).year - profile.year_established)
        if company_age < 2:
            # Make FIN-002 (independent audit) Recommended for brand new startups unless M&A
            for q in selected:
                if q["code"] == "FIN-002" and assessment.transaction_purpose not in ("Acquisition", "Merger"):
                    q = dict(q)
        return selected

    def _resolve_requirement_type(
        self, item: Dict, profile: CompanyProfile, assessment: Assessment
    ) -> str:
        if item.get("base_requirement") == "Mandatory":
            # Startup/Small exception for formal audit if early fundraising
            if (
                item["code"] == "FIN-002"
                and profile.company_size in ("Startup", "Small")
                and assessment.transaction_purpose not in ("Acquisition", "Merger")
            ):
                return "Recommended"
            return "Mandatory"

        if profile.company_size in item.get("mandatory_for_sizes", []):
            return "Mandatory"
        if profile.industry in item.get("mandatory_for_industries", []):
            return "Mandatory"
        if assessment.transaction_purpose in item.get("mandatory_for_purposes", []):
            return "Mandatory"
        return "Recommended"

    def _resolve_importance(
        self, item: Dict, profile: CompanyProfile, assessment: Assessment
    ) -> str:
        imp = item.get("importance", "Medium")
        # Elevate cap table & IP to Critical during Fundraising / Acquisition
        if assessment.transaction_purpose in ("Fundraising", "Acquisition", "Merger"):
            if item["code"] in ("GOV-001", "LEG-002", "LEG-003", "FIN-003", "FIN-004"):
                return "Critical"
        return imp

    def _tailor_context_summary(
        self,
        company: Company,
        profile: CompanyProfile,
        assessment: Assessment,
        selected: List[Dict],
        llm,
    ) -> str:
        age = max(0, datetime.now(timezone.utc).year - profile.year_established)
        mandatory_count = sum(
            1
            for q in selected
            if self._resolve_requirement_type(q, profile, assessment) == "Mandatory"
        )
        base_summary = (
            f"Customized {len(selected)}-question diligence scope ({mandatory_count} mandatory) "
            f"for {company.name}: a {profile.company_size.lower()}-sized {profile.industry} "
            f"business ({age} yrs old, {profile.employee_count} employees) in the {profile.country}, "
            f"preparing for {assessment.transaction_purpose} ({assessment.expected_timeline})."
        )
        if llm.mode_label == "live_llm":
            try:
                resp = llm.complete(
                    "You are a corporate due diligence architect. Write a concise 2-sentence tailoring rationale.",
                    [{"role": "user", "content": base_summary}],
                )
                return resp.strip()
            except Exception as exc:
                logger.warning("Live LLM tailoring summary failed: %s", exc)
                return f"[Rule-based summary — live AI summary unavailable] {base_summary}"
        return f"[Demo AI Mode] {base_summary}"

    def _generate_live_llm_bonus_questions(
        self,
        company: Company,
        profile: CompanyProfile,
        assessment: Assessment,
        llm,
    ) -> List[Dict]:
        prompt = (
            f"Company: {company.name}, Country: {profile.country}, Industry: {profile.industry}, "
            f"Size: {profile.company_size}, Model: {profile.business_model}, "
            f"Purpose: {assessment.transaction_purpose}, Context: {assessment.additional_context or 'None'}. "
            "Generate 2 extra highly specific due diligence questions as JSON array: "
            '[{"text": "...", "category": "...", "description": "...", "importance": "High", "requirement_type": "Recommended", "expected_documents": ["..."]}].'
        )
        try:
            raw = llm.complete("Return only valid JSON array.", [{"role": "user", "content": prompt}])
            parsed = try_parse_json(raw)
            if isinstance(parsed, list):
                return parsed[:2]
        except Exception as exc:
            logger.warning("Live LLM bonus question generation failed: %s", exc)
        return []
