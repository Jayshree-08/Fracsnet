from datetime import datetime
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


# --- Auth & User ---
class UserRegister(BaseModel):
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=6, max_length=128)


class UserLogin(BaseModel):
    email: EmailStr
    password: str


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    email: str
    full_name: str
    role: str
    company_id: Optional[int] = None
    created_at: datetime


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# --- Company & Onboarding ---
class OnboardingRequest(BaseModel):
    company_name: str = Field(min_length=2, max_length=200)
    country: str  # United States | United Kingdom
    industry: str  # Finance | Manufacturing | Healthcare | Software / IT | Retail / E-commerce
    company_size: str  # Startup | Small | Medium | Large
    year_established: int = Field(ge=1800, le=2026)
    employee_count: int = Field(ge=1, le=5000000)
    annual_revenue_range: str
    business_model: str = Field(min_length=2, max_length=255)
    website: Optional[str] = None
    transaction_purpose: str  # Fundraising | Merger | Acquisition | Investment readiness | General business assessment
    expected_timeline: str
    additional_context: Optional[str] = None


class CompanyProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    company_id: int
    country: str
    industry: str
    company_size: str
    year_established: int
    employee_count: int
    annual_revenue_range: str
    business_model: str
    website: Optional[str] = None
    updated_at: datetime


class CompanyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    created_at: datetime
    profile: Optional[CompanyProfileOut] = None


class AssessmentCreate(BaseModel):
    title: Optional[str] = None
    transaction_purpose: str
    expected_timeline: str
    additional_context: Optional[str] = None


class AssessmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    company_id: int
    title: str
    transaction_purpose: str
    expected_timeline: str
    additional_context: Optional[str] = None
    status: str
    previous_score: Optional[float] = None
    current_score: float
    target_raise_amount: Optional[float] = None
    expected_valuation: Optional[float] = None
    is_fundraising_frozen: bool = False
    freeze_reason: Optional[str] = None
    funding_use_plan: Dict[str, Any] = {}
    created_at: datetime
    updated_at: datetime

    @field_validator("is_fundraising_frozen", mode="before")
    @classmethod
    def _coerce_frozen(cls, v):
        return bool(v) if v is not None else False

    @field_validator("funding_use_plan", mode="before")
    @classmethod
    def _coerce_funding_plan(cls, v):
        return v if isinstance(v, dict) else {}


class FundingPlanUpdate(BaseModel):
    target_raise_amount: Optional[float] = Field(default=None, ge=0)
    expected_valuation: Optional[float] = Field(default=None, ge=0)
    is_fundraising_frozen: bool = False
    freeze_reason: Optional[str] = None
    funding_use_plan: Dict[str, float] = {}


class ActivityLogOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    event_type: str
    description: str
    meta_data: Dict[str, Any] = {}
    created_at: datetime


# --- Questionnaire & Questions ---
class EvidenceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    document_id: int
    question_id: int
    page_or_section: str
    snippet: str
    extracted_facts: Optional[str] = None
    confidence: float
    created_at: datetime


class AnswerOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    question_id: int
    answer_text: Optional[str] = None
    ai_generated_answer: Optional[str] = None
    source_document_id: Optional[int] = None
    source_document_name: Optional[str] = None
    page_or_section: Optional[str] = None
    evidence_snippet: Optional[str] = None
    ai_confidence: float = 0.0
    verification_status: str
    is_ai_generated: bool
    updated_at: datetime


class QuestionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    questionnaire_id: int
    question_code: str
    text: str
    category: str
    description: str
    importance: str
    requirement_type: str
    applicable: bool
    non_applicable_justification: Optional[str] = None
    expected_documents: List[str] = []
    country_context: Optional[str] = None
    industry_context: Optional[str] = None
    status: str
    is_custom: bool
    answer: Optional[AnswerOut] = None
    evidences: List[EvidenceOut] = []


class QuestionnaireOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    assessment_id: int
    generation_mode: str
    customization_summary: Optional[str] = None
    created_at: datetime
    updated_at: datetime
    questions: List[QuestionOut] = []


class QuestionCreate(BaseModel):
    text: str = Field(min_length=5)
    category: str
    description: str = ""
    importance: str = "Medium"
    requirement_type: str = "Recommended"
    expected_documents: List[str] = []


class QuestionUpdate(BaseModel):
    text: Optional[str] = None
    description: Optional[str] = None
    importance: Optional[str] = None
    requirement_type: Optional[str] = None
    applicable: Optional[bool] = None
    non_applicable_justification: Optional[str] = None
    expected_documents: Optional[List[str]] = None


