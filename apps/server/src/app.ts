import express, { type ErrorRequestHandler, type Express } from 'express';
import helmet from 'helmet';
import type { Logger } from 'pino';
import { pinoHttp } from 'pino-http';

export interface AppDeps {
  logger: Logger;
  /** Reports whether each dependency is reachable. Stage 2 adds PostgreSQL here. */
  checks?: Record<string, () => Promise<boolean>>;
}

export function createApp({ logger, checks = {} }: AppDeps): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/healthz' } }));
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

  // Never leak internals to clients; the full error goes to the log.
  const onError: ErrorRequestHandler = (err, req, res, _next) => {
    const status =
      typeof err?.status === 'number' && err.status >= 400 && err.status < 600 ? err.status : 500;
    if (status >= 500) req.log.error({ err }, 'unhandled error');
    res.status(status).json({
      error: {
        code:
          status === 413 ? 'payload_too_large' : status >= 500 ? 'internal_error' : 'bad_request',
        message: status >= 500 ? 'Something went wrong' : 'Request could not be processed',
      },
    });
  };
  app.use(onError);

  return app;
}
