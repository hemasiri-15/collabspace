import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { BoardDoc } from '@collabspace/collaboration';
import { LIMITS } from '@collabspace/shared';
import * as Y from 'yjs';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { isSchemaCurrent, migrate, MIGRATIONS_DIR } from '../db/migrate';
import { createPool } from '../db/pool';
import { createLogger } from '../logger';
import { bulkDoc } from '../testing/bulk';
import {
  ALL_OBJECTS,
  buildDoc,
  createTestDatabase,
  toBase64,
  type TestDatabase,
} from '../testing/testDb';
import { PgBoardRepository } from './repository';
import { BoardService } from './service';

const logger = createLogger({ LOG_LEVEL: 'silent', NODE_ENV: 'test' });
let t: TestDatabase;
let server: Server;
let base: string;

async function listen(db = t.db): Promise<{ server: Server; base: string }> {
  const s = createServer(
    createApp({
      logger,
      boards: new BoardService(new PgBoardRepository(db)),
      checks: {
        database: async () => !!(await db.query('SELECT 1')),
        migrations: () => isSchemaCurrent(db),
      },
    }),
  );
  await new Promise<void>((r) => s.listen(0, '127.0.0.1', r));
  return { server: s, base: `http://127.0.0.1:${(s.address() as AddressInfo).port}` };
}

beforeAll(async () => {
  t = await createTestDatabase();
  ({ server, base } = await listen());
});
afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  await t.drop();
});
beforeEach(async () => {
  await t.db.query('DELETE FROM boards');
});

interface Res {
  status: number;
  body: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}
