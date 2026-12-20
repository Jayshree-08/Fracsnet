export interface User {
  id: number;
  email: string;
  full_name: string;
  role: string;
  company_id: number | null;
  created_at: string;
}

export interface CompanyProfile {
  id: number;
  company_id: number;
  country: string;
  industry: string;
  company_size: string;
  year_established: number;
  employee_count: number;
  annual_revenue_range: string;
  business_model: string;
  website?: string | null;
  updated_at: string;
}

export interface Company {
  id: number;
  name: string;
  created_at: string;
  profile?: CompanyProfile | null;
}

export interface Assessment {
  id: number;
  company_id: number;
  title: string;
  transaction_purpose: string;
  expected_timeline: string;
  additional_context?: string | null;
  status: string;
  previous_score?: number | null;
  current_score: number;
  target_raise_amount?: number | null;
  expected_valuation?: number | null;
  is_fundraising_frozen?: boolean;
  freeze_reason?: string | null;
  funding_use_plan?: Record<string, number>;
  created_at: string;
  updated_at: string;
}

export interface ActivityLog {
  id: number;
  event_type: string;
  description: string;
  meta_data: Record<string, unknown>;
  created_at: string;
}

export interface CategoryScore {
  score: number;
  questions: number;
  answered: number;
  critical_missing: number;
  earned_weight: number;
  applicable_weight: number;
}

export interface DashboardData {
  ai_mode: 'demo' | 'live_llm';
  company: Company;
  assessment: Assessment;
  has_questionnaire: boolean;
  stats: {
    total_questions: number;
    answered: number;
    needs_review: number;
    pending: number;
    critical_missing: number;
    non_applicable: number;
  };
  category_scores: Record<string, CategoryScore>;
  mandatory_completion_pct: number;
  evidence_coverage_pct: number;
  previous_score: number | null;
  last_updated: string;
  recent_activity: ActivityLog[];
}

export interface Evidence {
  id: number;
  document_id: number;
  question_id: number;
  page_or_section: string;
  snippet: string;
  extracted_facts?: string | null;
  confidence: number;
  created_at: string;
}

export interface Answer {
  id: number;
  question_id: number;
  answer_text?: string | null;
  ai_generated_answer?: string | null;
  source_document_id?: number | null;
  source_document_name?: string | null;
  page_or_section?: string | null;
  evidence_snippet?: string | null;
  ai_confidence: number;
  verification_status: string;
  is_ai_generated: boolean;
  updated_at: string;
}

export interface Question {
  id: number;
  questionnaire_id: number;
  question_code: string;
  text: string;
  category: string;
  description: string;
  importance: 'Critical' | 'High' | 'Medium' | 'Low';
  requirement_type: 'Mandatory' | 'Recommended';
  applicable: boolean;
  non_applicable_justification?: string | null;
  expected_documents: string[];
  country_context?: string | null;
  industry_context?: string | null;
  status: 'Answered' | 'Needs Review' | 'Pending' | 'Critical Missing' | 'Non-applicable';
  is_custom: boolean;
  answer?: Answer | null;
  evidences: Evidence[];
}

export interface Questionnaire {
  id: number;
  assessment_id: number;
  generation_mode: string;
  customization_summary?: string | null;
  created_at: string;
  updated_at: string;
  questions: Question[];
}

export interface DocumentItem {
  id: number;
  company_id: number;
  filename: string;
  file_type: string;
  file_size: number;
  category: string;
  detected_doc_type?: string | null;
  processing_status: string;
  processing_history: Array<{ at?: string; status: string; note: string }>;
  summary?: string | null;
  page_count: number;
  is_expired: boolean;
  document_date?: string | null;
  substantiation_level?: string;
  depth_score?: number;
  depth_notes?: string | null;
  word_count?: number;
  extracted_metrics?: Record<string, any>;
  uploaded_at: string;
  processed_at?: string | null;
}

export interface DocumentDetail extends DocumentItem {
  extracted_text?: string | null;
  related_questions: Array<{
    question_id: number;
    question_code: string;
    question_text: string;
    page_or_section: string;
    confidence: number;
    snippet: string;
  }>;
}

export interface GapFinding {
  id: number;
  assessment_id: number;
  question_id?: number | null;
  question_code?: string | null;
  category: string;
  gap_type: string;
  severity: 'Critical' | 'High' | 'Medium' | 'Low';
  requirement_type: string;
  title: string;
  what_is_missing: string;
  why_it_matters: string;
  required_document?: string | null;
  recommended_resolution: string;
  is_resolved: boolean;
  created_at: string;
}

export interface ScoreRecord {
  id: number;
  assessment_id: number;
  overall_score: number;
  previous_score?: number | null;
  total_applicable_weight: number;
  total_earned_weight: number;
  mandatory_completion_pct: number;
  evidence_coverage_pct: number;
  category_scores: Record<string, CategoryScore>;
  stats: Record<string, number>;
  methodology_explanation: string;
  calculated_at: string;
}

export interface RecommendationItem {
  id: number;
  assessment_id: number;
  gap_id?: number | null;
  question_code?: string | null;
  priority: 'Critical' | 'High' | 'Medium' | 'General';
  title: string;
  what_is_missing: string;
  why_it_important: string;
  required_document?: string | null;
  resolution_steps: string;
  responsible_department: string;
  next_step: string;
  status: 'Not Started' | 'In Progress' | 'Completed';
  created_at: string;
  updated_at: string;
}

export interface Expert {
  id: number;
  name: string;
  title: string;
  specialty: string;
  country: string;
  qualifications: string;
  years_experience: number;
  industries: string[];
  bio: string;
  is_sample_profile: boolean;
  is_verified_partner: boolean;
  verification_evidence?: string | null;
  verified_at?: string | null;
  verified_by_user_id?: number | null;
  hourly_rate_indicative?: string | null;
}

export interface ConsultationRequest {
  id: number;
  company_id: number;
  expert_id: number;
  assessment_id?: number | null;
  contact_email: string;
  topic: string;
  gaps_summary: string;
  preferred_timeline?: string | null;
  status: string;
  created_at: string;
}

export interface ChatCitation {
  document_id: number;
  document_name: string;
  page_or_section: string;
  snippet: string;
}

export interface ChatActionLink {
  label: string;
  path: string;
}

export interface ChatPendingAction {
  type: string;
  label: string;
  description: string;
  question_code?: string;
}

export interface ChatMessage {
  id: number;
  conversation_id: number;
  role: 'user' | 'assistant';
  content: string;
  citations: ChatCitation[];
  action_links: ChatActionLink[];
  pending_action?: ChatPendingAction | null;
  action_confirmed: boolean;
  created_at: string;
}

export interface ChatConversation {
  id: number;
  company_id: number;
  assessment_id?: number | null;
  title: string;
  created_at: string;
  updated_at: string;
  messages: ChatMessage[];
}
