import type { KpiCard } from '../types/api';

interface KpiCardsProps {
  kpis: KpiCard[];
}

export function KpiCards({ kpis }: KpiCardsProps) {
  if (kpis.length === 0) {
    return null;
  }

  const gridCols =
    kpis.length >= 4
      ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
      : kpis.length === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : 'grid-cols-1 sm:grid-cols-2';

  return (
    <div className={`grid gap-2.5 sm:gap-3 ${gridCols}`}>
      {kpis.map((kpi) => (
        <div
          key={kpi.label}
          className="min-w-0 rounded-xl border border-slate-200 bg-slate-50/80 px-3.5 py-3"
        >
          <div className="truncate text-[11px] font-medium uppercase tracking-wide text-slate-500">
            {kpi.label}
          </div>
          <div className="mt-1 truncate text-xl font-semibold tracking-tight text-slate-900 tabular-nums sm:text-2xl">
            {kpi.formattedValue}
          </div>
          {kpi.sublabel ? (
            <div className="mt-0.5 truncate text-xs text-slate-500">{kpi.sublabel}</div>
          ) : null}
        </div>
      ))}
    </div>
  );
}
