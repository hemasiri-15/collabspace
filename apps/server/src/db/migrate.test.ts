import { mkdtemp, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../testing/testDb';
import {
  isSchemaCurrent,
  loadMigrations,
  migrate,
  MIGRATIONS_DIR,
  MigrationError,
  pendingMigrations,
  reportPendingMigrations,
} from './migrate';

let t: TestDatabase;
beforeEach(async () => {
  t = await createTestDatabase({ migrate: false });
});
afterEach(() => t.drop());

async function dirWith(files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'migrations-'));
  for (const [name, sql] of Object.entries(files)) await writeFile(path.join(dir, name), sql);
  return dir;
}

const tables = async () =>
  (
    await t.db.query<{ tablename: string }>(
      "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY 1",
    )
  ).rows.map((r) => r.tablename);

describe('migrations', () => {
  it('applies the shipped migrations to an empty database', async () => {
    const result = await migrate(t.db);
    expect(result.applied).toEqual(['0001', '0002', '0003', '0004', '0005']);
    expect(await tables()).toEqual(['board_documents', 'boards', 'schema_migrations', 'templates']);
    expect(await isSchemaCurrent(t.db)).toBe(true);
  });

  it('is safe to run again and keeps existing data', async () => {
    await migrate(t.db);
    await t.db.query("INSERT INTO boards (id, title) VALUES ('keep-me-1', 'Keep')");
    const again = await migrate(t.db);
    expect(again.applied).toEqual([]);
    expect(again.alreadyApplied).toEqual(['0001', '0002', '0003', '0004', '0005']);
    const { rows } = await t.db.query('SELECT title FROM boards');
    expect(rows).toEqual([{ title: 'Keep' }]);
  });

  it('serialises concurrent runners without duplicate application', async () => {
    const results = await Promise.all([migrate(t.db), migrate(t.db), migrate(t.db)]);
    expect(results.flatMap((r) => r.applied)).toEqual(['0001', '0002', '0003', '0004', '0005']);
  });

  it('applies new migrations in numeric order and records them', async () => {
    const dir = await dirWith({
      '0002_b.sql': 'CREATE TABLE b (id int); INSERT INTO a VALUES (1);',
      '0001_a.sql': 'CREATE TABLE a (id int);',
    });
    expect((await migrate(t.db, dir)).applied).toEqual(['0001', '0002']);
    const { rows } = await t.db.query(
      'SELECT version, name FROM schema_migrations ORDER BY version',
    );
    expect(rows).toEqual([
      { version: '0001', name: 'a' },
      { version: '0002', name: 'b' },
    ]);
  });

  it('rolls a failing migration back completely and reports it clearly', async () => {
    const dir = await dirWith({
      '0001_ok.sql': 'CREATE TABLE ok (id int);',
      '0002_bad.sql': 'CREATE TABLE half (id int); SELECT * FROM does_not_exist;',
    });
    await expect(migrate(t.db, dir)).rejects.toThrow(/0002_bad failed and was rolled back/);
    expect(await tables()).toEqual(['ok', 'schema_migrations']); // 0001 kept, 0002 left no trace
    const { rows } = await t.db.query('SELECT version FROM schema_migrations');
    expect(rows).toEqual([{ version: '0001' }]);
  });

  it('refuses to continue when an applied migration file was edited', async () => {
    const dir = await dirWith({ '0001_a.sql': 'CREATE TABLE a (id int);' });
    await migrate(t.db, dir);
    await writeFile(path.join(dir, '0001_a.sql'), 'CREATE TABLE a (id int, extra int);');
    await expect(migrate(t.db, dir)).rejects.toThrow(/modified after being applied/);
  });

  it('refuses a database that is ahead of the code', async () => {
    const dir = await dirWith({ '0001_a.sql': 'CREATE TABLE a (id int);' });
    await migrate(t.db, dir);
    const older = await dirWith({});
    await expect(migrate(t.db, older)).rejects.toThrow(/missing from this codebase/);
  });

  it('rejects badly named files and reports a stale schema', async () => {
    await expect(loadMigrations(await dirWith({ 'oops.sql': 'select 1' }))).rejects.toThrow(
      MigrationError,
    );
    await migrate(t.db);
    const extra = await dirWith({ '0001_x.sql': 'select 1', '0002_y.sql': 'select 1' });
    await t.db.query('DELETE FROM schema_migrations');
    expect(await isSchemaCurrent(t.db, extra)).toBe(false);
  });
});

