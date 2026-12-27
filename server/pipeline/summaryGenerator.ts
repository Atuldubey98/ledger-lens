import type { ValueFormat } from './allowlist.js';
import type { DataRow, NormalizedChart } from './chartNormalizer.js';
import type { ColumnMeta } from './sqlBuilder.js';
import type { ValidatedQueryPlan } from './validator.js';

export interface KpiCard {
  label: string;
  value: number;
  formattedValue: string;
  sublabel?: string;
}

export function formatValue(value: number, format: ValueFormat): string {
  if (!Number.isFinite(value)) {
    return '0';
  }
  switch (format) {
    case 'currency':
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: 'USD',
        maximumFractionDigits: value >= 1000 ? 0 : 2
      }).format(value);
    case 'percent':
      return `${value.toFixed(1)}%`;
    case 'integer':
      return new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(Math.round(value));
    case 'decimal':
      return new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 }).format(value);
    default:
      return String(value);
  }
}

function toNum(v: string | number | null | undefined): number {
  if (typeof v === 'number' && Number.isFinite(v)) {
    return v;
  }
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

export function buildKpisAndSummary(
  plan: ValidatedQueryPlan,
  rows: DataRow[],
  columns: ColumnMeta[],
  normalized: NormalizedChart
): { kpis: KpiCard[]; summary: string } {
  if (rows.length === 0) {
    return {
      kpis: [],
      summary: 'No banking records matched your query criteria. Try broadening the filter or picking a suggested question.'
    };
  }

  const metricCols = columns.filter((col) => col.isMetric);
  const groupCols = columns.filter((col) => !col.isMetric);

  if (metricCols.length === 0) {
    return {
      kpis: [
        {
          label: 'Records Returned',
          value: rows.length,
          formattedValue: formatValue(rows.length, 'integer'),
          sublabel: plan.baseTable.replace(/_/g, ' ')
        }
      ],
      summary: `Showing ${rows.length} ${rows.length === 1 ? 'record' : 'records'} from ${plan.baseTable.replace(/_/g, ' ')}.`
    };
  }

  const primaryMetric = metricCols[0];
  const kpis: KpiCard[] = [];

  if (groupCols.length === 0) {
    for (const col of metricCols) {
      const val = toNum(rows[0][col.key]);
      kpis.push({
        label: col.label,
        value: val,
        formattedValue: formatValue(val, col.format)
      });
    }
    const summaryParts = kpis.map((k) => `${k.label}: ${k.formattedValue}`);
    return {
      kpis,
      summary: `Banking portfolio snapshot — ${summaryParts.join(', ')}.`
    };
  }

  if (plan.intent === 'monthly_onboarding_by_segment' && normalized.chartConfig.pivoted) {
    const months = normalized.chartData;
    const series = normalized.chartConfig.yKeys;
    let total = 0;
    const totalsBySegment = new Map<string, number>();

    for (const seg of series) {
      const segTotal = months.reduce((acc, row) => acc + toNum(row[seg]), 0);
      totalsBySegment.set(seg, segTotal);
      total += segTotal;
    }

    kpis.push({
      label: 'Total Applications',
      value: total,
      formattedValue: formatValue(total, 'integer'),
      sublabel: `${months.length} months`
    });
    for (const seg of series.slice(0, 3)) {
      const segTotal = totalsBySegment.get(seg) ?? 0;
      const share = total > 0 ? (segTotal / total) * 100 : 0;
      kpis.push({
        label: `${seg} Onboarding`,
        value: segTotal,
        formattedValue: formatValue(segTotal, 'integer'),
        sublabel: `${share.toFixed(1)}% share`
      });
    }

    const firstMonth = months[0];
    const lastMonth = months[months.length - 1];
    const firstTotal = series.reduce((acc, s) => acc + toNum(firstMonth[s]), 0);
    const lastTotal = series.reduce((acc, s) => acc + toNum(lastMonth[s]), 0);
    const growthPct = firstTotal > 0 ? ((lastTotal - firstTotal) / firstTotal) * 100 : 0;

    const topSeg = [...totalsBySegment.entries()].sort((a, b) => b[1] - a[1])[0];
    const summary = `Across ${months.length} months (${String(firstMonth[normalized.chartConfig.xKey])} to ${String(lastMonth[normalized.chartConfig.xKey])}), total onboarding reached ${formatValue(total, 'integer')} applications. Monthly volume changed ${growthPct >= 0 ? '+' : ''}${growthPct.toFixed(1)}% from ${formatValue(firstTotal, 'integer')} to ${formatValue(lastTotal, 'integer')}, led by ${topSeg[0]} (${formatValue(topSeg[1], 'integer')} applications).`;

    return { kpis, summary };
  }

  const isRejectionRateView =
    plan.intent.includes('rejection') ||
    plan.metrics.some((m) => m.agg === 'REJECTION_RATE' || m.agg === 'APPROVAL_RATE') ||
    primaryMetric.format === 'percent';

  if (isRejectionRateView && rows.length > 1) {
    const sorted = [...rows].sort(
      (a, b) => toNum(b[primaryMetric.key]) - toNum(a[primaryMetric.key])
    );
    const highest = sorted[0];
    const lowest = sorted[sorted.length - 1];
    const avgRate =
      rows.reduce((acc, row) => acc + toNum(row[primaryMetric.key]), 0) / rows.length;
    const totalAppsCol = metricCols.find(
      (col) => col.key !== primaryMetric.key && col.format === 'integer'
    );
    const totalApps = totalAppsCol
      ? rows.reduce((acc, row) => acc + toNum(row[totalAppsCol.key]), 0)
      : 0;

    kpis.push(
      {
        label: `Highest ${primaryMetric.label}`,
        value: toNum(highest[primaryMetric.key]),
        formattedValue: formatValue(toNum(highest[primaryMetric.key]), 'percent'),
        sublabel: String(highest[groupCols[0].key])
      },
      {
        label: `Lowest ${primaryMetric.label}`,
        value: toNum(lowest[primaryMetric.key]),
        formattedValue: formatValue(toNum(lowest[primaryMetric.key]), 'percent'),
        sublabel: String(lowest[groupCols[0].key])
      },
      {
        label: 'Average Across Groups',
        value: avgRate,
        formattedValue: formatValue(avgRate, 'percent'),
        sublabel: `${rows.length} groups`
      }
    );
    if (totalAppsCol) {
      kpis.push({
        label: 'Applications Reviewed',
        value: totalApps,
        formattedValue: formatValue(totalApps, 'integer')
      });
    }

    const summary = `${String(highest[groupCols[0].key])} has the highest ${primaryMetric.label.toLowerCase()} at ${formatValue(toNum(highest[primaryMetric.key]), 'percent')}, compared with ${formatValue(avgRate, 'percent')} across all ${rows.length} groups. ${String(lowest[groupCols[0].key])} is lowest at ${formatValue(toNum(lowest[primaryMetric.key]), 'percent')}.`;
    return { kpis, summary };
  }

  if (plan.intent === 'top_customers_by_value') {
    const top = rows[0];
    const combinedValue = rows.reduce((acc, row) => acc + toNum(row[primaryMetric.key]), 0);
    const avgPerCustomer = combinedValue / rows.length;
    const countCol = metricCols.find((col) => col.key === 'transaction_count');
    const totalTx = countCol
      ? rows.reduce((acc, row) => acc + toNum(row[countCol.key]), 0)
      : 0;

    kpis.push(
      {
        label: 'Top Customer Value',
        value: toNum(top[primaryMetric.key]),
        formattedValue: formatValue(toNum(top[primaryMetric.key]), primaryMetric.format),
        sublabel: String(top[groupCols[0].key])
      },
      {
        label: `Top ${rows.length} Combined`,
        value: combinedValue,
        formattedValue: formatValue(combinedValue, primaryMetric.format)
      },
      {
        label: 'Average Per Leader',
        value: avgPerCustomer,
        formattedValue: formatValue(avgPerCustomer, primaryMetric.format)
      }
    );
    if (countCol) {
      kpis.push({
        label: 'Total Transactions',
        value: totalTx,
        formattedValue: formatValue(totalTx, 'integer')
      });
    }

    const summary = `The top ${rows.length} customers generated ${formatValue(combinedValue, primaryMetric.format)} in combined transaction value. ${String(top[groupCols[0].key])} ranks #1 with ${formatValue(toNum(top[primaryMetric.key]), primaryMetric.format)}${countCol ? ` across ${formatValue(toNum(top[countCol.key]), 'integer')} transactions` : ''}.`;
    return { kpis, summary };
  }

  if (plan.visualizationType === 'pie') {
    const total = rows.reduce((acc, row) => acc + toNum(row[primaryMetric.key]), 0);
    const sorted = [...rows].sort(
      (a, b) => toNum(b[primaryMetric.key]) - toNum(a[primaryMetric.key])
    );
    kpis.push({
      label: `Total ${primaryMetric.label}`,
      value: total,
      formattedValue: formatValue(total, primaryMetric.format)
    });
    for (const row of sorted.slice(0, 3)) {
      const val = toNum(row[primaryMetric.key]);
      const share = total > 0 ? (val / total) * 100 : 0;
      kpis.push({
        label: String(row[groupCols[0].key]),
        value: val,
        formattedValue: formatValue(val, primaryMetric.format),
        sublabel: `${share.toFixed(1)}% share`
      });
    }

    const breakdown = sorted
      .map((row) => {
        const val = toNum(row[primaryMetric.key]);
        const share = total > 0 ? (val / total) * 100 : 0;
        return `${String(row[groupCols[0].key])}: ${formatValue(val, primaryMetric.format)} (${share.toFixed(1)}%)`;
      })
      .join(', ');

    return {
      kpis,
      summary: `Total ${primaryMetric.label.toLowerCase()} is ${formatValue(total, primaryMetric.format)} across ${rows.length} groups — ${breakdown}.`
    };
  }

  const total = rows.reduce((acc, row) => acc + toNum(row[primaryMetric.key]), 0);
  const avg = total / rows.length;
  const topRow = [...rows].sort(
    (a, b) => toNum(b[primaryMetric.key]) - toNum(a[primaryMetric.key])
  )[0];

  kpis.push(
    {
      label: `Total ${primaryMetric.label}`,
      value: total,
      formattedValue: formatValue(total, primaryMetric.format)
    },
    {
      label: `Highest (${String(topRow[groupCols[0].key])})`,
      value: toNum(topRow[primaryMetric.key]),
      formattedValue: formatValue(toNum(topRow[primaryMetric.key]), primaryMetric.format)
    },
    {
      label: `Average ${primaryMetric.label}`,
      value: avg,
      formattedValue: formatValue(avg, primaryMetric.format),
      sublabel: `${rows.length} groups`
    }
  );

  return {
    kpis,
    summary: `Showing ${rows.length} grouped records for ${primaryMetric.label}. ${String(topRow[groupCols[0].key])} leads with ${formatValue(toNum(topRow[primaryMetric.key]), primaryMetric.format)}, and the average across groups is ${formatValue(avg, primaryMetric.format)}.`
  };
}