async function call(method: string, path: string, body?: unknown, root = base): Promise<Res> {
  const res = await fetch(`${root}${path}`, {
    method,
    headers: body === undefined ? {} : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
}
const doc = (d: BoardDoc) => ({ format: 'yjs-v1', state: toBase64(d) });

describe('POST /api/v1/boards', () => {
  it('creates an empty board with defaults', async () => {
    const r = await call('POST', '/api/v1/boards');
    expect(r.status).toBe(201);
    expect(r.body.board).toMatchObject({
      title: 'Untitled board',
      kind: 'whiteboard',
      revision: 0,
      objectCount: 0,
    });
    const got = await call('GET', `/api/v1/boards/${r.body.board.id}`);
    expect(got.status).toBe(200);
    expect(got.body.document.format).toBe('yjs-v1');
  });

  it('creates from an initial document and returns it unchanged on load', async () => {
    const source = buildDoc();
    const created = await call('POST', '/api/v1/boards', {
      title: '  Spaced  ',
      document: doc(source),
    });
    expect(created.body.board).toMatchObject({ title: 'Spaced', objectCount: ALL_OBJECTS.length });
    const loaded = await call('GET', `/api/v1/boards/${created.body.board.id}`);
    const restored = new BoardDoc();
    restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
    expect(restored.getObjects()).toEqual(source.getObjects());
  });

  it.each([
    ['unsupported kind', { kind: 'slides' }],
    ['unknown kind', { kind: 'website' }],
    ['unknown field (owner)', { title: 'x', ownerId: 'someone' }],
    ['empty title', { title: '   ' }],
    ['title too long', { title: 'x'.repeat(121) }],
    ['non-string title', { title: 5 }],
    ['wrong format', { document: { format: 'json', state: '' } }],
    ['non-base64 state', { document: { format: 'yjs-v1', state: '***' } }],
  ])('rejects %s', async (_name, body) => {
    const r = await call('POST', '/api/v1/boards', body);
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('validation_failed');
  });

  it('rejects malformed JSON and a corrupt document without leaking internals', async () => {
    const bad = await call('POST', '/api/v1/boards', '{nope');
    expect(bad.status).toBe(400);
    const corrupt = await call('POST', '/api/v1/boards', {
      document: { format: 'yjs-v1', state: Buffer.from('not yjs at all').toString('base64') },
    });
    expect(corrupt.status).toBe(422);
    expect(corrupt.body.error.code).toBe('invalid_document');
    expect((await call('GET', '/api/v1/boards')).body.items).toHaveLength(0);
  });
});

describe('project kinds', () => {
  const page = { width: 1080, height: 1080, background: '#ffffff', label: 'Instagram post' };
  const text = {
    type: 'text' as const,
    x: 10,
    y: 10,
    width: 200,
    height: 40,
    text: 'Hello',
    fontSize: 32,
    color: 'auto',
  };
  const design = () => {
    const d = new BoardDoc();
    d.setPage(page);
    d.add(text);
    return d;
  };
  const deck = () => {
    const d = new BoardDoc();
    d.setPage({ ...page, width: 1920, height: 1080 });
    const a = d.addSlide();
    const b = d.addSlide();
    d.add(text, { id: 'obj-a' });
    d.update('obj-a', { slide: a });
    d.add(text, { id: 'obj-b' });
    d.update('obj-b', { slide: b });
    return d;
  };

  it('creates, lists, loads and saves a design, keeping its page', async () => {
    const created = await call('POST', '/api/v1/boards', {
      title: 'Poster',
      kind: 'design',
      document: doc(design()),
    });
    expect(created.status).toBe(201);
    expect(created.body.board).toMatchObject({ kind: 'design', objectCount: 1 });
    const id = created.body.board.id;
    const list = await call('GET', '/api/v1/boards');
    expect(list.body.items.find((b: { id: string }) => b.id === id).kind).toBe('design');
    const loaded = await call('GET', `/api/v1/boards/${id}`);
    const restored = new BoardDoc();
    restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
    expect(restored.getPage()).toEqual(page);
    // An edit saved over REST keeps the page and bumps the revision.
    restored.add({ ...text, text: 'More' });
    const saved = await call('PUT', `/api/v1/boards/${id}/document`, {
      baseRevision: 0,
      document: doc(restored),
    });
    expect(saved.status).toBe(200);
    expect(saved.body.board).toMatchObject({ kind: 'design', objectCount: 2, revision: 1 });
  });

  it('creates a presentation with independent slides and loads them back in order', async () => {
    const source = deck();
    const created = await call('POST', '/api/v1/boards', {
      kind: 'presentation',
      document: doc(source),
    });
    expect(created.status).toBe(201);
    expect(created.body.board.kind).toBe('presentation');
    const loaded = await call('GET', `/api/v1/boards/${created.body.board.id}`);
    const restored = new BoardDoc();
    restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
    expect(restored.getSlideIds()).toEqual(source.getSlideIds());
    expect(restored.getObjectsForSlide(source.getSlideIds()[1]!).map((o) => o.id)).toEqual([
      'obj-b',
    ]);
  });

  it.each([
    ['a design without a document', { kind: 'design' }],
    ['a presentation without a document', { kind: 'presentation' }],
  ])('rejects %s', async (_n, body) => {
    const r = await call('POST', '/api/v1/boards', body);
    expect(r.status).toBe(400);
    expect(r.body.error.code).toBe('validation_failed');
  });

  it('rejects a design with no page and a presentation with no slides or orphan objects', async () => {
    const noPage = new BoardDoc();
    noPage.add(text);
    let r = await call('POST', '/api/v1/boards', { kind: 'design', document: doc(noPage) });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('invalid_document');

    const noSlides = new BoardDoc();
    noSlides.setPage(page);
    r = await call('POST', '/api/v1/boards', { kind: 'presentation', document: doc(noSlides) });
    expect(r.status).toBe(422);

    const orphan = deck();
    orphan.add(text, { id: 'loose' });
    r = await call('POST', '/api/v1/boards', { kind: 'presentation', document: doc(orphan) });
    expect(r.status).toBe(422);
    expect(r.body.error.message).toMatch(/belong to any slide/i);
    expect((await call('GET', '/api/v1/boards')).body.items).toHaveLength(0);
  });

  it('still opens a whiteboard that has no page or slides (legacy documents)', async () => {
    const w = new BoardDoc();
    w.add(text);
    const created = await call('POST', '/api/v1/boards', { document: doc(w) });
    expect(created.body.board.kind).toBe('whiteboard');
    expect((await call('GET', `/api/v1/boards/${created.body.board.id}`)).status).toBe(200);
  });

  describe('workspaces', () => {
    const ref = {
      type: 'projectRef' as const,
      x: 40,
      y: 60,
      width: 320,
      height: 240,
      boardId: 'target-board-001',
      title: 'Roadmap',
      projectKind: 'whiteboard',
    };

    it('creates a workspace, keeps its project references through save and reload', async () => {
      const w = new BoardDoc();
      w.add(ref);
      const created = await call('POST', '/api/v1/boards', {
        title: 'Studio',
        kind: 'workspace',
        document: doc(w),
      });
      expect(created.status).toBe(201);
      expect(created.body.board).toMatchObject({ kind: 'workspace', objectCount: 1 });
      const id = created.body.board.id;
      const loaded = await call('GET', `/api/v1/boards/${id}`);
      const restored = new BoardDoc();
      restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
      expect(restored.getObjects()[0]).toMatchObject(ref);
      // Moving a card is an ordinary save and the reference to the other project stays stable.
      restored.update(restored.getObjects()[0]!.id, { x: 500 });
      const saved = await call('PUT', `/api/v1/boards/${id}/document`, {
        baseRevision: 0,
        document: doc(restored),
      });
      expect(saved.status).toBe(200);
      const again = new BoardDoc();
      again.applyUpdate(
        new Uint8Array(
          Buffer.from((await call('GET', `/api/v1/boards/${id}`)).body.document.state, 'base64'),
        ),
      );
      expect(again.getObjects()[0]).toMatchObject({ x: 500, boardId: 'target-board-001' });
    });

    it('refuses project references on any other kind of project', async () => {
      const w = new BoardDoc();
      w.add(ref);
      const r = await call('POST', '/api/v1/boards', { document: doc(w) });
      expect(r.status).toBe(422);
      expect(r.body.error.code).toBe('invalid_document');
    });

    it('rejects a hostile client that writes a malformed board id straight into the document', async () => {
      // BoardDoc itself refuses such an update, so craft the bytes the way an attacker would.
      const ydoc = new Y.Doc();
      const bad = new Y.Map<unknown>();
      for (const [k, v] of Object.entries({ ...ref, z: 1, boardId: '../etc/passwd' }))
        bad.set(k, v);
      ydoc.getMap<Y.Map<unknown>>('objects').set('badref', bad);
      const state = Buffer.from(Y.encodeStateAsUpdate(ydoc)).toString('base64');
      const r = await call('POST', '/api/v1/boards', {
        kind: 'workspace',
        document: { format: 'yjs-v1', state },
      });
      expect(r.status).toBe(422);
      expect(r.body.error.code).toBe('invalid_document');
    });
  });

  it('refuses a save whose snapshot is not a sound design, and keeps the stored page', async () => {
    const created = await call('POST', '/api/v1/boards', {
      kind: 'design',
      document: doc(design()),
    });
    const id = created.body.board.id;
    const stripped = new BoardDoc();
    stripped.add(text);
    const r = await call('PUT', `/api/v1/boards/${id}/document`, {
      baseRevision: 0,
      document: doc(stripped),
    });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('invalid_document');
    const loaded = await call('GET', `/api/v1/boards/${id}`);
    const restored = new BoardDoc();
    restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
    expect(restored.getPage()).toEqual(page);
    expect(loaded.body.board.revision).toBe(0);
  });
});

describe('forward compatibility over the REST API', () => {
  it('stores and returns objects of an unknown type and unknown fields untouched', async () => {
    const d = buildDoc();
    d.doc.transact(() => {
      const objects = d.doc.getMap<Y.Map<unknown>>('objects');
      const future = new Y.Map<unknown>();
      future.set('type', 'hologram');
      future.set('intensity', 0.8);
      objects.set('future-object', future);
      const first = [...objects.keys()].find((k) => k !== 'future-object')!;
      objects.get(first)!.set('futureTint', '#f00');
    });
    const created = await call('POST', '/api/v1/boards', {
      title: 'From a newer build',
      document: doc(d),
    });
    expect(created.status).toBe(201);
    const id = created.body.board.id;
    const loaded = await call('GET', `/api/v1/boards/${id}`);
    expect(loaded.status).toBe(200);
    const restored = new BoardDoc();
    restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
    const objects = restored.doc.getMap<Y.Map<unknown>>('objects');
    expect(objects.get('future-object')?.toJSON()).toMatchObject({
      type: 'hologram',
      intensity: 0.8,
    });
    expect(
      [...objects.values()].some(
        (m) => (m.toJSON() as { futureTint?: string }).futureTint === '#f00',
      ),
    ).toBe(true);
    expect(restored.invalidIds.size).toBe(0);

    // A later ordinary save (an edit to a known object) keeps them as well.
    restored.update(restored.getObjects()[0]!.id, { x: 123 });
    const saved = await call('PUT', `/api/v1/boards/${id}/document`, {
      baseRevision: 0,
      document: doc(restored),
    });
    expect(saved.status).toBe(200);
    const again = await call('GET', `/api/v1/boards/${id}`);
    const final = new BoardDoc();
    final.applyUpdate(new Uint8Array(Buffer.from(again.body.document.state, 'base64')));
    expect(final.doc.getMap<Y.Map<unknown>>('objects').has('future-object')).toBe(true);
  });
});

describe('aggregate limit on unknown-type objects over the REST API', () => {
  const withBulky = (count: number) => {
    const d = buildDoc();
    d.doc.transact(() => {
      const objects = d.doc.getMap<Y.Map<unknown>>('objects');
      for (let i = 0; i < count; i++) {
        const m = new Y.Map<unknown>();
        m.set('type', 'hologram');
        m.set('payload', 'x'.repeat(30_000));
        objects.set(`future-${i}`, m);
      }
    });
    return d;
  };

  it('stores a document that stays below the limit, unknown objects included', async () => {
    const created = await call('POST', '/api/v1/boards', {
      title: 'Below the limit',
      document: doc(withBulky(60)),
    });
    expect(created.status).toBe(201);
    const loaded = await call('GET', `/api/v1/boards/${created.body.board.id}`);
    const restored = new BoardDoc();
    restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
    expect(restored.foreignIds.size).toBe(60);
  });

  it('rejects a new document over the limit with 422 and creates nothing', async () => {
    const before = await call('GET', '/api/v1/boards?limit=50');
    const r = await call('POST', '/api/v1/boards', {
      title: 'Over the limit',
      document: doc(withBulky(70)),
    });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('invalid_document');
    const after = await call('GET', '/api/v1/boards?limit=50');
    expect(after.body.items).toHaveLength(before.body.items.length);
  });

  it('rejects a save that would push a stored board over the limit and leaves it unchanged', async () => {
    const created = await call('POST', '/api/v1/boards', {
      title: 'Grows too much',
      document: doc(withBulky(60)),
    });
    const id = created.body.board.id;
    const grown = new BoardDoc();
    grown.applyUpdate(withBulky(60).encodeState());
    grown.doc.transact(() => {
      const objects = grown.doc.getMap<Y.Map<unknown>>('objects');
      for (let i = 0; i < 20; i++) {
        const m = new Y.Map<unknown>();
        m.set('type', 'hologram');
        m.set('payload', 'y'.repeat(30_000));
        objects.set(`more-${i}`, m);
      }
    });
    const r = await call('PUT', `/api/v1/boards/${id}/document`, {
      baseRevision: 0,
      document: doc(grown),
    });
    expect(r.status).toBe(422);
    const loaded = await call('GET', `/api/v1/boards/${id}`);
    expect(loaded.body.board.revision).toBe(0);
    const restored = new BoardDoc();
    restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
    expect(restored.foreignIds.size).toBe(60);
  });
});

describe('total object limit over the REST API', { timeout: 60_000 }, () => {
  const MAX = LIMITS.maxObjectsPerBoard;
  const count = async () => (await call('GET', '/api/v1/boards?limit=100')).body.items.length;

  it('creates a board at exactly the limit and refuses one above it, creating nothing', async () => {
    const ok = await call('POST', '/api/v1/boards', {
      title: 'At limit',
      document: doc(bulkDoc(MAX)),
    });
    expect(ok.status).toBe(201);
    expect(ok.body.board.objectCount).toBe(MAX);

    const before = await count();
    const r = await call('POST', '/api/v1/boards', {
      title: 'Over',
      document: doc(bulkDoc(MAX + 1)),
    });
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('invalid_document');
    expect(r.body.error.details).toEqual({ maxObjects: MAX });
    expect(JSON.stringify(r.body)).not.toMatch(/stack|SELECT|INSERT|at .*\.ts/);
    expect(await count()).toBe(before);
  });

  it('counts unknown-type objects towards the limit', async () => {
    const fits = await call('POST', '/api/v1/boards', {
      title: 'Mixed, at limit',
      document: doc(bulkDoc(MAX - 5, 5)),
    });
    expect(fits.status).toBe(201);
    const over = await call('POST', '/api/v1/boards', {
      title: 'Mixed, over',
      document: doc(bulkDoc(MAX - 5, 6)),
    });
    expect(over.status).toBe(422);
  });

  it('refuses a save whose merge with the stored board is over the limit, leaving it unchanged', async () => {
    const created = await call('POST', '/api/v1/boards', {
      title: 'Half full',
      document: doc(bulkDoc(MAX / 2 + 1, 0, 's')),
    });
    const id = created.body.board.id;
    const r = await call('PUT', `/api/v1/boards/${id}/document`, {
      baseRevision: 0,
      document: doc(bulkDoc(MAX / 2, 0, 'i')), // valid on its own; the union is MAX + 1
    });
    expect(r.status).toBe(422);
    const loaded = await call('GET', `/api/v1/boards/${id}`);
    expect(loaded.body.board.revision).toBe(0);
    expect(loaded.body.board.objectCount).toBe(MAX / 2 + 1);
    const restored = new BoardDoc();
    restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
    expect(restored.totalObjects).toBe(MAX / 2 + 1);

    // A save that lands exactly on the limit is accepted.
    const exact = await call('PUT', `/api/v1/boards/${id}/document`, {
      baseRevision: 0,
      document: doc(bulkDoc(MAX / 2 - 1, 0, 'i')),
    });
    expect(exact.status).toBe(200);
    expect(exact.body.board.objectCount).toBe(MAX);
  });
});

describe('GET /api/v1/boards', () => {
  it('lists summaries only, paginated, newest first', async () => {
    for (let i = 0; i < 5; i++) await call('POST', '/api/v1/boards', { title: `B${i}` });
    const p1 = await call('GET', '/api/v1/boards?limit=2');
    expect(p1.body.items.map((b: { title: string }) => b.title)).toEqual(['B4', 'B3']);
    expect(p1.body.items[0].document).toBeUndefined();
    const p2 = await call('GET', `/api/v1/boards?limit=2&cursor=${p1.body.nextCursor}`);
    expect(p2.body.items.map((b: { title: string }) => b.title)).toEqual(['B2', 'B1']);
    const p3 = await call('GET', `/api/v1/boards?limit=2&cursor=${p2.body.nextCursor}`);
    expect(p3.body.items.map((b: { title: string }) => b.title)).toEqual(['B0']);
    expect(p3.body.nextCursor).toBeNull();
  });

  it('validates limit and cursor', async () => {
    expect((await call('GET', '/api/v1/boards?limit=0')).status).toBe(400);
    expect((await call('GET', '/api/v1/boards?limit=1000')).status).toBe(400);
    expect((await call('GET', '/api/v1/boards?limit=abc')).status).toBe(400);
    const bad = await call('GET', '/api/v1/boards?cursor=forged');
    expect(bad.status).toBe(400);
  });
});

describe('GET /api/v1/boards?q=', () => {
  it('filters by title and rejects an over-long query', async () => {
    for (const title of ['Alpha plan', 'Beta plan', 'Gamma']) {
      await fetch(`${base}/api/v1/boards`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ title }),
      });
    }
    const res = await fetch(`${base}/api/v1/boards?q=plan`);
    const body = (await res.json()) as { items: Array<{ title: string }> };
    expect(body.items.map((b) => b.title).sort()).toEqual(['Alpha plan', 'Beta plan']);
    expect((await fetch(`${base}/api/v1/boards?q=${'x'.repeat(101)}`)).status).toBe(400);
  });
});

