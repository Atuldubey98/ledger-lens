import { AlertTriangle, ChevronDown, ChevronUp, Database, Sparkles, User } from 'lucide-react';
import { useRef, useState } from 'react';
import type { ChatMessage } from '../types/api';
import { formatShortTime } from '../utils/formatters';
import { ChartRenderer } from './ChartRenderer';
import { CopyControls } from './CopyControls';

interface MessageBubbleProps {
  message: ChatMessage;
  onSelectSuggestion: (question: string) => void;
}

export function MessageBubble({ message, onSelectSuggestion }: MessageBubbleProps) {
  const chartContainerRef = useRef<HTMLDivElement>(null);
  const [showQueryMeta, setShowQueryMeta] = useState(false);

  if (message.role === 'user') {
    return (
      <div className="flex justify-end gap-2">
        <div className="max-w-[88%] rounded-2xl rounded-br-sm bg-slate-900 px-4 py-2.5 text-sm text-white shadow-sm sm:max-w-[75%]">
          <p className="break-words leading-relaxed">{message.text}</p>
          <div className="mt-1 text-right text-[10px] text-slate-400">
            {formatShortTime(message.timestamp)}
          </div>
        </div>
        <div className="mt-1 hidden h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-slate-700 sm:flex">
          <User className="h-4 w-4" />
        </div>
      </div>
    );
  }

  const response = message.response;
  const isRejected = !response || response.status === 'rejected' || message.error;
  const hasChart =
    Boolean(response) &&
    response?.status === 'ok' &&
    (response.visualizationType === 'bar' ||
      response.visualizationType === 'line' ||
      response.visualizationType === 'pie') &&
    response.chartData.length > 0;

  return (
    <div className="flex items-start gap-2.5">
      <div
        className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full shadow-sm ${
          isRejected ? 'bg-amber-100 text-amber-700' : 'bg-teal-700 text-white'
        }`}
      >
        {isRejected ? <AlertTriangle className="h-4 w-4" /> : <Sparkles className="h-4 w-4" />}
      </div>

      <article
        className={`min-w-0 flex-1 space-y-3.5 rounded-2xl rounded-tl-sm border p-3.5 shadow-sm sm:p-5 ${
          isRejected
            ? 'border-amber-200 bg-amber-50/70'
            : 'border-slate-200 bg-white'
        }`}
      >
        <div className="space-y-1.5">
          {response?.executedQueryMeta.title ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900 sm:text-base">
                {response.executedQueryMeta.title}
              </h3>
              <span className="text-[11px] text-slate-400 tabular-nums">
                {formatShortTime(message.timestamp)}
              </span>
            </div>
          ) : null}

          <p className="text-sm leading-relaxed text-slate-700">
            {response ? response.summary : message.text}
          </p>
        </div>

        {response && response.status === 'ok' ? (
          <ChartRenderer
            visualizationType={response.visualizationType}
            secondaryView={response.executedQueryMeta.secondaryView}
            chartData={response.chartData}
            chartConfig={response.chartConfig}
            columns={response.columns}
            rows={response.rows}
            kpis={response.kpis}
            chartContainerRef={chartContainerRef}
          />
        ) : null}

        {isRejected && response?.suggestions && response.suggestions.length > 0 ? (
          <div className="space-y-2 pt-1">
            <div className="text-xs font-medium text-amber-900">Try asking instead:</div>
            <div className="flex flex-wrap gap-1.5">
              {response.suggestions.slice(0, 4).map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => onSelectSuggestion(suggestion)}
                  className="rounded-full border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:border-teal-600 hover:bg-teal-50 hover:text-teal-800"
                >
                  {suggestion}
                </button>
              ))}
            </div>
          </div>
        ) : null}

        <div className="flex flex-col gap-2 border-t border-slate-100 pt-2.5 sm:flex-row sm:items-center sm:justify-between">
          <CopyControls
            summary={response ? response.summary : message.text}
            columns={response?.columns ?? []}
            rows={response?.rows ?? []}
            hasChart={hasChart}
            chartTitle={response?.executedQueryMeta.title}
            chartContainerRef={chartContainerRef}
          />

          {response?.executedQueryMeta.parameterizedSql ? (
            <button
              type="button"
              onClick={() => setShowQueryMeta((prev) => !prev)}
              className="inline-flex w-fit items-center gap-1 text-[11px] font-medium text-slate-500 transition hover:text-slate-800"
            >
              <Database className="h-3 w-3" />
              <span>
                {response.executedQueryMeta.rowCount} rows · {response.executedQueryMeta.executionMs}ms
              </span>
              {showQueryMeta ? (
                <ChevronUp className="h-3 w-3" />
              ) : (
                <ChevronDown className="h-3 w-3" />
              )}
            </button>
          ) : null}
        </div>

        {showQueryMeta && response?.executedQueryMeta.parameterizedSql ? (
          <div className="rounded-xl border border-slate-200 bg-slate-900 p-3 text-[11px] text-slate-200">
            <div className="mb-1.5 flex flex-wrap gap-x-3 gap-y-1 text-slate-400">
              <span>
                Table: <strong className="text-slate-200">{response.executedQueryMeta.table}</strong>
              </span>
              {response.executedQueryMeta.joins.length > 0 ? (
                <span>
                  Joins:{' '}
                  <strong className="text-slate-200">
                    {response.executedQueryMeta.joins.join(', ')}
                  </strong>
                </span>
              ) : null}
              <span>
                Provider:{' '}
                <strong className="uppercase text-teal-400">
                  {response.executedQueryMeta.provider}
                </strong>
              </span>
            </div>
            <pre className="overflow-x-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-teal-200">
              {response.executedQueryMeta.parameterizedSql}
            </pre>
          </div>
        ) : null}
      </article>
    </div>
  );
}
