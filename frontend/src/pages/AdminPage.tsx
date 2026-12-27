import React, { useCallback, useEffect, useState } from 'react';
import {
  Building2,
  CheckCircle2,
  Eye,
  FileText,
  Plus,
  Search,
  Shield,
  Users,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';

type AdminTab = 'companies' | 'consultations' | 'experts';

export const AdminPage: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState<AdminTab>('companies');
  const [actionError, setActionError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [selectedCompany, setSelectedCompany] = useState<any>(null);
  const [loadingCompany, setLoadingCompany] = useState(false);
  const [showAddExpert, setShowAddExpert] = useState(false);
  const [expertForm, setExpertForm] = useState({
    name: '',
    title: '',
    specialty: 'Chartered Accountant',
    country: 'United States',
    qualifications: '',
    years_experience: 10,
    industries: 'Software / IT, Finance',
    bio: '',
    hourly_rate_indicative: '$300 / hr',
  });

  const loadOverview = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getAdminOverview();
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const handleUpdateConsultation = async (id: number, status: string) => {
    await api.updateAdminConsultation(id, status);
    await loadOverview();
  };

  const handleToggleVerify = async (expert: any) => {
    const is_verified_partner = !expert.is_verified_partner;
    const verification_evidence = is_verified_partner
      ? window.prompt('Describe the credentials and source independently checked (at least 20 characters):')
      : undefined;
    if (is_verified_partner && !verification_evidence) return;
    try {
      setActionError(null);
      await api.updateAdminExpertVerification(expert.id, {
        is_verified_partner,
        verification_evidence: verification_evidence || undefined,
      });
      await loadOverview();
    } catch (err: any) {
      setActionError(err.message || 'Could not update adviser verification.');
    }
  };

  const handleInspectCompany = async (companyId: number) => {
    setLoadingCompany(true);
    try {
      const detail = await api.getAdminCompanyDetail(companyId);
      setSelectedCompany(detail);
    } finally {
      setLoadingCompany(false);
    }
  };

  const handleAddExpert = async (e: React.FormEvent) => {
    e.preventDefault();
    await api.createAdminExpert({
      ...expertForm,
      years_experience: Number(expertForm.years_experience),
      industries: expertForm.industries
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    });
    setShowAddExpert(false);
    setExpertForm({
      name: '',
      title: '',
      specialty: 'Chartered Accountant',
      country: 'United States',
      qualifications: '',
      years_experience: 10,
      industries: 'Software / IT, Finance',
      bio: '',
      hourly_rate_indicative: '$300 / hr',
    });
    await loadOverview();
  };

  if (loading || !data) {
    return (
      <div className="rounded-2xl border border-[#DCE1D5] bg-white p-8 text-center text-sm text-[#5B6355]">
        Loading Platform Admin Console...
      </div>
    );
  }

  const stats = data.stats;
  const companies = (data.companies || []).filter((c: any) => {
    if (!search.trim()) return true;
    const s = search.toLowerCase();
    return `${c.company_name} ${c.owner_email} ${c.country} ${c.industry}`.toLowerCase().includes(s);
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="rounded-2xl border border-[#3B4A2B] bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#3B4A2B] text-white">
              <Shield className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-[#1F241D]">Platform Admin Console</h1>
              <p className="text-xs text-[#5B6355]">
                Monitor all registered companies, manage CA consultation requests, and verify advisor
                partners (private company files remain isolated).
              </p>
            </div>
          </div>
          <span className="rounded-full bg-[#EEF2E8] px-3 py-1 text-xs font-semibold text-[#3B4A2B]">
            Role: Platform Admin
          </span>
        </div>

        {/* KPIs */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[#DCE1D5] bg-[#F8F6F1] p-4">
            <p className="text-xs text-[#5B6355]">Registered Companies</p>
            <p className="mt-1 text-2xl font-bold text-[#1F241D]">{stats.total_companies}</p>
          </div>
          <div className="rounded-xl border border-[#DCE1D5] bg-[#F8F6F1] p-4">
            <p className="text-xs text-[#5B6355]">Avg Readiness Score</p>
            <p className="mt-1 text-2xl font-bold text-[#3B4A2B]">{stats.average_readiness_score}%</p>
          </div>
          <div className="rounded-xl border border-[#DCE1D5] bg-[#F8F6F1] p-4">
            <p className="text-xs text-[#5B6355]">Total Docs Indexed</p>
            <p className="mt-1 text-2xl font-bold text-[#1F241D]">{stats.total_documents}</p>
          </div>
          <div className="rounded-xl border border-[#DCE1D5] bg-[#F8F6F1] p-4">
            <p className="text-xs text-[#5B6355]">Consultation Requests</p>
            <p className="mt-1 text-2xl font-bold text-[#3B4A2B]">{stats.total_consultations}</p>
          </div>
        </div>

        {/* Tabs */}
        <div className="mt-5 flex flex-wrap gap-2">
          {[
            { id: 'companies', label: `All Companies (${data.companies.length})`, icon: Building2 },
            {
              id: 'consultations',
              label: `Consultation Requests (${data.consultations.length})`,
              icon: FileText,
            },
            { id: 'experts', label: `Experts & CAs (${data.experts.length})`, icon: Users },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              onClick={() => setTab(id as AdminTab)}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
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

      {actionError && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
          {actionError}
        </div>
      )}

      {/* TAB 1: ALL COMPANIES */}
      {tab === 'companies' && (
        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-[#1F241D]">All Registered Companies</h2>
            <div className="relative w-64">
              <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#6A7363]" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search company or owner email..."
                className="w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] py-2 pl-8 pr-3 text-xs"
              />
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E1E6DA] text-[#5B6355]">
                  <th className="py-2.5 font-semibold">Company</th>
                  <th className="py-2.5 font-semibold">Founder / Owner</th>
                  <th className="py-2.5 font-semibold">Country · Industry</th>
                  <th className="py-2.5 font-semibold">Goal</th>
                  <th className="py-2.5 font-semibold">Readiness</th>
                  <th className="py-2.5 font-semibold">Critical Gaps</th>
                  <th className="py-2.5 font-semibold">Docs</th>
                  <th className="py-2.5 font-semibold">Deal Status</th>
                  <th className="py-2.5 font-semibold text-right">Entire View</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2EC]">
                {companies.map((c: any) => (
                  <tr key={c.company_id} className="hover:bg-[#FCFBF8]">
                    <td className="py-3 font-bold text-[#1F241D]">{c.company_name}</td>
                    <td className="py-3 text-[#525A4D]">{c.owner_email}</td>
                    <td className="py-3 text-[#525A4D]">
                      {c.country} · {c.industry}
                    </td>
                    <td className="py-3 text-[#3B4A2B] font-medium">{c.transaction_purpose}</td>
                    <td className="py-3 font-bold text-[#2B3620]">{c.readiness_score}%</td>
                    <td className="py-3">
                      {c.critical_gaps > 0 ? (
                        <span className="rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-800">
                          {c.critical_gaps}
                        </span>
                      ) : (
                        <span className="text-emerald-700 font-semibold">0</span>
                      )}
                    </td>
                    <td className="py-3 font-medium">{c.documents_count}</td>
                    <td className="py-3">
                      {c.is_fundraising_frozen ? (
                        <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                          Paused / Frozen
                        </span>
                      ) : (
                        <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                          Active
                        </span>
                      )}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => handleInspectCompany(c.company_id)}
                        disabled={loadingCompany}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#CBD4BE] bg-[#EEF2E8] px-2.5 py-1 text-[11px] font-semibold text-[#2B3620] hover:bg-[#DDE5D2] cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        <span>View Company</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: CONSULTATION REQUESTS */}
      {tab === 'consultations' && (
        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 space-y-3">
          <h2 className="text-base font-bold text-[#1F241D]">
            Company Consultation Requests Queue
          </h2>
          {data.consultations.length === 0 ? (
            <p className="text-xs text-[#5B6355]">No consultation requests submitted yet.</p>
          ) : (
            data.consultations.map((cr: any) => (
              <div
                key={cr.id}
                className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[#E1E6DA] bg-[#FCFBF8] p-4 text-xs"
              >
                <div className="space-y-1 max-w-2xl">
                  <p className="font-bold text-[#1F241D]">
                    {cr.company_name} → {cr.expert_name} ({cr.expert_specialty})
                  </p>
                  <p className="font-semibold text-[#3B4A2B]">{cr.topic}</p>
                  <p className="text-[#525A4D]">{cr.gaps_summary}</p>
                  <p className="text-[11px] text-[#6A7363]">
                    Contact: {cr.contact_email} · Timeline: {cr.preferred_timeline || 'Flexible'}
                  </p>
                </div>

                <select
                  value={
                    ['Submitted', 'In Review', 'Assigned to CA', 'Completed'].includes(cr.status)
                      ? cr.status
                      : 'Submitted'
                  }
                  onChange={(e) => handleUpdateConsultation(cr.id, e.target.value)}
                  className="rounded-lg border border-[#CBD4BE] bg-white px-3 py-1.5 text-xs font-semibold text-[#1F241D]"
                >
                  <option value="Submitted">Submitted</option>
                  <option value="In Review">In Review</option>
                  <option value="Assigned to CA">Assigned to CA</option>
                  <option value="Completed">Completed</option>
                </select>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 3: MANAGE EXPERTS */}
      {tab === 'experts' && (
        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[#1F241D]">Manage Experts & CA Partners</h2>
              <p className="text-xs text-[#5B6355]">
                New adviser profiles are unverified. Record the credential source reviewed before marking a profile verified.
              </p>
            </div>
            <button
              onClick={() => setShowAddExpert(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B4A2B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2B3620] cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Expert / CA</span>
            </button>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {data.experts.map((exp: any) => (
              <div
                key={exp.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-[#E1E6DA] bg-[#FCFBF8] p-4 text-xs"
              >
                <div>
                  <p className="font-bold text-[#1F241D]">{exp.name}</p>
                  <p className="text-[#4B5D38] font-medium">
                    {exp.specialty} · {exp.country}
                  </p>
                  <p className="mt-1 text-[11px] text-[#5B6355]">{exp.qualifications}</p>
                  {exp.verification_evidence && (
                    <p className="mt-1 text-[11px] text-[#5B6355]">
                      {exp.is_verified_partner ? 'Verification record' : 'Previous review record'}{exp.verified_at ? ` (${new Date(exp.verified_at).toLocaleDateString()})` : ''}: {exp.verification_evidence}
                    </p>
                  )}
                </div>
                <button
                  onClick={() => handleToggleVerify(exp)}
                  className={`inline-flex shrink-0 items-center gap-1 rounded-lg px-3 py-1.5 text-[11px] font-semibold cursor-pointer ${
                    exp.is_verified_partner
                      ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                      : 'bg-amber-50 border border-amber-200 text-amber-800'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{exp.is_verified_partner ? 'Revoke Verification' : 'Record Verification'}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Add Expert Modal */}
      {showAddExpert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-[#1F241D]">Add Advisor / CA Profile</h2>
              <button onClick={() => setShowAddExpert(false)} className="text-[#5B6355] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>
            <p className="mt-2 text-[11px] text-[#5B6355]">This profile will be listed as unverified until an admin records an independent credential review.</p>
            <form onSubmit={handleAddExpert} className="mt-4 space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Full Name (e.g. Rohan Mehta, CA)"
                  value={expertForm.name}
                  onChange={(e) => setExpertForm({ ...expertForm, name: e.target.value })}
                  className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2.5"
                />
                <input
                  required
                  placeholder="Title"
                  value={expertForm.title}
                  onChange={(e) => setExpertForm({ ...expertForm, title: e.target.value })}
                  className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2.5"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <select
                  value={expertForm.specialty}
                  onChange={(e) => setExpertForm({ ...expertForm, specialty: e.target.value })}
                  className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2.5"
                >
                  <option value="Chartered Accountant">Chartered Accountant</option>
                  <option value="Financial Auditor">Financial Auditor</option>
                  <option value="Legal Consultant">Legal Consultant</option>
                  <option value="Tax Expert">Tax Expert</option>
                  <option value="Compliance Professional">Compliance Professional</option>
                  <option value="Industry Specialist">Industry Specialist</option>
                </select>
                <select
                  value={expertForm.country}
                  onChange={(e) => setExpertForm({ ...expertForm, country: e.target.value })}
                  className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2.5"
                >
                  <option value="United States">United States</option>
                  <option value="United Kingdom">United Kingdom</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  placeholder="Qualifications (CPA / FCA / Esq)"
                  value={expertForm.qualifications}
                  onChange={(e) =>
                    setExpertForm({ ...expertForm, qualifications: e.target.value })
                  }
                  className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2.5"
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Years Experience"
                  value={expertForm.years_experience}
                  onChange={(e) =>
                    setExpertForm({ ...expertForm, years_experience: Number(e.target.value) })
                  }
                  className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2.5"
                />
              </div>
              <textarea
                required
                rows={2}
                placeholder="Short Bio"
                value={expertForm.bio}
                onChange={(e) => setExpertForm({ ...expertForm, bio: e.target.value })}
                className="w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2.5"
              />
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowAddExpert(false)}
                  className="rounded-lg border border-[#CBD4BE] px-4 py-2 font-medium text-[#3B4A2B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="rounded-lg bg-[#3B4A2B] px-4 py-2 font-semibold text-white cursor-pointer"
                >
                  Save Advisor
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Read-Only Company Entire View Modal */}
      {selectedCompany && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-[#DCE1D5] bg-[#F8F6F1] p-6 shadow-2xl space-y-5">
            <div className="flex items-start justify-between gap-4 border-b border-[#DCE1D5] pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-xl font-bold text-[#1F241D]">
                    {selectedCompany.company.name}
                  </h2>
                  <span className="rounded-full bg-[#EEF2E8] px-2.5 py-0.5 text-xs font-semibold text-[#3B4A2B]">
                    Read-Only Admin View
                  </span>
                </div>
                <p className="mt-1 text-xs text-[#5B6355]">
                  Owner: {selectedCompany.company.owner_name} ({selectedCompany.company.owner_email}) ·{' '}
                  {selectedCompany.company.country} · {selectedCompany.company.industry} ·{' '}
                  {selectedCompany.company.company_size} ({selectedCompany.company.employee_count || '—'} staff)
                </p>
              </div>
              <button
                onClick={() => setSelectedCompany(null)}
                className="rounded-lg bg-white p-1.5 text-[#5B6355] border border-[#DCE1D5] hover:text-[#1F241D] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* KPIs */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div className="rounded-xl border border-[#DCE1D5] bg-white p-4">
                <p className="text-[#5B6355]">Readiness Score</p>
                <p className="mt-1 text-2xl font-bold text-[#2B3620]">
                  {selectedCompany.assessment.readiness_score}%
                </p>
              </div>
              <div className="rounded-xl border border-[#DCE1D5] bg-white p-4">
                <p className="text-[#5B6355]">Mandatory / Evidence</p>
                <p className="mt-1 text-lg font-bold text-[#1F241D]">
                  {selectedCompany.assessment.mandatory_completion_pct}% /{' '}
                  {selectedCompany.assessment.evidence_coverage_pct}%
                </p>
              </div>
              <div className="rounded-xl border border-[#DCE1D5] bg-white p-4">
                <p className="text-[#5B6355]">Questions Breakdown</p>
                <p className="mt-1 font-semibold text-[#1F241D]">
                  {selectedCompany.assessment.question_stats.answered} Verified ·{' '}
                  {selectedCompany.assessment.question_stats.critical_missing} Critical Missing
                </p>
              </div>
              <div className="rounded-xl border border-[#DCE1D5] bg-white p-4">
                <p className="text-[#5B6355]">Fair Value Today</p>
                <p className="mt-1 text-lg font-bold text-[#3B4A2B]">
                  {selectedCompany.deal_intelligence
                    ? `${selectedCompany.deal_intelligence.currency_symbol}${Number(
                        selectedCompany.deal_intelligence.valuation.true_risk_adjusted_value
                      ).toLocaleString(
                        selectedCompany.deal_intelligence.currency === 'GBP' ? 'en-GB' : 'en-US'
                      )}`
                    : '—'}
                </p>
              </div>
            </div>

            {/* Category Scores & Investor Verdict */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[#DCE1D5] bg-white p-4 text-xs space-y-2">
                <h3 className="font-bold text-[#1F241D]">Category Readiness Scores</h3>
                {Object.keys(selectedCompany.assessment.category_scores || {}).length === 0 ? (
                  <p className="text-[#5B6355]">No questionnaire generated yet.</p>
                ) : (
                  <div className="space-y-1.5">
                    {Object.entries(selectedCompany.assessment.category_scores).map(
                      ([cat, info]: [string, any]) => (
                        <div key={cat} className="flex items-center justify-between">
                          <span className="text-[#42493D]">{cat}</span>
                          <span className="font-bold text-[#2B3620]">
                            {info.score}% ({info.answered}/{info.questions})
                          </span>
                        </div>
                      )
                    )}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[#DCE1D5] bg-white p-4 text-xs space-y-2">
                <h3 className="font-bold text-[#1F241D]">Deal & Investor Snapshot</h3>
                {selectedCompany.deal_intelligence ? (
                  <>
                    <p className="rounded-lg bg-[#EEF2E8] px-3 py-2 font-semibold text-[#2B3620]">
                      {selectedCompany.deal_intelligence.perspectives.investor_view.verdict}
                    </p>
                    <p className="text-[#42493D]">
                      <strong>Revenue Basis:</strong>{' '}
                      {selectedCompany.deal_intelligence.currency_symbol}
                      {Number(
                        selectedCompany.deal_intelligence.valuation.annual_revenue_basis
                      ).toLocaleString('en-US')}{' '}
                      ({selectedCompany.deal_intelligence.valuation.revenue_source})
                    </p>
                    <p className="text-[#42493D]">
                      <strong>Required Data Level:</strong>{' '}
                      {selectedCompany.deal_intelligence.document_intelligence.required_data_level}
                    </p>
                  </>
                ) : (
                  <p className="text-[#5B6355]">No deal intelligence available yet.</p>
                )}
              </div>
            </div>

            {/* Documents (Read-Only) + Top Gaps */}
            <div className="grid gap-4 md:grid-cols-2">
              <div className="rounded-xl border border-[#DCE1D5] bg-white p-4 text-xs space-y-2">
                <h3 className="font-bold text-[#1F241D]">
                  Uploaded Documents ({selectedCompany.documents.length}) — View Only
                </h3>
                {selectedCompany.documents.length === 0 ? (
                  <p className="text-[#5B6355]">No documents uploaded by this company yet.</p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {selectedCompany.documents.map((d: any) => (
                      <div
                        key={d.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#ECEFE7] bg-[#FCFBF8] p-2.5"
                      >
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-[#1F241D]">{d.filename}</p>
                          <p className="text-[11px] text-[#5B6355]">
                            {d.detected_doc_type} · Depth {d.depth_score}/100 ({d.word_count} words)
                          </p>
                        </div>
                        <StatusBadge value={d.substantiation_level} />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-[#DCE1D5] bg-white p-4 text-xs space-y-2">
                <h3 className="font-bold text-[#1F241D]">
                  Open Gaps & Blockers ({selectedCompany.gaps.length})
                </h3>
                {selectedCompany.gaps.length === 0 ? (
                  <p className="text-emerald-700 font-medium">No open gaps found!</p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {selectedCompany.gaps.map((g: any) => (
                      <div
                        key={g.id}
                        className="rounded-lg border border-[#ECEFE7] bg-[#FCFBF8] p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-[#1F241D] truncate">{g.title}</span>
                          <StatusBadge value={g.severity} />
                        </div>
                        <p className="mt-0.5 text-[11px] text-[#5B6355]">{g.what_is_missing}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
