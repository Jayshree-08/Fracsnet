import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  Replace,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '../api/client';
import { StatusBadge } from '../components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import type { DocumentDetail, DocumentItem } from '../types';

const DOC_CATEGORIES = [
  'Financial',
  'Legal & IP',
  'Taxation',
  'Operations & Assets',
  'Human Resources',
  'Cybersecurity & Tech',
  'Governance',
  'General',
];

export const DocumentsPage: React.FC = () => {
  const { refreshDashboard } = useAuth();
  const [docs, setDocs] = useState<DocumentItem[]>([]);
  const [missingDocs, setMissingDocs] = useState<any[]>([]);
  const [docIntel, setDocIntel] = useState<any>(null);
  const [selectedDoc, setSelectedDoc] = useState<DocumentDetail | null>(null);
  const [category, setCategory] = useState('Financial');
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadStage, setUploadStage] = useState<'idle' | 'uploading' | 'queued' | 'analyzing'>('idle');
  const [uploadSummary, setUploadSummary] = useState<string>('');
  const [uploadElapsed, setUploadElapsed] = useState<number>(0);
  const [analyzingAll, setAnalyzingAll] = useState(false);
  const [analyzingDocId, setAnalyzingDocId] = useState<number | null>(null);
  const [deletingDocId, setDeletingDocId] = useState<number | null>(null);
  const [previewingDocId, setPreviewingDocId] = useState<number | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const [replaceTargetId, setReplaceTargetId] = useState<number | null>(null);

  useEffect(() => {
    if (!uploading) return;
    const timer = window.setInterval(() => {
      setUploadElapsed((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [uploading]);

  const loadAll = useCallback(async () => {
    try {
      const [dList, missing] = await Promise.all([
        api.listDocuments(),
        api.getMissingDocuments(),
      ]);
      setDocs(dList);
      setMissingDocs(missing.missing_documents || []);
      setDocIntel(missing.document_intelligence || null);
    } catch (e: any) {
      setError(e.message || 'Failed to load documents.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || uploading) return;
    const files = Array.from(fileList);
    setError(null);
    setNotice(null);
    setUploadElapsed(0);
    setUploading(true);
    setUploadStage('uploading');
    setUploadSummary(
      files.length === 1 ? files[0].name : `${files.length} files selected`
    );
    try {
      const uploaded = await api.uploadDocuments(files, category, true, true);
      await loadAll();

      // Poll while background analysis completes (prevents gateway timeouts in Live AI Mode)
      const needsPoll = uploaded.some(
        (d: any) => d.processing_status === 'Queued' || d.processing_status === 'Processing'
      );
      if (needsPoll) {
        const pendingIds = new Set(uploaded.map((d: any) => d.id));
        const hasProcessing = uploaded.some((d: any) => d.processing_status === 'Processing');
        setUploadStage(hasProcessing ? 'analyzing' : 'queued');

        let stillBusy = true;
        for (let attempt = 0; attempt < 45; attempt++) {
          await new Promise((res) => setTimeout(res, 2000));
          const latestDocs = await api.listDocuments();
          setDocs(latestDocs);
          const pendingDocs = latestDocs.filter(
            (d: any) =>
              pendingIds.has(d.id) &&
              (d.processing_status === 'Queued' || d.processing_status === 'Processing')
          );
          if (pendingDocs.length === 0) {
            stillBusy = false;
            break;
          }
          setUploadStage(
            pendingDocs.some((d: any) => d.processing_status === 'Processing')
              ? 'analyzing'
              : 'queued'
          );
        }
        await loadAll();
        if (stillBusy) {
          setNotice(
            'Your document(s) were uploaded and are still being analyzed in the background. Click Re-Analyze All or refresh this page in a moment.'
          );
        } else {
          setNotice(
            `Finished uploading and analyzing ${files.length === 1 ? files[0].name : `${files.length} documents`}.`
          );
        }
      } else {
        setNotice(
          `Uploaded and processed ${files.length === 1 ? files[0].name : `${files.length} documents`}.`
        );
      }
      await refreshDashboard();
    } catch (e: any) {
      setError(e.message || 'Upload failed.');
    } finally {
      setUploading(false);
      setUploadStage('idle');
      setUploadSummary('');
    }
  };

  const handlePreview = async (id: number) => {
    setError(null);
    setPreviewingDocId(id);
    try {
      const detail = await api.getDocumentDetail(id);
      setSelectedDoc(detail);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setPreviewingDocId(null);
    }
  };

  const handleAnalyzeOne = async (id: number) => {
    setError(null);
    setNotice(null);
    setAnalyzingDocId(id);
    try {
      await api.analyzeDocument(id);
      await loadAll();
      if (selectedDoc?.id === id) {
        await handlePreview(id);
      }
      await refreshDashboard();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setAnalyzingDocId(null);
    }
  };

  const handleAnalyzeAll = async () => {
    setAnalyzingAll(true);
    try {
      await api.analyzeAllDocuments();
      await loadAll();
      await refreshDashboard();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setAnalyzingAll(false);
    }
  };

  const handleDelete = async (id: number) => {
    if (!confirm('Delete this document and remove its extracted evidence?')) return;
    setError(null);
    setNotice(null);
    setDeletingDocId(id);
    try {
      await api.deleteDocument(id);
      if (selectedDoc?.id === id) setSelectedDoc(null);
      await loadAll();
      await refreshDashboard();
      setNotice('Document deleted and readiness score recalculated.');
    } catch (e: any) {
      setError(e.message);
    } finally {
      setDeletingDocId(null);
    }
  };

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !replaceTargetId) return;
    setError(null);
    setNotice(null);
    setUploadElapsed(0);
    setUploading(true);
    setUploadStage('uploading');
    setUploadSummary(`Replacing with ${file.name}`);
    try {
      await api.replaceDocument(replaceTargetId, file);
      await loadAll();
      if (selectedDoc?.id === replaceTargetId) {
        await handlePreview(replaceTargetId);
      }
      await refreshDashboard();
      setNotice(`Replaced document with ${file.name}.`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setUploading(false);
      setUploadStage('idle');
      setUploadSummary('');
      setReplaceTargetId(null);
      e.target.value = '';
    }
  };

  const uploadStageTitle =
    uploadStage === 'uploading'
      ? 'Uploading file(s) to server...'
      : uploadStage === 'queued'
        ? 'Queued for Agent 2 analysis...'
        : uploadStage === 'analyzing'
          ? 'Analyzing document(s) & mapping evidence...'
          : 'Drag & drop company documents here, or click to browse';

  return (
    <div className="space-y-6">
      {/* Header & Upload Zone */}
      <div className="rounded-2xl border border-[#DCE1D5] bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold text-[#1F241D]">Document Center & Evidence Extraction</h1>
            <p className="mt-1 text-xs text-[#5B6355]">
              Upload PDF, DOCX, XLSX, CSV, or TXT files once. Agent 2 automatically extracts text and
              maps evidence across your questionnaire.
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs font-medium text-[#3B4A2B]"
            >
              {DOC_CATEGORIES.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <button
              onClick={handleAnalyzeAll}
              disabled={analyzingAll || docs.length === 0}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#3B4A2B] px-3.5 py-2 text-xs font-semibold text-white hover:bg-[#2B3620] disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${analyzingAll ? 'animate-spin' : ''}`} />
              <span>{analyzingAll ? 'Analyzing...' : 'Re-Analyze All'}</span>
            </button>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800">
            {error}
          </div>
        )}

        {notice && !error && (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-[#CBD4BE] bg-[#EEF2E8] px-4 py-2.5 text-xs font-medium text-[#2B3620]">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[#4B5D38]" />
            <span>{notice}</span>
          </div>
        )}

        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!uploading) setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            if (!uploading) handleFiles(e.dataTransfer.files);
          }}
          onClick={() => {
            if (!uploading) fileInputRef.current?.click();
          }}
          className={`mt-5 flex flex-col items-center justify-center rounded-xl border-2 border-dashed p-8 text-center transition ${
            uploading
              ? 'cursor-wait border-[#4B5D38] bg-[#EEF2E8]'
              : dragActive
                ? 'cursor-pointer border-[#3B4A2B] bg-[#EEF2E8]'
                : 'cursor-pointer border-[#CBD4BE] bg-[#F8F6F1] hover:border-[#4B5D38]'
          }`}
        >
          {uploading ? (
            <Loader2 className="h-9 w-9 animate-spin text-[#3B4A2B]" />
          ) : (
            <UploadCloud className="h-9 w-9 text-[#4B5D38]" />
          )}
          <p className="mt-2.5 text-sm font-semibold text-[#1F241D]">{uploadStageTitle}</p>
          {uploading ? (
            <>
              <p className="mt-1 text-xs text-[#3B4A2B]">
                {uploadSummary} · {uploadElapsed}s elapsed
                {uploadElapsed >= 15 ? ' · AI analysis may take 30–60s on Live AI Mode' : ''}
              </p>
              <div className="mt-3 h-1.5 w-64 max-w-full overflow-hidden rounded-full bg-[#DCE1D5]">
                <div className="h-full w-2/3 animate-pulse rounded-full bg-[#3B4A2B]" />
              </div>
            </>
          ) : (
            <p className="mt-1 text-xs text-[#5B6355]">
              Multiple files supported · PDF, DOCX, XLSX, CSV, TXT (up to 20 MB each)
            </p>
          )}
          <input
            ref={fileInputRef}
            type="file"
            multiple
            disabled={uploading}
            accept=".pdf,.docx,.xlsx,.csv,.txt"
            onChange={(e) => {
              handleFiles(e.target.files);
              e.target.value = '';
            }}
            className="hidden"
          />
          <input
            ref={replaceInputRef}
            type="file"
            disabled={uploading}
            accept=".pdf,.docx,.xlsx,.csv,.txt"
            onChange={handleReplaceFile}
            className="hidden"
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Uploaded Documents Table */}
        <div className="space-y-4 lg:col-span-7">
          {docIntel && (
            <div className="rounded-2xl border border-[#D4DCC9] bg-[#EEF2E8] p-4 text-xs text-[#2B3620]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold">Data Sufficiency & Depth Check</span>
                <span className="rounded-full bg-white px-2.5 py-0.5 font-semibold text-[#3B4A2B]">
                  {docIntel.required_data_level}
                </span>
              </div>
              <p className="mt-1.5 text-[#3B4A2B]">
                <strong>Substantiated:</strong> {docIntel.substantiated_count} ·{' '}
                <strong>Summary-Only:</strong> {docIntel.summary_only_count} ·{' '}
                <strong>Avg Depth:</strong> {docIntel.average_depth_score}/100 ·{' '}
                <strong>Items Still Missing:</strong> {docIntel.remaining_missing_document_items}
              </p>
              <ul className="mt-2 list-disc pl-4 space-y-0.5 text-[11px] text-[#42493D]">
                {(docIntel.level_requirements || []).map((req: string) => (
                  <li key={req}>{req}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5 shadow-xs">
            <h2 className="text-sm font-bold text-[#1F241D]">Uploaded Documents ({docs.length})</h2>
            <div className="mt-4 space-y-3">
              {loading ? (
                <div className="flex items-center gap-2 text-xs text-[#5B6355]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#4B5D38]" />
                  <span>Loading documents...</span>
                </div>
              ) : docs.length === 0 ? (
                <p className="text-xs text-[#5B6355]">No documents uploaded yet.</p>
              ) : (
                docs.map((d) => (
                  <div
                    key={d.id}
                    className={`rounded-xl border p-4 transition ${
                      deletingDocId === d.id
                        ? 'border-red-200 bg-red-50/40 opacity-75'
                        : selectedDoc?.id === d.id
                          ? 'border-[#3B4A2B] bg-[#EEF2E8]/60'
                          : 'border-[#E1E6DA] bg-[#FCFBF8]'
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex items-start gap-2.5 min-w-0">
                        <FileText className="mt-0.5 h-4 w-4 shrink-0 text-[#4B5D38]" />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-[#1F241D]">{d.filename}</p>
                          <p className="text-[11px] text-[#5B6355]">
                            {d.detected_doc_type || d.category} · {(d.file_size / 1024).toFixed(1)} KB ·{' '}
                            {d.page_count} page(s) · {new Date(d.uploaded_at).toLocaleDateString()}
                          </p>
                        </div>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge value={d.processing_status} />
                        {d.substantiation_level && d.substantiation_level !== 'Pending' && (
                          <StatusBadge value={d.substantiation_level} />
                        )}
                        {typeof d.depth_score === 'number' && d.depth_score > 0 && (
                          <span className="rounded-full border border-[#D4DCC9] bg-white px-2 py-0.5 text-[11px] font-medium text-[#3B4A2B]">
                            Depth {d.depth_score}/100
                          </span>
                        )}
                        {d.is_expired && (
                          <span className="rounded-full bg-red-50 border border-red-200 px-2 py-0.5 text-[11px] font-medium text-red-800">
                            Outdated/Expired
                          </span>
                        )}
                      </div>
                    </div>

                    {d.depth_notes && (
                      <p className="mt-1.5 rounded bg-[#F8F6F1] px-2.5 py-1.5 text-[11px] text-[#42493D]">
                        <strong>Real-Doc Check ({d.word_count || 0} words):</strong> {d.depth_notes}
                      </p>
                    )}

                    {d.summary && (
                      <p className="mt-2 text-xs text-[#525A4D] line-clamp-2">{d.summary}</p>
                    )}

                    <div className="mt-3 flex flex-wrap gap-2 text-xs">
                      <button
                        onClick={() => handlePreview(d.id)}
                        disabled={deletingDocId === d.id || previewingDocId === d.id}
                        className="inline-flex items-center gap-1 rounded-md border border-[#CBD4BE] bg-white px-2.5 py-1 font-medium text-[#3B4A2B] hover:bg-[#EEF2E8] disabled:opacity-50 cursor-pointer"
                      >
                        {previewingDocId === d.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}{' '}
                        {previewingDocId === d.id ? 'Loading...' : 'Preview & Links'}
                      </button>
                      <button
                        onClick={() => handleAnalyzeOne(d.id)}
                        disabled={analyzingDocId === d.id || deletingDocId === d.id}
                        className="inline-flex items-center gap-1 rounded-md border border-[#CBD4BE] bg-white px-2.5 py-1 font-medium text-[#3B4A2B] hover:bg-[#EEF2E8] disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw
                          className={`h-3.5 w-3.5 ${analyzingDocId === d.id ? 'animate-spin' : ''}`}
                        />{' '}
                        {analyzingDocId === d.id ? 'Analyzing...' : 'Re-Analyze'}
                      </button>
                      <button
                        onClick={() => {
                          setReplaceTargetId(d.id);
                          replaceInputRef.current?.click();
                        }}
                        disabled={uploading || deletingDocId === d.id}
                        className="inline-flex items-center gap-1 rounded-md border border-[#CBD4BE] bg-white px-2.5 py-1 font-medium text-[#3B4A2B] hover:bg-[#EEF2E8] disabled:opacity-50 cursor-pointer"
                      >
                        <Replace className="h-3.5 w-3.5" /> Replace
                      </button>
                      <button
                        onClick={() => handleDelete(d.id)}
                        disabled={deletingDocId === d.id || analyzingDocId === d.id}
                        className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2.5 py-1 font-medium text-red-800 hover:bg-red-100 disabled:opacity-60 cursor-pointer"
                      >
                        {deletingDocId === d.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}{' '}
                        {deletingDocId === d.id ? 'Deleting...' : 'Delete'}
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Missing Documents */}
          <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5 shadow-xs">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 text-amber-700" />
              <h2 className="text-sm font-bold text-[#1F241D]">
                Missing Expected Documents ({missingDocs.length})
              </h2>
            </div>
            <div className="mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
              {loading ? (
                <div className="flex items-center gap-2 text-xs text-[#5B6355]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#4B5D38]" />
                  <span>Loading expected documents...</span>
                </div>
              ) : missingDocs.length === 0 ? (
                <p className="text-xs text-emerald-800">All expected documents are addressed!</p>
              ) : (
                missingDocs.map((m, idx) => (
                  <div
                    key={`${m.question_code}-${idx}`}
                    className="flex items-center justify-between gap-3 rounded-lg border border-[#ECEFE7] bg-[#F8F6F1] px-3 py-2 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#1F241D]">{m.document_name}</p>
                      <p className="text-[11px] text-[#5B6355]">
                        For {m.question_code} · {m.category}
                      </p>
                    </div>
                    <StatusBadge value={m.requirement_type} />
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Document Preview & Evidence Mapping Panel */}
        <div className="rounded-2xl border border-[#DCE1D5] bg-white p-5 shadow-xs lg:col-span-5">
          {selectedDoc ? (
            <div className="space-y-4">
              <div>
                <h2 className="text-base font-bold text-[#1F241D]">{selectedDoc.filename}</h2>
                <p className="text-xs text-[#5B6355]">
                  Type: {selectedDoc.detected_doc_type} · {selectedDoc.page_count} page(s)
                </p>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#3B4A2B]">
                  Mapped Questionnaire Questions ({selectedDoc.related_questions.length})
                </h3>
                <div className="mt-2 space-y-2">
                  {selectedDoc.related_questions.length === 0 ? (
                    <p className="text-xs text-[#5B6355]">
                      No questionnaire items matched with sufficient evidence from this file.
                    </p>
                  ) : (
                    selectedDoc.related_questions.map((rq) => (
                      <div
                        key={rq.question_id}
                        className="rounded-lg border border-[#D4DCC9] bg-[#EEF2E8]/60 p-3 text-xs"
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-bold text-[#2B3620]">
                            {rq.question_code} ({rq.page_or_section})
                          </span>
                          <span className="font-semibold text-[#3B4A2B]">
                            {Math.round(rq.confidence * 100)}% conf.
                          </span>
                        </div>
                        <p className="mt-1 font-medium text-[#1F241D]">{rq.question_text}</p>
                        <p className="mt-1 italic text-[#525A4D]">"{rq.snippet}"</p>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#3B4A2B]">
                  Extracted Text Preview
                </h3>
                <pre className="mt-2 max-h-64 overflow-y-auto whitespace-pre-wrap rounded-lg border border-[#E1E6DA] bg-[#F8F6F1] p-3 text-[11px] text-[#32392E]">
                  {selectedDoc.extracted_text || 'No text extracted.'}
                </pre>
              </div>

              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-[#3B4A2B]">
                  Processing History
                </h3>
                <ul className="mt-1.5 space-y-1 text-[11px] text-[#5B6355]">
                  {(selectedDoc.processing_history || []).map((h, i) => (
                    <li key={i}>
                      • <strong>{h.status}:</strong> {h.note}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : (
            <div className="flex h-full min-h-[260px] flex-col items-center justify-center text-center text-xs text-[#5B6355]">
              <FileText className="h-8 w-8 text-[#9BA78B]" />
              <p className="mt-2 font-semibold text-[#1F241D]">Select a document to preview</p>
              <p className="mt-1 max-w-xs">
                Inspect extracted text, mapped questionnaire questions, evidence confidence, and
                processing logs.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