describe('GET /api/v1/boards/:id', () => {
  it('returns a structured 404 for a missing board and 400 for a malformed id', async () => {
    const missing = await call('GET', '/api/v1/boards/does-not-exist-1');
    expect(missing.status).toBe(404);
    expect(missing.body.error).toMatchObject({ code: 'not_found' });
    const malformed = await call('GET', '/api/v1/boards/bad%20id!');
    expect(malformed.status).toBe(400);
    expect(malformed.body.error.code).toBe('validation_failed');
  });

  it('refuses to serve a stored document it cannot read', async () => {
    const { body } = await call('POST', '/api/v1/boards', { title: 'Corrupt me' });
    await t.db.query(
      "UPDATE board_documents SET state = '\\xdeadbeefdeadbeef' WHERE board_id = $1",
      [body.board.id],
    );
    const r = await call('GET', `/api/v1/boards/${body.board.id}`);
    expect(r.status).toBe(422);
    expect(r.body.error.code).toBe('unsupported_document');
    await t.db.query('UPDATE board_documents SET schema_version = 2 WHERE board_id = $1', [
      body.board.id,
    ]);
    expect((await call('GET', `/api/v1/boards/${body.board.id}`)).body.error.code).toBe(
      'unsupported_document',
    );
    await t.db.query('UPDATE board_documents SET schema_version = 1 WHERE board_id = $1', [
      body.board.id,
    ]);
    await t.db.query("UPDATE board_documents SET format = 'yjs-v2' WHERE board_id = $1", [
      body.board.id,
    ]);
    expect((await call('GET', `/api/v1/boards/${body.board.id}`)).body.error.code).toBe(
      'unsupported_document',
    );
  });
});

