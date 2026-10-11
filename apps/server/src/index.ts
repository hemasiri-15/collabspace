import { createServer } from 'node:http';
import { createApp } from './app';
import { BoardService } from './boards/service';
import { PgBoardRepository } from './boards/repository';
import { isSchemaCurrent } from './db/migrate';
import { createPool } from './db/pool';
import { loadEnv } from './env';
import { createLogger } from './logger';

const env = loadEnv();
const logger = createLogger(env);
const db = createPool(env.DATABASE_URL, logger, { max: env.DB_POOL_MAX });

const app = createApp({
  logger,
  boards: new BoardService(new PgBoardRepository(db)),
  checks: {
    // Reachability and schema are separate signals: "up" database with pending migrations is not ready.
    database: async () => {
      await db.query('SELECT 1');
      return true;
    },
    migrations: () => isSchemaCurrent(db),
  },
});
const server = createServer(app);

server.listen(env.PORT, env.HOST, () => {
  logger.info({ port: env.PORT, host: env.HOST, env: env.NODE_ENV }, 'server listening');
  // Informational only: the server stays up and /readyz reports the problem until the DB is fixed.
  db.query('SELECT 1').catch((err: unknown) =>
    logger.error(
      { code: (err as { code?: string }).code },
      'PostgreSQL is not reachable. Start it and run "pnpm db:migrate"; see README "Database".',
    ),
  );
});

let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'shutting down');
  // Stop accepting connections, let in-flight requests finish, close the pool, then exit.
  server.close((err) => {
    if (err) logger.error({ err }, 'error while closing server');
    db.end()
      .catch((e: unknown) => logger.error({ err: e }, 'error while closing database pool'))
      .finally(() => process.exit(err ? 1 : 0));
  });
  server.closeIdleConnections();
  setTimeout(() => {
    logger.warn('forcing exit after timeout');
    process.exit(1);
  }, 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
