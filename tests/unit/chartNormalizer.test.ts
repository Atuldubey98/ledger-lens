import { describe, expect, it } from 'vitest';
import { normalizeChartData } from '../../server/pipeline/chartNormalizer.js';
import { buildParameterizedSql } from '../../server/pipeline/sqlBuilder.js';
import { buildKpisAndSummary } from '../../server/pipeline/summaryGenerator.js';
import { validateQueryPlan } from '../../server/pipeline/validator.js';

describe('normalizeChartData', () => {
  it('pivots 2D groupBy rows into multi-series Recharts objects with zero fill', () => {
    const plan = validateQueryPlan({
      intent: 'monthly_onboarding_by_segment',
      table: 'onboarding_applications',
      metrics: [{ agg: 'COUNT', column: 'id', alias: 'application_count' }],
      groupBy: [
        { table: 'onboarding_applications', column: 'submitted_at', alias: 'month', bucket: 'month' },
        { table: 'onboarding_applications', column: 'segment', alias: 'segment' }
      ],
      pivot: true,
      visualizationType: 'line'
    });

    const { columns } = buildParameterizedSql(plan);
    const rows = [
      { month: '2026-08', segment: 'Retail', application_count: 40 },
      { month: '2026-07', segment: 'SME', application_count: 18 },
      { month: '2026-07', segment: 'Retail', application_count: 34 },
      { month: '2026-08', segment: 'Corporate', application_count: 12 }
    ];

    const normalized = normalizeChartData(plan, rows, columns);
    expect(normalized.chartConfig.pivoted).toBe(true);
    expect(normalized.chartConfig.xKey).toBe('month');
    expect(normalized.chartConfig.yKeys).toEqual(['Retail', 'SME', 'Corporate']);
    expect(normalized.chartData).toEqual([
      { month: '2026-07', Retail: 34, SME: 18, Corporate: 0 },
      { month: '2026-08', Retail: 40, SME: 0, Corporate: 12 }
    ]);

    const { kpis, summary } = buildKpisAndSummary(plan, rows, columns, normalized);
    expect(kpis[0].value).toBe(104);
    expect(summary).toContain('104');
  });

  it('normalizes 1D pie chart data with numeric values', () => {
    const plan = validateQueryPlan({
      intent: 'customer_share_by_segment',
      table: 'customers',
      metrics: [{ agg: 'COUNT', column: 'id', alias: 'customer_count' }],
      groupBy: [{ table: 'customers', column: 'segment', alias: 'segment' }],
      visualizationType: 'pie'
    });

    const { columns } = buildParameterizedSql(plan);
    const rows = [
      { segment: 'Retail', customer_count: 66 },
      { segment: 'SME', customer_count: 36 },
      { segment: 'Corporate', customer_count: 18 }
    ];

    const normalized = normalizeChartData(plan, rows, columns);
    expect(normalized.chartConfig.pivoted).toBe(false);
    expect(normalized.chartConfig.nameKey).toBe('segment');
    expect(normalized.chartConfig.valueKey).toBe('customer_count');
    expect(normalized.chartData).toHaveLength(3);
  });

  it('normalizes ungrouped KPI metrics into chartData items', () => {
    const plan = validateQueryPlan({
      intent: 'transaction_kpi_overview',
      table: 'transactions',
      metrics: [
        { agg: 'SUM', column: 'amount', alias: 'total_volume', label: 'Total Volume' },
        { agg: 'COUNT', column: 'id', alias: 'tx_count', label: 'Transactions' }
      ],
      visualizationType: 'kpi'
    });

    const { columns } = buildParameterizedSql(plan);
    const rows = [{ total_volume: 1250000, tx_count: 1608 }];

    const normalized = normalizeChartData(plan, rows, columns);
    expect(normalized.chartData).toEqual([
      { name: 'Total Volume', value: 1250000 },
      { name: 'Transactions', value: 1608 }
    ]);
  });

  it('never sums percent metrics into a total KPI regardless of intent name', () => {
    const plan = validateQueryPlan({
      intent: 'custom_branch_rates',
      table: 'onboarding_applications',
      joins: [{ table: 'branches', type: 'INNER' }],
      metrics: [
        { agg: 'REJECTION_RATE', table: 'onboarding_applications', column: 'status', alias: 'rejection_rate' }
      ],
      groupBy: [{ table: 'branches', column: 'name', alias: 'branch_name' }],
      visualizationType: 'bar'
    });

    const { columns } = buildParameterizedSql(plan);
    const rows = [
      { branch_name: 'Harbor District', rejection_rate: 35.2 },
      { branch_name: 'Downtown HQ', rejection_rate: 11.4 }
    ];

    const normalized = normalizeChartData(plan, rows, columns);
    const { kpis } = buildKpisAndSummary(plan, rows, columns, normalized);
    expect(kpis.some((k) => k.label.toLowerCase().includes('total'))).toBe(false);
    expect(kpis[0].formattedValue).toBe('35.2%');
    expect(kpis[1].formattedValue).toBe('11.4%');
    expect(kpis[2].formattedValue).toBe('23.3%');
  });
});
