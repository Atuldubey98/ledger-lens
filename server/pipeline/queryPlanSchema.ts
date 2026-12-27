import { z } from 'zod';
import {
  ALLOWED_AGGREGATIONS,
  ALLOWED_DATE_BUCKETS,
  ALLOWED_OPERATORS,
  ALLOWED_SECONDARY_VIEWS,
  ALLOWED_TABLES,
  ALLOWED_VISUALIZATIONS
} from './allowlist.js';

const aliasRegex = /^[a-z][a-z0-9_]{0,40}$/;
const columnRegex = /^(\*|[a-z][a-z0-9_]{0,40})$/;

const primitiveFilterValueSchema = z.union([z.string().max(100), z.number().finite()]);

function nullToUndefined<T>(value: T): T | undefined {
  return value === null ? undefined : value;
}

const selectColumnSchema = z.object({
  table: z.enum(ALLOWED_TABLES),
  column: z.string().regex(aliasRegex),
  alias: z.string().regex(aliasRegex),
  label: z.preprocess(nullToUndefined, z.string().trim().min(1).max(60).optional())
});

export const queryPlanSchema = z
  .object({
    intent: z.string().trim().min(1).max(80),
    table: z.enum(ALLOWED_TABLES),
    joins: z.preprocess(
      nullToUndefined,
      z
        .array(
          z.object({
            table: z.enum(ALLOWED_TABLES),
            type: z.preprocess(nullToUndefined, z.enum(['INNER', 'LEFT']).default('LEFT'))
          })
        )
        .max(3)
        .default([])
    ),
    columns: z.preprocess(nullToUndefined, z.array(selectColumnSchema).max(8).default([])),
    metrics: z.preprocess(
      nullToUndefined,
      z
        .array(
          z.object({
            agg: z.enum(ALLOWED_AGGREGATIONS),
            table: z.preprocess(nullToUndefined, z.enum(ALLOWED_TABLES).optional()),
            column: z.string().regex(columnRegex),
            alias: z.string().regex(aliasRegex),
            label: z.preprocess(nullToUndefined, z.string().trim().min(1).max(60).optional()),
            format: z.preprocess(
              nullToUndefined,
              z.enum(['text', 'integer', 'decimal', 'currency', 'percent', 'month', 'date']).optional()
            )
          })
        )
        .max(5)
        .default([])
    ),
    groupBy: z.preprocess(
      nullToUndefined,
      z
        .array(
          z.object({
            table: z.enum(ALLOWED_TABLES),
            column: z.string().regex(aliasRegex),
            alias: z.string().regex(aliasRegex),
            bucket: z.preprocess(nullToUndefined, z.enum(ALLOWED_DATE_BUCKETS).optional()),
            label: z.preprocess(nullToUndefined, z.string().trim().min(1).max(60).optional())
          })
        )
        .max(4)
        .default([])
    ),
    filters: z.preprocess(
      nullToUndefined,
      z
        .array(
          z.object({
            table: z.enum(ALLOWED_TABLES),
            column: z.string().regex(aliasRegex),
            operator: z.enum(ALLOWED_OPERATORS),
            value: z.union([
              primitiveFilterValueSchema,
              z.array(primitiveFilterValueSchema).min(1).max(20)
            ])
          })
        )
        .max(10)
        .default([])
    ),
    orderBy: z.preprocess(
      nullToUndefined,
      z
        .array(
          z.object({
            field: z.string().regex(aliasRegex),
            direction: z.preprocess(nullToUndefined, z.enum(['ASC', 'DESC']).default('DESC'))
          })
        )
        .max(3)
        .default([])
    ),
    limit: z.preprocess(nullToUndefined, z.number().int().min(1).max(100).default(50)),
    visualizationType: z.enum(ALLOWED_VISUALIZATIONS),
    secondaryView: z.preprocess(nullToUndefined, z.enum(ALLOWED_SECONDARY_VIEWS).default('none')),
    title: z.preprocess(nullToUndefined, z.string().trim().min(1).max(120).optional()),
    description: z.preprocess(nullToUndefined, z.string().trim().min(1).max(240).optional()),
    pivot: z.preprocess(nullToUndefined, z.boolean().default(false))
  })
  .refine(
    (plan) => plan.metrics.length > 0 || plan.columns.length > 0 || plan.groupBy.length > 0,
    {
      message: 'Query plan must specify at least one metric, column, or groupBy field.',
      path: ['metrics']
    }
  );

export type QueryPlan = z.infer<typeof queryPlanSchema>;
