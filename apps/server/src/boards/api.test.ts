import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import { BoardDoc } from '@collabspace/collaboration';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { isSchemaCurrent } from '../db/migrate';
import { createPool } from '../db/pool';
import { createLogger } from '../logger';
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
const editorTokens = new Map<string, string>();

async function call(method: string, path: string, body?: unknown, root = base): Promise<Res> {
  const boardId = path.match(/^\/api\/v1\/boards\/([^/?]+)/)?.[1];
  const token = boardId ? (editorTokens.get(decodeURIComponent(boardId)) ?? 'x'.repeat(43)) : undefined;
  const res = await fetch(`${root}${path}`, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body),
  });
  const text = await res.text();
  const responseBody = text ? JSON.parse(text) : null;
  if (method === 'POST' && path === '/api/v1/boards' && responseBody?.board?.id && responseBody?.editorToken) {
    editorTokens.set(responseBody.board.id, responseBody.editorToken);
  }
  return { status: res.status, body: responseBody };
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
describe('DELETE /api/v1/boards/:id/shares', () => {
  it('allows editors to revoke viewer links and rejects viewer revocation', async () => {
    const created = await call('POST', '/api/v1/boards');
    const id = created.body.board.id;

    const share = await call('POST', `/api/v1/boards/${id}/shares`);
    expect(share.status).toBe(201);

    const viewerToken = share.body.viewerToken;

    const viewerAccess = await fetch(`${base}/api/v1/boards/${id}`, {
      headers: { authorization: `Bearer ${viewerToken}` },
    });
    expect(viewerAccess.status).toBe(200);

    const viewerRevoke = await fetch(`${base}/api/v1/boards/${id}/shares`, {
      method: 'DELETE',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${viewerToken}`,
      },
      body: JSON.stringify({ viewerToken }),
    });
    expect(viewerRevoke.status).toBe(403);

    const editorRevoke = await call(
      'DELETE',
      `/api/v1/boards/${id}/shares`,
      { viewerToken },
    );
    expect(editorRevoke.status).toBe(204);

    const revokedAccess = await fetch(`${base}/api/v1/boards/${id}`, {
      headers: { authorization: `Bearer ${viewerToken}` },
    });
    expect(revokedAccess.status).toBe(403);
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
