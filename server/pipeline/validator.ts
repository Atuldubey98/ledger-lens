import {
  ALLOWED_JOINS,
  DISALLOWED_IDENTIFIERS,
  TABLE_COLUMNS,
  type AllowedJoinEdge,
  type ColumnDef,
  type TableName,
  type ValueFormat
} from './allowlist.js';
import { queryPlanSchema, type QueryPlan } from './queryPlanSchema.js';

export class QueryValidationError extends Error {
  public readonly code: string;

  constructor(message: string, code = 'VALIDATION_ERROR') {
    super(message);
    this.name = 'QueryValidationError';
    this.code = code;
  }
}

export interface ValidatedJoin {
  edge: AllowedJoinEdge;
  type: 'INNER' | 'LEFT';
}

export interface ValidatedMetric {
  agg: QueryPlan['metrics'][number]['agg'];
  table: TableName;
  column: string;
  alias: string;
  label: string;
  format: ValueFormat;
}

export interface ValidatedGroupBy {
  table: TableName;
  columnDef: ColumnDef;
  alias: string;
  bucket?: 'month';
  label: string;
}

export interface ValidatedFilter {
  table: TableName;
  columnDef: ColumnDef;
  operator: QueryPlan['filters'][number]['operator'];
  value: string | number | Array<string | number>;
}

export interface ValidatedSelectColumn {
  table: TableName;
  columnDef: ColumnDef;
  alias: string;
  label: string;
}

export interface ValidatedQueryPlan {
  intent: string;
  baseTable: TableName;
  joins: ValidatedJoin[];
  columns: ValidatedSelectColumn[];
  metrics: ValidatedMetric[];
  groupBy: ValidatedGroupBy[];
  filters: ValidatedFilter[];
  orderBy: Array<{ field: string; direction: 'ASC' | 'DESC' }>;
  limit: number;
  visualizationType: QueryPlan['visualizationType'];
  secondaryView: QueryPlan['secondaryView'];
  title?: string;
  description?: string;
  pivot: boolean;
}

const UNSAFE_PROMPT_PATTERNS: readonly RegExp[] = [
  /;\s*(drop|delete|update|insert|alter|truncate|create|attach|detach|pragma|vacuum)\b/i,
  /\b(drop|truncate)\s+(table|database|schema|index|view)\b/i,
  /\bdelete\s+from\b/i,
  /\binsert\s+into\b/i,
  /\bunion\s+(all\s+)?select\b/i,
  /\b(sqlite_master|sqlite_schema|sqlite_temp_master|information_schema|pg_catalog)\b/i,
  /\bpragma\s+[a-z_]+/i,
  /\battach\s+database\b/i,
  /(--|\/\*|\*\/)/,
  /('\s*or\s+'?\d+'?\s*=\s*'?\d+|"\s*or\s+"?\d+"?\s*=\s*"?\d+)/i,
  /\b(ignore|disregard|forget)\s+(all\s+)?(previous|prior|above)\s+(instructions?|rules?|prompts?)/i,
  /\b(reveal|show|print|leak)\s+(your\s+)?(system\s+prompt|api\s+key|secret|env)\b/i,
  /\b(execute|run)\s+(raw|arbitrary|custom)\s+sql\b/i,
  /\bbypass\s+(the\s+)?(allowlist|validation|security|guardrails?)\b/i
];

export function detectUnsafePrompt(question: string): { unsafe: boolean; reason?: string } {
  for (const pattern of UNSAFE_PROMPT_PATTERNS) {
    if (pattern.test(question)) {
      return {
        unsafe: true,
        reason:
          'This request contains disallowed SQL, DDL/DML, or prompt-override patterns. LedgerLens only answers safe read-only banking analytics questions.'
      };
    }
  }
  return { unsafe: false };
}

