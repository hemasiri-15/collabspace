import { pino, type Logger } from 'pino';
import type { Env } from './env';

export function createLogger(env: Pick<Env, 'LOG_LEVEL' | 'NODE_ENV'>): Logger {
  return pino({
    level: env.NODE_ENV === 'test' ? 'silent' : env.LOG_LEVEL,
    // Never log credentials if they are ever added to requests.
    redact: ['req.headers.authorization', 'req.headers.cookie'],
  });
}
