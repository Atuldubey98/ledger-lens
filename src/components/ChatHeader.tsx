import { Landmark, PlusCircle, ShieldCheck } from 'lucide-react';

interface ChatHeaderProps {
  provider: string;
  hasMessages: boolean;
  onClearChat: () => void;
}

export function ChatHeader({ provider, hasMessages, onClearChat }: ChatHeaderProps) {
  return (
    <header className="shrink-0 border-b border-slate-200 bg-white/95 backdrop-blur-sm">
      <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3 px-3 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-teal-400 shadow-sm sm:h-10 sm:w-10">
            <Landmark className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-base font-semibold tracking-tight text-slate-900 sm:text-lg">
                LedgerLens
              </h1>
              <span className="hidden items-center gap-1 rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-medium text-teal-700 ring-1 ring-inset ring-teal-600/20 sm:inline-flex">
                <ShieldCheck className="h-3 w-3" />
                Read-Only SQL
              </span>
            </div>
            <p className="truncate text-xs text-slate-500">
              Conversational Banking Analyst · Provider:{' '}
              <span className="font-medium uppercase text-slate-700">{provider}</span>
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClearChat}
          aria-label="New Chat"
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-medium transition sm:text-sm ${
            hasMessages
              ? 'border-slate-900 bg-slate-900 text-white shadow-sm hover:bg-slate-800'
              : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50'
          }`}
        >
          <PlusCircle className="h-4 w-4" />
          <span>New Chat</span>
        </button>
      </div>
    </header>
  );
}
