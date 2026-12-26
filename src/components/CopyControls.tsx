import { Check, Copy, FileSpreadsheet, Image as ImageIcon } from 'lucide-react';
import { useState } from 'react';
import type { ColumnMeta, DataRow } from '../types/api';
import {
  copyChartSvgAsPng,
  copyTextToClipboard,
  rowsToDelimited
} from '../utils/clipboard';

interface CopyControlsProps {
  summary: string;
  columns: ColumnMeta[];
  rows: DataRow[];
  hasChart: boolean;
  chartTitle?: string;
  chartContainerRef: React.RefObject<HTMLDivElement>;
}

type CopiedKind = 'text' | 'csv' | 'tsv' | 'png' | 'png_downloaded' | null;

export function CopyControls({
  summary,
  columns,
  rows,
  hasChart,
  chartTitle,
  chartContainerRef
}: CopyControlsProps) {
  const [copied, setCopied] = useState<CopiedKind>(null);

  const flash = (kind: CopiedKind) => {
    setCopied(kind);
    window.setTimeout(() => {
      setCopied((current) => (current === kind ? null : current));
    }, 2000);
  };

  const handleCopyText = async () => {
    const ok = await copyTextToClipboard(summary);
    if (ok) {
      flash('text');
    }
  };

  const handleCopyTable = async (format: 'csv' | 'tsv') => {
    const content = rowsToDelimited(columns, rows, format);
    const ok = await copyTextToClipboard(content);
    if (ok) {
      flash(format);
    }
  };

  const handleCopyPng = async () => {
    const outcome = await copyChartSvgAsPng(chartContainerRef.current, chartTitle);
    if (outcome === 'copied') {
      flash('png');
    } else if (outcome === 'downloaded') {
      flash('png_downloaded');
    }
  };

  const hasTableData = columns.length > 0 && rows.length > 0;

  return (
    <div className="flex flex-wrap items-center gap-1.5 pt-1">
      <button
        type="button"
        onClick={handleCopyText}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
      >
        {copied === 'text' ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-600" />
            <span className="text-emerald-700">Copied!</span>
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" />
            <span>Copy Summary</span>
          </>
        )}
      </button>

      {hasTableData ? (
        <>
          <button
            type="button"
            onClick={() => handleCopyTable('csv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
          >
            {copied === 'csv' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span className="text-emerald-700">Copied CSV!</span>
              </>
            ) : (
              <>
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Copy CSV</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleCopyTable('tsv')}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
          >
            {copied === 'tsv' ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-600" />
                <span className="text-emerald-700">Copied TSV!</span>
              </>
            ) : (
              <>
                <FileSpreadsheet className="h-3.5 w-3.5" />
                <span>Copy TSV</span>
              </>
            )}
          </button>
        </>
      ) : null}

      {hasChart ? (
        <button
          type="button"
          onClick={handleCopyPng}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900"
        >
          {copied === 'png' || copied === 'png_downloaded' ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-600" />
              <span className="text-emerald-700">
                {copied === 'png' ? 'Copied PNG!' : 'Saved PNG!'}
              </span>
            </>
          ) : (
            <>
              <ImageIcon className="h-3.5 w-3.5" />
              <span>Copy Chart PNG</span>
            </>
          )}
        </button>
      ) : null}
    </div>
  );
}
