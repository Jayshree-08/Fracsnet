import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Building2,
  ClipboardList,
  Clock,
  FileUp,
  RefreshCw,
  Users,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api/client';
import { ReadinessRing } from '../components/ReadinessRing';
import { useAuth } from '../context/AuthContext';

export const DashboardPage: React.FC = () => {
  const { dashboard, refreshDashboard } = useAuth();
  const [generating, setGenerating] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  const loadDashboard = async () => {
    setLoadError(null);
    setRetrying(true);
    try {
      await refreshDashboard();
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to load dashboard data. Please retry.');
    } finally {
      setRetrying(false);
    }
  };

  useEffect(() => {
    loadDashboard();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshDashboard]);

  if (!dashboard) {
    if (loadError) {
      return (
        <div className="rounded-2xl border border-red-200 bg-red-50 p-8 text-center text-sm text-red-800">
          <p className="font-semibold">Could not load company dashboard</p>
          <p className="mt-1 text-xs">{loadError}</p>
          <button
            onClick={loadDashboard}
            disabled={retrying}
            className="mt-4 inline-flex items-center gap-2 rounded-lg bg-[#3B4A2B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2B3620] disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${retrying ? 'animate-spin' : ''}`} />
            <span>{retrying ? 'Retrying...' : 'Retry Loading Dashboard'}</span>
          </button>
        </div>
      );
    }

    return (
      <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Loading dashboard">
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 lg:col-span-7 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-11 w-11 rounded-xl bg-[#EEF2E8]" />
                <div className="space-y-2">
                  <div className="h-5 w-40 rounded bg-[#E8ECE2]" />
                  <div className="h-3 w-56 rounded bg-[#F0F2EC]" />
                </div>
              </div>
              <div className="h-6 w-24 rounded-full bg-[#EEF2E8]" />
            </div>
            <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#F8F6F1] p-4 sm:grid-cols-4">
              {[1, 2, 3, 4].map((i) => (
                <div key={i} className="space-y-2">
                  <div className="h-3 w-16 rounded bg-[#E8ECE2]" />
                  <div className="h-4 w-20 rounded bg-[#DCE1D5]" />
                </div>
              ))}
            </div>
            <div className="flex flex-wrap gap-2.5">
              <div className="h-9 w-36 rounded-lg bg-[#E8ECE2]" />
              <div className="h-9 w-32 rounded-lg bg-[#F0F2EC]" />
              <div className="h-9 w-36 rounded-lg bg-[#F0F2EC]" />
            </div>
          </div>

          <div className="flex items-center justify-center rounded-2xl border border-[#DCE1D5] bg-white p-6 lg:col-span-5">
            <div className="flex flex-col items-center gap-3">
              <div className="h-32 w-32 rounded-full border-8 border-[#EEF2E8]" />
              <div className="h-3 w-36 rounded bg-[#E8ECE2]" />
              <p className="text-xs font-medium text-[#5B6355]">Loading company intelligence dashboard...</p>
            </div>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="rounded-xl border border-[#DCE1D5] bg-white p-4 space-y-2">
              <div className="h-3 w-20 rounded bg-[#F0F2EC]" />
              <div className="h-6 w-12 rounded bg-[#E8ECE2]" />
            </div>
          ))}
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          <div className="h-64 rounded-2xl border border-[#DCE1D5] bg-white p-6 lg:col-span-7" />
          <div className="h-64 rounded-2xl border border-[#DCE1D5] bg-white p-6 lg:col-span-5" />
        </div>
      </div>
    );
  }

  const { company, assessment, stats, category_scores, recent_activity, has_questionnaire } = dashboard;

  const chartData = Object.entries(category_scores || {}).map(([name, val]) => ({
    category: name
      .replace(' Due Diligence', '')
      .replace(' and Regulatory Compliance', '')
      .replace(' and Cybersecurity', '')
      .replace('Compliance', 'Comp.'),
    score: val.score,
    answered: val.answered,
    total: val.questions,
  }));

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      await api.generateQuestionnaire();
      await refreshDashboard();
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Row: Company Overview + Readiness Score */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs lg:col-span-7">
          <div className="flex items-start justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EEF2E8] text-[#3B4A2B]">
                <Building2 className="h-5 w-5" />
              </div>
              <div>
                <h1 className="text-xl font-bold text-[#1F241D]">{company.name}</h1>
                <p className="text-xs text-[#5B6355]">
                  {company.profile?.country} · {company.profile?.industry} · {company.profile?.company_size}
                </p>
              </div>
            </div>
            <span className="rounded-full bg-[#EEF2E8] px-3 py-1 text-xs font-semibold text-[#3B4A2B]">
              {assessment.transaction_purpose}
            </span>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 rounded-xl bg-[#F8F6F1] p-4 text-xs sm:grid-cols-4">
            <div>
              <p className="text-[#5B6355]">Employees</p>
              <p className="mt-0.5 font-semibold text-[#1F241D]">{company.profile?.employee_count}</p>
            </div>
            <div>
              <p className="text-[#5B6355]">Revenue Range</p>
              <p className="mt-0.5 font-semibold text-[#1F241D]">{company.profile?.annual_revenue_range}</p>
            </div>
            <div>
              <p className="text-[#5B6355]">Mandatory Done</p>
              <p className="mt-0.5 font-semibold text-[#3B4A2B]">{dashboard.mandatory_completion_pct}%</p>
            </div>
            <div>
              <p className="text-[#5B6355]">Evidence Coverage</p>
              <p className="mt-0.5 font-semibold text-[#3B4A2B]">{dashboard.evidence_coverage_pct}%</p>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="mt-5 flex flex-wrap gap-2.5">
            {!has_questionnaire ? (
              <button
                onClick={handleGenerate}
                disabled={generating}
                className="inline-flex items-center gap-2 rounded-lg bg-[#3B4A2B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2B3620] cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${generating ? 'animate-spin' : ''}`} />
                <span>{generating ? 'Generating...' : 'Generate Questionnaire'}</span>
              </button>
            ) : (
              <Link
                to="/questionnaire"
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B4A2B] px-4 py-2 text-xs font-semibold text-white hover:bg-[#2B3620]"
              >
                <ClipboardList className="h-3.5 w-3.5" />
                <span>Continue Assessment</span>
              </Link>
            )}
            <Link
              to="/documents"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD4BE] bg-white px-3.5 py-2 text-xs font-semibold text-[#3B4A2B] hover:bg-[#EEF2E8]"
            >
              <FileUp className="h-3.5 w-3.5" />
              <span>Upload Documents</span>
            </Link>
            <Link
              to="/gaps"
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-800 hover:bg-red-100"
            >
              <AlertTriangle className="h-3.5 w-3.5" />
              <span>Review Critical Gaps ({stats.critical_missing})</span>
            </Link>
            <Link
              to="/experts"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#CBD4BE] bg-[#F8F6F1] px-3.5 py-2 text-xs font-semibold text-[#3B4A2B] hover:bg-[#EEF2E8]"
            >
              <Users className="h-3.5 w-3.5" />
              <span>Connect with Expert</span>
            </Link>
          </div>
        </div>

        {/* Readiness Overview */}
        <div className="flex flex-col justify-between rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs lg:col-span-5">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-[#1F241D]">Readiness Overview</h2>
              <p className="text-xs text-[#5B6355]">Internal weighted diligence indicator</p>
            </div>
            <Link to="/score" className="text-xs font-semibold text-[#3B4A2B] hover:underline">
              Methodology →
            </Link>
          </div>

          <div className="my-3 flex items-center gap-6">
            <ReadinessRing score={assessment.current_score} />
            <div className="space-y-2 text-xs">
              <div>
                <span className="text-[#5B6355]">Current Score: </span>
                <span className="font-bold text-[#1F241D]">{assessment.current_score}%</span>
              </div>
              <div>
                <span className="text-[#5B6355]">Previous Score: </span>
                <span className="font-semibold text-[#1F241D]">
                  {dashboard.previous_score !== null && dashboard.previous_score !== undefined
                    ? `${dashboard.previous_score}%`
                    : 'Baseline'}
                </span>
              </div>
              <div className="flex items-center gap-1 text-[#5B6355]">
                <Clock className="h-3.5 w-3.5" />
                <span>Updated {new Date(dashboard.last_updated).toLocaleDateString()}</span>
              </div>
            </div>
          </div>

          <p className="rounded-lg bg-[#F8F6F1] px-3 py-2 text-[11px] text-[#5B6355]">
            Preliminary internal indicator only — not a legally certified audit or investment opinion.
          </p>
        </div>
      </div>

      {/* Assessment Statistics */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          { label: 'Total Questions', val: stats.total_questions, cls: 'text-[#1F241D] bg-white' },
          { label: 'Answered', val: stats.answered, cls: 'text-emerald-800 bg-emerald-50/70' },
          { label: 'Needs Review', val: stats.needs_review, cls: 'text-amber-800 bg-amber-50/70' },
          { label: 'Pending', val: stats.pending, cls: 'text-stone-700 bg-white' },
          { label: 'Critical Missing', val: stats.critical_missing, cls: 'text-red-800 bg-red-50/80' },
          { label: 'Non-applicable', val: stats.non_applicable, cls: 'text-[#4B5D38] bg-[#EEF2E8]' },
        ].map((card) => (
          <div key={card.label} className={`rounded-xl border border-[#DCE1D5] p-4 shadow-2xs ${card.cls}`}>
            <p className="text-xs font-medium opacity-80">{card.label}</p>
            <p className="mt-1.5 text-2xl font-bold">{card.val}</p>
          </div>
        ))}
      </div>

      {/* Category Performance + Recent Activity */}
      <div className="grid gap-5 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs lg:col-span-7">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-[#1F241D]">Category Performance</h2>
              <p className="text-xs text-[#5B6355]">Weighted readiness across all 8 diligence domains</p>
            </div>
            <Link
              to="/questionnaire"
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#3B4A2B] hover:underline"
            >
              <span>View Questions</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {chartData.length > 0 ? (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} layout="vertical" margin={{ left: 16, right: 20 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E8ECE2" />
                  <XAxis type="number" domain={[0, 100]} tick={{ fontSize: 11, fill: '#5B6355' }} />
                  <YAxis
                    type="category"
                    dataKey="category"
                    width={120}
                    tick={{ fontSize: 11, fill: '#1F241D' }}
                  />
                  <Tooltip
                    formatter={(value: any) => [`${value}%`, 'Readiness']}
                    contentStyle={{
                      borderRadius: '8px',
                      borderColor: '#DCE1D5',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="score" fill="#4B5D38" radius={[0, 6, 6, 0]} barSize={18} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="flex h-64 items-center justify-center text-sm text-[#5B6355]">
              Generate your questionnaire to inspect category performance.
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs lg:col-span-5">
          <h2 className="text-base font-bold text-[#1F241D]">Recent Activity</h2>
          <p className="text-xs text-[#5B6355]">Latest document uploads, verifications, and score updates</p>

          <div className="mt-4 space-y-3 max-h-72 overflow-y-auto pr-1">
            {recent_activity.length === 0 ? (
              <p className="text-xs text-[#5B6355]">No activity recorded yet.</p>
            ) : (
              recent_activity.map((act) => (
                <div
                  key={act.id}
                  className="rounded-xl border border-[#ECEFE7] bg-[#F8F6F1] px-3.5 py-2.5 text-xs"
                >
                  <p className="font-medium text-[#1F241D]">{act.description}</p>
                  <p className="mt-1 text-[11px] text-[#6A7363]">
                    {new Date(act.created_at).toLocaleString()}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
