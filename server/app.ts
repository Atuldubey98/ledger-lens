import express, { type NextFunction, type Request, type RequestHandler, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import path from 'node:path';
import fs from 'node:fs';
import { z } from 'zod';
import { loadConfig, type AppConfig } from './config.js';
import { getReadOnlyDb } from './db/connection.js';
import { AppError, BadRequestError, NotFoundError, QueryRejectedError } from './errors.js';
import { logger } from './logger.js';
import { createLLMProvider } from './llm/factory.js';
import type { LLMProvider } from './llm/types.js';
import { SUGGESTED_QUESTIONS } from './pipeline/allowlist.js';
import { executeQueryPipeline } from './pipeline/executePipeline.js';
import { buildRejectedResponse } from './pipeline/responseBuilder.js';
import {
  QueryValidationError,
  validateQueryPlan,
  type ValidatedQueryPlan
} from './pipeline/validator.js';

function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<void>
): RequestHandler {
  return (req, res, next) => {
    handler(req, res, next).catch(next);
  };
}

const queryRequestSchema = z.object({
  question: z
    .string({ required_error: 'Question is required.' })
    .trim()
    .min(2, 'Question must be at least 2 characters.')
    .max(500, 'Question cannot exceed 500 characters.'),
  previousPlan: z.unknown().optional()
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

  app.use('/api', apiLimiter, (req: Request, res: Response, next: NextFunction) => {
    const startedAt = Date.now();
    res.setHeader('Cache-Control', 'no-store');
    res.on('finish', () => {
      logger.info('HTTP request completed', {
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Date.now() - startedAt
      });
    });
    next();
  });

  const appRouter = express.Router();

  appRouter.get('/api/v1/health', (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      version: 'v1',
      provider: provider.name,
      timestamp: new Date().toISOString()
    });
  });

  appRouter.get('/api/v1/suggestions', (_req: Request, res: Response) => {
    res.json({
      suggestions: SUGGESTED_QUESTIONS,
      provider: provider.name
    });
  });

  appRouter.post(
    '/api/v1/query',
    asyncHandler(async (req: Request, res: Response) => {
      const parsed = queryRequestSchema.parse(req.body);
      let validatedPreviousPlan: ValidatedQueryPlan | undefined;
      if (parsed.previousPlan !== undefined && parsed.previousPlan !== null) {
        try {
          validatedPreviousPlan = validateQueryPlan(parsed.previousPlan);
        } catch (error) {
          const message =
            error instanceof QueryValidationError
              ? `Invalid previousPlan (${error.code}).`
              : 'Invalid previousPlan provided.';
          throw new BadRequestError(message, 'INVALID_PREVIOUS_PLAN');
        }
      }
      const db = getReadOnlyDb(config.dbPath);
      const result = await executeQueryPipeline(
        parsed.question,
        provider,
        db,
        validatedPreviousPlan
      );
      if (result.status === 'rejected') {
        throw new QueryRejectedError(result);
      }
      res.status(200).json(result);
    })
  );

  app.use('/', appRouter);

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

  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof QueryRejectedError) {
      logger.warn('Query rejected', {
        path: req.originalUrl,
        statusCode: err.statusCode,
        reason: err.response.rejectionReason,
        summary: err.response.summary
      });
      res.status(err.statusCode).json(err.response);
      return;
    }

    if (err instanceof z.ZodError) {
      const message = err.issues[0]?.message ?? 'Invalid request body.';
      logger.warn('Request validation failed', {
        path: req.originalUrl,
        statusCode: 400,
        issue: message
      });
      res.status(400).json(
        buildRejectedResponse({
          summary: message,
          reason: 'invalid_input',
          title: 'Invalid Question',
          provider: provider.name
        })
      );
      return;
    }

    if (err instanceof AppError) {
      logger.warn('Handled API error', {
        path: req.originalUrl,
        statusCode: err.statusCode,
        code: err.code,
        message: err.message
      });
      res.status(err.statusCode).json({
        status: 'error',
        summary: err.message
      });
      return;
    }

    const isJsonError =
      err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400;
    if (isJsonError) {
      logger.warn('Malformed JSON body', {
        path: req.originalUrl,
        statusCode: 400
      });
      res.status(400).json({
        status: 'error',
        summary: 'Malformed JSON request body.'
      });
      return;
    }

    logger.error('Unhandled API error', {
      path: req.originalUrl,
      error: err instanceof Error ? err.message : 'Unknown error'
    });
    res.status(500).json({
      status: 'error',
      summary: 'An unexpected error occurred while processing your banking query.'
    });
  });

  return app;
}
