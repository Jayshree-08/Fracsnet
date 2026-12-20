import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ShieldCheck } from 'lucide-react';

type LegalKind = 'privacy' | 'terms' | 'disclaimer';

const CONTENT: Record<LegalKind, { title: string; updated: string; sections: { heading: string; body: string }[] }> = {
  privacy: {
    title: 'Privacy Policy',
    updated: 'December 2026',
    sections: [
      {
        heading: '1. Company Data Isolation',
        body: 'Each registered company workspace is strictly isolated. Uploaded documents, extracted text chunks, answers, readiness scores, and Clari AI conversations are scoped exclusively to your authenticated company account.',
      },
      {
        heading: '2. Document Storage & Usage',
        body: 'Uploaded files are used solely to extract due diligence evidence, generate readiness assessments, identify compliance gaps, and respond to your company-specific Clari AI queries. Documents are never exposed publicly or shared across companies.',
      },
      {
        heading: '3. AI Provider Processing',
        body: 'When live LLM mode is enabled in production, only the relevant excerpts required for analysis are transmitted over HTTPS to the configured LLM provider with prompt-injection boundaries applied. When no live key is configured, processing stays local in Demo Mode.',
      },
      {
        heading: '4. Data Retention & Deletion',
        body: 'You may delete individual uploaded documents at any time from the Document Center. Deleting a document removes its associated chunks and extracted evidence. For full account erasure requests, contact your platform administrator.',
      },
    ],
  },
  terms: {
    title: 'Terms of Service',
    updated: 'December 2026',
    sections: [
      {
        heading: '1. Authorized Use',
        body: 'ClariDue is intended for authorized founders, executives, and appointed advisors preparing for fundraising, mergers, acquisitions, or internal governance reviews. You are responsible for ensuring you have rights to upload any company documentation.',
      },
      {
        heading: '2. Human Review Responsibility',
        body: 'All AI-extracted answers remain marked "Needs Review" until explicitly approved by an authorized user. ClariDue never silently certifies compliance or modifies verified answers without user action.',
      },
      {
        heading: '3. Security & Account Protection',
        body: 'You agree to maintain strong passwords, protect access to your account, and notify platform administrators promptly of any suspected unauthorized access.',
      },
    ],
  },
  disclaimer: {
    title: 'AI & Valuation Disclaimer',
    updated: 'December 2026',
    sections: [
      {
        heading: '1. Not Legal, Tax, or Audit Advice',
        body: 'ClariDue readiness scores, gap findings, recommendations, and Clari AI responses are preliminary internal preparedness indicators only. They do NOT constitute a legally certified due diligence opinion, statutory audit opinion, tax ruling, credit rating, or investment recommendation.',
      },
      {
        heading: '2. Indicative Valuation Ranges',
        body: 'Estimates displayed in Deal & Valuation are indicative planning benchmarks derived from extracted financial figures or profile ranges and industry multiples. They are NOT formal 409A valuations, fairness opinions, or certified appraisals.',
      },
      {
        heading: '3. Qualified Professional Sign-Off',
        body: 'Before signing term sheets, share purchase agreements, or regulatory filings, companies should engage qualified Chartered Accountants, CPAs, financial auditors, tax specialists, and corporate attorneys.',
      },
    ],
  },
};

export const LegalPage: React.FC<{ kind: LegalKind }> = ({ kind }) => {
  const doc = CONTENT[kind];
  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#1F241D]">
      <header className="border-b border-[#E1E6DA] bg-white">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link to="/" className="flex items-center gap-2 text-sm font-semibold text-[#3B4A2B]">
            <ShieldCheck className="h-5 w-5" />
            ClariDue
          </Link>
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#525A4D] hover:text-[#1F241D]"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Back to Home
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-6 py-12">
        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-8 shadow-sm">
          <h1 className="text-2xl font-bold text-[#1F241D]">{doc.title}</h1>
          <p className="mt-1 text-xs text-[#6B7265]">Last updated: {doc.updated}</p>

          <div className="mt-8 space-y-6">
            {doc.sections.map((s) => (
              <section key={s.heading}>
                <h2 className="text-base font-semibold text-[#2E3824]">{s.heading}</h2>
                <p className="mt-1.5 text-sm leading-relaxed text-[#525A4D]">{s.body}</p>
              </section>
            ))}
          </div>

          <div className="mt-10 flex flex-wrap gap-4 border-t border-[#E6EAE0] pt-5 text-xs font-medium text-[#4B5D38]">
            <Link to="/privacy" className="hover:underline">Privacy Policy</Link>
            <Link to="/terms" className="hover:underline">Terms of Service</Link>
            <Link to="/ai-disclaimer" className="hover:underline">AI & Valuation Disclaimer</Link>
          </div>
        </div>
      </main>
    </div>
  );
};