describe('PATCH /api/v1/boards/:id', () => {
  it('renames and bumps updatedAt', async () => {
    const { body } = await call('POST', '/api/v1/boards', { title: 'Old' });
    await new Promise((r) => setTimeout(r, 5));
    const r = await call('PATCH', `/api/v1/boards/${body.board.id}`, { title: 'New name' });
    expect(r.status).toBe(200);
    expect(r.body.board.title).toBe('New name');
    expect(r.body.board.updatedAt > body.board.updatedAt).toBe(true);
  });

  it('only allows the title: no other columns can be set', async () => {
    const { body } = await call('POST', '/api/v1/boards', { title: 'Safe' });
    for (const evil of [
      { title: 'x', owner_id: 'attacker' },
      { title: 'x', id: 'another-id-12' },
      { title: 'x', revision: 99 },
      { revision: 99 },
      {},
    ]) {
      const r = await call('PATCH', `/api/v1/boards/${body.board.id}`, evil);
      expect(r.status).toBe(400);
    }
    const { rows } = await t.db.query('SELECT owner_id, id FROM boards');
    expect(rows).toEqual([{ owner_id: null, id: body.board.id }]);
  });

  it('404s for a missing board', async () => {
    expect((await call('PATCH', '/api/v1/boards/missing-board-1', { title: 'x' })).status).toBe(
      404,
    );
  });
});

