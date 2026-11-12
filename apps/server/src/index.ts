import { createServer } from 'node:http';
import { LocalDevAuthorizer } from './realtime/authz';
import { attachRealtime } from './realtime/socket';
import { attachPlay } from './play/socket';
import { RoomManager } from './realtime/rooms';
import { createApp } from './app';
import { createAiService } from './ai';
import { BoardService } from './boards/service';
import { PgBoardRepository } from './boards/repository';
import { isSchemaCurrent, reportPendingMigrations } from './db/migrate';
import { createPool } from './db/pool';
import { TemplateRepository } from './templates/repository';
import { loadEnv } from './env';
import { createLogger } from './logger';

const env = loadEnv();
const logger = createLogger(env);
const db = createPool(env.DATABASE_URL, logger, { max: env.DB_POOL_MAX });

const repo = new PgBoardRepository(db);
const noHooks = {
  onUpdate() {},
  onPersisted() {},
  onPersistFailed() {},
  onMeta() {},
  onDeleted() {},
};
const rooms = new RoomManager(repo, logger, noHooks);

const app = createApp({
  logger,
  boards: new BoardService(repo, rooms),
  ai: createAiService(env, logger),
  templates: new TemplateRepository(db),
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
const realtime = attachRealtime(server, {
  manager: rooms,
  authorizer: new LocalDevAuthorizer(),
  logger,
  allowedOrigins: env.ALLOWED_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean),
});
const play = attachPlay(realtime.io, { logger });

server.listen(env.PORT, env.HOST, () => {
  logger.info({ port: env.PORT, host: env.HOST, env: env.NODE_ENV }, 'server listening');
  // Informational only: the server stays up and /readyz reports the problem until the DB is fixed.
  db.query('SELECT 1').then(
    () => void reportPendingMigrations(db, logger),
    (err: unknown) =>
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
  // Stop taking new work, write every live board to PostgreSQL, then close the pool and exit.
  void (async () => {
    let failed = false;
    try {
      // Closes every socket and the HTTP server (waiting for in-flight requests)...
      play.close();
      await realtime.close();
      // ...then writes any board that still has unsaved changes, and only then the pool goes.
      await rooms.flushAll();
    } catch (err) {
      failed = true;
      logger.error({ err }, 'error during shutdown');
    }
    await db.end().catch((e: unknown) => logger.error({ err: e }, 'error closing database pool'));
    process.exit(failed ? 1 : 0);
  })();

  setTimeout(() => {
    logger.warn('forcing exit after timeout');
    process.exit(1);
  }, 10_000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