describe('pending migrations', () => {
  /** A copy of the shipped migrations up to and including `last`, as an older build would have them. */
  async function shippedUpTo(last: string): Promise<string> {
    const { readdir, readFile } = await import('node:fs/promises');
    const files = (await readdir(MIGRATIONS_DIR)).filter(
      (f) => f.endsWith('.sql') && f.slice(0, 4) <= last,
    );
    const entries: Record<string, string> = {};
    for (const f of files) entries[f] = await readFile(path.join(MIGRATIONS_DIR, f), 'utf8');
    return dirWith(entries);
  }

  it('lists every migration on an empty schema table and none when current', async () => {
    await t.db.query(
      'CREATE TABLE schema_migrations (version text PRIMARY KEY, name text NOT NULL, checksum text NOT NULL, applied_at timestamptz NOT NULL DEFAULT now())',
    );
    const all = await pendingMigrations(t.db);
    expect(all.map((m) => m.version)).toEqual(['0001', '0002', '0003', '0004', '0005']);
    await t.db.query('DROP TABLE schema_migrations');
    await migrate(t.db);
    expect(await pendingMigrations(t.db)).toEqual([]);
  });

  it('names only 0005 for a database that stopped at 0004, without applying it', async () => {
    await migrate(t.db, await shippedUpTo('0004'));
    expect(await pendingMigrations(t.db)).toEqual([{ version: '0005', name: 'workspace_kind' }]);
    expect(await isSchemaCurrent(t.db)).toBe(false);
    // Still pending afterwards: checking never applies anything.
    expect((await pendingMigrations(t.db)).map((m) => m.version)).toEqual(['0005']);
    const { rows } = await t.db.query('SELECT version FROM schema_migrations ORDER BY version');
    expect(rows.map((r) => r.version)).toEqual(['0001', '0002', '0003', '0004']);
  });

  it('leaves migrate() behaviour unchanged: applies exactly the pending one', async () => {
    await migrate(t.db, await shippedUpTo('0004'));
    const result = await migrate(t.db);
    expect(result.applied).toEqual(['0005']);
    expect(result.alreadyApplied).toEqual(['0001', '0002', '0003', '0004']);
  });

  describe('startup report', () => {
    const recorder = () => {
      const calls: { level: 'warn' | 'error'; args: unknown[] }[] = [];
      return {
        calls,
        log: {
          warn: (...args: unknown[]) => void calls.push({ level: 'warn', args }),
          error: (...args: unknown[]) => void calls.push({ level: 'error', args }),
        } as unknown as Parameters<typeof reportPendingMigrations>[1],
      };
    };

    it('warns with the missing version for an outdated database', async () => {
      await migrate(t.db, await shippedUpTo('0004'));
      const { calls, log } = recorder();
      await reportPendingMigrations(t.db, log);
      expect(calls).toHaveLength(1);
      expect(calls[0]!.level).toBe('warn');
      expect(String(calls[0]!.args[1])).toMatch(/missing 1 migration\(s\): 0005.*pnpm db:migrate/);
    });

    it('stays silent when the database is current', async () => {
      await migrate(t.db);
      const { calls, log } = recorder();
      await reportPendingMigrations(t.db, log);
      expect(calls).toEqual([]);
    });

    it('says so when no migration has ever been applied, and never throws', async () => {
      const { calls, log } = recorder();
      await expect(reportPendingMigrations(t.db, log)).resolves.toBeUndefined();
      expect(calls).toHaveLength(1);
      expect(String(calls[0]!.args[0])).toMatch(/No migrations have been applied/);
    });
  });
});

describe('upgrading existing data', () => {
  it('gives boards created before 0002 the whiteboard kind and schema version 1', async () => {
    const { readFile } = await import('node:fs/promises');
    const first = await dirWith({
      '0001_create_boards.sql': await readFile(
        path.join(MIGRATIONS_DIR, '0001_create_boards.sql'),
        'utf8',
      ),
    });
    await migrate(t.db, first);
    await t.db.query("INSERT INTO boards (id, title) VALUES ('legacy-board-1', 'Stage 2 board')");
    await t.db.query(
      "INSERT INTO board_documents (board_id, format, state, object_count) VALUES ('legacy-board-1', 'yjs-v1', '\\x0000', 0)",
    );
    expect((await migrate(t.db)).applied).toEqual(['0002', '0003', '0004', '0005']);
    const { rows } = await t.db.query(
      'SELECT b.kind, d.schema_version FROM boards b JOIN board_documents d ON d.board_id = b.id',
    );
    expect(rows).toEqual([{ kind: 'whiteboard', schema_version: 1 }]);
    await expect(
      t.db.query("UPDATE boards SET kind = 'slides' WHERE id = 'legacy-board-1'"),
    ).rejects.toThrow();
  });

  it('0003 admits the new project kinds without touching existing rows', async () => {
    await migrate(t.db);
    await t.db.query("INSERT INTO boards (id, title) VALUES ('keep-wb-1', 'Old')");
    await t.db.query(
      "INSERT INTO boards (id, title, kind) VALUES ('new-design-1', 'D', 'design'), ('new-deck-001', 'P', 'presentation')",
    );
    const { rows } = await t.db.query('SELECT id, kind FROM boards ORDER BY id');
    expect(rows).toEqual([
      { id: 'keep-wb-1', kind: 'whiteboard' },
      { id: 'new-deck-001', kind: 'presentation' },
      { id: 'new-design-1', kind: 'design' },
    ]);
    await expect(
      t.db.query("INSERT INTO boards (id, title, kind) VALUES ('bad-kind-01', 'x', 'website')"),
    ).rejects.toThrow();
  });
});

describe('0005 workspace kind', () => {
  it('admits workspaces, keeps existing kinds and still rejects unknown ones', async () => {
    await migrate(t.db);
    await t.db.query(
      "INSERT INTO boards (id, title, kind) VALUES ('ws-board-001', 'W', 'workspace'), ('wb-board-001', 'B', 'whiteboard')",
    );
    const { rows } = await t.db.query('SELECT id, kind FROM boards ORDER BY id');
    expect(rows).toEqual([
      { id: 'wb-board-001', kind: 'whiteboard' },
      { id: 'ws-board-001', kind: 'workspace' },
    ]);
    await expect(
      t.db.query("INSERT INTO boards (id, title, kind) VALUES ('bad-kind-02', 'x', 'website')"),
    ).rejects.toThrow();
  });
});

describe('schema constraints', () => {
  it('rejects invalid rows at the database level', async () => {
    await migrate(t.db);
    await expect(
      t.db.query("INSERT INTO boards (id, title) VALUES ('short', 'x')"),
    ).rejects.toThrow();
    await expect(
      t.db.query("INSERT INTO boards (id, title) VALUES ('valid-id-1', '')"),
    ).rejects.toThrow();
    await expect(
      t.db.query(
        "INSERT INTO board_documents (board_id, format, state, object_count) VALUES ('nope', 'yjs-v1', '\\x00', 0)",
      ),
    ).rejects.toThrow(); // foreign key
  });
});
