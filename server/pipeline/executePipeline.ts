import type Database from 'better-sqlite3';
import { performance } from 'node:perf_hooks';
import type { LLMProvider } from '../llm/types.js';
import { logger } from '../logger.js';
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
  toSerializableQueryPlan,
  validateQueryPlan,
  type ValidatedQueryPlan
} from './validator.js';

export type { QueryMeta, QueryPipelineResponse } from './responseBuilder.js';

export async function executeQueryPipeline(
  question: string,
  provider: LLMProvider,
  db: Database.Database,
  previousPlan?: ValidatedQueryPlan
): Promise<QueryPipelineResponse> {
  const startedAt = performance.now();
  const elapsedMs = () => Number((performance.now() - startedAt).toFixed(2));

  const unsafeCheck = detectUnsafePrompt(question);
  if (unsafeCheck.unsafe) {
    logger.warn('Unsafe prompt blocked', {
      provider: provider.name,
      executionMs: elapsedMs()
    });
    return buildRejectedResponse({
      summary: unsafeCheck.reason ?? 'Disallowed request detected.',
      reason: 'unsafe',
      intent: 'blocked_unsafe_prompt',
      title: 'Query Blocked for Safety',
      provider: provider.name,
      executionMs: elapsedMs()
    });
  }

  const planResult = await provider.generateQueryPlan(question, previousPlan);
  if (planResult.status === 'rejected') {
    logger.warn('LLM rejected query plan', {
      provider: planResult.provider,
      reason: planResult.reason,
      executionMs: elapsedMs()
    });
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
    if (error instanceof QueryValidationError) {
      logger.warn('Query plan validation failed', {
        provider: planResult.provider,
        code: error.code,
        detail: error.message
      });
    } else {
      logger.error('Unexpected query plan validation error', {
        provider: planResult.provider,
        error: error instanceof Error ? error.message : 'Unknown error'
      });
    }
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
  let rows: DataRow[];
  try {
    const statement = db.prepare(built.sql);
    rows = statement.all(...built.params) as DataRow[];
  } catch (error) {
    logger.error('SQLite query execution failed', {
      provider: planResult.provider,
      intent: validatedPlan.intent,
      table: validatedPlan.baseTable,
      error: error instanceof Error ? error.message : 'Unknown error'
    });
    return buildRejectedResponse({
      summary: 'Unable to execute the generated analytics query safely. Please try rephrasing your question.',
      reason: 'query_execution_failed',
      title: 'Query Execution Failed',
      provider: planResult.provider,
      executionMs: elapsedMs()
    });
  }

  const normalized = normalizeChartData(validatedPlan, rows, built.columns);
  const { kpis, summary } = buildKpisAndSummary(
    validatedPlan,
    rows,
    built.columns,
    normalized
  );

  const executionMs = elapsedMs();
  logger.info('Query executed', {
    provider: planResult.provider,
    intent: validatedPlan.intent,
    table: validatedPlan.baseTable,
    rowCount: rows.length,
    executionMs
  });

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
      executionMs,
      provider: planResult.provider,
      secondaryView: validatedPlan.secondaryView,
      title: validatedPlan.title,
      description: validatedPlan.description
    },
    queryPlan: toSerializableQueryPlan(validatedPlan)
  });
}
