import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { closeAllDbs, getReadOnlyDb } from '../../server/db/connection.js';
import { seedDatabase } from '../../server/db/seed.js';
import { buildParameterizedSql } from '../../server/pipeline/sqlBuilder.js';
import { validateQueryPlan } from '../../server/pipeline/validator.js';

describe('buildParameterizedSql', () => {
  let tempDir = '';
  let dbPath = '';

  beforeAll(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ledgerlens-sql-'));
    dbPath = path.join(tempDir, 'test.db');
    seedDatabase(dbPath);
  });

  afterAll(() => {
    closeAllDbs();
    fs.rmSync(tempDir, { recursive: true, force: true });
  });

  it('parameterizes filter values and limit instead of interpolating them', () => {
    const plan = validateQueryPlan({
      intent: 'filtered_transactions',
      table: 'transactions',
      joins: [{ table: 'branches', type: 'INNER' }],
      metrics: [{ agg: 'SUM', column: 'amount', alias: 'total_amount' }],
      groupBy: [{ table: 'branches', column: 'name', alias: 'branch_name' }],
      filters: [
        { table: 'transactions', column: 'type', operator: '=', value: 'Credit' },
        { table: 'branches', column: 'region', operator: 'IN', value: ['North', 'West'] },
        { table: 'transactions', column: 'amount', operator: '>=', value: 1000 }
      ],
      orderBy: [{ field: 'total_amount', direction: 'DESC' }],
      limit: 10,
      visualizationType: 'bar'
    });

    const built = buildParameterizedSql(plan);
    expect(built.sql).toContain('INNER JOIN branches ON transactions.branch_id = branches.id');
    expect(built.sql).toContain('transactions.type = ?');
    expect(built.sql).toContain('branches.region IN (?, ?)');
    expect(built.sql).toContain('transactions.amount >= ?');
    expect(built.sql).toContain('LIMIT ?');
    expect(built.sql).not.toContain('Credit');
    expect(built.sql).not.toContain('North');
    expect(built.params).toEqual(['Credit', 'North', 'West', 1000, 10]);
  });

  it('never interpolates malicious filter text into SQL', () => {
    const payload = "POS'; DROP TABLE transactions; --";
    const plan = validateQueryPlan({
      intent: 'category_filter',
      table: 'transactions',
      metrics: [{ agg: 'COUNT', column: 'id', alias: 'tx_count' }],
      filters: [{ table: 'transactions', column: 'category', operator: '=', value: payload }],
      limit: 5,
      visualizationType: 'kpi'
    });

    const built = buildParameterizedSql(plan);
    expect(built.sql).not.toContain('DROP TABLE');
    expect(built.params).toEqual([payload, 5]);
  });

  it('builds month bucket and REJECTION_RATE expressions safely', () => {
    const plan = validateQueryPlan({
      intent: 'monthly_rejection_rate',
      table: 'onboarding_applications',
      metrics: [
        { agg: 'REJECTION_RATE', column: 'status', alias: 'rejection_rate' }
      ],
      groupBy: [
        {
          table: 'onboarding_applications',
          column: 'submitted_at',
          alias: 'month',
          bucket: 'month'
        }
      ],
      orderBy: [{ field: 'month', direction: 'ASC' }],
      limit: 12,
      visualizationType: 'line'
    });

    const built = buildParameterizedSql(plan);
    expect(built.sql).toContain("strftime('%Y-%m', onboarding_applications.submitted_at) AS month");
    expect(built.sql).toContain("CASE WHEN onboarding_applications.status = 'Rejected' THEN 1 ELSE 0 END");
    expect(built.params).toEqual([12]);
  });

  it('builds row-level SELECT without GROUP BY when metrics are empty', () => {
    const plan = validateQueryPlan({
      intent: 'list_customers',
      table: 'customers',
      columns: [
        { table: 'customers', column: 'name', alias: 'customer_name' },
        { table: 'customers', column: 'segment', alias: 'segment' }
      ],
      metrics: [],
      limit: 5,
      visualizationType: 'table'
    });

    const built = buildParameterizedSql(plan);
    expect(built.sql).toBe(
      'SELECT customers.name AS customer_name, customers.segment AS segment FROM customers LIMIT ?'
    );
    expect(built.params).toEqual([5]);
  });

  it('enforces a read-only SQLite connection', () => {
    const db = getReadOnlyDb(dbPath);
    expect(() => db.exec('DELETE FROM branches')).toThrow();
    expect(() => db.exec('DROP TABLE transactions')).toThrow();
  });

  it('qualifies GROUP BY and ORDER BY expressions to prevent ambiguous column errors on joins', () => {
    const plan = validateQueryPlan({
      intent: 'onboarding_by_segment_joined_customers',
      table: 'onboarding_applications',
      joins: [{ table: 'customers', type: 'LEFT' }],
      metrics: [{ agg: 'COUNT', table: 'onboarding_applications', column: 'id', alias: 'application_count' }],
      groupBy: [{ table: 'onboarding_applications', column: 'segment', alias: 'segment' }],
      orderBy: [{ field: 'segment', direction: 'ASC' }],
      limit: 10,
      visualizationType: 'bar'
    });

    const built = buildParameterizedSql(plan);
    expect(built.sql).toContain('GROUP BY onboarding_applications.segment');
    expect(built.sql).toContain('ORDER BY onboarding_applications.segment ASC');

    const db = getReadOnlyDb(dbPath);
    const rows = db.prepare(built.sql).all(...built.params);
    expect(rows.length).toBe(3);
  });
});
