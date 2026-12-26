import { BarChart3, PieChart, ShieldCheck, Table2, TrendingUp } from 'lucide-react';

interface EmptyStateProps {
  suggestions: string[];
  onSelectSuggestion: (question: string) => void;
}

const CAPABILITIES = [
  { icon: TrendingUp, label: 'Onboarding Trends', detail: 'Multi-month segment pivots' },
  { icon: BarChart3, label: 'Branch Performance', detail: 'Rejection rates ranked' },
  { icon: Table2, label: 'Top Accounts', detail: 'Sortable customer tables' },
  { icon: PieChart, label: 'Segment Share', detail: 'Portfolio breakdowns' }
];

export function EmptyState({ suggestions, onSelectSuggestion }: EmptyStateProps) {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col items-center justify-center px-2 py-6 text-center sm:py-12">
      <div className="mb-4 inline-flex items-center gap-1.5 rounded-full bg-teal-50 px-3 py-1 text-xs font-medium text-teal-800 ring-1 ring-inset ring-teal-600/20">
        <ShieldCheck className="h-3.5 w-3.5" />
        Safe 4-Step Query Pipeline
      </div>

      <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
        Ask questions about your banking portfolio
      </h2>
      <p className="mt-2.5 max-w-xl text-sm leading-relaxed text-slate-600 sm:text-base">
        Explore branches, customers, onboarding applications, and transactions in plain English.
        Every answer is backed by allowlist-validated, parameterized read-only SQL.
      </p>

      <div className="mt-6 grid w-full grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
        {CAPABILITIES.map(({ icon: Icon, label, detail }) => (
          <div
            key={label}
            className="rounded-xl border border-slate-200 bg-white p-3 text-left shadow-sm"
          >
            <Icon className="h-4 w-4 text-teal-700" />
            <div className="mt-2 text-xs font-semibold text-slate-800">{label}</div>
            <div className="mt-0.5 text-[11px] text-slate-500">{detail}</div>
          </div>
        ))}
      </div>

      <div className="mt-7 w-full">
        <div className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
          Try a sample question
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {suggestions.map((question) => (
            <button
              key={question}
              type="button"
              onClick={() => onSelectSuggestion(question)}
              className="max-w-full rounded-full border border-slate-200 bg-white px-3.5 py-2 text-left text-xs font-medium text-slate-700 shadow-sm transition hover:border-teal-600 hover:bg-teal-50 hover:text-teal-800 sm:text-sm"
            >
              {question}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
