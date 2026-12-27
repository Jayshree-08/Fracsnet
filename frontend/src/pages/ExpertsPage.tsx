import React, { useCallback, useEffect, useState } from 'react';
import { Award, Briefcase, CheckCircle2, Info, MapPin, Send, Users, X } from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { ConsultationRequest, Expert } from '../types';

const SPECIALTIES = [
  '',
  'Chartered Accountant',
  'Financial Auditor',
  'Legal Consultant',
  'Tax Expert',
  'Compliance Professional',
  'Industry Specialist',
];

export const ExpertsPage: React.FC = () => {
  const { user, refreshDashboard } = useAuth();
  const [experts, setExperts] = useState<Expert[]>([]);
  const [consultations, setConsultations] = useState<ConsultationRequest[]>([]);
  const [country, setCountry] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [selectedExpert, setSelectedExpert] = useState<Expert | null>(null);
  const [form, setForm] = useState({
    contact_email: user?.email || '',
    topic: '',
    gaps_summary: '',
    preferred_timeline: 'Within 2 weeks',
  });
  const [submitting, setSubmitting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params: Record<string, string> = {};
      if (country) params.country = country;
      if (specialty) params.specialty = specialty;
      const [expList, reqList] = await Promise.all([
        api.listExperts(params),
        api.listConsultations(),
      ]);
      setExperts(Array.isArray(expList) ? expList : []);
      setConsultations(Array.isArray(reqList) ? reqList : []);
    } catch (err: any) {
      setError(err?.message || 'Unable to load experts right now. Please try again.');
    } finally {
      setLoading(false);
    }
  }, [country, specialty]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedExpert) return;
    setSubmitting(true);
    try {
      await api.requestConsultation({
        expert_id: selectedExpert.id,
        ...form,
      });
      setSelectedExpert(null);
      setForm({
        contact_email: user?.email || '',
        topic: '',
        gaps_summary: '',
        preferred_timeline: 'Within 2 weeks',
      });
      await loadData();
      await refreshDashboard();
    } catch (err: any) {
      setError(err.message || 'Failed to submit consultation request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs">
        <h1 className="text-xl font-bold text-[#1F241D]">Expert & Chartered Accountant Directory</h1>
        <p className="mt-1 text-xs text-[#5B6355]">
          Connect with specialized CAs, financial auditors, corporate counsel, and tax professionals to
          close complex compliance gaps.
        </p>

        <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <span>
            <strong>MVP Sample Directory Notice:</strong> The specialists listed below are{' '}
            <strong>sample representative profiles</strong> (not externally verified or live-connected
            advisors). Consultation requests submitted here demonstrate the full workflow and are logged
            to your company workspace.
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs"
          >
            <option value="">All Jurisdictions (US & UK)</option>
            <option value="United States">United States</option>
            <option value="United Kingdom">United Kingdom</option>
          </select>
          <select
            value={specialty}
            onChange={(e) => setSpecialty(e.target.value)}
            className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs"
          >
            <option value="">All Specialties</option>
            {SPECIALTIES.filter(Boolean).map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Expert Cards */}
      {error && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          <span>{error}</span>
          <button
            onClick={loadData}
            className="rounded-lg border border-red-300 bg-white px-3 py-1 font-semibold text-red-800 hover:bg-red-100 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="animate-pulse rounded-2xl border border-[#DCE1D5] bg-white p-5 space-y-3"
            >
              <div className="flex justify-between">
                <div className="h-5 w-28 rounded-full bg-[#EEF2E8]" />
                <div className="h-5 w-24 rounded-full bg-[#F3F5EF]" />
              </div>
              <div className="h-5 w-40 rounded bg-[#E8ECE2]" />
              <div className="h-3 w-32 rounded bg-[#F0F2EC]" />
              <div className="space-y-2 pt-2">
                <div className="h-3 w-full rounded bg-[#F0F2EC]" />
                <div className="h-3 w-5/6 rounded bg-[#F0F2EC]" />
              </div>
              <div className="mt-4 h-9 w-full rounded-lg bg-[#E8ECE2]" />
            </div>
          ))}
        </div>
      ) : experts.length === 0 ? (
        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-10 text-center shadow-2xs">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EEF2E8] text-[#3B4A2B]">
            <Users className="h-6 w-6" />
          </div>
          <h3 className="mt-4 text-base font-bold text-[#1F241D]">
            {country || specialty ? 'No experts match your filters' : 'No expert recommendations available yet'}
          </h3>
          <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-[#5B6355]">
            {country || specialty
              ? 'Try clearing or adjusting your jurisdiction and specialty filters to see available professionals.'
              : 'Verified Chartered Accountants, auditors, and legal specialists will appear here once added and verified by your platform administrator. No fictional profiles are shown in production.'}
          </p>
          {(country || specialty) && (
            <button
              onClick={() => {
                setCountry('');
                setSpecialty('');
              }}
              className="mt-4 rounded-lg border border-[#CFD8C3] bg-[#EEF2E8] px-4 py-2 text-xs font-semibold text-[#3B4A2B] hover:bg-[#DDE5D2] cursor-pointer"
            >
              Clear Filters
            </button>
          )}
        </div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-3">
          {experts.map((exp) => (
            <div
              key={exp.id}
              className="flex flex-col justify-between rounded-2xl border border-[#DCE1D5] bg-white p-5 shadow-2xs"
            >
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded-full bg-[#EEF2E8] px-2.5 py-0.5 text-[11px] font-semibold text-[#3B4A2B]">
                    {exp.specialty}
                  </span>
                  <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                    {exp.is_verified_partner ? 'Credential Review Recorded' : exp.is_sample_profile ? 'Sample Profile · Unverified' : 'Unverified Profile'}
                  </span>
                </div>

                <h3 className="mt-3 text-base font-bold text-[#1F241D]">{exp.name}</h3>
                <p className="text-xs font-medium text-[#4B5D38]">{exp.title}</p>

                <div className="mt-3 space-y-1.5 text-xs text-[#525A4D]">
                  <p className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-[#4B5D38]" />
                    <span>{exp.country}</span>
                  </p>
                  {exp.is_verified_partner && exp.verification_evidence && (
                    <p className="text-[11px] text-[#5B6355]">
                      Review recorded{exp.verified_at ? ` ${new Date(exp.verified_at).toLocaleDateString()}` : ''}: {exp.verification_evidence}
                    </p>
                  )}
                  <p className="flex items-center gap-1.5">
                    <Award className="h-3.5 w-3.5 text-[#4B5D38]" />
                    <span>{exp.qualifications}</span>
                  </p>
                  <p className="flex items-center gap-1.5">
                    <Briefcase className="h-3.5 w-3.5 text-[#4B5D38]" />
                    <span>
                      {exp.years_experience} yrs experience · {exp.hourly_rate_indicative}
                    </span>
                  </p>
                </div>

                <p className="mt-3 text-xs leading-relaxed text-[#5B6355]">{exp.bio}</p>
              </div>

              <button
                onClick={() => setSelectedExpert(exp)}
                className="mt-5 w-full rounded-lg bg-[#3B4A2B] py-2 text-xs font-semibold text-white hover:bg-[#2B3620] cursor-pointer"
              >
                Request Consultation
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Consultation History */}
      <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs">
        <h2 className="text-base font-bold text-[#1F241D]">
          Submitted Consultation Requests ({consultations.length})
        </h2>
        <div className="mt-3 space-y-2.5">
          {consultations.length === 0 ? (
            <p className="text-xs text-[#5B6355]">No consultation requests submitted yet.</p>
          ) : (
            consultations.map((c) => (
              <div
                key={c.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#ECEFE7] bg-[#F8F6F1] p-4 text-xs"
              >
                <div>
                  <p className="font-bold text-[#1F241D]">{c.topic}</p>
                  <p className="mt-0.5 text-[#525A4D]">{c.gaps_summary}</p>
                  <p className="mt-1 text-[11px] text-[#6A7363]">
                    Contact: {c.contact_email} · Timeline: {c.preferred_timeline}
                  </p>
                </div>
                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-[11px] font-semibold text-emerald-800">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  <span>{c.status}</span>
                </span>
              </div>
            ))
          )}
        </div>
      </div>

      {/* Request Modal */}
      {selectedExpert && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-base font-bold text-[#1F241D]">
                  Request Consultation: {selectedExpert.name}
                </h2>
                <p className="text-xs text-[#5B6355]">
                  {selectedExpert.specialty} · Sample Profile Workflow
                </p>
              </div>
              <button onClick={() => setSelectedExpert(null)} className="text-[#5B6355] cursor-pointer">
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitRequest} className="mt-4 space-y-3 text-xs">
              <div>
                <label className="font-semibold text-[#3B4A2B]">Your Contact Email *</label>
                <input
                  type="email"
                  required
                  value={form.contact_email}
                  onChange={(e) => setForm({ ...form, contact_email: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2.5"
                />
              </div>
              <div>
                <label className="font-semibold text-[#3B4A2B]">Consultation Topic *</label>
                <input
                  type="text"
                  required
                  value={form.topic}
                  onChange={(e) => setForm({ ...form, topic: e.target.value })}
                  placeholder="e.g. Series A Audit Readiness & Revenue Recognition Review"
                  className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2.5"
                />
              </div>
              <div>
                <label className="font-semibold text-[#3B4A2B]">Identified Gaps Summary *</label>
                <textarea
                  required
                  rows={3}
                  value={form.gaps_summary}
                  onChange={(e) => setForm({ ...form, gaps_summary: e.target.value })}
                  placeholder="Describe the missing items or compliance questions you want reviewed..."
                  className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2.5"
                />
              </div>
              <div>
                <label className="font-semibold text-[#3B4A2B]">Preferred Timeline</label>
                <input
                  type="text"
                  value={form.preferred_timeline}
                  onChange={(e) => setForm({ ...form, preferred_timeline: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] p-2.5"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setSelectedExpert(null)}
                  className="rounded-lg border border-[#CBD4BE] px-4 py-2 font-medium text-[#3B4A2B]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B4A2B] px-4 py-2 font-semibold text-white cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{submitting ? 'Submitting...' : 'Submit Request'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
