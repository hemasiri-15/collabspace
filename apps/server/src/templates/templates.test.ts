import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import { createLogger } from '../logger';
import { createApp } from '../app';
import { createTestDatabase, type TestDatabase } from '../testing/testDb';
import { TemplateRepository, toTsQuery } from './repository';
import { seedTemplates } from './seed';
import { migrate } from '../db/migrate';

let t: TestDatabase;
let server: Server;
let base: string;
interface Body {
  items: Array<{
    id: string;
    collection: string;
    editor: string;
    flagship: boolean;
    thumb: { items: unknown[] };
  }>;
  total: number;
  page: number;
  pageCount: number;
  template: { id: string };
}
const get = async (path: string) => {
  const r = await fetch(base + path);
  return { status: r.status, body: (await r.json().catch(() => null)) as Body };
};
let seeded: number;
beforeAll(async () => {
  t = await createTestDatabase();
  seeded = (await seedTemplates(t.db)).total;
  server = createServer(
    createApp({
      logger: createLogger({ LOG_LEVEL: 'silent', NODE_ENV: 'test' }),
      templates: new TemplateRepository(t.db),
    }),
  );
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}, 60_000);
afterAll(async () => {
  await new Promise<void>((r) => server.close(() => r()));
  await t.drop();
});

describe('template seed', () => {
  it('is idempotent', async () => {
    const again = await seedTemplates(t.db);
    expect(again).toMatchObject({ inserted: 0, updated: 0, unchanged: seeded });
    expect(await new TemplateRepository(t.db).count()).toBe(seeded);
  });
  it('seeds 1,000+ templates', () => expect(seeded).toBeGreaterThanOrEqual(1000));
});

describe('GET /api/v1/templates', () => {
  it('paginates with a total and never repeats an id across pages', async () => {
    const a = (await get('/api/v1/templates?limit=60&page=1')).body;
    const b = (await get('/api/v1/templates?limit=60&page=2')).body;
    expect(a.total).toBe(seeded);
    expect(a.items).toHaveLength(60);
    expect(a.pageCount).toBe(Math.ceil(seeded / 60));
    const ids = new Set([...a.items, ...b.items].map((i: { id: string }) => i.id));
    expect(ids.size).toBe(120);
    expect(a.items[0]!.thumb.items.length).toBeGreaterThan(0);
    expect(a.items[0]).not.toHaveProperty('content');
  });
  it('mixes collections on the first page instead of listing one topic after another', async () => {
    const a = (await get('/api/v1/templates?limit=24')).body;
    expect(new Set(a.items.map((i) => i.collection)).size).toBeGreaterThanOrEqual(5);
  });
  it('filters by collection, category and editor', async () => {
    const r = (await get('/api/v1/templates?collection=resume&limit=60')).body;
    expect(r.total).toBe(28);
    expect(r.items.every((i: { collection: string }) => i.collection === 'resume')).toBe(true);
    const d = (await get('/api/v1/templates?editor=presentation&limit=60')).body;
    expect(d.items.every((i: { editor: string }) => i.editor === 'presentation')).toBe(true);
  });
  it('filters flagship templates and marks them in summaries', async () => {
    const f = (await get('/api/v1/templates?flagship=true&limit=60')).body;
    expect(f.total).toBeGreaterThanOrEqual(70);
    expect(f.items.every((i: { flagship: boolean }) => i.flagship === true)).toBe(true);
    const g = (await get('/api/v1/templates?flagship=false&limit=60')).body;
    expect(g.items.every((i: { flagship: boolean }) => i.flagship === false)).toBe(true);
    expect(f.total + g.total).toBe((await get('/api/v1/templates?limit=1')).body.total);
  });
  it('searches titles, tags and prefixes', async () => {
    const r = (await get('/api/v1/templates?q=kanban&limit=60')).body;
    expect(r.total).toBeGreaterThan(50);
    const p = (await get('/api/v1/templates?q=retro%20mobi')).body;
    expect(p.total).toBeGreaterThan(0);
    const none = (await get('/api/v1/templates?q=zzzqqq')).body;
    expect(none.total).toBe(0);
    expect(none.items).toEqual([]);
  });
  it('neutralises hostile search text', async () => {
    for (const q of ["'; DROP TABLE templates;--", '& | ! ( ) :*', '\\', '%00']) {
      const res = await get(`/api/v1/templates?q=${encodeURIComponent(q)}`);
      expect(res.status).toBe(200);
    }
    expect(toTsQuery('a:* | b')).toBe('a:* & b:*');
    expect(toTsQuery('   ')).toBeNull();
  });
  it('rejects bad parameters and clamps past-the-end pages', async () => {
    expect((await get('/api/v1/templates?limit=1000')).status).toBe(400);
    expect((await get('/api/v1/templates?collection=nope')).status).toBe(400);
    const last = (await get('/api/v1/templates?page=9999&limit=60')).body;
    expect(last.page).toBe(last.pageCount);
  });
});

describe('GET /api/v1/templates/:id', () => {
  it('returns a validated template and 404 otherwise', async () => {
    const first = (await get('/api/v1/templates?limit=1')).body.items[0]!;
    const res = await get(`/api/v1/templates/${first.id}`);
    expect(res.status).toBe(200);
    expect(res.body.template.id).toBe(first.id);
    expect((await get('/api/v1/templates/does-not-exist')).status).toBe(404);
    expect((await get('/api/v1/templates/..%2Fx')).status).toBe(404);
  });
});

describe('library not set up', () => {
  it('explains a missing templates table precisely, and an empty table is a normal empty page', async () => {
    const bare = await createTestDatabase({ migrate: false });
    const srv = createServer(
      createApp({
        logger: createLogger({ LOG_LEVEL: 'silent', NODE_ENV: 'test' }),
        templates: new TemplateRepository(bare.db),
      }),
    );
    await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
    const url = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
    try {
      const res = await fetch(`${url}/api/v1/templates`);
      const body = (await res.json()) as { error: { code: string; message: string } };
      expect(res.status).toBe(503);
      expect(body.error.code).toBe('database_not_migrated');
      expect(body.error.message).toMatch(/db:migrate.*db:seed-templates/);
      await migrate(bare.db);
      const empty = await fetch(`${url}/api/v1/templates`);
      expect(empty.status).toBe(200);
      expect(await empty.json()).toMatchObject({ items: [], total: 0, page: 1 });
    } finally {
      await new Promise<void>((r) => srv.close(() => r()));
      await bare.drop();
    }
  });
});
