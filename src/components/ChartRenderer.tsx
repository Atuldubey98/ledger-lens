import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import type { ChartConfig, ColumnMeta, DataRow, KpiCard, VisualizationType } from '../types/api';
import { formatAxisTick, formatCellValue } from '../utils/formatters';
import { DataTable } from './DataTable';
import { KpiCards } from './KpiCards';

const SERIES_COLORS = ['#0f766e', '#2563eb', '#f59e0b', '#6366f1', '#ef4444', '#0891b2'];

interface ChartRendererProps {
  visualizationType: VisualizationType;
  secondaryView: 'none' | 'table' | 'kpi';
  chartData: DataRow[];
  chartConfig: ChartConfig | null;
  columns: ColumnMeta[];
  rows: DataRow[];
  kpis: KpiCard[];
  chartContainerRef: React.RefObject<HTMLDivElement>;
}

function CustomTooltipContent({
  active,
  payload,
  label,
  valueFormat,
  xFormat
}: {
  active?: boolean;
  payload?: Array<{ name?: string; value?: number | string; color?: string }>;
  label?: string | number;
  valueFormat: ChartConfig['valueFormat'];
  xFormat: ColumnMeta['format'];
}) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      {label !== undefined && label !== null ? (
        <div className="mb-1.5 font-semibold text-slate-900">
          {formatCellValue(label, xFormat)}
        </div>
      ) : null}
      <div className="space-y-1">
        {payload.map((entry, idx) => (
          <div key={`${entry.name ?? idx}`} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-slate-600">
              <span
                className="inline-block h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color ?? SERIES_COLORS[idx % SERIES_COLORS.length] }}
              />
              {entry.name}
            </span>
            <span className="font-semibold text-slate-900 tabular-nums">
              {formatCellValue(entry.value ?? 0, valueFormat)}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

export function ChartRenderer({
  visualizationType,
  secondaryView,
  chartData,
  chartConfig,
  columns,
  rows,
  kpis,
  chartContainerRef
}: ChartRendererProps) {
  const xCol = columns.find((col) => col.key === chartConfig?.xKey);
  const xFormat: ColumnMeta['format'] = xCol?.format ?? 'text';
  const showPrimaryChart =
    (visualizationType === 'bar' || visualizationType === 'line' || visualizationType === 'pie') &&
    chartConfig !== null &&
    chartData.length > 0;

  const showTopKpis =
    kpis.length > 0 &&
    (visualizationType === 'kpi' || secondaryView === 'kpi' || (visualizationType === 'table' && kpis.length > 0));

  const showTable =
    rows.length > 0 &&
    (visualizationType === 'table' ||
      secondaryView === 'table' ||
      (visualizationType === 'kpi' && rows.length > 1));

  const yKeys = chartConfig
    ? chartConfig.pivoted
      ? chartConfig.yKeys
      : [chartConfig.valueKey]
    : [];

  return (
    <div className="space-y-4">
      {showTopKpis ? <KpiCards kpis={kpis} /> : null}

      {showPrimaryChart && chartConfig ? (
        <div
          ref={chartContainerRef}
          className="w-full overflow-hidden rounded-xl border border-slate-200 bg-white p-3 sm:p-4"
        >
          <div className="h-[260px] w-full sm:h-[300px]">
            <ResponsiveContainer width="100%" height="100%">
              {visualizationType === 'line' ? (
                <LineChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: 8 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis
                    dataKey={chartConfig.xKey}
                    tickFormatter={(val) => formatCellValue(val, xFormat)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    stroke="#cbd5e1"
                  />
                  <YAxis
                    tickFormatter={(val) => formatAxisTick(val, chartConfig.valueFormat)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    stroke="#cbd5e1"
                    width={56}
                  />
                  <Tooltip
                    content={
                      <CustomTooltipContent valueFormat={chartConfig.valueFormat} xFormat={xFormat} />
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '8px' }} />
                  {yKeys.map((key, idx) => (
                    <Line
                      key={key}
                      type="monotone"
                      dataKey={key}
                      name={chartConfig.seriesLabels[key] ?? key}
                      stroke={SERIES_COLORS[idx % SERIES_COLORS.length]}
                      strokeWidth={2.5}
                      dot={{ r: 3.5 }}
                      activeDot={{ r: 5.5 }}
                    />
                  ))}
                </LineChart>
              ) : visualizationType === 'bar' ? (
                <BarChart data={chartData} margin={{ top: 8, right: 16, left: 0, bottom: chartData.length > 5 ? 36 : 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                  <XAxis
                    dataKey={chartConfig.xKey}
                    tickFormatter={(val) => {
                      const formatted = formatCellValue(val, xFormat);
                      return formatted.length > 14 ? `${formatted.slice(0, 12)}…` : formatted;
                    }}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    stroke="#cbd5e1"
                    interval={0}
                    angle={chartData.length > 5 ? -28 : 0}
                    textAnchor={chartData.length > 5 ? 'end' : 'middle'}
                    height={chartData.length > 5 ? 74 : 34}
                  />
                  <YAxis
                    tickFormatter={(val) => formatAxisTick(val, chartConfig.valueFormat)}
                    tick={{ fontSize: 11, fill: '#475569' }}
                    stroke="#cbd5e1"
                    width={56}
                  />
                  <Tooltip
                    content={
                      <CustomTooltipContent valueFormat={chartConfig.valueFormat} xFormat={xFormat} />
                    }
                  />
                  {yKeys.length > 1 ? (
                    <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '6px' }} />
                  ) : null}
                  {yKeys.map((key, idx) => (
                    <Bar
                      key={key}
                      dataKey={key}
                      name={chartConfig.seriesLabels[key] ?? key}
                      fill={SERIES_COLORS[idx % SERIES_COLORS.length]}
                      radius={[6, 6, 0, 0]}
                      maxBarSize={48}
                    >
                      {!chartConfig.pivoted && yKeys.length === 1
                        ? chartData.map((entry, entryIdx) => (
                            <Cell
                              key={`${String(entry[chartConfig.xKey])}-${entryIdx}`}
                              fill={SERIES_COLORS[entryIdx % SERIES_COLORS.length]}
                            />
                          ))
                        : null}
                    </Bar>
                  ))}
                </BarChart>
              ) : (
                <PieChart>
                  <Pie
                    data={chartData}
                    dataKey={chartConfig.valueKey}
                    nameKey={chartConfig.nameKey}
                    cx="50%"
                    cy="48%"
                    innerRadius="42%"
                    outerRadius="72%"
                    paddingAngle={2}
                    label={({ name, percent }) =>
                      `${String(name)} ${((percent ?? 0) * 100).toFixed(1)}%`
                    }
                    labelLine={false}
                  >
                    {chartData.map((entry, idx) => (
                      <Cell
                        key={`${String(entry[chartConfig.nameKey])}-${idx}`}
                        fill={SERIES_COLORS[idx % SERIES_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={
                      <CustomTooltipContent valueFormat={chartConfig.valueFormat} xFormat={xFormat} />
                    }
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                </PieChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>
      ) : null}

      {showTable ? <DataTable columns={columns} rows={rows} /> : null}
    </div>
  );
}
