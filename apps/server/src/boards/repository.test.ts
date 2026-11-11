import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestDatabase, type TestDatabase } from '../testing/testDb';
import { withTransaction } from '../db/pool';
import { emptyState } from './documentCodec';
import { encodeCursor, InvalidCursorError, PgBoardRepository } from './repository';

let t: TestDatabase;
let repo: PgBoardRepository;
beforeAll(async () => {
  t = await createTestDatabase();
  repo = new PgBoardRepository(t.db);
});
afterAll(() => t.drop());
beforeEach(async () => {
  await t.db.query('DELETE FROM boards');
});

const blank = (title: string, id?: string) =>
  repo.create({
    title,
    kind: 'whiteboard',
    state: emptyState(),
    objectCount: 0,
    ...(id && { id }),
  });

describe('PgBoardRepository', () => {
  it('creates a board with a generated stable id and revision 0', async () => {
    const board = await blank('Roadmap');
    expect(board).toMatchObject({ title: 'Roadmap', revision: 0, objectCount: 0 });
    expect(board.id).toMatch(/^[a-f0-9]{20}$/);
    expect(Date.parse(board.createdAt)).not.toBeNaN();
    const stored = await repo.get(board.id);
    expect(stored?.format).toBe('yjs-v1');
    expect(Buffer.from(stored!.state)).toEqual(Buffer.from(emptyState()));
  });

  it('stores and validates editor and viewer access tokens', async () => {
    const board = await blank('Access test');

    expect(await repo.setEditorTokenHash(board.id, 'editor-hash')).toBe(true);
    expect(await repo.findBoardAccess('editor-hash')).toEqual({
      boardId: board.id,
      role: 'editor',
    });

    expect(await repo.createViewerShare(board.id, 'viewer-hash')).toBe(true);
    expect(await repo.findBoardAccess('viewer-hash')).toEqual({
      boardId: board.id,
      role: 'viewer',
    });

    expect(await repo.revokeViewerShare(board.id, 'viewer-hash')).toBe(true);
    expect(await repo.findBoardAccess('viewer-hash')).toBeNull();
    expect(await repo.findBoardAccess('editor-hash')).toEqual({
      boardId: board.id,
      role: 'editor',
    });
  });

  it('allows an existing board to be claimed only once', async () => {
    const board = await blank('Legacy board');

    expect(await repo.claimEditorTokenHash(board.id, 'first-hash')).toBe(true);
    expect(await repo.claimEditorTokenHash(board.id, 'second-hash')).toBe(false);
    expect(await repo.findBoardAccess('first-hash')).toEqual({
      boardId: board.id,
      role: 'editor',
    });
    expect(await repo.findBoardAccess('second-hash')).toBeNull();
  });

  it('does not create viewer shares for missing boards', async () => {
    expect(await repo.createViewerShare('missing-board-id', 'viewer-hash')).toBe(false);
  });

  it('allows an existing board to be claimed only once', async () => {
    const board = await blank('Legacy board');

    expect(await repo.claimEditorTokenHash(board.id, 'first-hash')).toBe(true);
    expect(await repo.claimEditorTokenHash(board.id, 'second-hash')).toBe(false);
    expect(await repo.findBoardAccess('first-hash')).toEqual({
      boardId: board.id,
      role: 'editor',
    });
    expect(await repo.findBoardAccess('second-hash')).toBeNull();
  });

  it('does not create viewer shares for missing boards', async () => {
    expect(await repo.createViewerShare('missing-board-id', 'viewer-hash')).toBe(false);
  });

  it('rejects duplicate ids and invalid ids at the database', async () => {
    await blank('A', 'board-aaaa');
    await expect(blank('B', 'board-aaaa')).rejects.toThrow();
    await expect(blank('C', 'x')).rejects.toThrow();
  });

  it('returns null for a board that does not exist', async () => {
    expect(await repo.get('missing-board-id')).toBeNull();
    expect(await repo.rename('missing-board-id', 'x')).toBeNull();
    expect(await repo.delete('missing-board-id')).toBe(false);
  });

  it('rolls back the whole create when the second insert fails', async () => {
    await expect(
      repo.create({
        id: 'rollback-1',
        kind: 'whiteboard',
        title: 'Never persisted',
        state: emptyState(),
        objectCount: -1,
      }),
    ).rejects.toThrow();
    const { rows } = await t.db.query("SELECT 1 FROM boards WHERE id = 'rollback-1'");
    expect(rows).toHaveLength(0);
  });

  it('withTransaction rolls back every statement when the callback throws', async () => {
    await expect(
      withTransaction(t.db, async (c) => {
        await c.query("INSERT INTO boards (id, title) VALUES ('tx-board-1', 'x')");
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect((await t.db.query("SELECT 1 FROM boards WHERE id='tx-board-1'")).rows).toHaveLength(0);
  });

  it('renames, bumping updatedAt but not the document revision', async () => {
    const board = await blank('Before');
    await new Promise((r) => setTimeout(r, 5));
    const renamed = await repo.rename(board.id, 'After');
    expect(renamed?.title).toBe('After');
    expect(renamed?.revision).toBe(0);
    expect(renamed!.updatedAt > board.updatedAt).toBe(true);
    expect(renamed?.createdAt).toBe(board.createdAt);
  });

  it('saves with compare-and-set and increments the revision', async () => {
    const board = await blank('Doc');
    const state = new Uint8Array([0, 0]);
    const first = await repo.saveDocument({ id: board.id, baseRevision: 0, state, objectCount: 3 });
    expect(first).toMatchObject({ status: 'saved', board: { revision: 1, objectCount: 3 } });
    const second = await repo.saveDocument({
      id: board.id,
      baseRevision: 1,
      state,
      objectCount: 4,
    });
    expect(second).toMatchObject({ status: 'saved', board: { revision: 2, objectCount: 4 } });
    expect(
      first.status === 'saved' &&
        second.status === 'saved' &&
        second.board.updatedAt > first.board.updatedAt,
    ).toBe(true);
  });

  it('detects stale writes and leaves the stored document untouched', async () => {
    const board = await blank('Doc');
    await repo.saveDocument({
      id: board.id,
      baseRevision: 0,
      state: new Uint8Array([0, 0]),
      objectCount: 1,
    });
    const stale = await repo.saveDocument({
      id: board.id,
      baseRevision: 0,
      state: new Uint8Array([9, 9, 9]),
      objectCount: 99,
    });
    expect(stale).toEqual({ status: 'conflict', currentRevision: 1 });
    const stored = await repo.get(board.id);
    expect(stored?.board).toMatchObject({ revision: 1, objectCount: 1 });
    expect(Array.from(stored!.state)).toEqual([0, 0]);
  });

  it('only one of two concurrent saves from the same revision wins', async () => {
    const board = await blank('Race');
    const save = (n: number) =>
      repo.saveDocument({
        id: board.id,
        baseRevision: 0,
        state: new Uint8Array([0, 0]),
        objectCount: n,
      });
    const results = await Promise.all([save(1), save(2), save(3)]);
    expect(results.filter((r) => r.status === 'saved')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'conflict')).toHaveLength(2);
    expect((await repo.get(board.id))?.board.revision).toBe(1);
  });

  it('reports not_found when saving a missing board', async () => {
    expect(
      await repo.saveDocument({
        id: 'missing-board',
        baseRevision: 0,
        state: new Uint8Array([0, 0]),
        objectCount: 0,
      }),
    ).toEqual({ status: 'not_found' });
  });

  it('deletes only the targeted board and its document', async () => {
    const a = await blank('A');
    const b = await blank('B');
    expect(await repo.delete(a.id)).toBe(true);
    expect(await repo.get(a.id)).toBeNull();
    expect(await repo.get(b.id)).not.toBeNull();
    const docs = await t.db.query('SELECT board_id FROM board_documents');
    expect(docs.rows).toEqual([{ board_id: b.id }]);
  });

  describe('list', () => {
    it('is newest-first, paginated by keyset cursor, and never loses or repeats rows', async () => {
      for (let i = 0; i < 7; i++) await blank(`Board ${i}`);
      const seen: string[] = [];
      let cursor: string | undefined;
      let pages = 0;
      do {
        const page = await repo.list({ limit: 3, ...(cursor && { cursor }) });
        seen.push(...page.items.map((b) => b.id));
        cursor = page.nextCursor ?? undefined;
        pages++;
      } while (cursor);
      expect(pages).toBe(3);
      expect(new Set(seen).size).toBe(7);
      const all = (await repo.list({ limit: 100 })).items.map((b) => b.id);
      expect(seen).toEqual(all);
      expect((await repo.list({ limit: 100 })).items.map((b) => b.title)[0]).toBe('Board 6');
    });

    it('breaks timestamp ties by id so paging stays deterministic', async () => {
      await t.db.query(`
        INSERT INTO boards (id, title, updated_at)
        SELECT 'tie-board-' || g, 'Tie ' || g, '2026-01-01T00:00:00Z' FROM generate_series(1, 5) g`);
      await t.db.query(
        `INSERT INTO board_documents (board_id, format, state, object_count)
         SELECT id, 'yjs-v1', '\\x0000', 0 FROM boards`,
      );
      const p1 = await repo.list({ limit: 2 });
      const p2 = await repo.list({ limit: 2, cursor: p1.nextCursor! });
      const p3 = await repo.list({ limit: 2, cursor: p2.nextCursor! });
      expect([...p1.items, ...p2.items, ...p3.items].map((b) => b.id)).toEqual([
        'tie-board-5',
        'tie-board-4',
        'tie-board-3',
        'tie-board-2',
        'tie-board-1',
      ]);
      expect(p3.nextCursor).toBeNull();
    });

    it('searches titles case-insensitively, treating % and _ literally, and still paginates', async () => {
      await blank('Quarterly Roadmap');
      await blank('roadmap draft');
      await blank('100% done');
      await blank('snake_case');
      await blank('snakeXcase');
      const titles = async (q: string) =>
        (await repo.list({ limit: 10, q })).items.map((b) => b.title);
      expect((await titles('ROADMAP')).sort()).toEqual(['Quarterly Roadmap', 'roadmap draft']);
      expect(await titles('100%')).toEqual(['100% done']);
      expect(await titles('snake_case')).toEqual(['snake_case']); // "_" is not a wildcard
      expect(await titles('%')).toEqual(['100% done']);
      expect(await titles('nothing matches')).toEqual([]);
      const p1 = await repo.list({ limit: 1, q: 'roadmap' });
      expect(p1.nextCursor).not.toBeNull();
      const p2 = await repo.list({ limit: 1, q: 'roadmap', cursor: p1.nextCursor! });
      expect([...p1.items, ...p2.items].map((b) => b.title).sort()).toEqual([
        'Quarterly Roadmap',
        'roadmap draft',
      ]);
    });

    it('does not select document content', async () => {
      await blank('x');
      const { items } = await repo.list({ limit: 5 });
      expect(Object.keys(items[0]!).sort()).toEqual([
        'createdAt',
        'id',
        'kind',
        'objectCount',
        'revision',
        'title',
        'updatedAt',
      ]);
    });

    it('rejects a forged cursor', async () => {
      await expect(repo.list({ limit: 5, cursor: 'garbage' })).rejects.toBeInstanceOf(
        InvalidCursorError,
      );
      await expect(
        repo.list({
          limit: 5,
          cursor: encodeCursor("2026-01-01T00:00:00.000000Z'; DROP TABLE boards;--", 'x'),
        }),
      ).rejects.toBeInstanceOf(InvalidCursorError);
    });
  });
});
