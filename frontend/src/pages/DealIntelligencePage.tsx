import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Building2,
  Cpu,
  Database,
  DollarSign,
  FileCheck2,
  Layers,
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
      setExpectedVal(res.valuation.founder_expected_valuation ? String(res.valuation.founder_expected_valuation) : '');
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
      alert(err.message || 'Failed to save funding plan.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="rounded-2xl border border-[#DCE1D5] bg-white p-8 text-center text-sm text-[#5B6355]">
        Running Valuation, Document Depth & Transaction Cost Intelligence...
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

  return (
    <div className="space-y-6">
      {/* Header & Tabs */}
      <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[#1F241D]">
              Deal Intelligence, Valuation & System Architecture
            </h1>
            <p className="mt-1 text-xs text-[#5B6355]">
              True risk-adjusted valuation, document substantiation depth, capital deployment plan,
              transaction charges, Founder/Investor views, and system architecture.
            </p>
          </div>
          <span className="rounded-full bg-[#EEF2E8] px-3 py-1 text-xs font-semibold text-[#3B4A2B]">
            Readiness: {data.readiness_score}% · Avg Doc Depth: {docIntel.average_depth_score}/100
          </span>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {[
            { id: 'valuation', label: '1. Valuation & Funding Plan', icon: TrendingUp },
            { id: 'costs', label: '2. Complete Journey & Costs', icon: DollarSign },
            { id: 'perspectives', label: '3. Founder vs Investor & Doc Level', icon: UserCheck },
            { id: 'architecture', label: '4. End-to-End Architecture', icon: Cpu },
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

      {/* TAB 1: VALUATION & FUNDING PLAN */}
      {tab === 'valuation' && (
        <div className="space-y-6">
          {(!metrics.annual_revenue || docIntel.uploaded_count === 0) && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950">
              <strong>Profile Estimate Mode ({docIntel.uploaded_count} document(s) on this account):</strong>{' '}
              No revenue figure was extracted from uploaded documents yet, so values below use your
              onboarding revenue range ({val.revenue_source}). Upload financial documents in{' '}
              <strong>Document Center</strong> (and click <strong>Re-Analyze All</strong>) to ground
              valuation in real document figures.
            </div>
          )}

          {/* Valuation Summary Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5">
              <p className="text-xs font-medium text-[#5B6355]">Revenue / Run-Rate Basis</p>
              <p className="mt-1.5 text-2xl font-bold text-[#1F241D]">
                {fmtMoney(val.annual_revenue_basis)}
              </p>
              <p className="mt-1 text-[11px] text-[#5B6355]">{val.revenue_source}</p>
            </div>

            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5">
              <p className="text-xs font-medium text-[#5B6355]">Conservative Floor (1x)</p>
              <p className="mt-1.5 text-2xl font-bold text-[#3B4A2B]">
                {fmtMoney(val.conservative_floor)}
              </p>
              <p className="mt-1 text-[11px] text-[#5B6355]">{val.industry_multiple_range}</p>
            </div>

            <div className="rounded-2xl border border-[#3B4A2B] bg-[#EEF2E8] p-5">
              <p className="text-xs font-semibold text-[#2B3620]">True Risk-Adjusted Value</p>
              <p className="mt-1.5 text-2xl font-bold text-[#2B3620]">
                {fmtMoney(val.true_risk_adjusted_value)}
              </p>
              <p className="mt-1 text-[11px] text-[#3B4A2B]">
                Readiness factor: {val.readiness_adjustment_factor}x · Debt deducted:{' '}
                {fmtMoney(val.debt_deducted)}
              </p>
            </div>

            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5">
              <p className="text-xs font-medium text-[#5B6355]">Post-Readiness Upside (up to 2x)</p>
              <p className="mt-1.5 text-2xl font-bold text-emerald-800">
                {fmtMoney(val.upside_2x_potential)}
              </p>
              <p className="mt-1 text-[11px] text-[#5B6355]">
                Full readiness benchmark: {fmtMoney(val.full_readiness_value)}
              </p>
            </div>
          </div>

          {/* Stance + Extracted Financial Metrics */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5 lg:col-span-7 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#1F241D]">Valuation Agreement & Stance</h2>
                <span className="rounded-full bg-[#EEF2E8] px-3 py-0.5 text-xs font-semibold text-[#2B3620]">
                  {val.stance_badge}
                </span>
              </div>
              <p className="text-sm font-semibold text-[#3B4A2B]">{val.stance}</p>
              <p className="text-xs text-[#42493D] leading-relaxed">{val.stance_reason}</p>
              <p className="rounded-lg bg-[#F8F6F1] p-2.5 text-[11px] text-[#5B6355]">{val.disclaimer}</p>
            </div>

            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5 lg:col-span-5">
              <h2 className="text-sm font-bold text-[#1F241D]">Metrics Extracted from Docs</h2>
              <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-[#F8F6F1] p-3">
                  <p className="text-[#5B6355]">Annual Revenue / ARR</p>
                  <p className="mt-0.5 font-bold text-[#1F241D]">
                    {metrics.annual_revenue ? fmtMoney(metrics.annual_revenue) : 'Not in docs yet'}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F8F6F1] p-3">
                  <p className="text-[#5B6355]">Deferred Revenue</p>
                  <p className="mt-0.5 font-bold text-[#1F241D]">
                    {metrics.deferred_revenue ? fmtMoney(metrics.deferred_revenue) : 'Not detected'}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F8F6F1] p-3">
                  <p className="text-[#5B6355]">Debt / Credit Facility</p>
                  <p className="mt-0.5 font-bold text-[#1F241D]">
                    {metrics.debt ? fmtMoney(metrics.debt) : 'None extracted'}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F8F6F1] p-3">
                  <p className="text-[#5B6355]">Gross Margin / Runway</p>
                  <p className="mt-0.5 font-bold text-[#1F241D]">
                    {metrics.gross_margin_pct ? `${metrics.gross_margin_pct}%` : '—'}
                    {metrics.cash_runway_months ? ` · ${metrics.cash_runway_months}m` : ''}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Interactive Funding Plan & Assessment -> Raise -> Growth Trajectory */}
          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleSaveFundingPlan}
              className="rounded-2xl border border-[#DCE1D5] bg-white p-6 space-y-4 lg:col-span-5"
            >
              <div>
                <h2 className="text-base font-bold text-[#1F241D]">
                  Capital Use & Fundraising Freeze Planner
                </h2>
                <p className="text-xs text-[#5B6355]">
                  How are you planning to use this funding to unfreeze diligence & grow enterprise value?
                </p>
              </div>

              <label className="flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-950 cursor-pointer">
                <input
                  type="checkbox"
                  checked={isFrozen}
                  onChange={(e) => setIsFrozen(e.target.checked)}
                  className="accent-[#3B4A2B]"
                />
                <span>Our fundraising / deal is currently frozen or stalled</span>
              </label>

              {isFrozen && (
                <div>
                  <label className="block text-xs font-semibold text-[#3B4A2B]">
                    Why is it frozen / what are investors asking?
                  </label>
                  <input
                    type="text"
                    value={freezeReason}
                    onChange={(e) => setFreezeReason(e.target.value)}
                    placeholder="e.g., Missing GAAP financials, IP assignment gaps, valuation mismatch"
                    className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs"
                  />
                </div>
              )}

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="font-semibold text-[#3B4A2B]">Target Raise ({sym})</label>
                  <input
                    type="number"
                    min={0}
                    value={targetRaise}
                    onChange={(e) => setTargetRaise(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-semibold text-[#3B4A2B]">Your Expected Valuation ({sym})</label>
                  <input
                    type="number"
                    min={0}
                    value={expectedVal}
                    onChange={(e) => setExpectedVal(e.target.value)}
                    placeholder="Optional ask"
                    className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2"
                  />
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between font-semibold text-[#3B4A2B]">
                  <span>Planned Use of Funds (%)</span>
                  <span className={allocTotal === 100 ? 'text-emerald-700' : 'text-amber-700'}>
                    Total: {allocTotal}%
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
                <span>{saving ? 'Updating Valuation & Plan...' : 'Save Plan & Compare Valuation'}</span>
              </button>
            </form>

            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 lg:col-span-7">
              <h2 className="text-base font-bold text-[#1F241D]">
                Assessment → Fix Gaps → Raise Funds → Value Increase
              </h2>
              <p className="text-xs text-[#5B6355]">
                Projected enterprise value expansion from current diligence baseline to capital deployment
              </p>

              <div className="mt-4 h-64 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={fj.trajectory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8ECE2" />
                    <XAxis dataKey="stage" tick={{ fontSize: 10, fill: '#5B6355' }} />
                    <YAxis
                      tickFormatter={(v) => `${sym}${Math.round(v / 1_000_000)}M`}
                      tick={{ fontSize: 11, fill: '#5B6355' }}
                    />
                    <Tooltip
                      formatter={(value: any) => [fmtMoney(value), 'Est. Value']}
                    />
                    <Area
                      type="monotone"
                      dataKey="estimated_value"
                      stroke="#3B4A2B"
                      fill="#DDE5D2"
                      strokeWidth={2.5}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>

              <div className="mt-4 grid gap-2 sm:grid-cols-4 text-[11px]">
                {fj.trajectory.map((t: any) => (
                  <div key={t.stage} className="rounded-lg border border-[#E1E6DA] bg-[#F8F6F1] p-2.5">
                    <p className="font-bold text-[#2B3620]">{t.stage}</p>
                    <p className="mt-0.5 font-semibold text-[#1F241D]">
                      {fmtMoney(t.estimated_value)}
                    </p>
                    <p className="text-[#5B6355]">{t.readiness_pct}% ready</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: COMPLETE JOURNEY, COSTS & CHARGES */}
      {tab === 'costs' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#D4DCC9] bg-[#EEF2E8] p-6">
            <div>
              <h2 className="text-base font-bold text-[#2B3620]">
                Estimated End-to-End Transaction Cost & Timeline
              </h2>
              <p className="mt-1 text-xs text-[#3B4A2B]">{costs.note}</p>
            </div>
            <div className="flex gap-4 text-right">
              <div>
                <p className="text-xs text-[#5B6355]">Estimated Total Charges</p>
                <p className="text-xl font-bold text-[#2B3620]">
                  {fmtMoney(costs.total_estimated_cost_low)} – {fmtMoney(costs.total_estimated_cost_high)}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#5B6355]">Expected Duration</p>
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
                  <p className="text-[11px] font-medium text-[#5B6355]">Owner: {s.owner}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[#5B6355]">Estimated Fee Range</p>
                  <p className="text-base font-bold text-[#3B4A2B]">
                    {fmtMoney(s.estimated_cost_low)} – {fmtMoney(s.estimated_cost_high)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: FOUNDER VS INVESTOR PERSPECTIVE & DOCUMENT DEPTH */}
      {tab === 'perspectives' && (
        <div className="space-y-6">
          <div className="grid gap-5 md:grid-cols-2">
            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 space-y-3">
              <div className="flex items-center gap-2 text-[#3B4A2B]">
                <Building2 className="h-5 w-5" />
                <h2 className="text-base font-bold">Founder Readiness Perspective</h2>
              </div>
              <p className="text-xs font-semibold text-[#1F241D]">{persp.founder_view.headline}</p>
              <div>
                <p className="text-xs font-bold text-[#3B4A2B]">Current Strengths</p>
                <ul className="mt-1 list-disc pl-4 text-xs text-[#42493D] space-y-1">
                  {persp.founder_view.strengths.map((st: string) => (
                    <li key={st}>{st}</li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="text-xs font-bold text-[#3B4A2B]">Immediate Action Focus</p>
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
                <h2 className="text-base font-bold">Investor / Acquirer Diligence View</h2>
              </div>
              <p className="rounded-lg bg-[#EEF2E8] px-3 py-2 text-xs font-bold text-[#2B3620]">
                Verdict: {persp.investor_view.verdict}
              </p>
              <p className="text-xs text-[#42493D]">
                <strong>Valuation Stance:</strong> {persp.investor_view.valuation_stance}
              </p>
              <div>
                <p className="text-xs font-bold text-red-800">
                  Deal-Breaker Blockers ({persp.investor_view.deal_breakers_count})
                </p>
                {persp.investor_view.deal_breakers.length === 0 ? (
                  <p className="mt-1 text-xs text-emerald-700">No critical deal-breakers open.</p>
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
                  <p className="text-xs font-bold text-amber-800">Primary Data & Risk Concerns</p>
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
              Document Depth & Stage-Required Data Level: {docIntel.required_data_level}
            </h2>
            <p className="mt-1 text-xs text-[#5B6355]">
              Verdict: <strong>{docIntel.verdict}</strong> · Substantiated files:{' '}
              {docIntel.substantiated_count} · Summary-only files: {docIntel.summary_only_count} ·
              Remaining missing items: {docIntel.remaining_missing_document_items}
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

      {/* TAB 4: END-TO-END SYSTEM ARCHITECTURE */}
      {tab === 'architecture' && (
        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 space-y-6">
          <div>
            <h2 className="text-base font-bold text-[#1F241D]">
              FRACSNET End-to-End Multi-Agent System Design & Architecture
            </h2>
            <p className="mt-1 text-xs text-[#5B6355]">
              Interactive overview of how client actions flow through security isolation, multi-agent
              orchestration, RAG indexing, and valuation intelligence.
            </p>
          </div>

          <div className="grid gap-4 lg:grid-cols-4">
            <div className="rounded-xl border border-[#CBD4BE] bg-[#F8F6F1] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#3B4A2B]">
                <Layers className="h-4 w-4" />
                <span>1. Client Layer (SPA)</span>
              </div>
              <p className="text-[11px] text-[#42493D]">
                React 19 + TypeScript + Tailwind CSS v4 + Recharts + React Router.
              </p>
              <p className="text-[11px] text-[#5B6355]">
                Vite dev proxy routes `/api/*` with JWT Bearer tokens.
              </p>
            </div>

            <div className="rounded-xl border border-[#CBD4BE] bg-[#F8F6F1] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#3B4A2B]">
                <Lock className="h-4 w-4" />
                <span>2. API & Isolation Layer</span>
              </div>
              <p className="text-[11px] text-[#42493D]">
                FastAPI + Pydantic v2 + PyJWT (HS256) + bcrypt.
              </p>
              <p className="text-[11px] text-[#5B6355]">
                Every query & uploaded file is strictly scoped to `company_id`.
              </p>
            </div>

            <div className="rounded-xl border border-[#3B4A2B] bg-[#EEF2E8] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#2B3620]">
                <Cpu className="h-4 w-4" />
                <span>3. Central AI Orchestrator</span>
              </div>
              <p className="text-[11px] text-[#2B3620]">
                Coordinates Agents 1–6 + FRACS AI RAG + Pluggable LLMProvider (`Demo` / `OpenAI`).
              </p>
              <p className="text-[11px] text-[#3B4A2B]">
                Human confirmation required for state-mutating AI actions.
              </p>
            </div>

            <div className="rounded-xl border border-[#CBD4BE] bg-[#F8F6F1] p-4 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-[#3B4A2B]">
                <Database className="h-4 w-4" />
                <span>4. Storage & PDF Engine</span>
              </div>
              <p className="text-[11px] text-[#42493D]">
                SQLAlchemy 2 (18 tables, SQLite / PostgreSQL-ready) + Isolated File Store.
              </p>
              <p className="text-[11px] text-[#5B6355]">
                ReportLab generates executive corporate PDF reports.
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
            {[
              {
                name: 'Agent 1: Questionnaire Generator',
                desc: 'Filters & escalates 8-domain US/UK/5-industry requirements based on stage & deal purpose.',
              },
              {
                name: 'Agent 2: Document Intelligence & Depth',
                desc: 'Parses PDF/DOCX/XLSX/CSV/TXT, checks Substantiated vs Summary-Only depth, extracts metrics & evidence.',
              },
              {
                name: 'Agent 3: Validation & Gap Analysis',
                desc: 'Flags Critical Missing, Expired docs, Low-Confidence answers, Summary-Only gaps, and Numeric Conflicts.',
              },
              {
                name: 'Agent 4: Weighted Scoring Engine',
                desc: 'Computes transparent readiness (Critical=5, High=4, Med=2, Low=1), excluding justified N/A items.',
              },
              {
                name: 'Agent 5: Roadmap & Recommendations',
                desc: 'Maps open gaps to responsible departments and preserves progress across recalculations.',
              },
              {
                name: 'Agent 6 + FRACS AI (Deal & RAG)',
                desc: 'Computes True Value vs 1x–2x upside, transaction costs, Founder/Investor views, and cited RAG chat.',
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
