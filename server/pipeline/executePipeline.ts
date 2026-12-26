import type Database from 'better-sqlite3';
import { performance } from 'node:perf_hooks';
import type { LLMProvider } from '../llm/types.js';
import {
  SUGGESTED_QUESTIONS,
  type SecondaryViewType,
  type VisualizationType
} from './allowlist.js';
import {
  normalizeChartData,
  type ChartConfig,
  type DataRow
} from './chartNormalizer.js';
import { buildParameterizedSql, type ColumnMeta } from './sqlBuilder.js';
import { buildKpisAndSummary, type KpiCard } from './summaryGenerator.js';
import {
  QueryValidationError,
  detectUnsafePrompt,
  validateQueryPlan
} from './validator.js';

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
  suggestions?: readonly string[];
  rejectionReason?: string;
}

export class QueryRejectedError extends Error {
  public readonly statusCode: number;
  public readonly reason: string;

  constructor(message: string, reason: string, statusCode = 400) {
    super(message);
    this.name = 'QueryRejectedError';
    this.reason = reason;
    this.statusCode = statusCode;
  }
}

export async function executeQueryPipeline(
  question: string,
  provider: LLMProvider,
  db: Database.Database
): Promise<QueryPipelineResponse> {
  const startedAt = performance.now();

  const unsafeCheck = detectUnsafePrompt(question);
  if (unsafeCheck.unsafe) {
    return {
      status: 'rejected',
      summary: unsafeCheck.reason ?? 'Disallowed request detected.',
      visualizationType: 'text',
      kpis: [],
      columns: [],
      rows: [],
      chartData: [],
      chartConfig: null,
      suggestions: SUGGESTED_QUESTIONS,
      rejectionReason: 'unsafe',
      executedQueryMeta: {
        intent: 'blocked_unsafe_prompt',
        table: 'none',
        joins: [],
        rowCount: 0,
        executionMs: Number((performance.now() - startedAt).toFixed(2)),
        provider: provider.name,
        parameterizedSql: '',
        secondaryView: 'none',
        title: 'Query Blocked for Safety'
      }
    };
  }

  const planResult = await provider.generateQueryPlan(question);
  if (planResult.status === 'rejected') {
    return {
      status: 'rejected',
      summary: planResult.message,
      visualizationType: 'text',
      kpis: [],
      columns: [],
      rows: [],
      chartData: [],
      chartConfig: null,
      suggestions: SUGGESTED_QUESTIONS,
      rejectionReason: planResult.reason,
      executedQueryMeta: {
        intent: planResult.reason,
        table: 'none',
        joins: [],
        rowCount: 0,
        executionMs: Number((performance.now() - startedAt).toFixed(2)),
        provider: planResult.provider,
        parameterizedSql: '',
        secondaryView: 'none',
        title:
          planResult.reason === 'provider_error'
            ? 'Provider Unavailable'
            : 'Question Outside Banking Scope'
      }
    };
  }

  let validatedPlan;
  try {
    validatedPlan = validateQueryPlan(planResult.plan);
  } catch (error) {
    const message =
      error instanceof QueryValidationError
        ? `The generated query plan failed safety validation (${error.code}). Please try rephrasing your question.`
        : 'The generated query plan failed validation.';
    return {
      status: 'rejected',
      summary: message,
      visualizationType: 'text',
      kpis: [],
      columns: [],
      rows: [],
      chartData: [],
      chartConfig: null,
      suggestions: SUGGESTED_QUESTIONS,
      rejectionReason: 'validation_failed',
      executedQueryMeta: {
        intent: 'validation_failed',
        table: 'none',
        joins: [],
        rowCount: 0,
        executionMs: Number((performance.now() - startedAt).toFixed(2)),
        provider: planResult.provider,
        parameterizedSql: '',
        secondaryView: 'none',
        title: 'Plan Rejected by Guardrails'
      }
    };
  }

  const built = buildParameterizedSql(validatedPlan);
  const statement = db.prepare(built.sql);
  const rows = statement.all(...built.params) as DataRow[];

  const normalized = normalizeChartData(validatedPlan, rows, built.columns);
  const { kpis, summary } = buildKpisAndSummary(
    validatedPlan,
    rows,
    built.columns,
    normalized
  );

  const executionMs = Number((performance.now() - startedAt).toFixed(2));

  return {
    status: 'ok',
    summary,
    visualizationType: validatedPlan.visualizationType,
    kpis,
    columns: built.columns,
    rows,
    chartData: normalized.chartData,
    chartConfig: normalized.chartConfig,
    executedQueryMeta: {
      intent: validatedPlan.intent,
      table: validatedPlan.baseTable,
      joins: validatedPlan.joins.map((j) => j.edge.toTable),
      rowCount: rows.length,
      executionMs,
      provider: planResult.provider,
      parameterizedSql: built.sql,
      secondaryView: validatedPlan.secondaryView,
      title: validatedPlan.title,
      description: validatedPlan.description
    }
  };
}
