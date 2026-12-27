import axios from 'axios';
import { Loader2, Sparkles } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { fetchSuggestions, submitQuery } from './api/queryClient';
import { ChatHeader } from './components/ChatHeader';
import { ChatInput } from './components/ChatInput';
import { EmptyState } from './components/EmptyState';
import { MessageBubble } from './components/MessageBubble';
import type { ChatMessage } from './types/api';

const DEFAULT_SUGGESTIONS = [
  'Show monthly onboarding by segment',
  'Which branches have the highest rejection rates?',
  'Top 5 customers by transaction value',
  'Share of customers by segment',
  'Show monthly transaction volume by type',
  'Total transactions by category'
];

function createMessageId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function App() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [suggestions, setSuggestions] = useState<string[]>(DEFAULT_SUGGESTIONS);
  const [provider, setProvider] = useState('mock');
  const [globalError, setGlobalError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    fetchSuggestions(controller.signal)
      .then((payload) => {
        if (payload.suggestions.length > 0) {
          setSuggestions(payload.suggestions);
        }
        if (payload.provider) {
          setProvider(payload.provider);
        }
      })
      .catch(() => {
        setSuggestions(DEFAULT_SUGGESTIONS);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading]);

  const handleClearChat = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setMessages([]);
    setInput('');
    setLoading(false);
    setGlobalError(null);
  };

  const handleAsk = async (rawQuestion: string) => {
    const question = rawQuestion.trim();
    if (question.length < 2 || loading) {
      return;
    }

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setGlobalError(null);
    setInput('');
    setLoading(true);

    const userMessage: ChatMessage = {
      id: createMessageId(),
      role: 'user',
      text: question,
      timestamp: new Date().toISOString()
    };

    setMessages((prev) => [...prev, userMessage]);

    const previousPlan = [...messages]
      .reverse()
      .find((m) => m.role === 'assistant' && m.response?.status === 'ok' && m.response.queryPlan)
      ?.response?.queryPlan;

    try {
      const data = await submitQuery(question, previousPlan, controller.signal);
      if (data.executedQueryMeta?.provider) {
        setProvider(data.executedQueryMeta.provider);
      }
      const assistantMessage: ChatMessage = {
        id: createMessageId(),
        role: 'assistant',
        text: data.summary,
        timestamp: new Date().toISOString(),
        response: data
      };
      setMessages((prev) => [...prev, assistantMessage]);
    } catch (error) {
      if (axios.isCancel(error)) {
        return;
      }
      const message =
        'Unable to reach the LedgerLens analytics server. Please ensure the backend is running and try again.';
      setGlobalError(message);
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId(),
          role: 'assistant',
          text: message,
          timestamp: new Date().toISOString(),
          error: true
        }
      ]);
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setLoading(false);
    }
  };

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-slate-50">
      <ChatHeader
        provider={provider}
        hasMessages={messages.length > 0}
        onClearChat={handleClearChat}
      />

      <main className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
        <div className="mx-auto w-full max-w-5xl px-3 py-4 sm:px-6 sm:py-6">
          {globalError ? (
            <div
              role="alert"
              className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800 sm:text-sm"
            >
              {globalError}
            </div>
          ) : null}

          {messages.length === 0 ? (
            <EmptyState
              suggestions={suggestions}
              onSelectSuggestion={(q) => void handleAsk(q)}
            />
          ) : (
            <div className="space-y-4 sm:space-y-5">
              {messages.map((message) => (
                <MessageBubble
                  key={message.id}
                  message={message}
                  onSelectSuggestion={(q) => void handleAsk(q)}
                />
              ))}

              {loading ? (
                <div className="flex items-start gap-2.5">
                  <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-teal-700 text-white shadow-sm">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <div className="inline-flex items-center gap-2 rounded-2xl rounded-tl-sm border border-slate-200 bg-white px-4 py-3 text-sm text-slate-600 shadow-sm">
                    <Loader2 className="h-4 w-4 animate-spin text-teal-700" />
                    <span>Validating query plan and analyzing banking records…</span>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap gap-1.5 pt-2">
                {suggestions.slice(0, 4).map((q) => (
                  <button
                    key={q}
                    type="button"
                    disabled={loading}
                    onClick={() => void handleAsk(q)}
                    className="rounded-full border border-slate-200 bg-white px-3 py-1.5 text-[11px] font-medium text-slate-600 transition hover:border-teal-600 hover:bg-teal-50 hover:text-teal-800 disabled:opacity-50 sm:text-xs"
                  >
                    {q}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div ref={scrollEndRef} />
        </div>
      </main>

      <ChatInput
        value={input}
        onChange={setInput}
        onSubmit={() => void handleAsk(input)}
        loading={loading}
      />
    </div>
  );
}
