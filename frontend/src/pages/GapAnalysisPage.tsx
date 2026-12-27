import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertTriangle, RefreshCw, Loader2 } from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import type { GapFinding } from '../types';

export const GapAnalysisPage: React.FC = () => {
  const { refreshDashboard } = useAuth();
  const [gaps, setGaps] = useState<GapFinding[]>([]);
  const [loading, setLoading] = useState(true);
  const [validating, setValidating] = useState(false);

  const [category, setCategory] = useState('');
  const [severity, setSeverity] = useState('');
  const [reqType, setReqType] = useState('');
  const [gapType, setGapType] = useState('');

  const loadGaps = useCallback(async () => {
    setLoading(true);
    try {
      const params: Record<string, string> = {};
      if (category) params.category = category;
      if (severity) params.severity = severity;
      if (reqType) params.requirement_type = reqType;
      if (gapType) params.gap_type = gapType;
      const data = await api.getGaps(params);
      setGaps(data);
    } finally {
      setLoading(false);
    }
  }, [category, severity, reqType, gapType]);

  useEffect(() => {
    loadGaps();
  }, [loadGaps]);

  const handleRevalidate = async () => {
    setValidating(true);
    try {
      await api.validateAssessment();
      await loadGaps();
      await refreshDashboard();
    } finally {
      setValidating(false);
    }
  };

  const handleResolution = async (gap: GapFinding) => {
    const updated = await api.updateGapResolution(gap.id, !gap.is_resolved);
    setGaps((prev) => prev.map((item) => item.id === updated.id ? updated : item));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs">
        <div>
          <h1 className="text-xl font-bold text-[#1F241D]">Validation & Gap Analysis</h1>
          <p className="mt-1 text-xs text-[#5B6355]">
            Identifies missing mandatory disclosures, missing documents, expired files, low-confidence
            AI answers, and cross-document discrepancies.
          </p>
        </div>
        <button
          onClick={handleRevalidate}
          disabled={validating}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B4A2B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2B3620] cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${validating ? 'animate-spin' : ''}`} />
          <span>{validating ? 'Validating...' : 'Re-Run Validation Agent'}</span>
        </button>
      </div>

      {/* Filters */}
      <div className="grid gap-3 rounded-2xl border border-[#DCE1D5] bg-white p-4 shadow-xs sm:grid-cols-4">
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs"
        >
          <option value="">All Categories</option>
          <option value="Financial Due Diligence">Financial Due Diligence</option>
          <option value="Legal and Regulatory Compliance">Legal and Regulatory Compliance</option>
          <option value="Operational Due Diligence">Operational Due Diligence</option>
          <option value="Taxation">Taxation</option>
          <option value="Human Resources">Human Resources</option>
          <option value="Technology and Cybersecurity">Technology and Cybersecurity</option>
          <option value="Industry-Specific Compliance">Industry-Specific Compliance</option>
          <option value="Corporate Governance">Corporate Governance</option>
          <option value="Document Hygiene">Document Hygiene</option>
        </select>

        <select
          value={severity}
          onChange={(e) => setSeverity(e.target.value)}
          className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs"
        >
          <option value="">All Priorities</option>
          <option value="Critical">Critical</option>
          <option value="High">High</option>
          <option value="Medium">Medium</option>
          <option value="Low">Low</option>
        </select>

        <select
          value={reqType}
          onChange={(e) => setReqType(e.target.value)}
          className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs"
        >
          <option value="">All Requirement Types</option>
          <option value="Mandatory">Mandatory</option>
          <option value="Recommended">Recommended</option>
        </select>

        <select
          value={gapType}
          onChange={(e) => setGapType(e.target.value)}
          className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs"
        >
          <option value="">All Gap Types</option>
          <option value="Critical Missing">Critical Missing</option>
          <option value="Missing Document">Missing Document</option>
          <option value="Low Confidence">Low Confidence</option>
          <option value="Incomplete Answer">Incomplete Answer</option>
          <option value="Conflicting Evidence">Conflicting Evidence</option>
          <option value="Expired Document">Expired Document</option>
        </select>
      </div>

      {/* Gap Cards */}
      {loading ? (
        <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-[#DCE1D5] bg-white p-10 text-center text-sm text-[#5B6355]">
          <Loader2 className="h-6 w-6 animate-spin text-[#3B4A2B]" />
          <span>Analyzing compliance & evidence gaps...</span>
        </div>
      ) : gaps.length === 0 ? (
        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-8 text-center text-sm text-emerald-800">
          No gaps match the current filters!
        </div>
      ) : (
        <div className="space-y-3">
          {gaps.map((g) => (
            <div
              key={g.id}
              className={`rounded-2xl border bg-white p-5 shadow-2xs ${
                g.severity === 'Critical' ? 'border-red-200' : 'border-[#DCE1D5]'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertTriangle
                    className={`h-4 w-4 ${
                      g.severity === 'Critical' ? 'text-red-700' : 'text-amber-700'
                    }`}
                  />
                  <h3 className="text-sm font-bold text-[#1F241D]">{g.title}</h3>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  <StatusBadge value={g.severity} />
                  <StatusBadge value={g.requirement_type} />
                  {g.is_resolved && <StatusBadge value="Addressed" />}
                  <span className="rounded-full bg-[#F8F6F1] border border-[#DCE1D5] px-2.5 py-0.5 text-xs text-[#5B6355]">
                    {g.gap_type}
                  </span>
                </div>
              </div>

              <div className="mt-3 grid gap-3 text-xs md:grid-cols-3">
                <div className="rounded-xl bg-[#F8F6F1] p-3">
                  <p className="font-semibold text-[#3B4A2B]">What Is Missing</p>
                  <p className="mt-1 text-[#42493D]">{g.what_is_missing}</p>
                </div>
                <div className="rounded-xl bg-[#F8F6F1] p-3">
                  <p className="font-semibold text-[#3B4A2B]">Why It Matters</p>
                  <p className="mt-1 text-[#42493D]">{g.why_it_matters}</p>
                </div>
                <div className="rounded-xl bg-[#EEF2E8] p-3">
                  <p className="font-semibold text-[#2B3620]">Recommended Resolution</p>
                  <p className="mt-1 text-[#2B3620]">{g.recommended_resolution}</p>
                  {g.required_document && (
                    <p className="mt-1.5 text-[11px] font-medium text-[#4B5D38]">
                      Required Doc: {g.required_document}
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-3 flex gap-3 text-xs">
                <button onClick={() => handleResolution(g)} className="font-semibold text-[#3B4A2B] hover:underline cursor-pointer">
                  {g.is_resolved ? 'Reopen gap' : 'Mark addressed'}
                </button>
                <Link to="/documents" className="font-semibold text-[#3B4A2B] hover:underline">
                  Upload Evidence →
                </Link>
                <Link to="/questionnaire" className="font-semibold text-[#3B4A2B] hover:underline">
                  Edit in Questionnaire →
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
