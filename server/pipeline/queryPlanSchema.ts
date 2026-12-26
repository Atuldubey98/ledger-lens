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

export const queryPlanSchema = z.object({
  intent: z.string().trim().min(1).max(80),
  table: z.enum(ALLOWED_TABLES),
  joins: z
    .array(
      z.object({
        table: z.enum(ALLOWED_TABLES),
        type: z.enum(['INNER', 'LEFT']).default('LEFT')
      })
    )
    .max(3)
    .default([]),
  metrics: z
    .array(
      z.object({
        agg: z.enum(ALLOWED_AGGREGATIONS),
        table: z.enum(ALLOWED_TABLES).optional(),
        column: z.string().regex(columnRegex),
        alias: z.string().regex(aliasRegex),
        label: z.string().trim().min(1).max(60).optional(),
        format: z.enum(['text', 'integer', 'decimal', 'currency', 'percent', 'month', 'date']).optional()
      })
    )
    .min(1)
    .max(5),
  groupBy: z
    .array(
      z.object({
        table: z.enum(ALLOWED_TABLES),
        column: z.string().regex(aliasRegex),
        alias: z.string().regex(aliasRegex),
        bucket: z.enum(ALLOWED_DATE_BUCKETS).optional(),
        label: z.string().trim().min(1).max(60).optional()
      })
    )
    .max(2)
    .default([]),
  filters: z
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
    .default([]),
  orderBy: z
    .array(
      z.object({
        field: z.string().regex(aliasRegex),
        direction: z.enum(['ASC', 'DESC']).default('DESC')
      })
    )
    .max(3)
    .default([]),
  limit: z.number().int().min(1).max(100).default(50),
  visualizationType: z.enum(ALLOWED_VISUALIZATIONS),
  secondaryView: z.enum(ALLOWED_SECONDARY_VIEWS).default('none'),
  title: z.string().trim().min(1).max(120).optional(),
  description: z.string().trim().min(1).max(240).optional(),
  pivot: z.boolean().default(false)
});

export type QueryPlan = z.infer<typeof queryPlanSchema>;
