import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
  Cpu,
  Database,
  DollarSign,
  Download,
  FileCheck2,
  Layers,
  Loader2,
  Lock,
  Save,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

type TabKey = 'valuation' | 'costs' | 'perspectives' | 'architecture';

export const DealIntelligencePage: React.FC = () => {
  const { refreshDashboard } = useAuth();
  const [data, setData] = useState<any>(null);
  const [tab, setTab] = useState<TabKey>('valuation');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [targetRaise, setTargetRaise] = useState<string>('');
  const [expectedVal, setExpectedVal] = useState<string>('');
  const [isFrozen, setIsFrozen] = useState(false);
  const [freezeReason, setFreezeReason] = useState('');
  const [usePlan, setUsePlan] = useState<Record<string, number>>({
    'Product & Engineering': 35,
    'Sales, GTM & Growth': 30,
    'Compliance, Audit & Legal Cleanup': 15,
    'Working Capital & Talent': 20,
  });

  const loadIntel = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getDealIntelligence();
      setData(res);
      const fj = res.funding_journey;
      setTargetRaise(String(fj.target_raise_amount || ''));
      setExpectedVal(
        res.valuation.founder_expected_valuation
          ? String(res.valuation.founder_expected_valuation)
          : ''
      );
      setIsFrozen(Boolean(fj.is_fundraising_frozen));
      setFreezeReason(fj.freeze_reason || '');
      if (fj.funding_use_plan) setUsePlan(fj.funding_use_plan);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadIntel();
  }, [loadIntel]);

  const handleSaveFundingPlan = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaveError(null);
    setSaving(true);
    try {
      const updated = await api.updateFundingPlan({
        target_raise_amount: targetRaise ? Number(targetRaise) : null,
        expected_valuation: expectedVal ? Number(expectedVal) : null,
        is_fundraising_frozen: isFrozen,
        freeze_reason: freezeReason || null,
        funding_use_plan: usePlan,
      });
      setData(updated);
      await refreshDashboard();
    } catch (err: any) {
      setSaveError(err.message || 'Failed to save plan.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="flex flex-col items-center justify-center gap-2.5 rounded-2xl border border-[#DCE1D5] bg-white p-10 text-center text-sm text-[#5B6355]">
        <Loader2 className="h-6 w-6 animate-spin text-[#3B4A2B]" />
        <span>Loading your company summary...</span>
      </div>
    );
  }

  const sym = data.currency_symbol || '$';
  const locale = data.currency === 'GBP' ? 'en-GB' : 'en-US';
  const fmtMoney = (n: number | string) => `${sym}${Number(n).toLocaleString(locale)}`;
  const val = data.valuation;
  const docIntel = data.document_intelligence;
  const fj = data.funding_journey;
  const costs = data.transaction_costs;
  const persp = data.perspectives;
  const metrics = data.extracted_financials || {};
  const allocTotal = Object.values(usePlan).reduce((a, b) => a + Number(b || 0), 0);
  const hasValuationBasis = Number(val.annual_revenue_basis || 0) > 0;

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[#1F241D]">Company Value & Next Steps</h1>
            <p className="mt-1 text-xs text-[#5B6355]">
              Evidence based estimate from your revenue, industry multiple, readiness and reported debt.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-[#EEF2E8] px-3 py-1 font-semibold text-[#3B4A2B]">
              Readiness: {data.readiness_score}%
            </span>
            <span className="rounded-full border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-1 font-semibold text-[#3B4A2B]">
              Docs: {docIntel.uploaded_count}
            </span>
          </div>
        </div>

        {saveError && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
            {saveError}
          </div>
        )}

        <div className="mt-5 flex flex-wrap gap-2">
          {[
            { id: 'valuation', label: '1. What To Do & Value', icon: TrendingUp },
            { id: 'costs', label: '2. Full Journey & Fees', icon: DollarSign },
            { id: 'perspectives', label: '3. Investor View', icon: UserCheck },
            { id: 'architecture', label: '4. System Diagram', icon: Cpu },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id as TabKey)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition cursor-pointer ${
                tab === id
                  ? 'bg-[#3B4A2B] text-white'
                  : 'border border-[#D4DCC9] bg-[#F8F6F1] text-[#3B4A2B] hover:bg-[#EEF2E8]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: WHAT TO DO & VALUE */}
      {tab === 'valuation' && (
        <div className="space-y-6">
          {/* 1. ACTIONABLE 3-STEP GUIDE FOR THE COMPANY */}
          <div className="rounded-2xl border border-[#CBD4BE] bg-[#EEF2E8] p-5 space-y-4">
            <div>
              <p className="text-xs font-bold uppercase tracking-wide text-[#3B4A2B]">
                What Your Company Should Do Next
              </p>
              <p className="mt-1 text-sm text-[#1F241D]">
                Use the current evidence to work through open deal readiness gaps. Their completion does not guarantee a higher valuation.
              </p>
            </div>

            <div className="grid gap-3 md:grid-cols-3">
              <div className="flex flex-col justify-between rounded-xl border border-[#D4DCC9] bg-white p-4">
                <div>
                  <span className="inline-block rounded-full bg-[#3B4A2B] px-2.5 py-0.5 text-[10px] font-bold text-white">
                    STEP 1
                  </span>
                  <p className="mt-2 text-sm font-bold text-[#1F241D]">
                    {docIntel.questions_needing_evidence > 0
                      ? `Upload ${docIntel.questions_needing_evidence} Missing Doc Items`
                      : 'All Document Topics Covered'}
                  </p>
                  <p className="mt-1 text-xs text-[#5B6355]">
                    {docIntel.summary_only_count > 0
                      ? `${docIntel.summary_only_count} file(s) are short summaries—add full PDF/Excel proof.`
                      : 'Add tax, IP, or security PDFs in Document Center.'}
                  </p>
                </div>
                <Link
                  to="/documents"
                  className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#3B4A2B] hover:underline"
                >
                  <span>Go to Document Center</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-[#D4DCC9] bg-white p-4">
                <div>
                  <span className="inline-block rounded-full bg-[#3B4A2B] px-2.5 py-0.5 text-[10px] font-bold text-white">
                    STEP 2
                  </span>
                  <p className="mt-2 text-sm font-bold text-[#1F241D]">
                    Fix Critical Gaps ({persp.investor_view.deal_breakers_count} Left)
                  </p>
                  <p className="mt-1 text-xs text-[#5B6355]">
                    Approve AI answers and resolve red flags so investors don't discount your price.
                  </p>
                </div>
                <Link
                  to="/gaps"
                  className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#3B4A2B] hover:underline"
                >
                  <span>View Missing Gaps</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="flex flex-col justify-between rounded-xl border border-[#D4DCC9] bg-white p-4">
                <div>
                  <span className="inline-block rounded-full bg-[#3B4A2B] px-2.5 py-0.5 text-[10px] font-bold text-white">
                    STEP 3
                  </span>
                  <p className="mt-2 text-sm font-bold text-[#1F241D]">
                    Share Report With Investors / CA
                  </p>
                  <p className="mt-1 text-xs text-[#5B6355]">
                    Download your readiness PDF or connect with a Chartered Accountant for review.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => api.downloadPdfReport()}
                  className="mt-3 inline-flex items-center gap-1 text-xs font-bold text-[#3B4A2B] hover:underline cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Download PDF Report</span>
                </button>
              </div>
            </div>
          </div>

          {/* 2. ONLY 3 CLEAN BIG CARDS */}
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#5B6355]">Yearly Revenue</p>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    val.estimate_quality === 'Document-based'
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {val.estimate_quality === 'Document-based' ? 'Document Extracted' : val.estimate_quality}
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold text-[#1F241D]">
                {hasValuationBasis ? fmtMoney(val.annual_revenue_basis) : 'N/A'}
              </p>
              <p className="mt-1 text-[11px] text-[#5B6355]">{val.estimate_quality}: {val.revenue_source}</p>
              {val.estimate_quality === 'Profile-range estimate' && (
                <p className="mt-1 text-[11px] text-[#5B6355]">
                  Profile range: {fmtMoney(val.annual_revenue_range_low)} – {val.annual_revenue_range_high == null ? 'unbounded' : fmtMoney(val.annual_revenue_range_high)} per year. The displayed point estimate uses the range midpoint where available.
                </p>
              )}
              {metrics.annual_revenue_evidence?.some((item: any) => item.excerpt) && (
                <details className="mt-1 text-[11px] text-[#5B6355]">
                  <summary className="cursor-pointer font-semibold">View extracted revenue evidence</summary>
                  {metrics.annual_revenue_evidence.map((item: any, idx: number) => item.excerpt && (
                    <p key={`${item.source}-${idx}`} className="mt-1">{item.source}{item.period ? ` (${item.period})` : ''}: “{item.excerpt}”</p>
                  ))}
                </details>
              )}
              <p className="mt-2 text-[11px] text-[#5B6355]">
                Debt: <strong>{metrics.debt ? fmtMoney(metrics.debt) : 'None found'}</strong> ·
                Runway: <strong>{metrics.cash_runway_months ? `${metrics.cash_runway_months}m` : 'N/A'}</strong>
              </p>
            </div>

            <div className="rounded-2xl border-2 border-[#3B4A2B] bg-white p-5 shadow-2xs">
              <p className="text-xs font-bold text-[#2B3620]">Indicative Base Case</p>
              <p className="mt-2 text-2xl font-bold text-[#2B3620]">
                {hasValuationBasis ? fmtMoney(val.true_risk_adjusted_value) : 'Unavailable'}
              </p>
              {hasValuationBasis && (
                <p className="mt-2 text-xs font-semibold text-[#3B4A2B]">
                  Illustrative range: {fmtMoney(val.valuation_range_low)} – {val.valuation_range_high == null ? 'not capped' : fmtMoney(val.valuation_range_high)}
                </p>
              )}
              <p className="mt-2 text-[11px] text-[#5B6355]">
                Base multiple and current <strong>{data.readiness_score}%</strong> readiness score. This is a model scenario, not a market valuation.
              </p>
            </div>

            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5">
              <p className="text-xs font-semibold text-[#5B6355]">Illustrative 2× Scenario</p>
              <p className="mt-2 text-2xl font-bold text-emerald-800">
                {hasValuationBasis ? fmtMoney(val.upside_2x_potential) : 'Unavailable'}
              </p>
              <p className="mt-2 text-[11px] text-[#5B6355]">
              Scenario only; twice the base case, assuming revenue grows while the multiple, readiness factor and debt stay unchanged
              </p>
            </div>
          </div>

          {/* 3. TEST ASKING PRICE & FUNDING PLAN + SIMPLE CHART */}
          <div className="grid gap-6 lg:grid-cols-12">
            <div className="lg:col-span-12 rounded-xl border border-[#DCE1D5] bg-white px-4 py-3 text-xs text-[#42493D]">
              <strong>How this estimate is calculated:</strong> {val.calculation}. Multiple used: {val.base_multiple_used}x ({val.industry_multiple_range}); readiness adjustment: {val.readiness_adjustment_factor}x; debt deducted: {fmtMoney(val.debt_deducted)}.
              {metrics.conflicts?.length > 0 && <p className="mt-2 font-semibold text-amber-800">Extracted figures need reconciliation: {metrics.conflicts.map((c: any) => c.metric).join(', ')}.{metrics.conflicts.some((c: any) => c.metric === 'annual_revenue') ? ' Conflicting revenue is excluded from the valuation.' : ''}</p>}
            </div>
            <form
              onSubmit={handleSaveFundingPlan}
              className="rounded-2xl border border-[#DCE1D5] bg-white p-6 space-y-4 lg:col-span-5"
            >
              <div>
                <h2 className="text-base font-bold text-[#1F241D]">Test Your Price & Plan Funding</h2>
                <p className="text-xs text-[#5B6355]">
                  Enter what you hope to raise and check if investors will agree with your price.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-[#3B4A2B]">Money to Raise ({sym})</label>
                  <input
                    type="number"
                    min={0}
                    value={targetRaise}
                    onChange={(e) => setTargetRaise(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#3B4A2B]">Your Asking Price ({sym})</label>
                  <input
                    type="number"
                    min={0}
                    value={expectedVal}
                    onChange={(e) => setExpectedVal(e.target.value)}
                    placeholder="e.g. 8000000"
                    className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFrozen}
                  onChange={(e) => setIsFrozen(e.target.checked)}
                  className="accent-[#3B4A2B]"
                />
                <span>Our fundraising is currently paused / stuck</span>
              </label>

              {isFrozen && (
                <input
                  type="text"
                  value={freezeReason}
                  onChange={(e) => setFreezeReason(e.target.value)}
                  placeholder="Why did investors pause? (e.g. missing tax docs)"
                  className="w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs"
                />
              )}

              <div className="space-y-2 text-xs">
                <div className="flex justify-between font-semibold text-[#3B4A2B]">
                  <span>How You Will Spend the Money (%)</span>
                  <span className={allocTotal === 100 ? 'text-emerald-700' : 'text-amber-700'}>
                    {allocTotal}%
                  </span>
                </div>
                {Object.entries(usePlan).map(([bucket, pct]) => (
                  <div key={bucket} className="flex items-center justify-between gap-2">
                    <span className="text-[#42493D] truncate">{bucket}</span>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={pct}
                      onChange={(e) =>
                        setUsePlan((prev) => ({ ...prev, [bucket]: Number(e.target.value) }))
                      }
                      className="w-20 rounded border border-[#D4DCC9] bg-[#F8F6F1] px-2 py-1 text-right"
                    />
                  </div>
                ))}
              </div>

              <button
                type="submit"
                disabled={saving}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-[#3B4A2B] py-2.5 text-xs font-semibold text-white hover:bg-[#2B3620] cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>{saving ? 'Checking...' : 'Check Price & Save Plan'}</span>
              </button>
            </form>

            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 space-y-4 lg:col-span-7">
              <div className="rounded-xl border border-[#D4DCC9] bg-[#F8F6F1] p-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#1F241D]">Investor Price Check</h2>
                  <span className="rounded-full bg-[#EEF2E8] px-2.5 py-0.5 text-[11px] font-semibold text-[#2B3620]">
                    {val.stance_badge}
                  </span>
                </div>
                <p className="mt-1.5 text-sm font-semibold text-[#3B4A2B]">{val.stance}</p>
                <p className="mt-1 text-xs text-[#42493D]">{val.stance_reason}</p>
              </div>

              <div>
                <h3 className="text-sm font-bold text-[#1F241D]">2× Scenario & Readiness Roadmap</h3>
                <p className="text-xs text-[#5B6355]">
                  Current estimate compared with an illustrative 2× scenario. Closing gaps improves evidence quality; it does not guarantee a valuation increase.
                </p>
                <div className="mt-3 h-52 w-full">
                  {!hasValuationBasis ? (
                    <div className="flex h-full items-center justify-center rounded-xl bg-[#F8F6F1] px-5 text-center text-xs text-[#5B6355]">
                      Add reliable annual revenue evidence to calculate a current estimate or 2× scenario.
                    </div>
                  ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={fj.trajectory}>
                      <CartesianGrid strokeDasharray="3 3" stroke="#E8ECE2" />
                      <XAxis dataKey="stage" tick={{ fontSize: 10, fill: '#5B6355' }} />
                      <YAxis
                        tickFormatter={(v) => `${sym}${Math.round(v / 1_000_000)}M`}
                        tick={{ fontSize: 11, fill: '#5B6355' }}
                      />
                      <Tooltip formatter={(value: any) => [fmtMoney(value), 'Scenario value']} />
                      <Area
                        type="monotone"
                        dataKey="estimated_value"
                        stroke="#3B4A2B"
                        fill="#DDE5D2"
                        strokeWidth={2.5}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                  )}
                </div>
                <p className="mt-2 text-[11px] text-[#5B6355]">{fj.two_x_scenario.assumption}</p>
                {fj.two_x_scenario.required_annual_revenue && (
                  <div className="mt-2 rounded-lg border border-[#DCE1D5] bg-[#F8F6F1] p-3 text-xs text-[#42493D]">
                    <p className="font-semibold text-[#2B3620]">Revenue milestone under this scenario</p>
                    <p className="mt-1">Reach {fmtMoney(fj.two_x_scenario.required_annual_revenue)} annual revenue to model 2× the base valuation.</p>
                    {fj.two_x_scenario.additional_annual_revenue_required != null && fj.two_x_scenario.revenue_multiple_required != null && (
                      <p className="mt-1">That is about {fj.two_x_scenario.revenue_multiple_required}× the current revenue basis, or {fmtMoney(fj.two_x_scenario.additional_annual_revenue_required)} more annual revenue. Baseline: {val.revenue_source}.</p>
                    )}
                    <p className="mt-1 text-[11px] text-[#5B6355]">This is a target calculation, not a forecast. Set a timeline and operating plan using your actual pricing, customer count, retention and capacity.</p>
                  </div>
                )}
                <div className="mt-4 space-y-2">
                  <h4 className="text-xs font-bold text-[#1F241D]">Company-specific steps to improve deal readiness</h4>
                  {fj.roadmap_steps.map((step: any, idx: number) => (
                    <div key={`${step.question_code || step.title}-${idx}`} className="rounded-lg border border-[#E1E6DA] bg-[#FCFBF8] p-3 text-xs">
                      <p className="font-semibold text-[#2B3620]">{idx + 1}. {step.title}</p>
                      <p className="mt-1 text-[#42493D]">{step.action}</p>
                      {step.evidence && <p className="mt-1 text-[11px] text-[#5B6355]">Evidence: {step.evidence}</p>}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: FULL JOURNEY & FEES */}
      {tab === 'costs' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#D4DCC9] bg-[#EEF2E8] p-6">
            <div>
              <h2 className="text-base font-bold text-[#2B3620]">
                Full 5-Step Deal Journey, Timeline & Fees
              </h2>
              <p className="mt-1 text-xs text-[#3B4A2B]">
                Planning ranges based on company size and deal type; these are not local provider quotes.
              </p>
            </div>
            <div className="flex gap-5 text-right">
              <div>
                <p className="text-xs text-[#5B6355]">Total Estimated Fees</p>
                <p className="text-xl font-bold text-[#2B3620]">
                  {fmtMoney(costs.total_estimated_cost_low)} – {fmtMoney(costs.total_estimated_cost_high)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5B6355]">Total Time</p>
                <p className="text-xl font-bold text-[#2B3620]">{costs.estimated_total_timeline}</p>
              </div>
            </div>
          </div>

          <div className="space-y-3">
            {costs.stages.map((s: any) => (
              <div
                key={s.stage}
                className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#DCE1D5] bg-white p-5"
              >
                <div className="max-w-2xl space-y-1">
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-[#EEF2E8] px-2.5 py-0.5 text-xs font-bold text-[#3B4A2B]">
                      {s.timeline_weeks}
                    </span>
                    <h3 className="text-sm font-bold text-[#1F241D]">{s.stage}</h3>
                  </div>
                  <p className="text-xs text-[#525A4D]">{s.activities}</p>
                  <p className="text-[11px] font-medium text-[#5B6355]">Handled by: {s.owner}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[#5B6355]">Planning Range</p>
                  <p className="text-base font-bold text-[#3B4A2B]">
                    {fmtMoney(s.estimated_cost_low)} – {fmtMoney(s.estimated_cost_high)}
                  </p>
                </div>
              </div>
            ))}
          </div>
          <p className="text-xs text-[#5B6355]">{costs.estimate_basis} {costs.note}</p>
        </div>
      )}

      {/* TAB 3: INVESTOR VIEW */}
      {tab === 'perspectives' && (
        <div className="space-y-6">
          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 space-y-3">
              <div className="flex items-center gap-2 text-[#3B4A2B]">
                <Building2 className="h-5 w-5" />
                <h2 className="text-base font-bold">Your View (Founder)</h2>
              </div>
              <p className="text-xs font-semibold text-[#1F241D]">{persp.founder_view.headline}</p>
              <div>
                <p className="text-xs font-bold text-[#3B4A2B]">What Looks Good</p>
                <ul className="mt-1 space-y-1 text-xs text-[#42493D]">
                  {persp.founder_view.strengths.map((st: string) => (
                    <li key={st} className="flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700" />
                      <span>{st}</span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-bold text-[#3B4A2B]">What to Fix Next</p>
                <ul className="mt-1 list-disc pl-4 text-xs text-[#42493D] space-y-1">
                  {persp.founder_view.immediate_focus.map((f: string) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="rounded-2xl border border-[#3B4A2B] bg-[#FCFBF8] p-6 space-y-3">
              <div className="flex items-center gap-2 text-[#2B3620]">
                <UserCheck className="h-5 w-5" />
                <h2 className="text-base font-bold">What an Investor Sees</h2>
              </div>
              <p className="rounded-lg bg-[#EEF2E8] px-3 py-2 text-xs font-bold text-[#2B3620]">
                Decision: {persp.investor_view.verdict}
              </p>
              <div>
                <p className="text-xs font-bold text-red-800">
                  Major Blockers ({persp.investor_view.deal_breakers_count})
                </p>
                {persp.investor_view.deal_breakers.length === 0 ? (
                  <p className="mt-1 text-xs text-emerald-700">No major blockers left!</p>
                ) : (
                  <ul className="mt-1 list-disc pl-4 text-xs text-red-900 space-y-1">
                    {persp.investor_view.deal_breakers.map((d: string) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                )}
              </div>
              {persp.investor_view.diligence_concerns.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-amber-800">Document Quality Warnings</p>
                  <ul className="mt-1 list-disc pl-4 text-xs text-amber-900 space-y-1">
                    {persp.investor_view.diligence_concerns.map((c: string) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6">
            <h2 className="text-sm font-bold text-[#1F241D]">
              Documents Needed For Your Stage: {docIntel.required_data_level}
            </h2>
            <p className="mt-1 text-xs text-[#5B6355]">
              <strong>Real Primary Docs:</strong> {docIntel.substantiated_count} ·{' '}
              <strong>Short Summary Docs Only:</strong> {docIntel.summary_only_count} ·{' '}
              <strong>Still Missing:</strong> {docIntel.remaining_missing_document_items} items
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 text-xs">
              {docIntel.level_requirements.map((req: string) => (
                <div
                  key={req}
                  className="flex items-center gap-2 rounded-lg border border-[#E1E6DA] bg-[#F8F6F1] p-3"
                >
                  <FileCheck2 className="h-4 w-4 shrink-0 text-[#4B5D38]" />
                  <span>{req}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: SYSTEM DIAGRAM */}
      {tab === 'architecture' && (
        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 space-y-6">
          <div>
            <h2 className="text-base font-bold text-[#1F241D]">
              How ClariDue Works Inside (System Architecture)
            </h2>
            <p className="mt-1 text-xs text-[#5B6355]">
              Simple end-to-end map of the website, security lock, 6 AI agents, and database.
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-[#CBD4BE] bg-[#F8F6F1] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#3B4A2B]">
                <Layers className="h-4 w-4" />
                <span>1. Website (Frontend)</span>
              </div>
              <p className="text-[11px] text-[#42493D]">
                React 19 + TypeScript + Tailwind CSS + Recharts.
              </p>
            </div>

            <div className="rounded-xl border border-[#CBD4BE] bg-[#F8F6F1] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#3B4A2B]">
                <Lock className="h-4 w-4" />
                <span>2. Security Lock (API)</span>
              </div>
              <p className="text-[11px] text-[#42493D]">
                FastAPI + JWT Login + bcrypt. Keeps every company's files separate.
              </p>
            </div>

            <div className="rounded-xl border border-[#3B4A2B] bg-[#EEF2E8] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#2B3620]">
                <Cpu className="h-4 w-4" />
                <span>3. Central AI Brain</span>
              </div>
              <p className="text-[11px] text-[#2B3620]">
                Runs 6 Python AI Agents + Clari AI Chatbot (works free in Demo Mode or Live API Key).
              </p>
            </div>

            <div className="rounded-xl border border-[#CBD4BE] bg-[#F8F6F1] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#3B4A2B]">
                <Database className="h-4 w-4" />
                <span>4. Database & PDF</span>
              </div>
              <p className="text-[11px] text-[#42493D]">
                SQLAlchemy (SQLite / PostgreSQL-ready) + ReportLab PDF Generator.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {[
              {
                name: 'Agent 1: Question Maker',
                desc: 'Picks US/UK and industry-specific questions based on your onboarding answers.',
              },
              {
                name: 'Agent 2: Document Reader',
                desc: 'Reads PDF/Word/Excel, checks if doc is real vs short summary, and extracts revenue & evidence.',
              },
              {
                name: 'Agent 3: Gap Checker',
                desc: 'Finds missing mandatory items, old files, conflicting numbers, and shallow summaries.',
              },
              {
                name: 'Agent 4: Score Calculator',
                desc: 'Calculates 0–100% score using transparent weights (Critical=5, High=4, Med=2, Low=1).',
              },
              {
                name: 'Agent 5: Action Planner',
                desc: 'Creates a step-by-step fix list assigned to Finance, Legal, Tax, or Tech teams.',
              },
              {
                name: 'Agent 6 + Clari AI Chat',
                desc: 'Shows an indicative valuation scenario, company-specific readiness actions, and illustrative cost ranges.',
              },
            ].map((a) => (
              <div key={a.name} className="rounded-xl border border-[#DCE1D5] bg-[#FCFBF8] p-4">
                <p className="font-bold text-[#2B3620] flex items-center gap-1.5">
                  <ArrowRight className="h-3.5 w-3.5 text-[#4B5D38]" />
                  <span>{a.name}</span>
                </p>
                <p className="mt-1 text-[11px] text-[#525A4D]">{a.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
