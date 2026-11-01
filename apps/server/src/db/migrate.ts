import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Logger } from 'pino';
import type { Db } from './pool';
import { withTransaction } from './pool';

export const MIGRATIONS_DIR = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../../migrations',
);

/** Arbitrary constant: serialises concurrent migrators (two servers starting together). */
const LOCK_KEY = 727_274_001;

export interface Migration {
  version: string;
  name: string;
  sql: string;
  checksum: string;
}

export class MigrationError extends Error {}

const FILE = /^(\d{4})_([a-z0-9_]+)\.sql$/;

/** Migrations are plain SQL files named NNNN_name.sql, applied in numeric order. */
export async function loadMigrations(dir = MIGRATIONS_DIR): Promise<Migration[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
  const migrations: Migration[] = [];
  for (const file of files) {
    const match = FILE.exec(file);
    if (!match) throw new MigrationError(`Migration file "${file}" must be named NNNN_name.sql`);
    const sql = await readFile(path.join(dir, file), 'utf8');
    migrations.push({
      version: match[1]!,
      name: match[2]!,
      sql,
      checksum: createHash('sha256').update(sql).digest('hex'),
    });
  }
  const versions = new Set(migrations.map((m) => m.version));
  if (versions.size !== migrations.length) throw new MigrationError('Duplicate migration version');
  return migrations;
}

const ENSURE_TABLE = `
  CREATE TABLE IF NOT EXISTS schema_migrations (
    version     text PRIMARY KEY,
    name        text        NOT NULL,
    checksum    text        NOT NULL,
    applied_at  timestamptz NOT NULL DEFAULT now()
  )`;

export interface MigrationResult {
  applied: string[];
  alreadyApplied: string[];
}

/**
 * Apply every pending migration in order. Safe to run repeatedly and from several processes:
 * - an advisory lock serialises runners;
 * - each migration and its bookkeeping row commit together, so a failure leaves nothing half-applied;
 * - an already-applied migration whose file changed is an error, never silently re-run or ignored.
 * Nothing here ever drops or truncates data.
 */
export async function migrate(db: Db, dir = MIGRATIONS_DIR): Promise<MigrationResult> {
  const migrations = await loadMigrations(dir);
  const lock = await db.connect();
  try {
    await lock.query('SELECT pg_advisory_lock($1)', [LOCK_KEY]);
    await lock.query(ENSURE_TABLE);
    const rows = (
      await lock.query<{ version: string; checksum: string }>(
        'SELECT version, checksum FROM schema_migrations',
      )
    ).rows;
    const done = new Map(rows.map((r) => [r.version, r.checksum]));

    const known = new Set(migrations.map((m) => m.version));
    for (const version of done.keys()) {
      if (!known.has(version)) {
        throw new MigrationError(
          `Database has migration ${version} which is missing from this codebase (newer build or deleted file)`,
        );
      }
    }

    const result: MigrationResult = { applied: [], alreadyApplied: [] };
    for (const m of migrations) {
      const existing = done.get(m.version);
      if (existing !== undefined) {
        if (existing !== m.checksum) {
          throw new MigrationError(
            `Migration ${m.version}_${m.name} was modified after being applied. Add a new migration instead of editing an old one.`,
          );
        }
        result.alreadyApplied.push(m.version);
        continue;
      }
      try {
        await lock.query('BEGIN');
        await lock.query(m.sql);
        await lock.query(
          'INSERT INTO schema_migrations (version, name, checksum) VALUES ($1, $2, $3)',
          [m.version, m.name, m.checksum],
        );
        await lock.query('COMMIT');
      } catch (err) {
        await lock.query('ROLLBACK').catch(() => undefined);
        throw new MigrationError(
          `Migration ${m.version}_${m.name} failed and was rolled back: ${(err as Error).message}`,
        );
      }
      result.applied.push(m.version);
    }
    return result;
  } finally {
    await lock.query('SELECT pg_advisory_unlock($1)', [LOCK_KEY]).catch(() => undefined);
    lock.release();
  }
}

/**
 * Migrations shipped with this build that the database has not applied yet, in order. Read-only:
 * it never applies anything. Throws if the bookkeeping table does not exist (an empty database).
 */
export async function pendingMigrations(
  db: Db,
  dir = MIGRATIONS_DIR,
): Promise<Pick<Migration, 'version' | 'name'>[]> {
  const migrations = await loadMigrations(dir);
  const { rows } = await db.query<{ version: string }>('SELECT version FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.version));
  return migrations
    .filter((m) => !applied.has(m.version))
    .map(({ version, name }) => ({ version, name }));
}

/** True when every migration shipped with this build has been applied. Used by /readyz. */
export async function isSchemaCurrent(db: Db, dir = MIGRATIONS_DIR): Promise<boolean> {
  return (await pendingMigrations(db, dir)).length === 0;
}

/**
 * Startup check: say in the log which migrations are missing, so an outdated database is obvious
 * before the first failing request. Informational only: it never throws, never changes the
 * database and never stops the server.
 */
export async function reportPendingMigrations(
  db: Db,
  log: Pick<Logger, 'warn' | 'error'>,
  dir = MIGRATIONS_DIR,
): Promise<void> {
  try {
    const pending = await pendingMigrations(db, dir);
    if (pending.length > 0) {
      log.warn(
        { pending: pending.map((m) => `${m.version}_${m.name}`) },
        `Database is missing ${pending.length} migration(s): ${pending.map((m) => m.version).join(', ')}. Run "pnpm db:migrate".`,
      );
    }
  } catch (err) {
    const code = (err as { code?: string } | null | undefined)?.code;
    if (code === '42P01') {
      log.warn('No migrations have been applied to this database. Run "pnpm db:migrate".');
    } else {
      log.error({ code }, 'Could not check pending migrations.');
    }
  }
}

/** Tables created by this application, dropped (only) by the explicit dev reset. */
export const APP_TABLES = ['board_documents', 'boards', 'schema_migrations'] as const;

export async function dropAppTables(db: Db): Promise<void> {
  await withTransaction(db, async (c) => {
    await c.query(`DROP TABLE IF EXISTS ${APP_TABLES.join(', ')} CASCADE`);
  });
}
