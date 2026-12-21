import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  FileText,
  Loader2,
  Maximize2,
  Send,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuth } from '../context/AuthContext';
import type { ChatConversation, ChatMessage } from '../types';
import { ChatMarkdown } from './ChatMarkdown';

const SUGGESTED_PROMPTS = [
  'What is my potential valuation and true value?',
  'Check what level of document data is needed.',
  'How much will the fundraising process cost?',
  'Find my critical gaps and next actions.',
];

export const FloatingChatWidget: React.FC = () => {
  const { refreshDashboard } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [conversation, setConversation] = useState<ChatConversation | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open || conversation) return;
    (async () => {
      try {
        const list = await api.listConversations();
        if (list.length > 0) {
          const full = await api.getConversation(list[0].id);
          setConversation(full);
          setMessages(full.messages || []);
        } else {
          const created = await api.createConversation('Quick Readiness Assistant');
          setConversation(created);
          setMessages(created.messages || []);
        }
      } catch (e: any) {
        setError(e.message);
      }
    })();
  }, [open, conversation]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, open]);

  const handleSend = async (textOverride?: string) => {
    const text = (textOverride ?? input).trim();
    if (!text || !conversation || sending) return;
    setSending(true);
    setError(null);
    if (!textOverride) setInput('');
    try {
      const pair = await api.sendChatMessage(conversation.id, text);
      setMessages((prev) => [...prev, ...pair]);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  };

  const handleConfirm = async (msgId: number, confirm: boolean) => {
    setSending(true);
    try {
      const followup = await api.confirmChatAction(msgId, confirm);
      setMessages((prev) =>
        prev.map((m) => (m.id === msgId ? { ...m, action_confirmed: true } : m)).concat(followup)
      );
      if (confirm) {
        await refreshDashboard();
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-5 right-5 z-50">
      {!open ? (
        <button
          onClick={() => setOpen(true)}
          className="flex items-center gap-2.5 rounded-full bg-[#3B4A2B] px-5 py-3 text-sm font-semibold text-white shadow-lg transition hover:bg-[#2B3620] cursor-pointer"
          aria-label="Open Clari AI Assistant"
        >
          <Sparkles className="h-4 w-4 text-[#DDE5D2]" />
          <span>Ask Clari AI</span>
        </button>
      ) : (
        <div className="flex h-[560px] w-[390px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-[#D4DCC9] bg-white shadow-2xl">
          {/* Header */}
          <div className="flex items-center justify-between bg-[#3B4A2B] px-4 py-3 text-white">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#4B5D38]">
                <Bot className="h-4 w-4 text-[#EEF2E8]" />
              </div>
              <div>
                <p className="text-sm font-semibold leading-tight">Clari AI</p>
                <p className="text-[11px] text-[#DDE5D2]">Corporate Due Diligence Assistant</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <button
                onClick={() => {
                  setOpen(false);
                  navigate('/assistant');
                }}
                title="Open Full-Page Assistant"
                className="rounded-lg p-1.5 text-[#DDE5D2] hover:bg-[#4B5D38] hover:text-white cursor-pointer"
              >
                <Maximize2 className="h-4 w-4" />
              </button>
              <button
                onClick={() => setOpen(false)}
                title="Close"
                className="rounded-lg p-1.5 text-[#DDE5D2] hover:bg-[#4B5D38] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Messages */}
          <div className="flex-1 space-y-3 overflow-y-auto bg-[#F8F6F1] p-3.5">
            {messages.length <= 1 && (
              <div className="grid grid-cols-1 gap-1.5 pb-1">
                {SUGGESTED_PROMPTS.map((p) => (
                  <button
                    key={p}
                    onClick={() => handleSend(p)}
                    className="rounded-lg border border-[#D8E0CD] bg-white px-3 py-2 text-left text-xs font-medium text-[#3B4A2B] transition hover:bg-[#EEF2E8] cursor-pointer"
                  >
                    {p}
                  </button>
                ))}
              </div>
            )}

            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed shadow-xs ${
                    m.role === 'user'
                      ? 'bg-[#4B5D38] text-white'
                      : 'border border-[#E1E6DA] bg-white text-[#1F241D]'
                  }`}
                >
                  <ChatMarkdown content={m.content} isUser={m.role === 'user'} />

                  {m.citations && m.citations.length > 0 && (
                    <div className="mt-2 space-y-1 border-t border-[#ECEFE7] pt-2">
                      <p className="text-[10px] font-semibold uppercase tracking-wide text-[#5B6355]">
                        Citations
                      </p>
                      {m.citations.map((c, i) => (
                        <div
                          key={i}
                          className="flex items-center gap-1.5 rounded bg-[#EEF2E8] px-2 py-1 text-[11px] text-[#3B4A2B]"
                        >
                          <FileText className="h-3 w-3 shrink-0" />
                          <span className="truncate font-medium">
                            {c.document_name} ({c.page_or_section})
                          </span>
                        </div>
                      ))}
                    </div>
                  )}

                  {m.pending_action && !m.action_confirmed && (
                    <div className="mt-2.5 rounded-lg border border-amber-200 bg-amber-50 p-2.5">
                      <p className="text-[11px] font-semibold text-amber-900">
                        Confirmation Required: {m.pending_action.label}
                      </p>
                      <div className="mt-2 flex gap-2">
                        <button
                          onClick={() => handleConfirm(m.id, true)}
                          disabled={sending}
                          className="inline-flex items-center gap-1 rounded bg-[#3B4A2B] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#2B3620] cursor-pointer"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Confirm
                        </button>
                        <button
                          onClick={() => handleConfirm(m.id, false)}
                          disabled={sending}
                          className="inline-flex items-center gap-1 rounded border border-stone-300 bg-white px-2.5 py-1 text-[11px] font-medium text-stone-700 hover:bg-stone-50 cursor-pointer"
                        >
                          <XCircle className="h-3 w-3" /> Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {m.action_links && m.action_links.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {m.action_links.map((l) => (
                        <button
                          key={l.path}
                          onClick={() => {
                            setOpen(false);
                            navigate(l.path);
                          }}
                          className="inline-flex items-center gap-1 rounded-md border border-[#CFD8C3] bg-[#EEF2E8] px-2 py-1 text-[11px] font-medium text-[#3B4A2B] hover:bg-[#DDE5D2] cursor-pointer"
                        >
                          <span>{l.label}</span>
                          <ExternalLink className="h-2.5 w-2.5" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}

            {sending && (
              <div className="inline-flex items-center gap-2 rounded-lg border border-[#DCE1D5] bg-white px-3 py-1.5 text-xs text-[#5B6355]">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[#3B4A2B]" />
                <span>Clari AI is analyzing your assessment...</span>
              </div>
            )}
            {error && <p className="text-xs text-red-700">{error}</p>}
            <div ref={bottomRef} />
          </div>

          {/* Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2 border-t border-[#E1E6DA] bg-white p-2.5"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Ask about score, gaps, or documents..."
              className="flex-1 rounded-lg border border-[#D4DCC9] bg-[#F8F6F1] px-3 py-2 text-xs text-[#1F241D] focus:border-[#4B5D38] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sending || !input.trim()}
              className="rounded-lg bg-[#3B4A2B] p-2 text-white transition hover:bg-[#2B3620] disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-4 w-4" />
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
