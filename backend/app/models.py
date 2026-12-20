from datetime import datetime, timezone
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    JSON,
)
from sqlalchemy.orm import relationship
from .database import Base


def utcnow():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    email = Column(String(255), unique=True, index=True, nullable=False)
    full_name = Column(String(255), nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(50), default="owner")
    company_id = Column(Integer, ForeignKey("companies.id"), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    company = relationship("Company", back_populates="users")


class Company(Base):
    __tablename__ = "companies"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    users = relationship("User", back_populates="company")
    profile = relationship("CompanyProfile", back_populates="company", uselist=False, cascade="all, delete-orphan")
    assessments = relationship("Assessment", back_populates="company", cascade="all, delete-orphan")
    documents = relationship("Document", back_populates="company", cascade="all, delete-orphan")
    activity_logs = relationship("ActivityLog", back_populates="company", cascade="all, delete-orphan")
    consultation_requests = relationship("ConsultationRequest", back_populates="company", cascade="all, delete-orphan")
    chat_conversations = relationship("ChatConversation", back_populates="company", cascade="all, delete-orphan")


class CompanyProfile(Base):
    __tablename__ = "company_profiles"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id"), unique=True, nullable=False)
    country = Column(String(100), nullable=False)  # United States | United Kingdom
    industry = Column(String(100), nullable=False)  # Finance, Manufacturing, Healthcare, Software / IT, Retail / E-commerce
    company_size = Column(String(50), nullable=False)  # Startup, Small, Medium, Large
    year_established = Column(Integer, nullable=False)
    employee_count = Column(Integer, nullable=False)
    annual_revenue_range = Column(String(100), nullable=False)
    business_model = Column(String(255), nullable=False)
    website = Column(String(255), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    company = relationship("Company", back_populates="profile")


class Assessment(Base):
    __tablename__ = "assessments"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    transaction_purpose = Column(String(100), nullable=False)
    expected_timeline = Column(String(100), nullable=False)
    additional_context = Column(Text, nullable=True)
    status = Column(String(50), default="initialized")  # initialized, active, completed
    previous_score = Column(Float, nullable=True)
    current_score = Column(Float, default=0.0)
    target_raise_amount = Column(Float, nullable=True)
    expected_valuation = Column(Float, nullable=True)
    is_fundraising_frozen = Column(Boolean, default=False)
    freeze_reason = Column(Text, nullable=True)
    funding_use_plan = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    company = relationship("Company", back_populates="assessments")
    questionnaire = relationship("Questionnaire", back_populates="assessment", uselist=False, cascade="all, delete-orphan")
    gaps = relationship("GapFinding", back_populates="assessment", cascade="all, delete-orphan")
    scores = relationship("Score", back_populates="assessment", cascade="all, delete-orphan")
    recommendations = relationship("Recommendation", back_populates="assessment", cascade="all, delete-orphan")


class Questionnaire(Base):
    __tablename__ = "questionnaires"

    id = Column(Integer, primary_key=True, index=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id"), unique=True, nullable=False)
    generation_mode = Column(String(50), default="demo")  # demo | live_llm
    customization_summary = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    assessment = relationship("Assessment", back_populates="questionnaire")
    questions = relationship("Question", back_populates="questionnaire", cascade="all, delete-orphan", order_by="Question.id")


class Question(Base):
    __tablename__ = "questions"

    id = Column(Integer, primary_key=True, index=True)
    questionnaire_id = Column(Integer, ForeignKey("questionnaires.id"), nullable=False, index=True)
    question_code = Column(String(32), nullable=False, index=True)  # e.g., FIN-001
    text = Column(Text, nullable=False)
    category = Column(String(100), nullable=False, index=True)
    description = Column(Text, nullable=False)
    importance = Column(String(20), nullable=False)  # Critical, High, Medium, Low
    requirement_type = Column(String(20), nullable=False)  # Mandatory, Recommended
    applicable = Column(Boolean, default=True)
    non_applicable_justification = Column(Text, nullable=True)
    expected_documents = Column(JSON, default=list)
    country_context = Column(Text, nullable=True)
    industry_context = Column(Text, nullable=True)
    status = Column(String(40), default="Pending")  # Answered, Needs Review, Pending, Critical Missing, Non-applicable
    is_custom = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    questionnaire = relationship("Questionnaire", back_populates="questions")
    answer = relationship("Answer", back_populates="question", uselist=False, cascade="all, delete-orphan")
    evidences = relationship("ExtractedEvidence", back_populates="question", cascade="all, delete-orphan")


class Document(Base):
    __tablename__ = "documents"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id"), nullable=False, index=True)
    filename = Column(String(255), nullable=False)
    stored_filename = Column(String(255), nullable=False)
    file_type = Column(String(20), nullable=False)  # pdf, docx, xlsx, csv, txt
    file_size = Column(Integer, nullable=False)
    category = Column(String(100), default="General")
    detected_doc_type = Column(String(100), nullable=True)
    processing_status = Column(String(40), default="Uploaded")  # Uploaded, Processing, Processed, Failed
    processing_history = Column(JSON, default=list)
    summary = Column(Text, nullable=True)
    extracted_text = Column(Text, nullable=True)
    page_count = Column(Integer, default=1)
    is_expired = Column(Boolean, default=False)
    document_date = Column(String(50), nullable=True)
    substantiation_level = Column(String(40), default="Pending")  # Substantiated, Summary-Only, Insufficient
    depth_score = Column(Float, default=0.0)
    depth_notes = Column(Text, nullable=True)
    word_count = Column(Integer, default=0)
    extracted_metrics = Column(JSON, default=dict)
    uploaded_at = Column(DateTime(timezone=True), default=utcnow)
    processed_at = Column(DateTime(timezone=True), nullable=True)

    company = relationship("Company", back_populates="documents")
    chunks = relationship("DocumentChunk", back_populates="document", cascade="all, delete-orphan")
    evidences = relationship("ExtractedEvidence", back_populates="document", cascade="all, delete-orphan")


class DocumentChunk(Base):
    __tablename__ = "document_chunks"

    id = Column(Integer, primary_key=True, index=True)
    document_id = Column(Integer, ForeignKey("documents.id"), nullable=False, index=True)
    chunk_index = Column(Integer, nullable=False)
    page_or_section = Column(String(100), default="Page 1")
    content = Column(Text, nullable=False)

    document = relationship("Document", back_populates="chunks")


class ExtractedEvidence(Base):
    __tablename__ = "extracted_evidence"

    id = Column(Integer, primary_key=True, index=True)
    document_id = Column(Integer, ForeignKey("documents.id"), nullable=False, index=True)
    question_id = Column(Integer, ForeignKey("questions.id"), nullable=False, index=True)
    page_or_section = Column(String(100), default="Page 1")
    snippet = Column(Text, nullable=False)
    extracted_facts = Column(Text, nullable=True)
    confidence = Column(Float, default=0.0)  # 0.0 to 1.0
    created_at = Column(DateTime(timezone=True), default=utcnow)

    document = relationship("Document", back_populates="evidences")
    question = relationship("Question", back_populates="evidences")


class Answer(Base):
    __tablename__ = "answers"

    id = Column(Integer, primary_key=True, index=True)
    question_id = Column(Integer, ForeignKey("questions.id"), unique=True, nullable=False)
    answer_text = Column(Text, nullable=True)
    ai_generated_answer = Column(Text, nullable=True)
    source_document_id = Column(Integer, ForeignKey("documents.id"), nullable=True)
    source_document_name = Column(String(255), nullable=True)
    page_or_section = Column(String(100), nullable=True)
    evidence_snippet = Column(Text, nullable=True)
    ai_confidence = Column(Float, default=0.0)
    verification_status = Column(String(40), default="Unverified")  # Verified, Pending Verification, Rejected, Manual
    is_ai_generated = Column(Boolean, default=False)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    question = relationship("Question", back_populates="answer")


class GapFinding(Base):
    __tablename__ = "gap_findings"

    id = Column(Integer, primary_key=True, index=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id"), nullable=False, index=True)
    question_id = Column(Integer, ForeignKey("questions.id"), nullable=True)
    question_code = Column(String(32), nullable=True)
    category = Column(String(100), nullable=False)
    gap_type = Column(String(60), nullable=False)  # Critical Missing, Missing Document, Low Confidence, Conflicting Evidence, Incomplete Answer, Expired Document
    severity = Column(String(20), nullable=False)  # Critical, High, Medium, Low
    requirement_type = Column(String(20), default="Mandatory")
    title = Column(String(255), nullable=False)
    what_is_missing = Column(Text, nullable=False)
    why_it_matters = Column(Text, nullable=False)
    required_document = Column(String(255), nullable=True)
    recommended_resolution = Column(Text, nullable=False)
    is_resolved = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    assessment = relationship("Assessment", back_populates="gaps")


class Score(Base):
    __tablename__ = "scores"

    id = Column(Integer, primary_key=True, index=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id"), nullable=False, index=True)
    overall_score = Column(Float, nullable=False)
    previous_score = Column(Float, nullable=True)
    total_applicable_weight = Column(Float, default=0.0)
    total_earned_weight = Column(Float, default=0.0)
    mandatory_completion_pct = Column(Float, default=0.0)
    evidence_coverage_pct = Column(Float, default=0.0)
    category_scores = Column(JSON, default=dict)
    stats = Column(JSON, default=dict)
    methodology_explanation = Column(Text, nullable=False)
    calculated_at = Column(DateTime(timezone=True), default=utcnow)

    assessment = relationship("Assessment", back_populates="scores")


class Recommendation(Base):
    __tablename__ = "recommendations"

    id = Column(Integer, primary_key=True, index=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id"), nullable=False, index=True)
    gap_id = Column(Integer, ForeignKey("gap_findings.id"), nullable=True)
    question_code = Column(String(32), nullable=True)
    priority = Column(String(20), nullable=False)  # Critical, High, Medium, General
    title = Column(String(255), nullable=False)
    what_is_missing = Column(Text, nullable=False)
    why_it_important = Column(Text, nullable=False)
    required_document = Column(String(255), nullable=True)
    resolution_steps = Column(Text, nullable=False)
    responsible_department = Column(String(100), nullable=False)
    next_step = Column(Text, nullable=False)
    status = Column(String(30), default="Not Started")  # Not Started, In Progress, Completed
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    assessment = relationship("Assessment", back_populates="recommendations")


class Expert(Base):
    __tablename__ = "experts"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String(255), nullable=False)
    title = Column(String(255), nullable=False)
    specialty = Column(String(100), nullable=False)  # Chartered Accountant, Financial Auditor, Legal Consultant, Tax Expert, Compliance Professional, Industry Specialist
    country = Column(String(100), nullable=False)
    qualifications = Column(String(255), nullable=False)
    years_experience = Column(Integer, nullable=False)
    industries = Column(JSON, default=list)
    bio = Column(Text, nullable=False)
    is_sample_profile = Column(Boolean, default=True)
    is_verified_partner = Column(Boolean, default=False)
    verification_evidence = Column(Text, nullable=True)
    verified_at = Column(DateTime(timezone=True), nullable=True)
    verified_by_user_id = Column(Integer, ForeignKey("users.id"), nullable=True)
    hourly_rate_indicative = Column(String(80), nullable=True)


class ConsultationRequest(Base):
    __tablename__ = "consultation_requests"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id"), nullable=False, index=True)
    expert_id = Column(Integer, ForeignKey("experts.id"), nullable=False)
    assessment_id = Column(Integer, ForeignKey("assessments.id"), nullable=True)
    contact_email = Column(String(255), nullable=False)
    topic = Column(String(255), nullable=False)
    gaps_summary = Column(Text, nullable=False)
    preferred_timeline = Column(String(100), nullable=True)
    status = Column(String(40), default="Submitted (Sample Workflow)")
    created_at = Column(DateTime(timezone=True), default=utcnow)

    company = relationship("Company", back_populates="consultation_requests")


class ActivityLog(Base):
    __tablename__ = "activity_logs"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id"), nullable=False, index=True)
    assessment_id = Column(Integer, nullable=True)
    event_type = Column(String(60), nullable=False)
    description = Column(Text, nullable=False)
    meta_data = Column(JSON, default=dict)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    company = relationship("Company", back_populates="activity_logs")


class ChatConversation(Base):
    __tablename__ = "chat_conversations"

    id = Column(Integer, primary_key=True, index=True)
    company_id = Column(Integer, ForeignKey("companies.id"), nullable=False, index=True)
    assessment_id = Column(Integer, ForeignKey("assessments.id"), nullable=True)
    title = Column(String(255), default="New Due Diligence Chat")
    created_at = Column(DateTime(timezone=True), default=utcnow)
    updated_at = Column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)

    company = relationship("Company", back_populates="chat_conversations")
    messages = relationship("ChatMessage", back_populates="conversation", cascade="all, delete-orphan", order_by="ChatMessage.id")


class ChatMessage(Base):
    __tablename__ = "chat_messages"

    id = Column(Integer, primary_key=True, index=True)
    conversation_id = Column(Integer, ForeignKey("chat_conversations.id"), nullable=False, index=True)
    role = Column(String(20), nullable=False)  # user | assistant
    content = Column(Text, nullable=False)
    citations = Column(JSON, default=list)
    action_links = Column(JSON, default=list)
    pending_action = Column(JSON, nullable=True)  # Requires explicit user confirmation
    action_confirmed = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utcnow)

    conversation = relationship("ChatConversation", back_populates="messages")
