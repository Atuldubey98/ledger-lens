import { SendHorizontal, Loader2 } from 'lucide-react';
import type { FormEvent, KeyboardEvent } from 'react';

interface ChatInputProps {
  value: string;
  onChange: (next: string) => void;
  onSubmit: () => void;
  loading: boolean;
  maxLength?: number;
}

export function ChatInput({
  value,
  onChange,
  onSubmit,
  loading,
  maxLength = 500
}: ChatInputProps) {
  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    if (!loading && value.trim().length >= 2) {
      onSubmit();
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (!loading && value.trim().length >= 2) {
        onSubmit();
      }
    }
  };

  const remaining = maxLength - value.length;

  return (
    <div className="shrink-0 border-t border-slate-200 bg-white/95 backdrop-blur-sm">
      <form
        onSubmit={handleFormSubmit}
        className="mx-auto flex w-full max-w-5xl flex-col gap-1.5 px-3 py-3 sm:px-6"
      >
        <div className="flex items-end gap-2 rounded-2xl border border-slate-300 bg-slate-50 p-1.5 transition focus-within:border-teal-600 focus-within:bg-white focus-within:ring-2 focus-within:ring-teal-600/15">
          <textarea
            value={value}
            onChange={(event) => onChange(event.target.value)}
            onKeyDown={handleKeyDown}
            maxLength={maxLength}
            rows={1}
            placeholder="Ask a banking question..."
            aria-label="Banking analytics question"
            disabled={loading}
            className="max-h-28 min-h-[40px] flex-1 resize-none overflow-y-auto bg-transparent px-2.5 py-2 text-sm leading-6 text-slate-900 placeholder:truncate placeholder:text-slate-400 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={loading || value.trim().length < 2}
            aria-label="Send question"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-teal-700 text-white shadow-sm transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:bg-slate-300"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <SendHorizontal className="h-4 w-4" />
            )}
          </button>
        </div>
        <div className="flex items-center justify-between px-1 text-[11px] text-slate-400">
          <span className="truncate">Press Enter to ask · Validated parameterized SQL only</span>
          <span className={`shrink-0 tabular-nums ${remaining < 50 ? 'text-amber-600' : ''}`}>
            {value.length}/{maxLength}
          </span>
        </div>
      </form>
    </div>
  );
}