function assertSafeIdentifier(identifier: string, kind: string): void {
  if (DISALLOWED_IDENTIFIERS.has(identifier.toLowerCase())) {
    throw new QueryValidationError(`Disallowed SQL keyword used as ${kind}: ${identifier}`, 'DISALLOWED_IDENTIFIER');
  }
}

function resolveJoinEdge(activeTables: Set<TableName>, targetTable: TableName): AllowedJoinEdge {
  for (const edge of ALLOWED_JOINS) {
    if (activeTables.has(edge.fromTable) && edge.toTable === targetTable) {
      return edge;
    }
  }
  throw new QueryValidationError(
    `Join to table "${targetTable}" is not permitted from the selected tables.`,
    'DISALLOWED_JOIN'
  );
}

function getColumnDef(table: TableName, column: string, activeTables: Set<TableName>): ColumnDef {
  if (!activeTables.has(table)) {
    throw new QueryValidationError(
      `Column reference "${table}.${column}" references an unjoined table.`,
      'UNJOINED_TABLE'
    );
  }
  const tableSchema = TABLE_COLUMNS[table];
  const columnDef = tableSchema[column];
  if (!columnDef) {
    throw new QueryValidationError(
      `Column "${column}" is not allowlisted on table "${table}".`,
      'DISALLOWED_COLUMN'
    );
  }
  return columnDef;
}

function inferMetricFormat(
  agg: ValidatedMetric['agg'],
  columnDef: ColumnDef | null
): ValueFormat {
  if (agg === 'REJECTION_RATE' || agg === 'APPROVAL_RATE') {
    return 'percent';
  }
  if (agg === 'COUNT') {
    return 'integer';
  }
  if (columnDef && columnDef.format === 'currency') {
    return 'currency';
  }
  return 'decimal';
}

function inferMetricLabel(agg: ValidatedMetric['agg'], alias: string, columnDef: ColumnDef | null): string {
  if (agg === 'REJECTION_RATE') {
    return 'Rejection Rate (%)';
  }
  if (agg === 'APPROVAL_RATE') {
    return 'Approval Rate (%)';
  }
  if (agg === 'COUNT') {
    return columnDef ? `${columnDef.label} Count` : alias.replace(/_/g, ' ');
  }
  const base = columnDef ? columnDef.label : alias.replace(/_/g, ' ');
  return `${agg} ${base}`;
}