class AnswerUpdateRequest(BaseModel):
    answer_text: Optional[str] = None
    action: Optional[str] = None  # "save" | "approve" | "reject" | "mark_na" | "mark_applicable"
    non_applicable_justification: Optional[str] = None


# --- Documents ---
class DocumentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    company_id: int
    filename: str
    file_type: str
    file_size: int
    category: str
    detected_doc_type: Optional[str] = None
    processing_status: str
    processing_history: List[Dict[str, Any]] = []
    summary: Optional[str] = None
    page_count: int
    is_expired: bool
    document_date: Optional[str] = None
    substantiation_level: str = "Pending"
    depth_score: float = 0.0
    depth_notes: Optional[str] = None
    word_count: int = 0
    extracted_metrics: Dict[str, Any] = {}
    uploaded_at: datetime
    processed_at: Optional[datetime] = None

    @field_validator("substantiation_level", mode="before")
    @classmethod
    def _coerce_sub_level(cls, v):
        return v or "Pending"

    @field_validator("depth_score", mode="before")
    @classmethod
    def _coerce_depth_score(cls, v):
        return float(v) if v is not None else 0.0

    @field_validator("word_count", mode="before")
    @classmethod
    def _coerce_word_count(cls, v):
        return int(v) if v is not None else 0

    @field_validator("extracted_metrics", mode="before")
    @classmethod
    def _coerce_metrics(cls, v):
        return v if isinstance(v, dict) else {}


class DocumentDetailOut(DocumentOut):
    extracted_text: Optional[str] = None
    related_questions: List[Dict[str, Any]] = []


# --- Validation, Gaps, Scoring, Recommendations ---
class GapFindingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    assessment_id: int
    question_id: Optional[int] = None
    question_code: Optional[str] = None
    category: str
    gap_type: str
    severity: str
    requirement_type: str
    title: str
    what_is_missing: str
    why_it_matters: str
    required_document: Optional[str] = None
    recommended_resolution: str
    is_resolved: bool
    created_at: datetime


class GapResolutionUpdate(BaseModel):
    is_resolved: bool


class ScoreOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    assessment_id: int
    overall_score: float
    previous_score: Optional[float] = None
    total_applicable_weight: float
    total_earned_weight: float
    mandatory_completion_pct: float
    evidence_coverage_pct: float
    category_scores: Dict[str, Any]
    stats: Dict[str, Any]
    methodology_explanation: str
    calculated_at: datetime


class RecommendationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    assessment_id: int
    gap_id: Optional[int] = None
    question_code: Optional[str] = None
    priority: str
    title: str
    what_is_missing: str
    why_it_important: str
    required_document: Optional[str] = None
    resolution_steps: str
    responsible_department: str
    next_step: str
    status: str
    created_at: datetime
    updated_at: datetime


class RecommendationStatusUpdate(BaseModel):
    status: str  # Not Started | In Progress | Completed


# --- Experts & Consultations ---
class ExpertOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    name: str
    title: str
    specialty: str
    country: str
    qualifications: str
    years_experience: int
    industries: List[str]
    bio: str
    is_sample_profile: bool
    is_verified_partner: bool
    verification_evidence: Optional[str] = None
    verified_at: Optional[datetime] = None
    verified_by_user_id: Optional[int] = None
    hourly_rate_indicative: Optional[str] = None


class ConsultationRequestCreate(BaseModel):
    expert_id: int
    contact_email: EmailStr
    topic: str = Field(min_length=3, max_length=255)
    gaps_summary: str = Field(min_length=5)
    preferred_timeline: Optional[str] = None


class ConsultationRequestOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    company_id: int
    expert_id: int
    assessment_id: Optional[int] = None
    contact_email: str
    topic: str
    gaps_summary: str
    preferred_timeline: Optional[str] = None
    status: str
    created_at: datetime


# --- Chatbot ---
class ChatConversationCreate(BaseModel):
    title: Optional[str] = None


class ChatMessageCreate(BaseModel):
    content: str = Field(min_length=1)


class ChatMessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    conversation_id: int
    role: str
    content: str
    citations: List[Dict[str, Any]] = []
    action_links: List[Dict[str, Any]] = []
    pending_action: Optional[Dict[str, Any]] = None
    action_confirmed: bool = False
    created_at: datetime


class ChatConversationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    company_id: int
    assessment_id: Optional[int] = None
    title: str
    created_at: datetime
    updated_at: datetime
    messages: List[ChatMessageOut] = []


class ChatActionConfirmRequest(BaseModel):
    message_id: int
    confirm: bool
