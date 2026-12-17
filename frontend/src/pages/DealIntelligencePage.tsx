import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  CheckCircle2,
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
      alert(err.message || 'Failed to save plan.');
    } finally {
      setSaving(false);
    }
  };

  if (loading || !data) {
    return (
      <div className="rounded-2xl border border-[#DCE1D5] bg-white p-8 text-center text-sm text-[#5B6355]">
        Loading company valuation & deal summary...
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
  const hasRealRevenue = Boolean(metrics.annual_revenue);

  return (
    <div className="space-y-6">
      {/* Header & Simple Tabs */}
      <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[#1F241D]">Deal & Valuation Overview</h1>
            <p className="mt-1 text-xs text-[#5B6355]">
              Simple summary of what your company is worth, how to spend funding, deal costs, and
              what investors look for.
            </p>
          </div>
          <div className="flex flex-wrap gap-2 text-xs">
            <span className="rounded-full bg-[#EEF2E8] px-3 py-1 font-semibold text-[#3B4A2B]">
              Readiness: {data.readiness_score}%
            </span>
            <span className="rounded-full border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-1 font-semibold text-[#3B4A2B]">
              Docs Uploaded: {docIntel.uploaded_count}
            </span>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          {[
            { id: 'valuation', label: '1. Company Value & Funding', icon: TrendingUp },
            { id: 'costs', label: '2. Process & Fees', icon: DollarSign },
            { id: 'perspectives', label: '3. Investor View & Doc Check', icon: UserCheck },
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

      {/* TAB 1: COMPANY VALUE & FUNDING */}
      {tab === 'valuation' && (
        <div className="space-y-6">
          {/* Plain-English Takeaway Banner */}
          <div className="rounded-2xl border border-[#CBD4BE] bg-[#EEF2E8] p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-bold uppercase tracking-wide text-[#3B4A2B]">
                  In Plain English
                </p>
                <p className="mt-1 text-sm text-[#1F241D]">
                  Based on <strong>{fmtMoney(val.annual_revenue_basis)}/yr</strong> revenue{' '}
                  {hasRealRevenue ? '(read from your uploaded documents)' : '(estimated from your onboarding profile)'}
                  , your company is worth about{' '}
                  <strong className="text-[#2B3620]">{fmtMoney(val.true_risk_adjusted_value)}</strong>{' '}
                  today—and can grow up to{' '}
                  <strong className="text-emerald-800">{fmtMoney(val.upside_2x_potential)}</strong>{' '}
                  once your missing papers are fixed and funding is deployed.
                </p>
              </div>
              {!hasRealRevenue && (
                <Link
                  to="/documents"
                  className="shrink-0 rounded-lg bg-[#3B4A2B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2B3620]"
                >
                  Upload Financial Doc →
                </Link>
              )}
            </div>
          </div>

          {/* 4 Simple Value Cards */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-[#5B6355]">Yearly Revenue</p>
                <span
                  className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                    hasRealRevenue
                      ? 'bg-emerald-50 text-emerald-800'
                      : 'bg-amber-50 text-amber-800'
                  }`}
                >
                  {hasRealRevenue ? 'From Docs' : 'Estimate'}
                </span>
              </div>
              <p className="mt-2 text-2xl font-bold text-[#1F241D]">
                {fmtMoney(val.annual_revenue_basis)}
              </p>
              <p className="mt-1 text-[11px] text-[#5B6355]">
                {hasRealRevenue ? 'Extracted from your uploaded financials' : 'Upload a financial file for exact numbers'}
              </p>
            </div>

            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5">
              <p className="text-xs font-semibold text-[#5B6355]">Lowest Safe Value</p>
              <p className="mt-2 text-2xl font-bold text-[#3B4A2B]">
                {fmtMoney(val.conservative_floor)}
              </p>
              <p className="mt-1 text-[11px] text-[#5B6355]">
                Minimum value if sold quickly today
              </p>
            </div>

            <div className="rounded-2xl border-2 border-[#3B4A2B] bg-white p-5 shadow-2xs">
              <p className="text-xs font-bold text-[#2B3620]">Fair Value Today</p>
              <p className="mt-2 text-2xl font-bold text-[#2B3620]">
                {fmtMoney(val.true_risk_adjusted_value)}
              </p>
              <p className="mt-1 text-[11px] text-[#5B6355]">
                Adjusted for your {data.readiness_score}% readiness score
              </p>
            </div>

            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5">
              <p className="text-xs font-semibold text-[#5B6355]">Future Potential (Up to 2x)</p>
              <p className="mt-2 text-2xl font-bold text-emerald-800">
                {fmtMoney(val.upside_2x_potential)}
              </p>
              <p className="mt-1 text-[11px] text-[#5B6355]">
                After fixing gaps & growing with funds
              </p>
            </div>
          </div>

          {/* Numbers Found + Do Investors Agree */}
          <div className="grid gap-5 lg:grid-cols-12">
            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5 lg:col-span-6 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#1F241D]">Do Investors Agree With Your Price?</h2>
                <span className="rounded-full bg-[#EEF2E8] px-3 py-0.5 text-xs font-semibold text-[#2B3620]">
                  {val.stance_badge}
                </span>
              </div>
              <p className="text-sm font-semibold text-[#3B4A2B]">{val.stance}</p>
              <p className="text-xs text-[#42493D] leading-relaxed">{val.stance_reason}</p>
              <p className="rounded-lg bg-[#F8F6F1] p-2.5 text-[11px] text-[#5B6355]">
                Note: This is a helpful guide for your pitch, not an official tax or legal valuation.
              </p>
            </div>

            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5 lg:col-span-6">
              <h2 className="text-sm font-bold text-[#1F241D]">Numbers Read From Your Documents</h2>
              <div className="mt-3 grid grid-cols-2 gap-2.5 text-xs">
                <div className="rounded-lg bg-[#F8F6F1] p-3">
                  <p className="text-[#5B6355]">Yearly Revenue</p>
                  <p className="mt-0.5 font-bold text-[#1F241D]">
                    {metrics.annual_revenue ? fmtMoney(metrics.annual_revenue) : 'Not in docs yet'}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F8F6F1] p-3">
                  <p className="text-[#5B6355]">Profit Margin / EBITDA</p>
                  <p className="mt-0.5 font-bold text-[#1F241D]">
                    {metrics.gross_margin_pct ? `${metrics.gross_margin_pct}%` : '—'}
                    {metrics.ebitda ? ` · ${fmtMoney(metrics.ebitda)}` : ''}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F8F6F1] p-3">
                  <p className="text-[#5B6355]">Loans / Debt</p>
                  <p className="mt-0.5 font-bold text-[#1F241D]">
                    {metrics.debt ? fmtMoney(metrics.debt) : 'None found'}
                  </p>
                </div>
                <div className="rounded-lg bg-[#F8F6F1] p-3">
                  <p className="text-[#5B6355]">Cash Runway</p>
                  <p className="mt-0.5 font-bold text-[#1F241D]">
                    {metrics.cash_runway_months ? `${metrics.cash_runway_months} months` : 'Not mentioned'}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Simple Funding Plan + Growth Chart */}
          <div className="grid gap-6 lg:grid-cols-12">
            <form
              onSubmit={handleSaveFundingPlan}
              className="rounded-2xl border border-[#DCE1D5] bg-white p-6 space-y-4 lg:col-span-5"
            >
              <div>
                <h2 className="text-base font-bold text-[#1F241D]">Your Funding Plan</h2>
                <p className="text-xs text-[#5B6355]">
                  Tell us how much you want to raise and how you plan to spend it.
                </p>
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
                <div>
                  <label className="block text-xs font-semibold text-[#3B4A2B]">
                    Why did investors pause?
                  </label>
                  <input
                    type="text"
                    value={freezeReason}
                    onChange={(e) => setFreezeReason(e.target.value)}
                    placeholder="e.g., Missing tax papers or financial audit"
                    className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs"
                  />
                </div>
              )}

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
                  <label className="font-semibold text-[#3B4A2B]">Price You Want ({sym})</label>
                  <input
                    type="number"
                    min={0}
                    value={expectedVal}
                    onChange={(e) => setExpectedVal(e.target.value)}
                    placeholder="Optional"
                    className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2"
                  />
                </div>
              </div>

              <div className="space-y-2 text-xs">
                <div className="flex justify-between font-semibold text-[#3B4A2B]">
                  <span>How Will You Spend It? (%)</span>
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
                <span>{saving ? 'Updating...' : 'Update Valuation & Plan'}</span>
              </button>
            </form>

            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 lg:col-span-7">
              <h2 className="text-base font-bold text-[#1F241D]">
                How Fixing Gaps + Funding Grows Your Value
              </h2>
              <p className="text-xs text-[#5B6355]">
                Step-by-step value growth from today to 12–18 months after raising funds
              </p>

              <div className="mt-4 h-60 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={fj.trajectory}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#E8ECE2" />
                    <XAxis dataKey="stage" tick={{ fontSize: 10, fill: '#5B6355' }} />
                    <YAxis
                      tickFormatter={(v) => `${sym}${Math.round(v / 1_000_000)}M`}
                      tick={{ fontSize: 11, fill: '#5B6355' }}
                    />
                    <Tooltip formatter={(value: any) => [fmtMoney(value), 'Est. Value']} />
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

      {/* TAB 2: PROCESS & FEES */}
      {tab === 'costs' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-[#D4DCC9] bg-[#EEF2E8] p-6">
            <div>
              <h2 className="text-base font-bold text-[#2B3620]">
                Expected Time & Professional Fees (CA, Lawyer & Filings)
              </h2>
              <p className="mt-1 text-xs text-[#3B4A2B]">
                What the full deal journey typically costs and how many weeks each stage takes.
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
                  <p className="text-[11px] font-medium text-[#5B6355]">Who handles it: {s.owner}</p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[#5B6355]">Typical Cost</p>
                  <p className="text-base font-bold text-[#3B4A2B]">
                    {fmtMoney(s.estimated_cost_low)} – {fmtMoney(s.estimated_cost_high)}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 3: INVESTOR VIEW & DOC CHECK */}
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
              <p className="text-xs text-[#42493D]">
                <strong>On Your Price:</strong> {persp.investor_view.valuation_stance}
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
              Are Your Documents Real & Detailed Enough? ({docIntel.required_data_level})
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
              How FRACSNET Works Inside (System Architecture)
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
                Runs 6 Python AI Agents + FRACS AI Chatbot (works in free Demo Mode or Live API Key).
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
                name: 'Agent 6 + FRACS AI Chat',
                desc: 'Estimates company value (1x–2x), deal costs, and answers questions using your docs.',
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
