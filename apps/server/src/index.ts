import { createServer } from 'node:http';
import { createApp } from './app';
import { loadEnv } from './env';
import { createLogger } from './logger';

const env = loadEnv();
const logger = createLogger(env);
const app = createApp({ logger });
const server = createServer(app);

server.listen(env.PORT, env.HOST, () => {
  logger.info({ port: env.PORT, host: env.HOST, env: env.NODE_ENV }, 'server listening');
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  // Stop accepting connections, let in-flight requests finish, then exit.
  server.close((err) => {
    if (err) logger.error({ err }, 'error while closing server');
    process.exit(err ? 1 : 0);
  });
  server.closeIdleConnections();
  setTimeout(() => {
    logger.warn('forcing exit after timeout');
    process.exit(1);
  }, 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
