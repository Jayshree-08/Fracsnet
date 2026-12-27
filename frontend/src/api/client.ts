const API_BASE = import.meta.env.VITE_API_URL || '';

function getToken(): string | null {
  return localStorage.getItem('fracsnet_token');
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };

  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const method = (options.method || 'GET').toUpperCase();
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers,
    });
  } catch (err) {
    // Retry safe GET requests once in case the backend is waking up from sleep
    if (method === 'GET') {
      await new Promise((resolve) => setTimeout(resolve, 3000));
      try {
        res = await fetch(`${API_BASE}${path}`, {
          ...options,
          headers,
        });
      } catch {
        throw new Error(
          'Server is waking up or temporarily unreachable. Please wait 20–30 seconds and try again.'
        );
      }
    } else {
      throw new Error(
        'Server is waking up or temporarily unreachable. Please wait 20–30 seconds and try again.'
      );
    }
    void err;
  }

  if (!res.ok) {
    let detail = `Request failed (${res.status})`;
    try {
      const errData = await res.json();
      detail = errData.detail || JSON.stringify(errData);
    } catch {
      // ignore json parse error
    }
    throw new Error(detail);
  }

  if (res.status === 204) {
    return undefined as T;
  }
  return res.json() as Promise<T>;
}

export const api = {
  // Auth
  register: (body: { email: string; full_name: string; password: string }) =>
    request<{ access_token: string; user: any }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  login: (body: { email: string; password: string }) =>
    request<{ access_token: string; user: any }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  me: () => request<any>('/api/auth/me'),

  // Companies & Dashboard
  onboard: (body: Record<string, unknown>) =>
    request<any>('/api/companies/onboard', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  getDashboard: () => request<any>('/api/companies/dashboard'),
  getCompany: () => request<any>('/api/companies/me'),
  getActivity: () => request<any[]>('/api/companies/activity'),

  // Questionnaires
  generateQuestionnaire: () =>
    request<any>('/api/questionnaires/generate', { method: 'POST' }),
  getCurrentQuestionnaire: () => request<any>('/api/questionnaires/current'),
  addCustomQuestion: (body: Record<string, unknown>) =>
    request<any>('/api/questionnaires/questions', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateQuestion: (questionId: number, body: Record<string, unknown>) =>
    request<any>(`/api/questionnaires/questions/${questionId}`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
  updateAnswer: (questionId: number, body: Record<string, unknown>) =>
    request<any>(`/api/questionnaires/questions/${questionId}/answer`, {
      method: 'PUT',
      body: JSON.stringify(body),
    }),
  approveAllAiAnswers: () =>
    request<{
      approved_count: number;
      skipped_count?: number;
      skipped?: Array<{ question_code: string; reason: string }>;
      updated_score: number;
    }>('/api/questionnaires/approve-all-ai', { method: 'POST' }),

  // Documents
  uploadDocuments: (files: File[], category: string, autoAnalyze = true, asyncProcess = true) => {
    const fd = new FormData();
    files.forEach((f) => fd.append('files', f));
    fd.append('category', category);
    fd.append('auto_analyze', String(autoAnalyze));
    fd.append('async_process', String(asyncProcess));
    return request<any[]>('/api/documents/upload', { method: 'POST', body: fd });
  },
  listDocuments: () => request<any[]>('/api/documents'),
  getMissingDocuments: () => request<{ missing_documents: any[]; document_intelligence?: any }>('/api/documents/missing'),
  getDocumentDetail: (docId: number) => request<any>(`/api/documents/${docId}`),
  analyzeDocument: (docId: number) =>
    request<any>(`/api/documents/${docId}/analyze`, { method: 'POST' }),
  analyzeAllDocuments: () =>
    request<any>('/api/documents/analyze-all', { method: 'POST' }),
  replaceDocument: (docId: number, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return request<any>(`/api/documents/${docId}/replace`, { method: 'PUT', body: fd });
  },
  deleteDocument: (docId: number) =>
    request<void>(`/api/documents/${docId}`, { method: 'DELETE' }),

  // Validation, Gaps, Scoring, Recommendations
  validateAssessment: () => request<any>('/api/assessment/validate', { method: 'POST' }),
  getGaps: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<any[]>(`/api/assessment/gaps${qs}`);
  },
  updateGapResolution: (gapId: number, is_resolved: boolean) =>
    request<any>(`/api/assessment/gaps/${gapId}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_resolved }),
    }),
  getScore: () => request<{ latest: any; history: any[] }>('/api/assessment/score'),
  getRecommendations: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<any[]>(`/api/assessment/recommendations${qs}`);
  },
  updateRecommendationStatus: (recId: number, status: string) =>
    request<any>(`/api/assessment/recommendations/${recId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  getDealIntelligence: () => request<any>('/api/assessment/deal-intelligence'),
  updateFundingPlan: (body: Record<string, unknown>) =>
    request<any>('/api/assessment/funding-plan', {
      method: 'PUT',
      body: JSON.stringify(body),
    }),

  // Experts
  listExperts: (params?: Record<string, string>) => {
    const qs = params ? '?' + new URLSearchParams(params).toString() : '';
    return request<any[]>(`/api/experts${qs}`);
  },
  listConsultations: () => request<any[]>('/api/experts/consultations'),
  requestConsultation: (body: Record<string, unknown>) =>
    request<any>('/api/experts/consultations', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  // PDF Report download helper
  downloadPdfReport: async () => {
    const token = getToken();
    const res = await fetch(`${API_BASE}/api/reports/pdf`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
    if (!res.ok) throw new Error('Failed to generate PDF report');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'ClariDue_Readiness_Report.pdf';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // Clari AI Chatbot
  listConversations: (q?: string) =>
    request<any[]>(`/api/chat/conversations${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  createConversation: (title?: string) =>
    request<any>('/api/chat/conversations', {
      method: 'POST',
      body: JSON.stringify({ title }),
    }),
  getConversation: (id: number) => request<any>(`/api/chat/conversations/${id}`),
  deleteConversation: (id: number) =>
    request<void>(`/api/chat/conversations/${id}`, { method: 'DELETE' }),
  sendChatMessage: (convId: number, content: string) =>
    request<any[]>(`/api/chat/conversations/${convId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ content }),
    }),
  confirmChatAction: (messageId: number, confirm: boolean) =>
    request<any>('/api/chat/confirm', {
      method: 'POST',
      body: JSON.stringify({ message_id: messageId, confirm }),
    }),

  // Platform Admin Console
  getAdminOverview: () => request<any>('/api/admin/overview'),
  getAdminCompanyDetail: (companyId: number) =>
    request<any>(`/api/admin/companies/${companyId}`),
  updateAdminConsultation: (reqId: number, status: string) =>
    request<any>(`/api/admin/consultations/${reqId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
  createAdminExpert: (body: Record<string, unknown>) =>
    request<any>('/api/admin/experts', {
      method: 'POST',
      body: JSON.stringify(body),
    }),
  updateAdminExpertVerification: (expertId: number, body: { is_verified_partner: boolean; verification_evidence?: string }) =>
    request<any>(`/api/admin/experts/${expertId}/verify`, {
      method: 'PATCH',
      body: JSON.stringify(body),
    }),
};
