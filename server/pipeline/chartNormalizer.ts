import type { ValueFormat } from './allowlist.js';
import type { ColumnMeta } from './sqlBuilder.js';
import type { ValidatedQueryPlan } from './validator.js';

export type DataRow = Record<string, string | number | null>;

export interface ChartConfig {
  xKey: string;
  yKeys: string[];
  nameKey: string;
  valueKey: string;
  xLabel: string;
  yLabel: string;
  valueFormat: ValueFormat;
  seriesLabels: Record<string, string>;
  pivoted: boolean;
}

export interface NormalizedChart {
  chartData: DataRow[];
  chartConfig: ChartConfig;
}

function toNumeric(value: string | number | null | undefined): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function normalizeChartData(
  plan: ValidatedQueryPlan,
  rows: DataRow[],
  columns: ColumnMeta[]
): NormalizedChart {
  const metricCols = columns.filter((col) => col.isMetric);
  const groupCols = columns.filter((col) => !col.isMetric);

  if (metricCols.length === 0) {
    const firstCol = columns[0];
    return {
      chartData: rows,
      chartConfig: {
        xKey: firstCol?.key ?? 'name',
        yKeys: [],
        nameKey: firstCol?.key ?? 'name',
        valueKey: firstCol?.key ?? 'value',
        xLabel: firstCol?.label ?? 'Record',
        yLabel: '',
        valueFormat: firstCol?.format ?? 'text',
        seriesLabels: {},
        pivoted: false
      }
    };
  }

  const metricCol = metricCols[0];

  if (groupCols.length === 0) {
    const metricCols = columns.filter((col) => col.isMetric);
    const chartData: DataRow[] = metricCols.map((col) => ({
      name: col.label,
      value: toNumeric(rows[0]?.[col.key])
    }));
    return {
      chartData,
      chartConfig: {
        xKey: 'name',
        yKeys: ['value'],
        nameKey: 'name',
        valueKey: 'value',
        xLabel: 'Metric',
        yLabel: metricCol?.label ?? 'Value',
        valueFormat: metricCol?.format ?? 'decimal',
        seriesLabels: { value: metricCol?.label ?? 'Value' },
        pivoted: false
      }
    };
  }

  const shouldPivot = (plan.pivot || groupCols.length === 2) && groupCols.length === 2 && metricCol;

  if (shouldPivot) {
    const xCol = groupCols[0];
    const seriesCol = groupCols[1];
    const seriesOrder: string[] = [];
    const seriesSet = new Set<string>();
    const rowMap = new Map<string, DataRow>();

    for (const row of rows) {
      const xVal = String(row[xCol.key] ?? 'Unknown');
      const seriesVal = String(row[seriesCol.key] ?? 'Other');
      if (!seriesSet.has(seriesVal)) {
        seriesSet.add(seriesVal);
        seriesOrder.push(seriesVal);
      }
      const bucket = rowMap.get(xVal) ?? { [xCol.key]: xVal };
      bucket[seriesVal] = toNumeric(row[metricCol.key]);
      rowMap.set(xVal, bucket);
    }

    const pivotedRows: DataRow[] = [];
    for (const bucket of rowMap.values()) {
      for (const s of seriesOrder) {
        if (bucket[s] === undefined) {
          bucket[s] = 0;
        }
      }
      pivotedRows.push(bucket);
    }

    pivotedRows.sort((a, b) => String(a[xCol.key]).localeCompare(String(b[xCol.key])));

    const preferredSegmentOrder = ['Retail', 'SME', 'Corporate'];
    const sortedSeries = [...seriesOrder].sort((a, b) => {
      const ia = preferredSegmentOrder.indexOf(a);
      const ib = preferredSegmentOrder.indexOf(b);
      if (ia !== -1 && ib !== -1) return ia - ib;
      if (ia !== -1) return -1;
      if (ib !== -1) return 1;
      return a.localeCompare(b);
    });

    const seriesLabels: Record<string, string> = {};
    for (const s of sortedSeries) {
      seriesLabels[s] = s;
    }

    return {
      chartData: pivotedRows,
      chartConfig: {
        xKey: xCol.key,
        yKeys: sortedSeries,
        nameKey: xCol.key,
        valueKey: metricCol.key,
        xLabel: xCol.label,
        yLabel: metricCol.label,
        valueFormat: metricCol.format,
        seriesLabels,
        pivoted: true
      }
    };
  }

  const xCol = groupCols[0];
  const primaryMetric = metricCols[0] ?? metricCol;

  const chartData: DataRow[] = rows.map((row) => {
    const normalized: DataRow = {
      [xCol.key]: row[xCol.key] === null ? 'Unknown' : String(row[xCol.key])
    };
    for (const mCol of metricCols) {
      normalized[mCol.key] = toNumeric(row[mCol.key]);
    }
    return normalized;
  });

  const seriesLabels: Record<string, string> = {};
  for (const mCol of metricCols) {
    seriesLabels[mCol.key] = mCol.label;
  }

  return {
    chartData,
    chartConfig: {
      xKey: xCol.key,
      yKeys: metricCols.map((m) => m.key),
      nameKey: xCol.key,
      valueKey: primaryMetric.key,
      xLabel: xCol.label,
      yLabel: primaryMetric.label,
      valueFormat: primaryMetric.format,
      seriesLabels,
      pivoted: false
    }
  };
}
