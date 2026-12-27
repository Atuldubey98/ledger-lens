import dotenv from 'dotenv';

dotenv.config();

export type LLMProviderName = 'groq' | 'gemini' | 'openrouter' | 'openai' | 'mock';

const VALID_PROVIDERS = new Set<LLMProviderName>([
  'groq',
  'gemini',
  'openrouter',
  'openai',
  'mock'
]);

function parseProvider(raw: string | undefined): LLMProviderName {
  const normalized = (raw ?? 'mock').trim().toLowerCase() as LLMProviderName;
  return VALID_PROVIDERS.has(normalized) ? normalized : 'mock';
}

function parsePositiveInt(raw: string | undefined, fallback: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseOrigins(raw: string | undefined): string[] {
  const defaults = ['http://localhost:5173', 'http://127.0.0.1:5173'];
  if (!raw || !raw.trim()) {
    return defaults;
  }
  const origins = raw
    .split(',')
    .map((item) => item.trim())
    .filter((item) => item.length > 0 && item !== '*');
  return origins.length > 0 ? origins : defaults;
}

export interface AppConfig {
  llmProvider: LLMProviderName;
  llmApiKey: string;
  llmModel: string;
  port: number;
  host: string;
  corsOrigins: string[];
  dbPath: string;
  rateLimitWindowMs: number;
  rateLimitMax: number;
  logLevel: 'debug' | 'info' | 'warn' | 'error';
  isProduction: boolean;
}

const VALID_LOG_LEVELS = new Set(['debug', 'info', 'warn', 'error']);

function parseLogLevel(raw: string | undefined): 'debug' | 'info' | 'warn' | 'error' {
  const normalized = (raw ?? 'info').trim().toLowerCase();
  return VALID_LOG_LEVELS.has(normalized)
    ? (normalized as 'debug' | 'info' | 'warn' | 'error')
    : 'info';
}

export function loadConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  const configuredProvider = parseProvider(process.env.LLM_PROVIDER);
  const apiKey = (process.env.LLM_API_KEY ?? '').trim();
  const effectiveProvider =
    configuredProvider !== 'mock' && apiKey.length === 0 ? 'mock' : configuredProvider;

  return {
    llmProvider: effectiveProvider,
    llmApiKey: apiKey,
    llmModel: (process.env.LLM_MODEL ?? '').trim(),
    port: parsePositiveInt(process.env.PORT, 3001),
    host: (process.env.HOST ?? '127.0.0.1').trim() || '127.0.0.1',
    corsOrigins: parseOrigins(process.env.CORS_ORIGIN),
    dbPath: (process.env.DB_PATH ?? './data/banking.db').trim() || './data/banking.db',
    rateLimitWindowMs: parsePositiveInt(process.env.RATE_LIMIT_WINDOW_MS, 60000),
    rateLimitMax: parsePositiveInt(process.env.RATE_LIMIT_MAX, 60),
    logLevel: parseLogLevel(process.env.LOG_LEVEL),
    isProduction: process.env.NODE_ENV === 'production',
    ...overrides
  };
}
