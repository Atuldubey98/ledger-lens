import type { ValueFormat } from './allowlist.js';
import type { ValidatedMetric, ValidatedQueryPlan } from './validator.js';

export type SqlParam = string | number;

export interface ColumnMeta {
  key: string;
  label: string;
  format: ValueFormat;
  isMetric: boolean;
}

export interface BuiltQuery {
  sql: string;
  params: SqlParam[];
  columns: ColumnMeta[];
}

function buildMetricExpression(metric: ValidatedMetric): string {
  const target = metric.column === '*' ? '*' : `${metric.table}.${metric.column}`;
  switch (metric.agg) {
    case 'COUNT':
      return `COUNT(${target})`;
    case 'SUM':
      return `ROUND(COALESCE(SUM(${target}), 0), 2)`;
    case 'AVG':
      return `ROUND(COALESCE(AVG(${target}), 0), 2)`;
    case 'MIN':
      return `MIN(${target})`;
    case 'MAX':
      return `MAX(${target})`;
    case 'REJECTION_RATE':
      return `ROUND(100.0 * SUM(CASE WHEN ${metric.table}.status = 'Rejected' THEN 1 ELSE 0 END) / NULLIF(COUNT(${metric.table}.id), 0), 2)`;
    case 'APPROVAL_RATE':
      return `ROUND(100.0 * SUM(CASE WHEN ${metric.table}.status = 'Approved' THEN 1 ELSE 0 END) / NULLIF(COUNT(${metric.table}.id), 0), 2)`;
  }
}

export function buildParameterizedSql(plan: ValidatedQueryPlan): BuiltQuery {
  const params: SqlParam[] = [];
  const selectParts: string[] = [];
  const groupByParts: string[] = [];
  const orderExprByAlias = new Map<string, string>();
  const columns: ColumnMeta[] = [];

  for (const col of plan.columns) {
    const colExpr = `${col.table}.${col.columnDef.name}`;
    selectParts.push(`${colExpr} AS ${col.alias}`);
    orderExprByAlias.set(col.alias, colExpr);
    columns.push({
      key: col.alias,
      label: col.label,
      format: col.columnDef.format,
      isMetric: false
    });
  }

  for (const group of plan.groupBy) {
    const colExpr =
      group.bucket === 'month'
        ? `strftime('%Y-%m', ${group.table}.${group.columnDef.name})`
        : `${group.table}.${group.columnDef.name}`;
    selectParts.push(`${colExpr} AS ${group.alias}`);
    orderExprByAlias.set(group.alias, colExpr);
    if (plan.metrics.length > 0) {
      groupByParts.push(colExpr);
    }
    columns.push({
      key: group.alias,
      label: group.label,
      format: group.bucket === 'month' ? 'month' : group.columnDef.format,
      isMetric: false
    });
  }

  for (const metric of plan.metrics) {
    const expr = buildMetricExpression(metric);
    selectParts.push(`${expr} AS ${metric.alias}`);
    orderExprByAlias.set(metric.alias, expr);
    columns.push({
      key: metric.alias,
      label: metric.label,
      format: metric.format,
      isMetric: true
    });
  }

  const joinParts = plan.joins.map(
    (join) =>
      `${join.type} JOIN ${join.edge.toTable} ON ${join.edge.fromTable}.${join.edge.fromColumn} = ${join.edge.toTable}.${join.edge.toColumn}`
  );

  const whereParts: string[] = [];
  for (const filter of plan.filters) {
    const columnRef = `${filter.table}.${filter.columnDef.name}`;
    if (filter.operator === 'IN' && Array.isArray(filter.value)) {
      const placeholders = filter.value.map(() => '?').join(', ');
      whereParts.push(`${columnRef} IN (${placeholders})`);
      params.push(...filter.value);
    } else if (!Array.isArray(filter.value)) {
      whereParts.push(`${columnRef} ${filter.operator} ?`);
      params.push(filter.value);
    }
  }

  const sqlLines: string[] = [
    `SELECT ${selectParts.join(', ')}`,
    `FROM ${plan.baseTable}`
  ];

  if (joinParts.length > 0) {
    sqlLines.push(...joinParts);
  }

  if (whereParts.length > 0) {
    sqlLines.push(`WHERE ${whereParts.join(' AND ')}`);
  }

  if (groupByParts.length > 0) {
    sqlLines.push(`GROUP BY ${groupByParts.join(', ')}`);
  }

  if (plan.orderBy.length > 0) {
    const orderParts = plan.orderBy.map((item) => {
      const expr = orderExprByAlias.get(item.field) ?? item.field;
      return `${expr} ${item.direction}`;
    });
    sqlLines.push(`ORDER BY ${orderParts.join(', ')}`);
  }

  sqlLines.push('LIMIT ?');
  params.push(plan.limit);

  return {
    sql: sqlLines.join(' '),
    params,
    columns
  };
}
