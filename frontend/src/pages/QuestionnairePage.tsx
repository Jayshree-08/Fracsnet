import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  FileText,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Slash,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import type { Question, Questionnaire } from '../types';

const CATEGORIES = [
  'All Categories',
  'Financial Due Diligence',
  'Legal and Regulatory Compliance',
  'Operational Due Diligence',
  'Taxation',
  'Human Resources',
  'Technology and Cybersecurity',
  'Industry-Specific Compliance',
  'Corporate Governance',
];

export const QuestionnairePage: React.FC = () => {
  const { user, refreshDashboard } = useAuth();
  const canAddCustomQuestion = user?.role === 'advisor' || user?.role === 'admin';
  const [questionnaire, setQuestionnaire] = useState<Questionnaire | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | null>(null);
  const [approvingAll, setApprovingAll] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  // Filters
  const [selectedCategory, setSelectedCategory] = useState('All Categories');
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [mandatoryOnly, setMandatoryOnly] = useState(false);

  // Expanded & editing states
  const [expandedIds, setExpandedIds] = useState<Record<number, boolean>>({});
  const [draftAnswers, setDraftAnswers] = useState<Record<number, string>>({});
  const [naDrafts, setNaDrafts] = useState<Record<number, string>>({});
  const [showNaInput, setShowNaInput] = useState<Record<number, boolean>>({});

  // Custom question modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [customForm, setCustomForm] = useState({
    text: '',
    category: 'Financial Due Diligence',
    description: '',
    importance: 'Medium',
    requirement_type: 'Recommended',
    expected_documents: '',
  });

  const loadQuestionnaire = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api.getCurrentQuestionnaire();
      setQuestionnaire(data);
      const drafts: Record<number, string> = {};
      (data.questions || []).forEach((q: Question) => {
        drafts[q.id] = q.answer?.answer_text || q.answer?.ai_generated_answer || '';
      });
      setDraftAnswers(drafts);
    } catch {
      setQuestionnaire(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadQuestionnaire();
  }, [loadQuestionnaire]);

  const handleGenerate = async () => {
    setRegenerating(true);
    try {
      const data = await api.generateQuestionnaire();
      setQuestionnaire(data);
      await refreshDashboard();
    } finally {
      setRegenerating(false);
    }
  };

  const handleAction = async (
    qId: number,
    action: 'save' | 'approve' | 'reject' | 'mark_na' | 'mark_applicable'
  ) => {
    setBusyId(qId);
    try {
      const payload: Record<string, unknown> = { action };
      if (action === 'save' || action === 'approve') {
        payload.answer_text = draftAnswers[qId] || '';
      }
      if (action === 'mark_na') {
        payload.non_applicable_justification = naDrafts[qId] || '';
      }
      const updated = await api.updateAnswer(qId, payload);
      setQuestionnaire((prev) =>
        prev
          ? {
              ...prev,
              questions: prev.questions.map((q) => (q.id === qId ? updated : q)),
            }
          : prev
      );
      setShowNaInput((prev) => ({ ...prev, [qId]: false }));
      setActionError(null);
      await refreshDashboard();
    } catch (e: any) {
      setActionError(e.message || 'Failed to update answer.');
    } finally {
      setBusyId(null);
    }
  };

  const handleAddCustom = async (e: React.FormEvent) => {
    e.preventDefault();
    setActionError(null);
    try {
      await api.addCustomQuestion({
        ...customForm,
        expected_documents: customForm.expected_documents
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      });
      setShowAddModal(false);
      setCustomForm({
        text: '',
        category: 'Financial Due Diligence',
        description: '',
        importance: 'Medium',
        requirement_type: 'Recommended',
        expected_documents: '',
      });
      await loadQuestionnaire();
      await refreshDashboard();
      setActionNotice('Custom question added to this assessment.');
    } catch (err: any) {
      setActionError(err.message || 'Failed to add custom question.');
    }
  };

  const questions = questionnaire?.questions || [];

  const handleApproveAllAi = async () => {
    const nrCount = questions.filter((q) => q.status === 'Needs Review').length;
    if (nrCount === 0) return;
    if (!confirm(`Verify and approve all ${nrCount} AI-extracted answers?`)) return;
    setActionError(null);
    setActionNotice(null);
    setApprovingAll(true);
    try {
      const res = await api.approveAllAiAnswers();
      await loadQuestionnaire();
      await refreshDashboard();
      const skippedCount = res.skipped_count || 0;
      if (skippedCount > 0) {
        const codes = (res.skipped || []).map((s) => s.question_code).join(', ');
        setActionNotice(
          `Verified ${res.approved_count} answer(s). Skipped ${skippedCount} item(s) requiring manual review (${codes || 'conflicting or incomplete evidence'}). Readiness score: ${res.updated_score}%.`
        );
      } else {
        setActionNotice(
          `Verified ${res.approved_count} AI-extracted answer(s). Readiness score: ${res.updated_score}%.`
        );
      }
    } catch (e: any) {
      setActionError(e.message || 'Failed to approve answers.');
    } finally {
      setApprovingAll(false);
    }
  };

  const statusCounts = useMemo(() => {
    return {
      answered: questions.filter((q) => q.status === 'Answered').length,
      needsReview: questions.filter((q) => q.status === 'Needs Review').length,
      stillRequired: questions.filter(
        (q) => q.status === 'Pending' || q.status === 'Critical Missing'
      ).length,
    };
  }, [questions]);

  const filtered = useMemo(() => {
    return questions.filter((q) => {
      if (selectedCategory !== 'All Categories' && q.category !== selectedCategory) return false;
      if (priorityFilter !== 'All' && q.importance !== priorityFilter) return false;
      if (statusFilter === 'Still Required') {
        if (q.status !== 'Pending' && q.status !== 'Critical Missing') return false;
      } else if (statusFilter !== 'All' && q.status !== statusFilter) {
        return false;
      }
      if (mandatoryOnly && q.requirement_type !== 'Mandatory') return false;
      if (search.trim()) {
        const s = search.toLowerCase();
        const hay = `${q.question_code} ${q.text} ${q.description} ${q.category}`.toLowerCase();
        if (!hay.includes(s)) return false;
      }
      return true;
    });
  }, [questions, selectedCategory, priorityFilter, statusFilter, mandatoryOnly, search]);

  const completionPct = useMemo(() => {
    const applicable = questions.filter((q) => q.applicable && q.status !== 'Non-applicable');
    if (applicable.length === 0) return 0;
    const completed = applicable.filter((q) => q.status === 'Answered').length;
    return Math.round((completed / applicable.length) * 100);
  }, [questions]);

  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-[#DCE1D5] bg-white p-10 text-center text-sm text-[#5B6355]">
        <Loader2 className="h-6 w-6 animate-spin text-[#3B4A2B]" />
        <span>Loading customized questionnaire...</span>
      </div>
    );
  }

  if (!questionnaire) {
    return (
      <div className="rounded-2xl border border-[#DCE1D5] bg-white p-10 text-center">
        <h2 className="text-lg font-bold text-[#1F241D]">No Questionnaire Generated Yet</h2>
        <p className="mt-2 text-sm text-[#5B6355]">
          Invoke Agent 1 (Questionnaire Generation) to create your tailored due diligence checklist.
        </p>
        <button
          onClick={handleGenerate}
          disabled={regenerating}
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#3B4A2B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#2B3620] cursor-pointer"
        >
          <RefreshCw className={`h-4 w-4 ${regenerating ? 'animate-spin' : ''}`} />
          <span>{regenerating ? 'Generating...' : 'Generate Customized Questionnaire'}</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Header & Progress */}
      <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[#1F241D]">Due Diligence Questionnaire</h1>
            <p className="mt-1 text-xs text-[#5B6355]">{questionnaire.customization_summary}</p>
          </div>
          {canAddCustomQuestion && (
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setShowAddModal(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD4BE] bg-white px-3.5 py-2 text-xs font-semibold text-[#3B4A2B] hover:bg-[#EEF2E8] cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>Add Custom Question</span>
              </button>
            </div>
          )}
        </div>

        <p className="mt-3 text-[11px] text-[#5B6355]">
          This scope is fixed for this assessment so completed answers and evidence stay attached. Start a new assessment to generate a different scope.
        </p>

        {actionError && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-medium text-red-800">
            <span>{actionError}</span>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-red-700 hover:text-red-900 cursor-pointer"
              aria-label="Dismiss error"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {actionNotice && !actionError && (
          <div className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#CBD4BE] bg-[#EEF2E8] px-3.5 py-2 text-xs font-medium text-[#2B3620]">
            <span>{actionNotice}</span>
            <button
              type="button"
              onClick={() => setActionNotice(null)}
              className="text-[#3B4A2B] hover:text-[#1F241D] cursor-pointer"
              aria-label="Dismiss notice"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        <div className="mt-5">
          <div className="mb-1.5 flex items-center justify-between text-xs">
            <span className="font-semibold text-[#3B4A2B]">Verified Completion Progress</span>
            <span className="font-bold text-[#1F241D]">{completionPct}%</span>
          </div>
          <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#E6EBE0]">
            <div
              className="h-full rounded-full bg-[#4B5D38] transition-all duration-300"
              style={{ width: `${completionPct}%` }}
            />
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2 text-xs">
              <button
                type="button"
                onClick={() => setStatusFilter('Answered')}
                className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
              >
                Verified (Answered): {statusCounts.answered}
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('Needs Review')}
                className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-1.5 font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
              >
                AI-Answered (Needs Review): {statusCounts.needsReview}
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('Still Required')}
                className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
              >
                Still Required (Unanswered): {statusCounts.stillRequired}
              </button>
            </div>

            {statusCounts.needsReview > 0 && (
              <button
                type="button"
                onClick={handleApproveAllAi}
                disabled={approvingAll}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
              >
                {approvingAll ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
                <span>
                  {approvingAll
                    ? 'Approving...'
                    : `Approve All AI Answers (${statusCounts.needsReview})`}
                </span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Filters */}
      <div className="rounded-2xl border border-[#DCE1D5] bg-white p-4 shadow-xs space-y-3">
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setSelectedCategory(c)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
                selectedCategory === c
                  ? 'bg-[#3B4A2B] text-white'
                  : 'bg-[#F8F6F1] text-[#3B4A2B] hover:bg-[#EEF2E8]'
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        <div className="grid gap-3 pt-1 sm:grid-cols-4">
          <div className="relative">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-[#6A7363]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search code or keyword..."
              className="w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] py-2 pl-9 pr-3 text-xs focus:border-[#4B5D38] focus:bg-white focus:outline-none"
            />
          </div>

          <select
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value)}
            className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs focus:border-[#4B5D38] focus:outline-none"
          >
            <option value="All">All Priorities</option>
            <option value="Critical">Critical</option>
            <option value="High">High</option>
            <option value="Medium">Medium</option>
            <option value="Low">Low</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs focus:border-[#4B5D38] focus:outline-none"
          >
            <option value="All">All Statuses</option>
            <option value="Still Required">Still Required (Pending / Missing)</option>
            <option value="Needs Review">AI-Answered (Needs Review)</option>
            <option value="Answered">Verified (Answered)</option>
            <option value="Critical Missing">Critical Missing</option>
            <option value="Pending">Pending</option>
            <option value="Non-applicable">Non-applicable</option>
          </select>

          <label className="flex items-center gap-2 rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs font-medium text-[#3B4A2B] cursor-pointer">
            <input
              type="checkbox"
              checked={mandatoryOnly}
              onChange={(e) => setMandatoryOnly(e.target.checked)}
              className="accent-[#3B4A2B]"
            />
            <span>Mandatory Only</span>
          </label>
        </div>
      </div>

      {/* Questions List */}
      <div className="space-y-3">
        {filtered.map((q) => {
          const isExpanded = !!expandedIds[q.id];
          const ans = q.answer;
          return (
            <div
              key={q.id}
              className="rounded-2xl border border-[#DCE1D5] bg-white shadow-2xs transition hover:border-[#B8C5A7]"
            >
              <button
                type="button"
                onClick={() => setExpandedIds((prev) => ({ ...prev, [q.id]: !isExpanded }))}
                className="flex w-full items-start justify-between gap-4 p-5 text-left cursor-pointer"
              >
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-[#EEF2E8] px-2 py-0.5 font-mono text-xs font-bold text-[#3B4A2B]">
                      {q.question_code}
                    </span>
                    <StatusBadge value={q.status} />
                    <StatusBadge value={q.importance} />
                    <StatusBadge value={q.requirement_type} />
                    <span className="text-xs text-[#6A7363]">{q.category}</span>
                  </div>
                  <p className="text-sm font-semibold text-[#1F241D]">{q.text}</p>
                </div>
                {isExpanded ? (
                  <ChevronUp className="h-5 w-5 shrink-0 text-[#5B6355]" />
                ) : (
                  <ChevronDown className="h-5 w-5 shrink-0 text-[#5B6355]" />
                )}
              </button>

              {isExpanded && (
                <div className="border-t border-[#ECEFE7] bg-[#FCFBF8] p-5 space-y-4 text-xs">
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <p className="font-semibold text-[#3B4A2B]">Why This Matters</p>
                      <p className="mt-1 text-[#525A4D] leading-relaxed">{q.description}</p>
                      {q.country_context && (
                        <p className="mt-2 rounded-lg bg-[#EEF2E8] px-3 py-2 text-[#2B3620]">
                          <strong>Jurisdiction Context:</strong> {q.country_context}
                        </p>
                      )}
                      {q.industry_context && (
                        <p className="mt-2 rounded-lg bg-[#F3F0E7] px-3 py-2 text-[#2B3620]">
                          <strong>Industry Context:</strong> {q.industry_context}
                        </p>
                      )}
                    </div>

                    <div>
                      <p className="font-semibold text-[#3B4A2B]">Expected Supporting Documents</p>
                      <ul className="mt-1.5 space-y-1">
                        {(q.expected_documents || []).map((d) => (
                          <li key={d} className="flex items-center gap-1.5 text-[#525A4D]">
                            <FileText className="h-3.5 w-3.5 text-[#4B5D38]" />
                            <span>{d}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Flagged Manual Answer Reconciliation Panel */}
                  {ans && !ans.is_ai_generated && ans.verification_status === 'Pending Verification' && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 space-y-1">
                      <p className="font-semibold">Manual Answer Flagged for Reconciliation</p>
                      <p className="text-amber-900">
                        Uploaded documentary evidence appears to conflict with your previously saved answer.
                        Review the evidence, edit your answer below to reconcile it, and click{' '}
                        <strong>Re-Approve Answer</strong>.
                      </p>
                    </div>
                  )}

                  {/* AI Evidence Panel */}
                  {ans && (ans.source_document_name || ans.evidence_snippet) && (
                    <div className="rounded-xl border border-[#D4DCC9] bg-[#EEF2E8]/60 p-4 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#2B3620]">
                          AI Extracted Evidence · Source: {ans.source_document_name} ({ans.page_or_section})
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-white px-2 py-0.5 font-semibold text-[#3B4A2B]">
                            Match indicator: {Math.round((ans.ai_confidence || 0) * 100)}%
                          </span>
                          <StatusBadge value={ans.verification_status} />
                        </div>
                      </div>
                      <p className="text-xs text-[#65705C]">Automated heuristic for prioritizing review; it is not a probability that the answer is correct.</p>
                      {ans.evidence_snippet && (
                        <blockquote className="rounded-lg bg-white p-3 italic text-[#42493D] border border-[#DCE1D5]">
                          "{ans.evidence_snippet}"
                        </blockquote>
                      )}
                    </div>
                  )}

                  {!q.applicable ? (
                    <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 flex items-center justify-between gap-4">
                      <div>
                        <p className="font-semibold text-stone-800">Marked Non-applicable</p>
                        <p className="mt-0.5 text-stone-600">{q.non_applicable_justification}</p>
                      </div>
                      <button
                        onClick={() => handleAction(q.id, 'mark_applicable')}
                        disabled={busyId === q.id}
                        className="rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-100 cursor-pointer"
                      >
                        Restore Applicable
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      <div>
                        <label className="block font-semibold text-[#3B4A2B]">
                          Response / Verified Answer
                        </label>
                        <textarea
                          rows={3}
                          value={draftAnswers[q.id] ?? ''}
                          onChange={(e) =>
                            setDraftAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder="Enter verified company response (minimum 15 characters) or review AI-extracted answer above..."
                          className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-white p-3 text-xs text-[#1F241D] focus:border-[#4B5D38] focus:outline-none"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          onClick={() => handleAction(q.id, 'save')}
                          disabled={busyId === q.id}
                          className="rounded-lg bg-[#3B4A2B] px-3.5 py-2 font-semibold text-white hover:bg-[#2B3620] cursor-pointer"
                        >
                          Save Manual Answer
                        </button>

                        {ans && (ans.is_ai_generated || ans.ai_generated_answer) ? (
                          <>
                            <button
                              onClick={() => handleAction(q.id, 'approve')}
                              disabled={busyId === q.id}
                              className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3.5 py-2 font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                            >
                              <Check className="h-3.5 w-3.5" />
                              <span>Approve AI Answer</span>
                            </button>
                            <button
                              onClick={() => handleAction(q.id, 'reject')}
                              disabled={busyId === q.id}
                              className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
                            >
                              <X className="h-3.5 w-3.5" />
                              <span>Reject AI Answer</span>
                            </button>
                          </>
                        ) : ans && ans.verification_status === 'Pending Verification' ? (
                          <button
                            onClick={() => handleAction(q.id, 'approve')}
                            disabled={busyId === q.id}
                            className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3.5 py-2 font-semibold text-white hover:bg-emerald-800 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                            <span>Re-Approve Answer</span>
                          </button>
                        ) : null}

                        <button
                          onClick={() =>
                            setShowNaInput((prev) => ({ ...prev, [q.id]: !prev[q.id] }))
                          }
                          className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-2 font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                        >
                          <Slash className="h-3.5 w-3.5" />
                          <span>Mark Non-applicable</span>
                        </button>
                      </div>

                      {showNaInput[q.id] && (
                        <div className="flex flex-col gap-2 rounded-lg border border-stone-200 bg-stone-50 p-3 sm:flex-row">
                          <input
                            type="text"
                            value={naDrafts[q.id] || ''}
                            onChange={(e) =>
                              setNaDrafts((prev) => ({ ...prev, [q.id]: e.target.value }))
                            }
                            placeholder="Provide clear justification (e.g., No physical inventory held — pure SaaS)..."
                            className="flex-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs focus:outline-none"
                          />
                          <button
                            onClick={() => handleAction(q.id, 'mark_na')}
                            disabled={busyId === q.id}
                            className="rounded-lg bg-stone-800 px-3.5 py-1.5 font-semibold text-white hover:bg-stone-900 cursor-pointer"
                          >
                            Confirm Non-applicable
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Add Custom Question Modal (Advisors / Admins only) */}
      {canAddCustomQuestion && showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1F241D]">Add Custom Diligence Question</h2>
              <button onClick={() => setShowAddModal(false)} className="text-[#5B6355] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <form onSubmit={handleAddCustom} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-semibold text-[#3B4A2B]">Question Text *</label>
                <textarea
                  required
                  rows={2}
                  value={customForm.text}
                  onChange={(e) => setCustomForm({ ...customForm, text: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-[#3B4A2B]">Category</label>
                  <select
                    value={customForm.category}
                    onChange={(e) => setCustomForm({ ...customForm, category: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2"
                  >
                    {CATEGORIES.slice(1).map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-[#3B4A2B]">Importance</label>
                  <select
                    value={customForm.importance}
                    onChange={(e) => setCustomForm({ ...customForm, importance: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-semibold text-[#3B4A2B]">Requirement Type</label>
                  <select
                    value={customForm.requirement_type}
                    onChange={(e) =>
                      setCustomForm({ ...customForm, requirement_type: e.target.value })
                    }
                    className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2"
                  >
                    <option value="Mandatory">Mandatory</option>
                    <option value="Recommended">Recommended</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold text-[#3B4A2B]">Expected Docs (comma separated)</label>
                  <input
                    type="text"
                    value={customForm.expected_documents}
                    onChange={(e) =>
                      setCustomForm({ ...customForm, expected_documents: e.target.value })
                    }
                    placeholder="Board Consent, Policy PDF"
                    className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="rounded-lg border border-[#CBD4BE] px-4 py-2 font-medium text-[#3B4A2B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#3B4A2B] px-4 py-2 font-semibold text-white"
                >
                  Add Question
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
