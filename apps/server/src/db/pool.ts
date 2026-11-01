import pg from 'pg';
import type { Logger } from 'pino';

export type Db = pg.Pool;

export interface PoolOptions {
  max?: number;
}

/**
 * One shared connection pool. Limits are deliberate: a small pool, bounded waits and a statement
 * timeout so a stuck query cannot hold a request (and a connection) forever.
 */
export function createPool(
  connectionString: string,
  logger: Logger,
  options: PoolOptions = {},
): Db {
  const pool = new pg.Pool({
    connectionString,
    max: options.max ?? 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 5_000,
    statement_timeout: 15_000,
    application_name: 'collabspace-server',
  });
  // An idle client can error (e.g. the database restarts). Without a listener Node would crash.
  pool.on('error', (err) =>
    logger.warn({ err: { code: (err as { code?: string }).code } }, 'idle database client error'),
  );
  return pool;
}

/** Run `fn` inside BEGIN/COMMIT on one connection; ROLLBACK and rethrow on any error. */
export async function withTransaction<T>(
  db: Db,
  fn: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // The connection is probably gone; releasing with an error discards it.
    }
    throw err;
  } finally {
    client.release();
  }
}