describe('PUT /api/v1/boards/:id/document', () => {
  it('saves, returns the new revision and persists the content', async () => {
    const { body } = await call('POST', '/api/v1/boards');
    const id = body.board.id;
    const d = buildDoc();
    const saved = await call('PUT', `/api/v1/boards/${id}/document`, {
      baseRevision: 0,
      document: doc(d),
    });
    expect(saved.status).toBe(200);
    expect(saved.body.board).toMatchObject({ revision: 1, objectCount: ALL_OBJECTS.length });
    const loaded = await call('GET', `/api/v1/boards/${id}`);
    expect(loaded.body.board.revision).toBe(1);
    const restored = new BoardDoc();
    restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
    expect(restored.getObjects()).toEqual(d.getObjects());
  });

  it('returns 409 with the current revision for a stale write and keeps newer content', async () => {
    const { body } = await call('POST', '/api/v1/boards');
    const id = body.board.id;
    const newer = buildDoc();
    await call('PUT', `/api/v1/boards/${id}/document`, { baseRevision: 0, document: doc(newer) });
    const stale = await call('PUT', `/api/v1/boards/${id}/document`, {
      baseRevision: 0,
      document: doc(new BoardDoc()),
    });
    expect(stale.status).toBe(409);
    expect(stale.body.error).toMatchObject({
      code: 'revision_conflict',
      details: { currentRevision: 1 },
    });
    expect((await call('GET', `/api/v1/boards/${id}`)).body.board.objectCount).toBe(
      ALL_OBJECTS.length,
    );
  });

  it('rejects invalid documents, bad bodies and unknown boards', async () => {
    const { body } = await call('POST', '/api/v1/boards');
    const url = `/api/v1/boards/${body.board.id}/document`;
    const garbage = { format: 'yjs-v1', state: Buffer.from('junk bytes here').toString('base64') };
    expect((await call('PUT', url, { baseRevision: 0, document: garbage })).status).toBe(422);
    expect((await call('PUT', url, { document: doc(buildDoc()) })).status).toBe(400); // no baseRevision
    expect((await call('PUT', url, { baseRevision: -1, document: doc(buildDoc()) })).status).toBe(
      400,
    );
    expect(
      (await call('PUT', url, { baseRevision: 0, document: doc(buildDoc()), extra: 1 })).status,
    ).toBe(400);
    expect(
      (
        await call('PUT', '/api/v1/boards/missing-board-1/document', {
          baseRevision: 0,
          document: doc(buildDoc()),
        })
      ).status,
    ).toBe(404);
    expect((await call('GET', `/api/v1/boards/${body.board.id}`)).body.board.revision).toBe(0);
  });

  it('rejects documents over the size limit with 413', async () => {
    const { body } = await call('POST', '/api/v1/boards');
    const huge = { format: 'yjs-v1', state: 'A'.repeat(6 * 1024 * 1024) };
    const r = await call('PUT', `/api/v1/boards/${body.board.id}/document`, {
      baseRevision: 0,
      document: huge,
    });
    expect(r.status).toBe(413);
  });
});

