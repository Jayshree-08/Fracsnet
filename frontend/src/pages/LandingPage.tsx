import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  FileSearch,
  Gauge,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const AGENTS = [
  {
    icon: Layers,
    title: 'Questionnaire Generation Agent',
    desc: 'Tailors statutory, financial, IP, tax, and industry-specific questions to your jurisdiction (US / UK), size, and transaction type.',
  },
  {
    icon: FileSearch,
    title: 'Document Intelligence Agent',
    desc: 'Parses PDF, DOCX, XLSX, CSV, and TXT files, extracts verified snippets with page citations, and maps evidence to answers.',
  },
  {
    icon: ShieldCheck,
    title: 'Validation & Gap Analysis Agent',
    desc: 'Flags missing mandatory items, expired policies, low-confidence extractions, and cross-document numerical conflicts.',
  },
  {
    icon: Gauge,
    title: 'Explainable Readiness Scoring Engine',
    desc: 'Calculates transparent weighted readiness scores across 8 due diligence categories without hiding critical risks.',
  },
  {
    icon: CheckCircle2,
    title: 'Recommendation & Roadmap Agent',
    desc: 'Builds a prioritized remediation plan assigned by department with live score recalculation as you close gaps.',
  },
  {
    icon: Bot,
    title: 'Clari AI Assistant (RAG)',
    desc: 'Conversational diligence advisor grounded strictly in your company documents and live assessment records.',
  },
];

export const LandingPage: React.FC = () => {
  const { user } = useAuth();

  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#1F241D]">
      {/* Navigation */}
      <header className="border-b border-[#E1E6DA] bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-6 py-4">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#3B4A2B] text-white">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <span className="text-lg font-bold tracking-wide text-[#2B3620]">ClariDue</span>
              <span className="ml-2 hidden rounded bg-[#EEF2E8] px-2 py-0.5 text-[11px] font-medium text-[#4B5D38] sm:inline">
                Corporate Intelligence
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3">
            {user ? (
              <Link
                to={user.role === 'admin' ? '/admin' : user.company_id ? '/dashboard' : '/onboarding'}
                className="inline-flex items-center gap-2 rounded-lg bg-[#3B4A2B] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2B3620]"
              >
                <span>Go to Workspace</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="rounded-lg px-4 py-2 text-sm font-medium text-[#3B4A2B] hover:bg-[#EEF2E8]"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="inline-flex items-center gap-2 rounded-lg bg-[#3B4A2B] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#2B3620]"
                >
                  <span>Start Assessment</span>
                  <ArrowRight className="h-4 w-4" />
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      {/* Hero */}
      <section className="mx-auto max-w-7xl px-6 py-16 lg:py-22">
        <div className="grid items-center gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <div className="inline-flex items-center gap-2 rounded-full border border-[#D2DAC7] bg-[#EEF2E8] px-3.5 py-1 text-xs font-semibold text-[#3B4A2B]">
              <span>Multi-Agent Corporate Due Diligence Platform</span>
            </div>
            <h1 className="mt-5 text-4xl font-bold tracking-tight text-[#1F241D] sm:text-5xl leading-[1.12]">
              Know your transaction readiness before investors or acquirers ask.
            </h1>
            <p className="mt-5 max-w-2xl text-base leading-relaxed text-[#525A4D] sm:text-lg">
              ClariDue automates corporate due diligence preparation for fundraising, mergers, and
              acquisitions. Generate jurisdiction-specific questionnaires, extract cited evidence from
              your data room, uncover compliance gaps, and follow a transparent readiness roadmap.
            </p>
            <div className="mt-8 flex flex-wrap gap-3.5">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 rounded-xl bg-[#3B4A2B] px-6 py-3.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#2B3620]"
              >
                <span>Create Company Account</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                to="/login"
                className="inline-flex items-center gap-2 rounded-xl border border-[#CBD4BE] bg-white px-6 py-3.5 text-sm font-semibold text-[#3B4A2B] transition hover:bg-[#EEF2E8]"
              >
                <span>Sign In to Existing Assessment</span>
              </Link>
            </div>
            <p className="mt-5 text-xs text-[#6A7363]">
              Supports United States & United Kingdom regulatory frameworks across Finance, Software/IT,
              Manufacturing, Healthcare, and Retail.
            </p>
          </div>

          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between border-b border-[#ECEFE7] pb-4">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-[#5B6355]">
                    Intelligence Pipeline
                  </p>
                  <p className="mt-0.5 text-base font-bold text-[#1F241D]">
                    End-to-End Readiness Workflow
                  </p>
                </div>
                <span className="rounded-full bg-[#EEF2E8] px-3 py-1 text-xs font-semibold text-[#3B4A2B]">
                  8 Domains
                </span>
              </div>
              <ol className="mt-4 space-y-3 text-sm">
                {[
                  '1. Register company profile, country, industry & deal purpose',
                  '2. Generate tailored mandatory & recommended questionnaire',
                  '3. Upload financials, IP, tax, HR, & security documents',
                  '4. Review AI-extracted answers with page-level citations',
                  '5. Resolve critical gaps, track score & export PDF report',
                ].map((step) => (
                  <li
                    key={step}
                    className="flex items-start gap-2.5 rounded-lg bg-[#F8F6F1] px-3.5 py-2.5 text-[#2B3620]"
                  >
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#4B5D38]" />
                    <span className="font-medium">{step}</span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </div>
      </section>

      {/* Agents Grid */}
      <section className="border-t border-[#E1E6DA] bg-white py-16">
        <div className="mx-auto max-w-7xl px-6">
          <div className="max-w-2xl">
            <h2 className="text-2xl font-bold text-[#1F241D]">
              Five Specialized Agents + Clari AI Orchestration
            </h2>
            <p className="mt-2 text-sm text-[#5B6355]">
              Every readiness score and gap finding is traceable to real uploaded evidence or explicit
              missing requirements—never fabricated.
            </p>
          </div>

          <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {AGENTS.map(({ icon: Icon, title, desc }) => (
              <div
                key={title}
                className="rounded-xl border border-[#DCE1D5] bg-[#F8F6F1] p-5 transition hover:border-[#4B5D38]"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#3B4A2B] text-white">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 text-base font-semibold text-[#1F241D]">{title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-[#525A4D]">{desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <footer className="border-t border-[#E1E6DA] bg-[#F8F6F1] py-6 text-center text-xs text-[#5B6355]">
        <div>
          ClariDue Corporate Due Diligence Platform · Readiness scores are preliminary internal indicators,
          not certified legal or audit opinions.
        </div>
        <div className="mt-2 flex items-center justify-center gap-4 text-[#4B5D38]">
          <Link to="/privacy" className="hover:underline">Privacy Policy</Link>
          <Link to="/terms" className="hover:underline">Terms of Service</Link>
          <Link to="/ai-disclaimer" className="hover:underline">AI & Valuation Disclaimer</Link>
        </div>
      </footer>
    </div>
  );
};