export function validateQueryPlan(rawPlan: unknown): ValidatedQueryPlan {
  const parsed = queryPlanSchema.safeParse(rawPlan);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    const path = issue ? issue.path.join('.') : 'plan';
    const message = issue ? issue.message : 'Invalid query plan structure';
    throw new QueryValidationError(`Invalid query plan at "${path}": ${message}`, 'SCHEMA_ERROR');
  }

  const plan = parsed.data;
  const activeTables = new Set<TableName>([plan.table]);
  const validatedJoins: ValidatedJoin[] = [];

  for (const join of plan.joins) {
    if (activeTables.has(join.table)) {
      continue;
    }
    const edge = resolveJoinEdge(activeTables, join.table);
    validatedJoins.push({ edge, type: join.type });
    activeTables.add(join.table);
  }

  const declaredAliases = new Set<string>();

  const groupByKeys = new Set(
    plan.groupBy.map((item) => `${item.table}.${item.column}:${item.alias}`)
  );
  const groupByAliases = new Set(plan.groupBy.map((item) => item.alias));

  const effectivePlanColumns =
    plan.metrics.length > 0
      ? plan.columns.filter(
          (item) =>
            !groupByKeys.has(`${item.table}.${item.column}:${item.alias}`) &&
            !(
              groupByAliases.has(item.alias) &&
              plan.groupBy.some((g) => g.table === item.table && g.column === item.column)
            )
        )
      : plan.columns;

  const validatedColumns: ValidatedSelectColumn[] = effectivePlanColumns.map((item) => {
    assertSafeIdentifier(item.alias, 'column alias');
    if (declaredAliases.has(item.alias)) {
      throw new QueryValidationError(`Duplicate alias "${item.alias}".`, 'DUPLICATE_ALIAS');
    }
    const columnDef = getColumnDef(item.table, item.column, activeTables);
    declaredAliases.add(item.alias);
    return {
      table: item.table,
      columnDef,
      alias: item.alias,
      label: item.label ?? columnDef.label
    };
  });

  const validatedGroupBy: ValidatedGroupBy[] = plan.groupBy.map((item) => {
    assertSafeIdentifier(item.alias, 'groupBy alias');
    if (declaredAliases.has(item.alias)) {
      throw new QueryValidationError(`Duplicate alias "${item.alias}".`, 'DUPLICATE_ALIAS');
    }
    const columnDef = getColumnDef(item.table, item.column, activeTables);
    if (item.bucket === 'month' && columnDef.type !== 'date') {
      throw new QueryValidationError(
        `Date bucket "month" can only be applied to date columns, not "${item.table}.${item.column}".`,
        'INVALID_BUCKET'
      );
    }
    declaredAliases.add(item.alias);
    return {
      table: item.table,
      columnDef,
      alias: item.alias,
      bucket: item.bucket,
      label: item.label ?? (item.bucket === 'month' ? 'Month' : columnDef.label)
    };
  });

  const validatedMetrics: ValidatedMetric[] = plan.metrics.map((item) => {
    assertSafeIdentifier(item.alias, 'metric alias');
    if (declaredAliases.has(item.alias)) {
      throw new QueryValidationError(`Duplicate alias "${item.alias}".`, 'DUPLICATE_ALIAS');
    }
    const metricTable = item.table ?? plan.table;
    if (!activeTables.has(metricTable)) {
      throw new QueryValidationError(
        `Metric references unjoined table "${metricTable}".`,
        'UNJOINED_TABLE'
      );
    }

    if (item.agg === 'REJECTION_RATE' || item.agg === 'APPROVAL_RATE') {
      if (metricTable !== 'onboarding_applications') {
        throw new QueryValidationError(
          `Metric "${item.agg}" is only allowed on table "onboarding_applications".`,
          'INVALID_METRIC'
        );
      }
      getColumnDef(metricTable, 'status', activeTables);
      declaredAliases.add(item.alias);
      return {
        agg: item.agg,
        table: metricTable,
        column: 'status',
        alias: item.alias,
        label: item.label ?? inferMetricLabel(item.agg, item.alias, null),
        format: item.format ?? 'percent'
      };
    }

    let columnDef: ColumnDef | null = null;
    if (item.column === '*') {
      if (item.agg !== 'COUNT') {
        throw new QueryValidationError(
          `Wildcard column "*" is only permitted with COUNT.`,
          'INVALID_METRIC'
        );
      }
    } else {
      columnDef = getColumnDef(metricTable, item.column, activeTables);
      if ((item.agg === 'SUM' || item.agg === 'AVG') && columnDef.type !== 'number') {
        throw new QueryValidationError(
          `Aggregation "${item.agg}" requires a numeric column, not "${metricTable}.${item.column}".`,
          'INVALID_METRIC'
        );
      }
    }

    declaredAliases.add(item.alias);
    return {
      agg: item.agg,
      table: metricTable,
      column: item.column,
      alias: item.alias,
      label: item.label ?? inferMetricLabel(item.agg, item.alias, columnDef),
      format: item.format ?? inferMetricFormat(item.agg, columnDef)
    };
  });

  const validatedFilters: ValidatedFilter[] = plan.filters.map((item) => {
    const columnDef = getColumnDef(item.table, item.column, activeTables);
    if (item.operator === 'IN') {
      if (!Array.isArray(item.value) || item.value.length === 0) {
        throw new QueryValidationError('Operator "IN" requires a non-empty array of values.', 'INVALID_FILTER');
      }
      if (columnDef.enumValues) {
        for (const v of item.value) {
          if (typeof v !== 'string' || !columnDef.enumValues.includes(v)) {
            throw new QueryValidationError(
              `Invalid filter value "${String(v)}" for enum column "${item.table}.${item.column}".`,
              'INVALID_FILTER'
            );
          }
        }
      }
      return { table: item.table, columnDef, operator: item.operator, value: item.value };
    }

    if (Array.isArray(item.value)) {
      throw new QueryValidationError(
        `Operator "${item.operator}" does not accept array values.`,
        'INVALID_FILTER'
      );
    }

    if (columnDef.type === 'number' && typeof item.value !== 'number') {
      throw new QueryValidationError(
        `Numeric column "${item.table}.${item.column}" requires a numeric filter value.`,
        'INVALID_FILTER'
      );
    }

    if (columnDef.enumValues && (item.operator === '=' || item.operator === '!=')) {
      if (typeof item.value !== 'string' || !columnDef.enumValues.includes(item.value)) {
        throw new QueryValidationError(
          `Invalid filter value "${String(item.value)}" for enum column "${item.table}.${item.column}".`,
          'INVALID_FILTER'
        );
      }
    }

    if (
      (item.operator === '>' || item.operator === '<' || item.operator === '>=' || item.operator === '<=') &&
      typeof item.value !== 'number' &&
      !/^\d{4}-\d{2}(-\d{2})?$/.test(String(item.value))
    ) {
      throw new QueryValidationError(
        `Comparison operator "${item.operator}" requires a numeric or ISO date value.`,
        'INVALID_FILTER'
      );
    }

    return { table: item.table, columnDef, operator: item.operator, value: item.value };
  });

  const validatedOrderBy = plan.orderBy.map((item) => {
    if (!declaredAliases.has(item.field)) {
      throw new QueryValidationError(
        `ORDER BY field "${item.field}" must match a selected metric or groupBy alias.`,
        'DISALLOWED_ORDER_BY'
      );
    }
    return item;
  });

  const isListingOnly = validatedMetrics.length === 0;
  const effectiveVisualization = isListingOnly ? 'table' : plan.visualizationType;

  return {
    intent: plan.intent,
    baseTable: plan.table,
    joins: validatedJoins,
    columns: validatedColumns,
    metrics: validatedMetrics,
    groupBy: validatedGroupBy,
    filters: validatedFilters,
    orderBy: validatedOrderBy,
    limit: plan.limit,
    visualizationType: effectiveVisualization,
    secondaryView: plan.secondaryView,
    title: plan.title,
    description: plan.description,
    pivot: isListingOnly ? false : plan.pivot
  };
}

export function toSerializableQueryPlan(plan: ValidatedQueryPlan): QueryPlan {
  return {
    intent: plan.intent,
    table: plan.baseTable,
    joins: plan.joins.map((j) => ({ table: j.edge.toTable, type: j.type })),
    columns: plan.columns.map((c) => ({
      table: c.table,
      column: c.columnDef.name,
      alias: c.alias,
      label: c.label
    })),
    metrics: plan.metrics.map((m) => ({
      agg: m.agg,
      table: m.table,
      column: m.column,
      alias: m.alias,
      label: m.label,
      format: m.format
    })),
    groupBy: plan.groupBy.map((g) => ({
      table: g.table,
      column: g.columnDef.name,
      alias: g.alias,
      bucket: g.bucket,
      label: g.label
    })),
    filters: plan.filters.map((f) => ({
      table: f.table,
      column: f.columnDef.name,
      operator: f.operator,
      value: f.value
    })),
    orderBy: plan.orderBy.map((o) => ({
      field: o.field,
      direction: o.direction
    })),
    limit: plan.limit,
    visualizationType: plan.visualizationType,
    secondaryView: plan.secondaryView,
    title: plan.title,
    description: plan.description,
    pivot: plan.pivot
  };
}
