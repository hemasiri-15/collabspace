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
    expect(result.applied).toEqual(['0001', '0002', '0003']);
    expect(await tables()).toEqual(['board_documents', 'board_shares', 'boards', 'schema_migrations']);
    expect(await isSchemaCurrent(t.db)).toBe(true);
  });

  it('is safe to run again and keeps existing data', async () => {
    await migrate(t.db);
    await t.db.query("INSERT INTO boards (id, title) VALUES ('keep-me-1', 'Keep')");
    const again = await migrate(t.db);
    expect(again.applied).toEqual([]);
    expect(again.alreadyApplied).toEqual(['0001', '0002', '0003']);
    const { rows } = await t.db.query('SELECT title FROM boards');
    expect(rows).toEqual([{ title: 'Keep' }]);
  });

  it('serialises concurrent runners without duplicate application', async () => {
    const results = await Promise.all([migrate(t.db), migrate(t.db), migrate(t.db)]);
    expect(results.flatMap((r) => r.applied)).toEqual(['0001', '0002', '0003']);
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
    expect((await migrate(t.db)).applied).toEqual(['0002', '0003']);
    const { rows } = await t.db.query(
      'SELECT b.kind, d.schema_version, b.editor_token_hash FROM boards b JOIN board_documents d ON d.board_id = b.id',
    );
    expect(rows).toEqual([{ kind: 'whiteboard', schema_version: 1, editor_token_hash: null }]);
    await expect(
      t.db.query("UPDATE boards SET kind = 'slides' WHERE id = 'legacy-board-1'"),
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
