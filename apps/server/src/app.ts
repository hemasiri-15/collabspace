import express, { type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';
import { HttpError, mapDatabaseError } from './errors';
import { createBoardsRouter } from './boards/routes';
import type { BoardService } from './boards/service';
import { createAiRouter } from './ai/routes';
import type { AiService } from './ai/service';
import { createTemplatesRouter } from './templates/routes';
import type { TemplateRepository } from './templates/repository';

export interface AppDeps {
  logger: Logger;
  /** Reports whether each dependency is reachable (PostgreSQL, schema version, ...). */
  checks?: Record<string, () => Promise<boolean>>;
  /** Board persistence. When omitted the board API is not mounted. */
  boards?: BoardService;
  /** Stage 8 AI. When omitted the AI routes are not mounted (the web app then shows AI as off). */
  ai?: AiService;
  /** Built-in template catalogue. When omitted the template API is not mounted. */
  templates?: TemplateRepository;
}

export function createApp({ logger, checks = {}, boards, ai, templates }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/healthz' } }));
  // Board routes carry whole documents and parse their own, larger, body. Mounted first so the
  // small global limit below never applies to them.
  if (boards) app.use('/api/v1/boards', createBoardsRouter(boards));
  // AI routes parse their own small body and never touch the board limit.
  if (ai) app.use('/api/v1/ai', createAiRouter(ai));
  if (templates) app.use('/api/v1/templates', createTemplatesRouter(templates));
  app.use(express.json({ limit: '256kb' }));

  /** Liveness: the process is up. Never touches dependencies. */
  app.get('/healthz', (_req, res) => {
    res.json({ status: 'ok', uptimeSeconds: Math.round(process.uptime()) });
  });

  /** Readiness: every registered dependency answers. 503 otherwise. */
  app.get('/readyz', async (_req, res) => {
    const results: Record<string, 'up' | 'down'> = {};
    for (const [name, check] of Object.entries(checks)) {
      try {
        results[name] = (await check()) ? 'up' : 'down';
      } catch {
        results[name] = 'down';
      }
    }
    const ready = Object.values(results).every((r) => r === 'up');
    res.status(ready ? 200 : 503).json({ status: ready ? 'ready' : 'degraded', checks: results });
  });

  app.use('/api', (_req, res) => {
    res.status(404).json({ error: { code: 'not_found', message: 'Unknown API route' } });
  });

  // Never leak internals to clients (SQL, stack traces, connection strings); the full error goes to
  // the log.
  const onError: ErrorRequestHandler = (err, req, res, _next) => {
    const known = err instanceof HttpError ? err : mapDatabaseError(err);
    if (known) {
      if (known.status >= 500) req.log.error({ err }, 'request failed');
      res.status(known.status).json(known.toBody());
      return;
    }
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status >= 500) req.log.error({ err }, 'unhandled error');
    res.status(status).json({
      error: {
        code:
          status === 413 ? 'payload_too_large' : status >= 500 ? 'internal_error' : 'bad_request',
        message:
          status === 413
            ? 'The request is too large.'
            : status >= 500
              ? 'Something went wrong'
              : 'Request could not be processed',
      },
    });
  };
  app.use(onError);

  return app;
}
