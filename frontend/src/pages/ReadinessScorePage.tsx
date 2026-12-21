import React, { useEffect, useState } from 'react';
import { Download, Info, Loader2 } from 'lucide-react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { api } from '../api/client';
import { ReadinessRing } from '../components/ReadinessRing';
import type { ScoreRecord } from '../types';

export const ReadinessScorePage: React.FC = () => {
  const [latest, setLatest] = useState<ScoreRecord | null>(null);
  const [history, setHistory] = useState<any[]>([]);
  const [downloading, setDownloading] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      const res = await api.getScore();
      setLatest(res.latest);
      setHistory(
        (res.history || []).map((h, i) => ({
          run: `Check #${i + 1}`,
          score: h.overall_score,
          mandatory: h.mandatory_completion_pct,
        }))
      );
    })();
  }, []);

  if (!latest) {
    return <div className="p-8 text-center text-sm text-[#5B6355]">Calculating readiness score...</div>;
  }

  return (
    <div className="space-y-6">
      {/* Top Score Banner */}
      <div className="flex flex-wrap items-center justify-between gap-6 rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs">
        <div className="flex items-center gap-6">
          <ReadinessRing score={latest.overall_score} size={140} />
          <div>
            <h1 className="text-xl font-bold text-[#1F241D]">Explainable Readiness Score</h1>
            <p className="mt-1 text-xs text-[#5B6355]">
              Earned Weight: <strong>{latest.total_earned_weight}</strong> /{' '}
              <strong>{latest.total_applicable_weight}</strong> applicable weighted points
            </p>
            <div className="mt-3 flex flex-wrap gap-4 text-xs">
              <div className="rounded-lg bg-[#EEF2E8] px-3 py-1.5 font-semibold text-[#2B3620]">
                Mandatory Completion: {latest.mandatory_completion_pct}%
              </div>
              <div className="rounded-lg bg-[#F8F6F1] border border-[#DCE1D5] px-3 py-1.5 font-semibold text-[#3B4A2B]">
                Evidence Coverage: {latest.evidence_coverage_pct}%
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-col items-end gap-2">
          <button
            onClick={async () => {
              if (downloading) return;
              setDownloading(true);
              setPdfError(null);
              try {
                await api.downloadPdfReport();
              } catch (err: any) {
                setPdfError(err?.message || 'Failed to generate PDF report. Please try again.');
              } finally {
                setDownloading(false);
              }
            }}
            disabled={downloading}
            aria-busy={downloading}
            className="inline-flex items-center gap-2 rounded-xl bg-[#3B4A2B] px-5 py-3 text-xs font-semibold text-white hover:bg-[#2B3620] disabled:cursor-not-allowed disabled:opacity-70 cursor-pointer"
          >
            {downloading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Download className="h-4 w-4" />
            )}
            <span>{downloading ? 'Generating PDF...' : 'Download Full PDF Readiness Report'}</span>
          </button>
          {pdfError && <p className="text-xs text-red-700">{pdfError}</p>}
        </div>
      </div>

      {/* Methodology & Disclaimer */}
      <div className="rounded-2xl border border-[#D4DCC9] bg-[#EEF2E8] p-5 text-xs text-[#2B3620]">
        <div className="flex items-start gap-2.5">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-[#3B4A2B]" />
          <div>
            <p className="font-bold">Transparent Scoring Methodology & Disclaimer</p>
            <p className="mt-1 leading-relaxed">{latest.methodology_explanation}</p>
          </div>
        </div>
      </div>

      {/* Category Table & Trend */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs lg:col-span-7">
          <h2 className="text-base font-bold text-[#1F241D]">Category-Wise Breakdown</h2>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-[#E1E6DA] text-[#5B6355]">
                  <th className="py-2 font-semibold">Category</th>
                  <th className="py-2 font-semibold">Score</th>
                  <th className="py-2 font-semibold">Verified</th>
                  <th className="py-2 font-semibold">Critical Missing</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#F0F2EC]">
                {Object.entries(latest.category_scores || {}).map(([cat, info]) => (
                  <tr key={cat}>
                    <td className="py-2.5 font-medium text-[#1F241D]">{cat}</td>
                    <td className="py-2.5 font-bold text-[#3B4A2B]">{info.score}%</td>
                    <td className="py-2.5 text-[#525A4D]">
                      {info.answered} / {info.questions}
                    </td>
                    <td className="py-2.5">
                      {info.critical_missing > 0 ? (
                        <span className="rounded-full bg-red-50 px-2 py-0.5 font-semibold text-red-800">
                          {info.critical_missing}
                        </span>
                      ) : (
                        <span className="text-emerald-700">0</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs lg:col-span-5">
          <h2 className="text-base font-bold text-[#1F241D]">Score Progression</h2>
          <p className="text-xs text-[#5B6355]">Score updates across document uploads & approvals</p>
          <div className="mt-4 h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={history}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E8ECE2" />
                <XAxis dataKey="run" tick={{ fontSize: 11, fill: '#5B6355' }} />
                <YAxis domain={[0, 100]} tick={{ fontSize: 11, fill: '#5B6355' }} />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="score"
                  name="Readiness %"
                  stroke="#3B4A2B"
                  strokeWidth={2.5}
                  dot={{ r: 4, fill: '#4B5D38' }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