describe('DELETE /api/v1/boards/:id', () => {
  it('deletes only the target, then 404s', async () => {
    const a = (await call('POST', '/api/v1/boards', { title: 'A' })).body.board.id;
    const b = (await call('POST', '/api/v1/boards', { title: 'B' })).body.board.id;
    expect((await call('DELETE', `/api/v1/boards/${a}`)).status).toBe(204);
    expect((await call('GET', `/api/v1/boards/${a}`)).status).toBe(404);
    expect((await call('DELETE', `/api/v1/boards/${a}`)).status).toBe(404);
    expect((await call('GET', `/api/v1/boards/${b}`)).status).toBe(200);
  });
});

describe('restart durability', () => {
  it('serves the last saved state from a brand-new server and pool', async () => {
    const { body } = await call('POST', '/api/v1/boards', { title: 'Survivor' });
    const d = buildDoc();
    await call('PUT', `/api/v1/boards/${body.board.id}/document`, {
      baseRevision: 0,
      document: doc(d),
    });

    // "Restart": a different pool and app instance, same database.
    const pool2 = createPool(t.url, logger, { max: 2 });
    const second = await listen(pool2);
    try {
      const loaded = await call('GET', `/api/v1/boards/${body.board.id}`, undefined, second.base);
      expect(loaded.body.board).toMatchObject({ title: 'Survivor', revision: 1 });
      const restored = new BoardDoc();
      restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
      expect(restored.getObjects()).toEqual(d.getObjects());
    } finally {
      await new Promise<void>((r) => second.server.close(() => r()));
      await pool2.end();
    }
  });
});

