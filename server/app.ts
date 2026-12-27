import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { loadConfig, type AppConfig } from './config.js';
import { getReadOnlyDb } from './db/connection.js';
import { AppError, NotFoundError, QueryRejectedError } from './errors.js';
import { createLLMProvider } from './llm/factory.js';
import type { LLMProvider } from './llm/types.js';
import { SUGGESTED_QUESTIONS } from './pipeline/allowlist.js';
import { executeQueryPipeline } from './pipeline/executePipeline.js';

function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}

function buildInvalidInputResponse(message: string, providerName: string) {
  return {
    status: 'rejected' as const,
    summary: message,
    visualizationType: 'text' as const,
    kpis: [],
    columns: [],
    rows: [],
    chartData: [],
    chartConfig: null,
    suggestions: SUGGESTED_QUESTIONS,
    rejectionReason: 'invalid_input',
    executedQueryMeta: {
      intent: 'invalid_input',
      table: 'none',
      joins: [],
      rowCount: 0,
      executionMs: 0,
      provider: providerName,
      parameterizedSql: '',
      secondaryView: 'none' as const,
      title: 'Invalid Question'
    }
  };
}

const queryRequestSchema = z.object({
  question: z
    .string({ required_error: 'Question is required.' })
    .trim()
    .min(2, 'Question must be at least 2 characters.')
    .max(500, 'Question cannot exceed 500 characters.')
});

export interface CreateAppOptions {
  config?: Partial<AppConfig>;
  llmProvider?: LLMProvider;
}

export function createApp(options: CreateAppOptions = {}): express.Express {
  const config = loadConfig(options.config);
  const provider = options.llmProvider ?? createLLMProvider(config);
  const app = express();

  app.disable('x-powered-by');

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          scriptSrc: ["'self'"],
          styleSrc: ["'self'", "'unsafe-inline'"],
          imgSrc: ["'self'", 'data:', 'blob:'],
          connectSrc: ["'self'"],
          fontSrc: ["'self'", 'data:'],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
          baseUri: ["'self'"],
          formAction: ["'self'"]
        }
      },
      frameguard: { action: 'deny' },
      noSniff: true
    })
  );

  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use(
    cors({
      origin: (origin, callback) => {
        if (!origin) {
          callback(null, true);
          return;
        }
        if (config.corsOrigins.includes(origin)) {
          callback(null, true);
          return;
        }
        callback(null, false);
      },
      methods: ['GET', 'POST'],
      allowedHeaders: ['Content-Type'],
      maxAge: 600
    })
  );

  app.use(express.json({ limit: '16kb' }));

  const apiLimiter = rateLimit({
    windowMs: config.rateLimitWindowMs,
    max: config.rateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      status: 'error',
      summary: 'Too many requests. Please wait a moment before asking another question.'
    }
  });

  app.use('/api', apiLimiter, (_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  const v1Router = express.Router();

  v1Router.get('/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      version: 'v1',
      provider: provider.name,
      timestamp: new Date().toISOString()
    });
  });

  v1Router.get('/suggestions', (_req: Request, res: Response) => {
    res.json({
      suggestions: SUGGESTED_QUESTIONS,
      provider: provider.name
    });
  });

  v1Router.post(
    '/query',
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = queryRequestSchema.parse(req.body);
      const db = getReadOnlyDb(config.dbPath);
      const result = await executeQueryPipeline(parsed.question, provider, db);
      if (result.status === 'rejected') {
        throw new QueryRejectedError(result);
      }
      res.status(200).json(result);
    })
  );

  app.use('/api/v1', v1Router);

  app.use('/api', (_req: Request, _res: Response, next: NextFunction) => {
    next(new NotFoundError());
  });

  const clientDistDir = path.resolve(process.cwd(), 'dist/client');
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(clientDistDir, 'index.html'));
    });
  }

  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof QueryRejectedError) {
      res.status(err.statusCode).json(err.response);
      return;
    }

    if (err instanceof z.ZodError) {
      const message = err.issues[0]?.message ?? 'Invalid request body.';
      res.status(400).json(buildInvalidInputResponse(message, provider.name));
      return;
    }

    if (err instanceof AppError) {
      res.status(err.statusCode).json({
        status: 'error',
        summary: err.message
      });
      return;
    }

    const isJsonError =
      err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400;
    if (isJsonError) {
      res.status(400).json({
        status: 'error',
        summary: 'Malformed JSON request body.'
      });
      return;
    }

    console.error('Unhandled API error');
    res.status(500).json({
      status: 'error',
      summary: 'An unexpected error occurred while processing your banking query.'
    });
  });

  return app;
}
