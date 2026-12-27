export type ValueFormat = 'text' | 'integer' | 'decimal' | 'currency' | 'percent' | 'month' | 'date';
export type VisualizationType = 'kpi' | 'table' | 'bar' | 'line' | 'pie' | 'text';
export type SecondaryViewType = 'none' | 'table' | 'kpi';

export type DataRow = Record<string, string | number | null>;

export interface KpiCard {
  label: string;
  value: number;
  formattedValue: string;
  sublabel?: string;
}

export interface ColumnMeta {
  key: string;
  label: string;
  format: ValueFormat;
  isMetric: boolean;
}

export interface ChartConfig {
  xKey: string;
  yKeys: string[];
  nameKey: string;
  valueKey: string;
  xLabel: string;
  yLabel: string;
  valueFormat: ValueFormat;
  seriesLabels: Record<string, string>;
  pivoted: boolean;
}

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

export interface QueryResponse {
  status: 'ok' | 'rejected';
  summary: string;
  visualizationType: VisualizationType;
  kpis: KpiCard[];
  columns: ColumnMeta[];
  rows: DataRow[];
  chartData: DataRow[];
  chartConfig: ChartConfig | null;
  executedQueryMeta: QueryMeta;
  queryPlan?: Record<string, unknown>;
  suggestions?: string[];
  rejectionReason?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  response?: QueryResponse;
  error?: boolean;
}
