import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  MessageSquarePlus,
  Search,
  Send,
  Trash2,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { ChatMarkdown } from '../components/ChatMarkdown';
import { useAuth } from '../context/AuthContext';
import type { ChatConversation, ChatMessage } from '../types';

const SUGGESTED_CARDS = [
  'What is my potential valuation and true value?',
  'Check what level of document data is needed.',
  'What will the transaction journey cost?',
  'How should we deploy funding?',
  'Find my critical gaps.',
];

export const AssistantPage: React.FC = () => {
  const { refreshDashboard } = useAuth();
  const navigate = useNavigate();
  const [conversations, setConversations] = useState<ChatConversation[]>([]);
  const [activeConv, setActiveConv] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  const loadConversations = useCallback(async (q?: string) => {
    const list = await api.listConversations(q);
    setConversations(list);
    return list;
  }, []);

  const selectConversation = useCallback(async (id: number) => {
    const full = await api.getConversation(id);
    setActiveConv(full);
    setMessages(full.messages || []);
  }, []);

  useEffect(() => {
    (async () => {
      const list = await loadConversations();
      if (list.length > 0) {
        await selectConversation(list[0].id);
      } else {
        const created = await api.createConversation('Due Diligence Assessment Chat');
        setConversations([created]);
        setActiveConv(created);
        setMessages(created.messages || []);
      }
    })();
  }, [loadConversations, selectConversation]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleNewChat = async () => {
    const created = await api.createConversation('New Due Diligence Chat');
    setConversations((prev) => [created, ...prev]);
    setActiveConv(created);
    setMessages(created.messages || []);
  };

  const handleDeleteConv = async (id: number) => {
    await api.deleteConversation(id);
    const list = await loadConversations(searchQuery);
    if (activeConv?.id === id) {
      if (list.length > 0) {
        await selectConversation(list[0].id);
      } else {
        await handleNewChat();
      }
    }
  };

  const handleSend = async (promptText?: string) => {
    const text = (promptText ?? input).trim();
    if (!text || !activeConv || sending) return;
    setSending(true);
    setError(null);
    if (!promptText) setInput('');
    try {
      const pair = await api.sendChatMessage(activeConv.id, text);
      setMessages((prev) => [...prev, ...pair]);
      setSending(false);
      // Refresh sidebar list in the background without holding the loading banner open
      loadConversations(searchQuery).catch(() => {});
    } catch (err: any) {
      setError(err?.message || 'Clari AI could not complete this request. Please try again.');
    } finally {
      setSending(false);
    }
  };

  const handleConfirm = async (msgId: number, confirm: boolean) => {
    setSending(true);
    setError(null);
    try {
      const followup = await api.confirmChatAction(msgId, confirm);
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, action_confirmed: true } : m)).concat(followup)
      );
      setSending(false);
      if (confirm) await refreshDashboard().catch(() => {});
    } catch (err: any) {
      setError(err?.message || 'Unable to confirm action. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="grid h-[calc(100vh-8.5rem)] min-h-[540px] gap-4 lg:grid-cols-12">
      {/* Sidebar */}
      <div className="flex flex-col rounded-2xl border border-[#DCE1D5] bg-white p-4 shadow-xs lg:col-span-4 xl:col-span-3">
        <button
          onClick={handleNewChat}
          className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#3B4A2B] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[#2B3620] cursor-pointer"
        >
          <MessageSquarePlus className="h-4 w-4" />
          <span>New Chat</span>
        </button>

        <div className="relative mt-3">
          <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#6A7363]" />
          <input
            type="text"
            value={searchQuery}
            onChange={async (e) => {
              const v = e.target.value;
              setSearchQuery(v);
              await loadConversations(v);
            }}
            placeholder="Search conversations..."
            className="w-full rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] py-2 pl-8 pr-3 text-xs focus:border-[#4B5D38] focus:bg-white focus:outline-none"
          />
        </div>

        <div className="mt-4 flex-1 space-y-1.5 overflow-y-auto pr-1">
          {conversations.map((c) => (
            <div
              key={c.id}
              onClick={() => selectConversation(c.id)}
              className={`group flex items-center justify-between rounded-xl px-3 py-2.5 text-xs cursor-pointer transition ${
                activeConv?.id === c.id
                  ? 'bg-[#EEF2E8] font-semibold text-[#2B3620]'
                  : 'text-[#42493D] hover:bg-[#F8F6F1]'
              }`}
            >
              <span className="truncate pr-2">{c.title}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  handleDeleteConv(c.id);
                }}
                title="Delete conversation"
                className="opacity-0 group-hover:opacity-100 text-[#6A7363] hover:text-red-700 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Main Chat Panel */}
      <div className="flex flex-col overflow-hidden rounded-2xl border border-[#DCE1D5] bg-white shadow-xs lg:col-span-8 xl:col-span-9">
        <div className="flex items-center justify-between border-b border-[#E1E6DA] bg-[#FCFBF8] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-[#3B4A2B] text-white">
              <Bot className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-sm font-bold text-[#1F241D]">Clari AI — Corporate Due Diligence Assistant</h1>
              <p className="text-[11px] text-[#5B6355]">
                Connected to live company profile, questionnaire, RAG document index & readiness score
              </p>
            </div>
          </div>
          {activeConv && (
            <button
              onClick={() => handleDeleteConv(activeConv.id)}
              className="rounded-lg border border-[#D4DCC9] px-2.5 py-1 text-[11px] font-medium text-[#5B6355] hover:bg-red-50 hover:text-red-800 cursor-pointer"
            >
              Clear Conversation
            </button>
          )}
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto bg-[#F8F6F1] p-5">
          {/* Suggested prompt cards */}
          <div className="flex flex-wrap gap-2">
            {SUGGESTED_CARDS.map((card) => (
              <button
                key={card}
                onClick={() => handleSend(card)}
                className="rounded-xl border border-[#CFD8C3] bg-white px-3.5 py-2 text-xs font-medium text-[#3B4A2B] shadow-2xs transition hover:bg-[#EEF2E8] cursor-pointer"
              >
                {card}
              </button>
            ))}
          </div>

          {messages.map((m) => (
            <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-xs ${
                  m.role === 'user'
                    ? 'bg-[#3B4A2B] text-white'
                    : 'border border-[#DCE1D5] bg-white text-[#1F241D]'
                }`}
              >
                <ChatMarkdown content={m.content} isUser={m.role === 'user'} />

                {m.citations && m.citations.length > 0 && (
                  <div className="mt-3 space-y-1.5 border-t border-[#ECEFE7] pt-2.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[#5B6355]">
                      Document Citations
                    </p>
                    {m.citations.map((c, idx) => (
                      <div
                        key={idx}
                        className="rounded-lg bg-[#EEF2E8] px-3 py-2 text-xs text-[#2B3620]"
                      >
                        <div className="flex items-center gap-1.5 font-semibold">
                          <FileText className="h-3.5 w-3.5" />
                          <span>
                            {c.document_name} · {c.page_or_section}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] italic text-[#4B5D38]">"{c.snippet}..."</p>
                      </div>
                    ))}
                  </div>
                )}

                {m.pending_action && !m.action_confirmed && (
                  <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs">
                    <p className="font-bold text-amber-950">
                      Action Confirmation Required: {m.pending_action.label}
                    </p>
                    <p className="mt-1 text-amber-900">{m.pending_action.description}</p>
                    <div className="mt-2.5 flex gap-2">
                      <button
                        onClick={() => handleConfirm(m.id, true)}
                        disabled={sending}
                        className="inline-flex items-center gap-1 rounded-lg bg-[#3B4A2B] px-3 py-1.5 font-semibold text-white hover:bg-[#2B3620] cursor-pointer"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Confirm Action
                      </button>
                      <button
                        onClick={() => handleConfirm(m.id, false)}
                        disabled={sending}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-3 py-1.5 font-semibold text-stone-700 hover:bg-stone-50 cursor-pointer"
                      >
                        <XCircle className="h-3.5 w-3.5" /> Cancel
                      </button>
                    </div>
                  </div>
                )}

                {m.action_links && m.action_links.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {m.action_links.map((l) => (
                      <button
                        key={l.path}
                        onClick={() => navigate(l.path)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#CFD8C3] bg-[#EEF2E8] px-3 py-1 text-xs font-semibold text-[#3B4A2B] hover:bg-[#DDE5D2] cursor-pointer"
                      >
                        <span>{l.label}</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                    ))}
                  </div>
                )}

                <p
                  className={`mt-2 text-[10px] ${
                    m.role === 'user' ? 'text-[#DDE5D2]' : 'text-[#7B8474]'
                  }`}
                >
                  {new Date(m.created_at).toLocaleTimeString()}
                </p>
              </div>
            </div>
          ))}

          {sending && (
            <div className="inline-flex items-center gap-2 rounded-xl border border-[#DCE1D5] bg-white px-3.5 py-2 text-xs font-medium text-[#5B6355]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3B4A2B]" />
              <span>Clari AI is retrieving evidence and analyzing your assessment...</span>
            </div>
          )}
          {error && (
            <div className="flex items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              <span>{error}</span>
              <button
                type="button"
                onClick={() => setError(null)}
                className="font-semibold hover:underline cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center gap-3 border-t border-[#E1E6DA] bg-white p-4"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask Clari AI about your readiness score, critical gaps, FIN-004, or figures in uploaded documents..."
            className="flex-1 rounded-xl border border-[#D4DCC9] bg-[#F8F6F1] px-4 py-2.5 text-sm text-[#1F241D] focus:border-[#4B5D38] focus:bg-white focus:outline-none"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="inline-flex items-center gap-2 rounded-xl bg-[#3B4A2B] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#2B3620] disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" />
            <span>Send</span>
          </button>
        </form>
      </div>
    </div>
  );
};
