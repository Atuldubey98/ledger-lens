import {
  SUGGESTED_QUESTIONS,
  type SecondaryViewType,
  type VisualizationType
} from './allowlist.js';
import type { ChartConfig, DataRow } from './chartNormalizer.js';
import type { QueryPlan } from './queryPlanSchema.js';
import type { ColumnMeta } from './sqlBuilder.js';
import type { KpiCard } from './summaryGenerator.js';

export interface QueryMeta {
  intent: string;
  table: string;
  joins: string[];
  rowCount: number;
  executionMs: number;
  provider: string;
  parameterizedSql: string;
  secondaryView: SecondaryViewType;
  title?: string;
  description?: string;
}

export interface QueryPipelineResponse {
  status: 'ok' | 'rejected';
  summary: string;
  visualizationType: VisualizationType;
  kpis: KpiCard[];
  columns: ColumnMeta[];
  rows: DataRow[];
  chartData: DataRow[];
  chartConfig: ChartConfig | null;
  executedQueryMeta: QueryMeta;
  queryPlan?: QueryPlan;
  suggestions?: readonly string[];
  rejectionReason?: string;
}

export interface RejectedResponseInput {
  summary: string;
  reason: string;
  intent?: string;
  title: string;
  provider: string;
  executionMs?: number;
  suggestions?: readonly string[];
}

export function buildRejectedResponse(input: RejectedResponseInput): QueryPipelineResponse {
  return {
    status: 'rejected',
    summary: input.summary,
    visualizationType: 'text',
    kpis: [],
    columns: [],
    rows: [],
    chartData: [],
    chartConfig: null,
    suggestions: input.suggestions ?? SUGGESTED_QUESTIONS,
    rejectionReason: input.reason,
    executedQueryMeta: {
      intent: input.intent ?? input.reason,
      table: 'none',
      joins: [],
      rowCount: 0,
      executionMs: input.executionMs ?? 0,
      provider: input.provider,
      parameterizedSql: '',
      secondaryView: 'none',
      title: input.title
    }
  };
}

export interface SuccessResponseInput {
  summary: string;
  visualizationType: VisualizationType;
  kpis: KpiCard[];
  columns: ColumnMeta[];
  rows: DataRow[];
  chartData: DataRow[];
  chartConfig: ChartConfig;
  executedQueryMeta: QueryMeta;
  queryPlan?: QueryPlan;
}

export function buildSuccessResponse(input: SuccessResponseInput): QueryPipelineResponse {
  return {
    status: 'ok',
    summary: input.summary,
    visualizationType: input.visualizationType,
    kpis: input.kpis,
    columns: input.columns,
    rows: input.rows,
    chartData: input.chartData,
    chartConfig: input.chartConfig,
    executedQueryMeta: input.executedQueryMeta,
    queryPlan: input.queryPlan
  };
}
