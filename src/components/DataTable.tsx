import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { ColumnMeta, DataRow } from '../types/api';
import { formatCellValue } from '../utils/formatters';

interface DataTableProps {
  columns: ColumnMeta[];
  rows: DataRow[];
}

type SortDirection = 'asc' | 'desc';

export function DataTable({ columns, rows }: DataTableProps) {
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortDirection, setSortDirection] = useState<SortDirection>('desc');

  const sortedRows = useMemo(() => {
    if (!sortKey) {
      return rows;
    }
    return [...rows].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av === bv) return 0;
      if (av === null || av === undefined) return 1;
      if (bv === null || bv === undefined) return -1;

      const an = Number(av);
      const bn = Number(bv);
      const bothNumeric = Number.isFinite(an) && Number.isFinite(bn);

      const cmp = bothNumeric
        ? an - bn
        : String(av).localeCompare(String(bv), undefined, { numeric: true });
      return sortDirection === 'asc' ? cmp : -cmp;
    });
  }, [rows, sortKey, sortDirection]);

  if (columns.length === 0 || rows.length === 0) {
    return null;
  }

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDirection((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDirection('desc');
    }
  };

  return (
    <div className="w-full overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="w-full min-w-[420px] border-collapse text-left text-xs sm:text-sm">
        <thead className="bg-slate-50 text-[11px] uppercase tracking-wide text-slate-600">
          <tr>
            {columns.map((col) => {
              const active = sortKey === col.key;
              return (
                <th
                  key={col.key}
                  className={`whitespace-nowrap border-b border-slate-200 px-3 py-2.5 font-semibold ${
                    col.isMetric ? 'text-right' : 'text-left'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleSort(col.key)}
                    className={`inline-flex items-center gap-1 transition hover:text-slate-900 ${
                      col.isMetric ? 'flex-row-reverse' : ''
                    }`}
                  >
                    <span>{col.label}</span>
                    {active ? (
                      sortDirection === 'asc' ? (
                        <ArrowUp className="h-3 w-3 text-teal-700" />
                      ) : (
                        <ArrowDown className="h-3 w-3 text-teal-700" />
                      )
                    ) : (
                      <ArrowUpDown className="h-3 w-3 text-slate-400" />
                    )}
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {sortedRows.map((row, rowIndex) => (
            <tr key={rowIndex} className="transition hover:bg-slate-50/70">
              {columns.map((col) => (
                <td
                  key={col.key}
                  className={`whitespace-nowrap px-3 py-2.5 text-slate-700 ${
                    col.isMetric ? 'text-right font-medium text-slate-900 tabular-nums' : 'text-left'
                  }`}
                >
                  {formatCellValue(row[col.key], col.format)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
