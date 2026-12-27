export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

const LEVEL_WEIGHT: Record<LogLevel, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40
};

const VALID_LEVELS = new Set<LogLevel>(['debug', 'info', 'warn', 'error']);

const REDACTED_KEYS = new Set([
  'authorization',
  'apikey',
  'api_key',
  'x-goog-api-key',
  'token',
  'secret',
  'password'
]);

function resolveLevel(): LogLevel {
  const raw = (process.env.LOG_LEVEL ?? 'info').trim().toLowerCase() as LogLevel;
  return VALID_LEVELS.has(raw) ? raw : 'info';
}

function sanitizeMeta(meta: Record<string, unknown>): Record<string, unknown> {
  const cleaned: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(meta)) {
    if (REDACTED_KEYS.has(key.toLowerCase())) {
      cleaned[key] = '[REDACTED]';
      continue;
    }
    if (value instanceof Error) {
      cleaned[key] = { name: value.name, message: value.message };
      continue;
    }
    cleaned[key] = value;
  }
  return cleaned;
}

function writeLog(level: LogLevel, message: string, meta?: Record<string, unknown>): void {
  const activeLevel = resolveLevel();
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[activeLevel]) {
    return;
  }

  const entry: Record<string, unknown> = {
    timestamp: new Date().toISOString(),
    level,
    message,
    ...(meta ? sanitizeMeta(meta) : {})
  };

  const line = JSON.stringify(entry);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const logger = {
  debug: (message: string, meta?: Record<string, unknown>) => writeLog('debug', message, meta),
  info: (message: string, meta?: Record<string, unknown>) => writeLog('info', message, meta),
  warn: (message: string, meta?: Record<string, unknown>) => writeLog('warn', message, meta),
  error: (message: string, meta?: Record<string, unknown>) => writeLog('error', message, meta)
};
