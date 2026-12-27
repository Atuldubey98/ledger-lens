import type Database from 'better-sqlite3';
import { performance } from 'node:perf_hooks';
import type { LLMProvider } from '../llm/types.js';
import { normalizeChartData, type DataRow } from './chartNormalizer.js';
import {
  buildRejectedResponse,
  buildSuccessResponse,
  type QueryPipelineResponse
} from './responseBuilder.js';
import { buildParameterizedSql } from './sqlBuilder.js';
import { buildKpisAndSummary } from './summaryGenerator.js';
import {
  QueryValidationError,
  detectUnsafePrompt,
  validateQueryPlan
} from './validator.js';

export type { QueryMeta, QueryPipelineResponse } from './responseBuilder.js';

export async function executeQueryPipeline(
  question: string,
  provider: LLMProvider,
  db: Database.Database
): Promise<QueryPipelineResponse> {
  const startedAt = performance.now();
  const elapsedMs = () => Number((performance.now() - startedAt).toFixed(2));

  const unsafeCheck = detectUnsafePrompt(question);
  if (unsafeCheck.unsafe) {
    return buildRejectedResponse({
      summary: unsafeCheck.reason ?? 'Disallowed request detected.',
      reason: 'unsafe',
      intent: 'blocked_unsafe_prompt',
      title: 'Query Blocked for Safety',
      provider: provider.name,
      executionMs: elapsedMs()
    });
  }

  const planResult = await provider.generateQueryPlan(question);
  if (planResult.status === 'rejected') {
    return buildRejectedResponse({
      summary: planResult.message,
      reason: planResult.reason,
      title:
        planResult.reason === 'provider_error'
          ? 'Provider Unavailable'
          : 'Question Outside Banking Scope',
      provider: planResult.provider,
      executionMs: elapsedMs()
    });
  }

  let validatedPlan;
  try {
    validatedPlan = validateQueryPlan(planResult.plan);
  } catch (error) {
    const summary =
      error instanceof QueryValidationError
        ? `The generated query plan failed safety validation (${error.code}). Please try rephrasing your question.`
        : 'The generated query plan failed validation.';
    return buildRejectedResponse({
      summary,
      reason: 'validation_failed',
      title: 'Plan Rejected by Guardrails',
      provider: planResult.provider,
      executionMs: elapsedMs()
    });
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

  return buildSuccessResponse({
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
      executionMs: elapsedMs(),
      provider: planResult.provider,
      parameterizedSql: built.sql,
      secondaryView: validatedPlan.secondaryView,
      title: validatedPlan.title,
      description: validatedPlan.description
    }
  });
}
