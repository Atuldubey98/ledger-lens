export const ALLOWED_TABLES = [
  'branches',
  'customers',
  'onboarding_applications',
  'transactions'
] as const;

export type TableName = (typeof ALLOWED_TABLES)[number];

export type ColumnType = 'id' | 'string' | 'number' | 'date' | 'enum';
export type ValueFormat = 'text' | 'integer' | 'decimal' | 'currency' | 'percent' | 'month' | 'date';

export interface ColumnDef {
  name: string;
  type: ColumnType;
  label: string;
  format: ValueFormat;
  enumValues?: readonly string[];
}

export const TABLE_COLUMNS: Record<TableName, Record<string, ColumnDef>> = {
  branches: {
    id: { name: 'id', type: 'id', label: 'Branch ID', format: 'integer' },
    name: { name: 'name', type: 'string', label: 'Branch', format: 'text' },
    region: {
      name: 'region',
      type: 'enum',
      label: 'Region',
      format: 'text',
      enumValues: ['North', 'South', 'East', 'West']
    },
    city: { name: 'city', type: 'string', label: 'City', format: 'text' }
  },
  customers: {
    id: { name: 'id', type: 'id', label: 'Customer ID', format: 'integer' },
    name: { name: 'name', type: 'string', label: 'Customer', format: 'text' },
    segment: {
      name: 'segment',
      type: 'enum',
      label: 'Segment',
      format: 'text',
      enumValues: ['Retail', 'SME', 'Corporate']
    },
    branch_id: { name: 'branch_id', type: 'id', label: 'Branch ID', format: 'integer' },
    joined_at: { name: 'joined_at', type: 'date', label: 'Joined Date', format: 'date' }
  },
  onboarding_applications: {
    id: { name: 'id', type: 'id', label: 'Application ID', format: 'integer' },
    customer_id: { name: 'customer_id', type: 'id', label: 'Customer ID', format: 'integer' },
    branch_id: { name: 'branch_id', type: 'id', label: 'Branch ID', format: 'integer' },
    segment: {
      name: 'segment',
      type: 'enum',
      label: 'Segment',
      format: 'text',
      enumValues: ['Retail', 'SME', 'Corporate']
    },
    status: {
      name: 'status',
      type: 'enum',
      label: 'Status',
      format: 'text',
      enumValues: ['Approved', 'Rejected', 'Pending']
    },
    submitted_at: { name: 'submitted_at', type: 'date', label: 'Submitted Date', format: 'date' }
  },
  transactions: {
    id: { name: 'id', type: 'id', label: 'Transaction ID', format: 'integer' },
    customer_id: { name: 'customer_id', type: 'id', label: 'Customer ID', format: 'integer' },
    branch_id: { name: 'branch_id', type: 'id', label: 'Branch ID', format: 'integer' },
    amount: { name: 'amount', type: 'number', label: 'Amount', format: 'currency' },
    type: {
      name: 'type',
      type: 'enum',
      label: 'Type',
      format: 'text',
      enumValues: ['Credit', 'Debit']
    },
    category: { name: 'category', type: 'string', label: 'Category', format: 'text' },
    created_at: { name: 'created_at', type: 'date', label: 'Transaction Date', format: 'date' }
  }
};

export interface AllowedJoinEdge {
  fromTable: TableName;
  fromColumn: string;
  toTable: TableName;
  toColumn: string;
}

export const ALLOWED_JOINS: readonly AllowedJoinEdge[] = [
  { fromTable: 'customers', fromColumn: 'branch_id', toTable: 'branches', toColumn: 'id' },
  { fromTable: 'branches', fromColumn: 'id', toTable: 'customers', toColumn: 'branch_id' },
  { fromTable: 'onboarding_applications', fromColumn: 'branch_id', toTable: 'branches', toColumn: 'id' },
  { fromTable: 'branches', fromColumn: 'id', toTable: 'onboarding_applications', toColumn: 'branch_id' },
  { fromTable: 'onboarding_applications', fromColumn: 'customer_id', toTable: 'customers', toColumn: 'id' },
  { fromTable: 'customers', fromColumn: 'id', toTable: 'onboarding_applications', toColumn: 'customer_id' },
  { fromTable: 'transactions', fromColumn: 'customer_id', toTable: 'customers', toColumn: 'id' },
  { fromTable: 'customers', fromColumn: 'id', toTable: 'transactions', toColumn: 'customer_id' },
  { fromTable: 'transactions', fromColumn: 'branch_id', toTable: 'branches', toColumn: 'id' },
  { fromTable: 'branches', fromColumn: 'id', toTable: 'transactions', toColumn: 'branch_id' }
];

export const ALLOWED_AGGREGATIONS = [
  'COUNT',
  'SUM',
  'AVG',
  'MIN',
  'MAX',
  'REJECTION_RATE',
  'APPROVAL_RATE'
] as const;

export type AggregationType = (typeof ALLOWED_AGGREGATIONS)[number];

export const ALLOWED_OPERATORS = ['=', '!=', '>', '<', '>=', '<=', 'IN'] as const;
export type FilterOperator = (typeof ALLOWED_OPERATORS)[number];

export const ALLOWED_VISUALIZATIONS = ['kpi', 'table', 'bar', 'line', 'pie', 'text'] as const;
export type VisualizationType = (typeof ALLOWED_VISUALIZATIONS)[number];

export const ALLOWED_SECONDARY_VIEWS = ['none', 'table', 'kpi'] as const;
export type SecondaryViewType = (typeof ALLOWED_SECONDARY_VIEWS)[number];

export const ALLOWED_DATE_BUCKETS = ['month'] as const;
export type DateBucket = (typeof ALLOWED_DATE_BUCKETS)[number];

export const DISALLOWED_IDENTIFIERS = new Set<string>([
  'drop',
  'delete',
  'update',
  'insert',
  'alter',
  'truncate',
  'create',
  'attach',
  'detach',
  'pragma',
  'vacuum',
  'exec',
  'execute',
  'union',
  'replace',
  'grant',
  'revoke',
  'select',
  'from',
  'where',
  'join',
  'table',
  'database',
  'sqlite_master',
  'sqlite_schema',
  'sqlite_temp_master',
  'information_schema',
  'pg_catalog'
]);

export const SUGGESTED_QUESTIONS: readonly string[] = [
  'Show monthly onboarding by segment',
  'Which branches have the highest rejection rates?',
  'Top 5 customers by transaction value',
  'Share of customers by segment',
  'Show monthly transaction volume by type',
  'Total transactions by category'
];
