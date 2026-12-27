import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Building2, CheckCircle2, FileCheck2, Loader2, ShieldCheck } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';

const COUNTRIES = ['United States', 'United Kingdom'];
const INDUSTRIES = [
  'Finance',
  'Manufacturing',
  'Healthcare',
  'Software / IT',
  'Retail / E-commerce',
];
const SIZES = ['Startup', 'Small', 'Medium', 'Large'];
const REVENUE_RANGES = [
  'Pre-revenue',
  'Under $1M / £1M',
  '$1M - $5M',
  '$5M - $25M',
  '$25M - $100M',
  '$100M+',
];
const PURPOSES = [
  'Fundraising',
  'Merger',
  'Acquisition',
  'Investment readiness',
  'General business assessment',
];
const TIMELINES = ['Immediate (< 1 month)', '1-3 months', '3-6 months', '6-12 months', 'Exploratory'];

export const OnboardingPage: React.FC = () => {
  const { refreshUser } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [form, setForm] = useState({
    company_name: '',
    country: 'United States',
    industry: 'Software / IT',
    company_size: 'Startup',
    year_established: 2022,
    employee_count: 15,
    annual_revenue_range: '$1M - $5M',
    business_model: '',
    website: '',
    transaction_purpose: 'Fundraising',
    expected_timeline: '3-6 months',
    additional_context: '',
  });

  const updateField = (key: string, val: string | number) => {
    setForm((prev) => ({ ...prev, [key]: val }));
  };

  const handleComplete = async () => {
    setError(null);
    setSubmitting(true);
    try {
      await api.onboard({
        ...form,
        year_established: Number(form.year_established),
        employee_count: Number(form.employee_count),
      });
      await api.generateQuestionnaire();
      await refreshUser();
      navigate('/dashboard');
    } catch (err: any) {
      setError(err.message || 'Onboarding failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F6F1] px-4 py-10">
      <div className="mx-auto max-w-3xl">
        <div className="mb-8 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#3B4A2B] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#1F241D]">Company Registration & Deal Context</h1>
              <p className="text-xs text-[#5B6355]">
                ClariDue uses this profile to tailor your due diligence questionnaire.
              </p>
            </div>
          </div>
          <span className="rounded-full bg-[#EEF2E8] px-3 py-1 text-xs font-semibold text-[#3B4A2B]">
            Step {step} of 3
          </span>
        </div>

        {/* Stepper */}
        <div className="mb-6 grid grid-cols-3 gap-3">
          {[
            { num: 1, label: 'Company Information', icon: Building2 },
            { num: 2, label: 'Transaction Purpose', icon: FileCheck2 },
            { num: 3, label: 'Review & Generate', icon: CheckCircle2 },
          ].map(({ num, label, icon: Icon }) => (
            <div
              key={num}
              className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-xs font-semibold transition ${
                step === num
                  ? 'border-[#3B4A2B] bg-[#EEF2E8] text-[#2B3620]'
                  : step > num
                  ? 'border-[#B8C5A7] bg-white text-[#4B5D38]'
                  : 'border-[#E1E6DA] bg-white text-[#7B8474]'
              }`}
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate">{label}</span>
            </div>
          ))}
        </div>

        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-7 shadow-sm">
          {error && (
            <div className="mb-5 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
              {error}
            </div>
          )}

          {step === 1 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#3B4A2B]">Company Legal Name *</label>
                <input
                  type="text"
                  required
                  value={form.company_name}
                  onChange={(e) => updateField('company_name', e.target.value)}
                  placeholder="e.g. CloudPulse Inc. or Albion Precision Ltd"
                  className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3B4A2B]">Country / Jurisdiction *</label>
                <select
                  value={form.country}
                  onChange={(e) => updateField('country', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
                >
                  {COUNTRIES.map((c) => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3B4A2B]">Industry Sector *</label>
                <select
                  value={form.industry}
                  onChange={(e) => updateField('industry', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
                >
                  {INDUSTRIES.map((i) => (
                    <option key={i} value={i}>{i}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3B4A2B]">Company Size *</label>
                <select
                  value={form.company_size}
                  onChange={(e) => updateField('company_size', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
                >
                  {SIZES.map((s) => (
                    <option key={s} value={s}>{s}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3B4A2B]">Year of Establishment *</label>
                <input
                  type="number"
                  min={1800}
                  max={2026}
                  value={form.year_established}
                  onChange={(e) => updateField('year_established', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3B4A2B]">Number of Employees *</label>
                <input
                  type="number"
                  min={1}
                  value={form.employee_count}
                  onChange={(e) => updateField('employee_count', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3B4A2B]">Annual Revenue Range *</label>
                <select
                  value={form.annual_revenue_range}
                  onChange={(e) => updateField('annual_revenue_range', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
                >
                  {REVENUE_RANGES.map((r) => (
                    <option key={r} value={r}>{r}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3B4A2B]">Business Model *</label>
                <input
                  type="text"
                  required
                  value={form.business_model}
                  onChange={(e) => updateField('business_model', e.target.value)}
                  placeholder="e.g. B2B SaaS Subscription, OEM Manufacturing"
                  className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#3B4A2B]">Website (optional)</label>
                <input
                  type="url"
                  value={form.website}
                  onChange={(e) => updateField('website', e.target.value)}
                  placeholder="https://company.com"
                  className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="sm:col-span-2 flex justify-end pt-3">
                <button
                  type="button"
                  onClick={() => {
                    if (!form.company_name.trim() || !form.business_model.trim()) {
                      setError('Please enter your company name and business model.');
                      return;
                    }
                    setError(null);
                    setStep(2);
                  }}
                  className="rounded-lg bg-[#3B4A2B] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#2B3620] cursor-pointer"
                >
                  Next: Transaction Context
                </button>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#3B4A2B]">Purpose of Due Diligence *</label>
                <select
                  value={form.transaction_purpose}
                  onChange={(e) => updateField('transaction_purpose', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
                >
                  {PURPOSES.map((p) => (
                    <option key={p} value={p}>{p}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3B4A2B]">Expected Transaction Timeline *</label>
                <select
                  value={form.expected_timeline}
                  onChange={(e) => updateField('expected_timeline', e.target.value)}
                  className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
                >
                  {TIMELINES.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#3B4A2B]">
                  Additional Context (Optional)
                </label>
                <textarea
                  rows={4}
                  value={form.additional_context}
                  onChange={(e) => updateField('additional_context', e.target.value)}
                  placeholder="Share specific investor requests, cross-border subsidiaries, recent audits, or regulatory priorities..."
                  className="mt-1.5 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3.5 py-2.5 text-sm focus:border-[#4B5D38] focus:bg-white focus:outline-none"
                />
              </div>

              <div className="flex justify-between pt-3">
                <button
                  type="button"
                  onClick={() => setStep(1)}
                  className="rounded-lg border border-[#CBD4BE] px-5 py-2.5 text-sm font-medium text-[#3B4A2B] hover:bg-[#EEF2E8] cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => setStep(3)}
                  className="rounded-lg bg-[#3B4A2B] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#2B3620] cursor-pointer"
                >
                  Review Profile
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-5">
              <div className="rounded-xl border border-[#DCE1D5] bg-[#F8F6F1] p-5">
                <h2 className="text-sm font-bold text-[#2B3620]">Onboarding Summary</h2>
                <dl className="mt-3 grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-[#5B6355]">Company</dt>
                    <dd className="font-semibold text-[#1F241D]">{form.company_name}</dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6355]">Jurisdiction & Industry</dt>
                    <dd className="font-semibold text-[#1F241D]">{form.country} · {form.industry}</dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6355]">Scale</dt>
                    <dd className="font-semibold text-[#1F241D]">
                      {form.company_size} ({form.employee_count} employees, est. {form.year_established})
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6355]">Revenue & Model</dt>
                    <dd className="font-semibold text-[#1F241D]">
                      {form.annual_revenue_range} · {form.business_model}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6355]">Transaction Purpose</dt>
                    <dd className="font-semibold text-[#3B4A2B]">{form.transaction_purpose}</dd>
                  </div>
                  <div>
                    <dt className="text-[#5B6355]">Timeline</dt>
                    <dd className="font-semibold text-[#1F241D]">{form.expected_timeline}</dd>
                  </div>
                </dl>
              </div>

              <p className="text-xs text-[#5B6355]">
                Clicking below will register your company, run Agent 1 (Questionnaire Generation) to create
                a tailored diligence scope, and calculate your initial baseline readiness score.
              </p>

              <div className="flex justify-between pt-2">
                <button
                  type="button"
                  onClick={() => setStep(2)}
                  disabled={submitting}
                  className="rounded-lg border border-[#CBD4BE] px-5 py-2.5 text-sm font-medium text-[#3B4A2B] hover:bg-[#EEF2E8] cursor-pointer"
                >
                  Back
                </button>
                <button
                  type="button"
                  onClick={handleComplete}
                  disabled={submitting}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#3B4A2B] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[#2B3620] disabled:opacity-60 cursor-pointer"
                >
                  {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                  <span>
                    {submitting
                      ? 'Generating Tailored Questionnaire...'
                      : 'Complete Onboarding & Generate Questionnaire'}
                  </span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