describe('readiness and database failure', () => {
  let extra: Server | undefined;
  afterEach(() => new Promise<void>((r) => (extra ? extra.close(() => r()) : r())));

  it('is ready when PostgreSQL answers and the schema is current', async () => {
    const r = await call('GET', '/readyz');
    expect(r.status).toBe(200);
    expect(r.body.checks).toEqual({ database: 'up', migrations: 'up' });
  });

  it('keeps /healthz green but /readyz 503 and the API 503 when PostgreSQL is unreachable', async () => {
    const dead = createPool('postgres://nobody:secret-password@127.0.0.1:1/nope', logger, {
      max: 1,
    });
    const s = await listen(dead);
    extra = s.server;
    expect((await call('GET', '/healthz', undefined, s.base)).status).toBe(200);
    const ready = await call('GET', '/readyz', undefined, s.base);
    expect(ready.status).toBe(503);
    expect(ready.body.checks.database).toBe('down');
    const api = await call('GET', '/api/v1/boards', undefined, s.base);
    expect(api.status).toBe(503);
    expect(api.body.error.code).toBe('database_unavailable');
    expect(JSON.stringify(api.body)).not.toMatch(
      /secret-password|127\.0\.0\.1|ECONNREFUSED|nobody/,
    );
    await dead.end();
  });

  it('is not ready when migrations are pending and the API says so safely', async () => {
    const fresh = await createTestDatabase({ migrate: false });
    const s = await listen(fresh.db);
    extra = s.server;
    try {
      const ready = await call('GET', '/readyz', undefined, s.base);
      expect(ready.status).toBe(503);
      const api = await call('GET', '/api/v1/boards', undefined, s.base);
      expect(api.status).toBe(503);
      expect(api.body.error.code).toBe('database_not_migrated');
      expect(JSON.stringify(api.body)).not.toMatch(/relation|boards"|SELECT/i);
    } finally {
      await new Promise<void>((r) => s.server.close(() => r()));
      extra = undefined;
      await fresh.drop();
    }
  });
});

describe('a database that is one migration behind (stopped at 0004)', () => {
  let old: TestDatabase;
  let oldServer: Server;
  let oldBase: string;
  let migrationsDir: string;

  beforeAll(async () => {
    old = await createTestDatabase({ migrate: false });
    // The shipped migrations without 0005, as the database was before it was applied.
    const dir = (migrationsDir = await mkdtemp(path.join(os.tmpdir(), 'migrations-0004-')));
    for (const f of (await readdir(MIGRATIONS_DIR)).filter(
      (n) => n.endsWith('.sql') && n.slice(0, 4) <= '0004',
    ))
      await writeFile(path.join(dir, f), await readFile(path.join(MIGRATIONS_DIR, f), 'utf8'));
    await migrate(old.db, dir);
    ({ server: oldServer, base: oldBase } = await listen(old.db));
  });
  afterAll(async () => {
    await new Promise<void>((r) => oldServer.close(() => r()));
    await old.drop();
    await rm(migrationsDir, { recursive: true, force: true });
  });

  const page = { width: 1080, height: 1080, background: '#ffffff', label: 'Instagram post' };
  const text = {
    type: 'text' as const,
    x: 10,
    y: 10,
    width: 200,
    height: 40,
    text: 'Hello',
    fontSize: 32,
    color: 'auto',
  };

  it('answers workspace creation with a safe 503 that says to migrate, and stores nothing', async () => {
    const w = new BoardDoc();
    w.add({
      type: 'projectRef',
      x: 0,
      y: 0,
      width: 320,
      height: 240,
      boardId: 'target-board-001',
      title: 'Roadmap',
    });
    const r = await call(
      'POST',
      '/api/v1/boards',
      { title: 'Untitled workspace', kind: 'workspace', document: doc(w) },
      oldBase,
    );
    expect(r.status).toBe(503);
    expect(r.body.error.code).toBe('database_not_migrated');
    expect(r.body.error.message).toContain('pnpm db:migrate');
    expect(JSON.stringify(r.body)).not.toMatch(/boards_kind_check|violates|INSERT|23514/i);
    const { rows } = await old.db.query('SELECT count(*)::int AS n FROM boards');
    expect(rows[0].n).toBe(0);
  });

  it('still creates, lists, loads and saves whiteboards, designs and presentations', async () => {
    const wb = await call('POST', '/api/v1/boards', { title: 'WB' }, oldBase);
    expect(wb.status).toBe(201);
    expect(wb.body.board.kind).toBe('whiteboard');

    const d = new BoardDoc();
    d.setPage(page);
    d.add(text);
    const design = await call(
      'POST',
      '/api/v1/boards',
      { title: 'Poster', kind: 'design', document: doc(d) },
      oldBase,
    );
    expect(design.status).toBe(201);

    const deck = new BoardDoc();
    deck.setPage({ ...page, width: 1920 });
    const a = deck.addSlide();
    deck.add(text, { id: 'obj-a' });
    deck.update('obj-a', { slide: a });
    const pres = await call(
      'POST',
      '/api/v1/boards',
      { title: 'Deck', kind: 'presentation', document: doc(deck) },
      oldBase,
    );
    expect(pres.status).toBe(201);

    const list = await call('GET', '/api/v1/boards', undefined, oldBase);
    expect(list.status).toBe(200);
    expect(list.body.items.map((b: { kind: string }) => b.kind).sort()).toEqual([
      'design',
      'presentation',
      'whiteboard',
    ]);

    const loaded = await call('GET', `/api/v1/boards/${design.body.board.id}`, undefined, oldBase);
    expect(loaded.status).toBe(200);
    const restored = new BoardDoc();
    restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
    restored.add({ ...text, text: 'More' });
    const saved = await call(
      'PUT',
      `/api/v1/boards/${design.body.board.id}/document`,
      { baseRevision: 0, document: doc(restored) },
      oldBase,
    );
    expect(saved.status).toBe(200);
    expect(saved.body.board).toMatchObject({ kind: 'design', objectCount: 2, revision: 1 });
  });
});

describe('rotation and opacity over the REST API', () => {
  it('stores, returns and re-saves rotation and opacity, and legacy objects stay legacy', async () => {
    const d = buildDoc();
    const legacyId = d.getObjects()[0]!.id;
    const styled = d.add({
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 80,
      height: 40,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 1,
      rotation: -135.5,
      opacity: 0.3,
    });
    const created = await call('POST', '/api/v1/boards', { title: 'Rotated', document: doc(d) });
    expect(created.status).toBe(201);
    const id = created.body.board.id;
    const loaded = await call('GET', `/api/v1/boards/${id}`);
    const restored = new BoardDoc();
    restored.applyUpdate(new Uint8Array(Buffer.from(loaded.body.document.state, 'base64')));
    expect(restored.invalidIds.size).toBe(0);
    expect(restored.getObject(styled.id)).toMatchObject({ rotation: -135.5, opacity: 0.3 });
    const legacy = restored.doc.getMap<Y.Map<unknown>>('objects').get(legacyId)!.toJSON();
    expect('rotation' in legacy).toBe(false);
    expect('opacity' in legacy).toBe(false);

    restored.update(styled.id, { rotation: 90 });
    const saved = await call('PUT', `/api/v1/boards/${id}/document`, {
      baseRevision: 0,
      document: doc(restored),
    });
    expect(saved.status).toBe(200);
    const again = await call('GET', `/api/v1/boards/${id}`);
    const final = new BoardDoc();
    final.applyUpdate(new Uint8Array(Buffer.from(again.body.document.state, 'base64')));
    expect(final.getObject(styled.id)).toMatchObject({ rotation: 90, opacity: 0.3 });
  });
});
