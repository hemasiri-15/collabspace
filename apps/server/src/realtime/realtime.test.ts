import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import * as Y from 'yjs';
import { io, type Socket } from 'socket.io-client';
import { BoardDoc, CollabClient } from '@collabspace/collaboration';
import { EVT, SLIDE_PAGE, type NewBoardObject } from '@collabspace/shared';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { PgBoardRepository, type BoardRepository } from '../boards/repository';
import { BoardService } from '../boards/service';
import { createLogger } from '../logger';
import { createTestDatabase, type TestDatabase } from '../testing/testDb';
import { LocalDevAuthorizer, type Authorizer } from './authz';
import { RoomManager, type RoomOptions } from './rooms';
import { attachRealtime, type RealtimeServer } from './socket';

const logger = createLogger({ LOG_LEVEL: 'silent', NODE_ENV: 'test' });
const FAST: RoomOptions = {
  saveDebounceMs: 30,
  saveMaxWaitMs: 120,
  retryBaseMs: 40,
  retryMaxMs: 80,
};

let t: TestDatabase;
beforeAll(async () => {
  t = await createTestDatabase();
});
afterAll(() => t.drop());

interface TestServer {
  url: string;
  http: Server;
  manager: RoomManager;
  realtime: RealtimeServer;
  repo: BoardRepository;
  /** Graceful stop like SIGTERM: sockets closed, live boards flushed. */
  stop(): Promise<void>;
}

async function startServer(
  options: {
    authorizer?: Authorizer;
    room?: RoomOptions;
    repo?: BoardRepository;
    origins?: string[];
  } = {},
): Promise<TestServer> {
  const repo = options.repo ?? new PgBoardRepository(t.db);
  const manager = new RoomManager(
    repo,
    logger,
    { onUpdate() {}, onPersisted() {}, onPersistFailed() {}, onMeta() {}, onDeleted() {} },
    {
      ...FAST,
      ...options.room,
    },
  );
  const http = createServer(createApp({ logger, boards: new BoardService(repo, manager) }));
  const realtime = attachRealtime(http, {
    manager,
    authorizer: options.authorizer ?? new LocalDevAuthorizer(),
    logger,
    allowedOrigins: options.origins ?? ['http://localhost:5173'],
  });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${(http.address() as AddressInfo).port}`;
  return {
    url,
    http,
    manager,
    realtime,
    repo,
    async stop() {
      await realtime.close();
      await manager.flushAll();
    },
  };
}

const servers: TestServer[] = [];
const sockets: Socket[] = [];
const clients: CollabClient[] = [];
afterEach(async () => {
  for (const c of clients.splice(0)) c.stop();
  for (const s of sockets.splice(0)) s.disconnect();
  for (const s of servers.splice(0)) await s.stop().catch(() => undefined);
});

async function server(options?: Parameters<typeof startServer>[0]) {
  const s = await startServer(options);
  servers.push(s);
  return s;
}

function rawSocket(url: string, extra: Record<string, unknown> = {}): Socket {
  const s = io(url, {
    transports: ['websocket'],
    autoConnect: false,
    reconnection: true,
    reconnectionDelay: 30,
    reconnectionDelayMax: 100,
    ...extra,
  });
  sockets.push(s);
  return s;
}

interface Peer {
  doc: BoardDoc;
  collab: CollabClient;
  socket: Socket;
}
function peer(url: string, boardId: string, name?: string): Peer {
  const doc = new BoardDoc();
  const socket = rawSocket(url);
  const collab = new CollabClient({
    doc,
    boardId,
    socket,
    ...(name ? { displayName: name } : {}),
    ackTimeoutMs: 1500,
    cursorIntervalMs: 5,
  });
  clients.push(collab);
  return { doc, collab, socket };
}

const connected = (p: Peer) =>
  vi.waitFor(() => expect(p.collab.getSnapshot().connection).toBe('connected'));
const saved = (p: Peer) => vi.waitFor(() => expect(p.collab.getSnapshot().sync).toBe('saved'));

const rect = (x = 0): NewBoardObject => ({
  type: 'rectangle',
  x,
  y: 0,
  width: 40,
  height: 20,
  fill: 'transparent',
  stroke: 'auto',
  strokeWidth: 2,
});
const sticky = (text: string): NewBoardObject => ({
  type: 'sticky',
  x: 0,
  y: 0,
  width: 100,
  height: 80,
  text,
  fontSize: 16,
  color: '#fde68a',
});

async function newBoard(s: TestServer, title = 'Collab') {
  const { emptyState } = await import('../boards/documentCodec');
  return s.repo.create({ title, kind: 'whiteboard', state: emptyState(), objectCount: 0 });
}

/** Rpc helper for raw protocol tests. */
function call<T>(socket: Socket, event: string, payload: unknown): Promise<T> {
  return new Promise((resolve) => socket.emit(event, payload, resolve));
}
const waitConnect = (s: Socket) =>
  new Promise<void>((resolve, reject) => {
    s.once('connect', () => resolve());
    s.once('connect_error', reject);
    s.connect();
  });
const emptySv = () => Y.encodeStateVector(new Y.Doc());

describe('joining and syncing', () => {
  it('two clients join the same board and see each other', async () => {
    const s = await server();
    const board = await newBoard(s);
    const a = peer(s.url, board.id, 'Ada');
    const b = peer(s.url, board.id, 'Ben');
    a.collab.start();
    await connected(a);
    b.collab.start();
    await connected(b);
    await vi.waitFor(() => expect(a.collab.getSnapshot().participants).toHaveLength(2));
    expect(b.collab.getSnapshot().participants).toHaveLength(2);
    const names = a.collab
      .getSnapshot()
      .participants.map((p) => p.name)
      .sort();
    expect(names).toEqual(['Ada', 'Ben']);
    const colors = new Set(a.collab.getSnapshot().participants.map((p) => p.color));
    expect(colors.size).toBe(2);
    expect(a.collab.getSnapshot().you?.id).not.toBe(b.collab.getSnapshot().you?.id);
  });

  it('shows a change made by one client on the other, both directions', async () => {
    const s = await server();
    const board = await newBoard(s);
    const a = peer(s.url, board.id);
    const b = peer(s.url, board.id);
    a.collab.start();
    b.collab.start();
    await Promise.all([connected(a), connected(b)]);

    const obj = a.doc.add(rect(10));
    await vi.waitFor(() => expect(b.doc.has(obj.id)).toBe(true));
    expect(b.doc.getObject(obj.id)).toEqual(obj);

    b.doc.update(obj.id, { x: 500 });
    await vi.waitFor(() => expect(a.doc.getObject(obj.id)?.x).toBe(500));

    const note = a.doc.add(sticky('hello'));
    await vi.waitFor(() => expect(b.doc.has(note.id)).toBe(true));
    a.doc.update(note.id, { text: 'edited' });
    await vi.waitFor(() =>
      expect((b.doc.getObject(note.id) as { text: string }).text).toBe('edited'),
    );

    a.doc.remove([obj.id]);
    await vi.waitFor(() => expect(b.doc.has(obj.id)).toBe(false));
  });

  it('delivers the existing document to a late joiner', async () => {
    const s = await server();
    const board = await newBoard(s);
    const a = peer(s.url, board.id);
    a.collab.start();
    await connected(a);
    const o = a.doc.add(rect(1));
    await saved(a);
    const late = peer(s.url, board.id);
    late.collab.start();
    await connected(late);
    expect(late.doc.getObject(o.id)).toEqual(o);
  });

  it('converges concurrent edits, including different fields of the same object', async () => {
    const s = await server();
    const board = await newBoard(s);
    const a = peer(s.url, board.id);
    const b = peer(s.url, board.id);
    a.collab.start();
    b.collab.start();
    await Promise.all([connected(a), connected(b)]);
    const shared = a.doc.add(rect(0));
    await vi.waitFor(() => expect(b.doc.has(shared.id)).toBe(true));

    // Simultaneous: A moves it, B recolours it, and both add something new.
    a.doc.update(shared.id, { x: 111 });
    b.doc.update(shared.id, { stroke: '#ff0000' });
    const fromA = a.doc.add(rect(1));
    const fromB = b.doc.add(sticky('b'));

    await vi.waitFor(() => {
      expect(a.doc.getObjects()).toEqual(b.doc.getObjects());
      expect(a.doc.size).toBe(3);
    });
    const merged = a.doc.getObject(shared.id)!;
    expect(merged).toMatchObject({ x: 111, stroke: '#ff0000' });
    expect(a.doc.has(fromA.id) && a.doc.has(fromB.id)).toBe(true);
    // And the server's authoritative copy agrees.
    const room = s.manager.getLive(board.id)!;
    expect(room.doc.getObjects()).toEqual(a.doc.getObjects());
  });

  it('keeps undo scoped to the user who made the edit', async () => {
    const s = await server();
    const board = await newBoard(s);
    const a = peer(s.url, board.id);
    const b = peer(s.url, board.id);
    a.collab.start();
    b.collab.start();
    await Promise.all([connected(a), connected(b)]);
    const mine = a.doc.add(rect(1));
    await vi.waitFor(() => expect(b.doc.has(mine.id)).toBe(true));
    const theirs = b.doc.add(rect(2));
    await vi.waitFor(() => expect(a.doc.has(theirs.id)).toBe(true));

    expect(a.doc.undo()).toBe(true); // A undoes A's rectangle only
    await vi.waitFor(() => expect(b.doc.has(mine.id)).toBe(false));
    expect(b.doc.has(theirs.id)).toBe(true);
    expect(a.doc.has(theirs.id)).toBe(true);

    expect(a.doc.undo()).toBe(false); // nothing of A's left; B's edit is untouchable
    expect(a.doc.redo()).toBe(true);
    await vi.waitFor(() => expect(b.doc.has(mine.id)).toBe(true));
  });
});

describe('isolation and access control', () => {
  it('never mixes content or presence between boards', async () => {
    const s = await server();
    const one = await newBoard(s, 'One');
    const two = await newBoard(s, 'Two');
    const a = peer(s.url, one.id);
    const b = peer(s.url, two.id);
    a.collab.start();
    b.collab.start();
    await Promise.all([connected(a), connected(b)]);
    a.doc.add(rect(1));
    a.collab.setCursor({ x: 5, y: 5 });
    const last = b.doc.add(sticky('only on two'));
    await saved(a);
    await saved(b);
    expect(a.doc.size).toBe(1);
    expect(b.doc.size).toBe(1);
    expect(b.doc.has(last.id)).toBe(true);
    expect(a.collab.getSnapshot().participants).toHaveLength(1);
    expect(b.collab.getSnapshot().participants).toHaveLength(1);
    expect(b.collab.getPresence().cursors.size).toBe(0);
    const stored = (await s.repo.get(two.id))!;
    expect(stored.board.objectCount).toBe(1);
  });

  it('answers not_found for an unknown board and rejects a second join', async () => {
    const s = await server();
    const board = await newBoard(s);
    const sock = rawSocket(s.url);
    await waitConnect(sock);
    const missing = await call<{ ok: boolean; code?: string }>(sock, EVT.join, {
      boardId: 'does-not-exist-1',
      stateVector: emptySv(),
    });
    expect(missing).toEqual({ ok: false, code: 'not_found' });
    const first = await call<{ ok: boolean }>(sock, EVT.join, {
      boardId: board.id,
      stateVector: emptySv(),
    });
    expect(first.ok).toBe(true);
    const second = await call<{ ok: boolean; code?: string }>(sock, EVT.join, {
      boardId: 'another-board-1',
      stateVector: emptySv(),
    });
    expect(second).toEqual({ ok: false, code: 'invalid' });
  });

  it('refuses writes before joining', async () => {
    const s = await server();
    const sock = rawSocket(s.url);
    await waitConnect(sock);
    const res = await call<{ ok: boolean; code?: string }>(sock, EVT.update, {
      update: Y.encodeStateAsUpdate(new Y.Doc()),
    });
    expect(res).toEqual({ ok: false, code: 'forbidden' });
  });

  it('lets the authorizer deny a join', async () => {
    const deny: Authorizer = { authorize: async () => ({ ok: false, reason: 'forbidden' }) };
    const s = await server({ authorizer: deny });
    const board = await newBoard(s);
    const a = peer(s.url, board.id);
    a.collab.start();
    await vi.waitFor(() => expect(a.collab.getSnapshot().connection).toBe('denied'));
    expect(s.manager.size).toBe(0); // the board was never even loaded
    expect(a.collab.getSnapshot().participants).toHaveLength(0);
  });

  it('enforces read-only roles on writes and still delivers others edits', async () => {
    let n = 0;
    const authorizer: Authorizer = {
      authorize: async () => ({
        ok: true,
        principal: {
          id: `u_${++n}`,
          displayName: n === 1 ? 'Editor' : 'Viewer',
          role: n === 1 ? 'editor' : 'viewer',
        },
      }),
    };
    const s = await server({ authorizer });
    const board = await newBoard(s);
    const editor = peer(s.url, board.id);
    const viewer = peer(s.url, board.id);
    editor.collab.start();
    await connected(editor);
    viewer.collab.start();
    await connected(viewer);

    const fromEditor = editor.doc.add(rect(1));
    await vi.waitFor(() => expect(viewer.doc.has(fromEditor.id)).toBe(true)); // reads work

    const sneaky = viewer.doc.add(rect(99));
    await vi.waitFor(() => expect(viewer.collab.getSnapshot().message).toMatch(/read-only/i));
    await saved(editor);
    expect(editor.doc.has(sneaky.id)).toBe(false);
    expect(s.manager.getLive(board.id)!.doc.has(sneaky.id)).toBe(false);
  });

  it('rejects browser origins that are not allowed, accepts allowed and non-browser ones', async () => {
    const s = await server({ origins: ['http://localhost:5173'] });
    const evil = rawSocket(s.url, {
      extraHeaders: { origin: 'https://evil.example' },
      reconnection: false,
    });
    await expect(waitConnect(evil)).rejects.toBeTruthy();
    const good = rawSocket(s.url, { extraHeaders: { origin: 'http://localhost:5173' } });
    await waitConnect(good);
    const none = rawSocket(s.url);
    await waitConnect(none);
  });
});

describe('untrusted input', () => {
  it('rejects malformed, non-binary and garbage payloads without crashing', async () => {
    const s = await server();
    const board = await newBoard(s);
    const sock = rawSocket(s.url);
    await waitConnect(sock);
    expect(await call(sock, EVT.join, 'nope')).toMatchObject({ ok: false, code: 'invalid' });
    expect(await call(sock, EVT.join, { boardId: board.id })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
    expect(await call(sock, EVT.join, { boardId: '../etc', stateVector: emptySv() })).toMatchObject(
      {
        ok: false,
        code: 'invalid',
      },
    );
    // Each violation is a strike and a socket is dropped at five, so updates use a fresh socket.
    const sock2 = rawSocket(s.url);
    await waitConnect(sock2);
    const good = await call<{ ok: boolean }>(sock2, EVT.join, {
      boardId: board.id,
      stateVector: emptySv(),
    });
    expect(good.ok).toBe(true);
    expect(await call(sock2, EVT.update, { update: 'text' })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
    expect(await call(sock2, EVT.update, { update: new Uint8Array(0) })).toMatchObject({
      ok: false,
      code: 'invalid',
    });
    expect(await call(sock2, EVT.update, null)).toMatchObject({ ok: false, code: 'invalid' });
    expect(
      await call(sock2, EVT.update, { update: new Uint8Array([255, 255, 255, 1, 2, 3, 4, 5]) }),
    ).toMatchObject({ ok: false });
    // The server is still healthy.
    expect(s.manager.getLive(board.id)).toBeDefined();
    const other = peer(s.url, board.id);
    other.collab.start();
    await connected(other);
  });

  it('removes objects that fail schema validation for everyone', async () => {
    const s = await server();
    const board = await newBoard(s);
    const victim = peer(s.url, board.id);
    victim.collab.start();
    await connected(victim);

    const attacker = rawSocket(s.url);
    await waitConnect(attacker);
    await call(attacker, EVT.join, { boardId: board.id, stateVector: emptySv() });
    const evil = new Y.Doc();
    const objects = evil.getMap<Y.Map<unknown>>('objects');
    const m = new Y.Map<unknown>();
    m.set('type', 'rectangle');
    m.set('x', 'not-a-number');
    objects.set('evil-object', m);
    const res = await call<{ ok: boolean }>(attacker, EVT.update, {
      update: Y.encodeStateAsUpdate(evil),
    });
    expect(res.ok).toBe(true); // applied, then purged

    await vi.waitFor(() => expect(s.manager.getLive(board.id)!.doc.invalidIds.size).toBe(0));
    expect(s.manager.getLive(board.id)!.doc.has('evil-object')).toBe(false);
    expect(victim.doc.has('evil-object')).toBe(false);
    expect(victim.doc.invalidIds.has('evil-object')).toBe(false);
  });

  it('disconnects a socket after repeated violations', async () => {
    const s = await server();
    const board = await newBoard(s);
    const sock = rawSocket(s.url, { reconnection: false });
    await waitConnect(sock);
    await call(sock, EVT.join, { boardId: board.id, stateVector: emptySv() });
    const closed = new Promise<string>((r) => sock.once('disconnect', r));
    for (let i = 0; i < 6; i++) sock.emit(EVT.update, { update: 'bad' });
    expect(await closed).toBe('io server disconnect');
  });

  it('rate limits floods of updates', async () => {
    const s = await server();
    const board = await newBoard(s);
    const sock = rawSocket(s.url);
    await waitConnect(sock);
    await call(sock, EVT.join, { boardId: board.id, stateVector: emptySv() });
    const results = await Promise.all(
      Array.from({ length: 400 }, () => {
        const d = new Y.Doc();
        d.getMap('scratch').set('k', Math.random());
        return call<{ ok: boolean; code?: string }>(sock, EVT.update, {
          update: Y.encodeStateAsUpdate(d),
        });
      }),
    );
    expect(results.some((r) => !r.ok && r.code === 'rate_limited')).toBe(true);
  });

  it('drops a frame bigger than the transport limit instead of buffering it', async () => {
    const s = await server();
    const board = await newBoard(s);
    const sock = rawSocket(s.url, { reconnection: false });
    await waitConnect(sock);
    await call(sock, EVT.join, { boardId: board.id, stateVector: emptySv() });
    const closed = new Promise<void>((r) => sock.once('disconnect', () => r()));
    sock.emit(EVT.update, { update: new Uint8Array(2 * 1024 * 1024) });
    await closed;
    expect(s.manager.getLive(board.id)?.doc.size ?? 0).toBe(0);
  });
});

describe('presence', () => {
  it('shares cursors and selections, and cleans up when a user leaves', async () => {
    const s = await server();
    const board = await newBoard(s);
    const a = peer(s.url, board.id, 'Ada');
    const b = peer(s.url, board.id, 'Ben');
    a.collab.start();
    b.collab.start();
    await Promise.all([connected(a), connected(b)]);
    await vi.waitFor(() => expect(a.collab.getSnapshot().participants).toHaveLength(2));
    const aId = a.collab.getSnapshot().you!.id;

    a.collab.setCursor({ x: 42, y: 7 });
    a.collab.setSelection(['o1', 'o2']);
    await vi.waitFor(() =>
      expect(b.collab.getPresence().cursors.get(aId)).toEqual({ x: 42, y: 7 }),
    );
    await vi.waitFor(() =>
      expect(b.collab.getPresence().selections.get(aId)).toEqual(['o1', 'o2']),
    );
    expect(a.collab.getPresence().cursors.size).toBe(0); // you never see your own cursor

    a.collab.stop();
    await vi.waitFor(() => expect(b.collab.getSnapshot().participants).toHaveLength(1));
    expect(b.collab.getPresence().cursors.has(aId)).toBe(false);
    expect(b.collab.getPresence().selections.has(aId)).toBe(false);
    expect(s.realtime.connections()).toBe(1);
  });

  it('never stores presence in the database', async () => {
    const s = await server();
    const board = await newBoard(s);
    const a = peer(s.url, board.id);
    a.collab.start();
    await connected(a);
    for (let i = 0; i < 20; i++) a.collab.setCursor({ x: i, y: i });
    const before = (await s.repo.get(board.id))!.board.revision;
    await new Promise((r) => setTimeout(r, 150));
    expect((await s.repo.get(board.id))!.board.revision).toBe(before);
  });

  it('cleans up rooms and connection state when everyone has left', async () => {
    const s = await server();
    const board = await newBoard(s);
    const a = peer(s.url, board.id);
    a.collab.start();
    await connected(a);
    a.doc.add(rect(1));
    await saved(a);
    a.collab.stop();
    await vi.waitFor(() => expect(s.manager.size).toBe(0));
    expect(s.realtime.connections()).toBe(0);
  });
});

describe('persistence', () => {
  it('only reports saved after PostgreSQL has the change (an ack alone is not durability)', async () => {
    const s = await server({ room: { saveDebounceMs: 400, saveMaxWaitMs: 800 } });
    const board = await newBoard(s);
    const a = peer(s.url, board.id);
    a.collab.start();
    await connected(a);
    const o = a.doc.add(rect(5));
    await vi.waitFor(() => expect(s.manager.getLive(board.id)!.doc.has(o.id)).toBe(true));
    expect(a.collab.getSnapshot().sync).toBe('saving'); // server has it in memory, not in the database
    expect((await s.repo.get(board.id))!.board.objectCount).toBe(0);
    await saved(a);
    expect((await s.repo.get(board.id))!.board.objectCount).toBe(1);
  });

  it('restores acknowledged, persisted changes after a backend restart', async () => {
    const first = await server();
    const board = await newBoard(first);
    const a = peer(first.url, board.id);
    a.collab.start();
    await connected(a);
    const added = [a.doc.add(rect(1)), a.doc.add(sticky('keep me'))];
    a.doc.update(added[0]!.id, { x: 321 });
    await saved(a);
    a.collab.stop();
    await first.stop();
    servers.splice(servers.indexOf(first), 1);

    const second = await server(); // brand-new process state, same database
    const b = peer(second.url, board.id);
    b.collab.start();
    await connected(b);
    expect(b.doc.getObject(added[0]!.id)).toMatchObject({ x: 321 });
    expect(b.doc.has(added[1]!.id)).toBe(true);
    // REST agrees and reports the same object count
    const stored = await second.repo.get(board.id);
    expect(stored!.board.objectCount).toBe(2);
  });

  it('flushes unsaved changes on graceful shutdown', async () => {
    const first = await server({ room: { saveDebounceMs: 60_000, saveMaxWaitMs: 60_000 } });
    const board = await newBoard(first);
    const a = peer(first.url, board.id);
    a.collab.start();
    await connected(a);
    const o = a.doc.add(rect(9));
    await vi.waitFor(() => expect(first.manager.getLive(board.id)!.doc.has(o.id)).toBe(true));
    expect((await first.repo.get(board.id))!.board.objectCount).toBe(0);
    a.collab.stop(); // closing the last socket must not lose it either
    await first.stop();
    expect((await first.repo.get(board.id))!.board.objectCount).toBe(1);
  });

  it('shows delayed while the database is failing and recovers when it returns', async () => {
    const real = new PgBoardRepository(t.db);
    let failing = true;
    const flaky: BoardRepository = {
      create: (i) => real.create(i),
      list: (o) => real.list(o),
      get: (id) => real.get(id),
      rename: (id, title) => real.rename(id, title),
      delete: (id) => real.delete(id),
      saveDocument: (input) =>
        failing
          ? Promise.reject(Object.assign(new Error('db down'), { code: 'ECONNREFUSED' }))
          : real.saveDocument(input),
    };
    const s = await server({ repo: flaky });
    const board = await newBoard(s);
    const a = peer(s.url, board.id);
    a.collab.start();
    await connected(a);
    a.doc.add(rect(1));
    await vi.waitFor(() => expect(a.collab.getSnapshot().sync).toBe('delayed'));
    expect((await real.get(board.id))!.board.objectCount).toBe(0);
    failing = false;
    await saved(a);
    expect((await real.get(board.id))!.board.objectCount).toBe(1);
  });

  it('keeps saved content when the board is edited over REST while it is live', async () => {
    const s = await server();
    const board = await newBoard(s);
    const a = peer(s.url, board.id);
    a.collab.start();
    await connected(a);
    const live = a.doc.add(rect(1));
    await saved(a);

    // A stale snapshot from a client that only knows an empty document.
    const stale = new BoardDoc();
    const other = stale.add(sticky('from REST'));
    const res = await fetch(`${s.url}/api/v1/boards/${board.id}/document`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        baseRevision: 0,
        document: { format: 'yjs-v1', state: Buffer.from(stale.encodeState()).toString('base64') },
      }),
    });
    expect(res.status).toBe(200);
    await vi.waitFor(() => expect(a.doc.has(other.id)).toBe(true)); // merged into the live board
    expect(a.doc.has(live.id)).toBe(true); // and nothing was overwritten
    const stored = await s.repo.get(board.id);
    expect(stored!.board.objectCount).toBe(2);
  });

  it('pushes REST renames to connected clients and tells them when the board is deleted', async () => {
    const s = await server();
    const board = await newBoard(s);
    const a = peer(s.url, board.id);
    a.collab.start();
    await connected(a);
    await fetch(`${s.url}/api/v1/boards/${board.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ title: 'Renamed elsewhere' }),
    });
    await vi.waitFor(() => expect(a.collab.getSnapshot().title).toBe('Renamed elsewhere'));
    await fetch(`${s.url}/api/v1/boards/${board.id}`, { method: 'DELETE' });
    await vi.waitFor(() => expect(a.collab.getSnapshot().connection).toBe('deleted'));
  });
});

describe('project kinds in real time', () => {
  async function newDeck(s: TestServer) {
    const seed = new BoardDoc();
    seed.setPage(SLIDE_PAGE);
    const first = seed.addSlide();
    seed.setActiveSlide(first);
    seed.add(rect(1));
    const board = await s.repo.create({
      title: 'Deck',
      kind: 'presentation',
      state: seed.encodeState(),
      objectCount: 1,
    });
    return { board, first };
  }

  it('syncs slide structure and per-slide objects between clients and restores them after a restart', async () => {
    const first = await server();
    const { board, first: slide1 } = await newDeck(first);
    const a = peer(first.url, board.id);
    const b = peer(first.url, board.id);
    a.collab.start();
    b.collab.start();
    await connected(a);
    await connected(b);
    expect(a.doc.getSlideIds()).toEqual([slide1]);

    const slide2 = a.doc.addSlide();
    a.doc.setActiveSlide(slide2);
    const added = a.doc.add(sticky('second slide'));
    await vi.waitFor(() => expect(b.doc.getSlideIds()).toEqual([slide1, slide2]));
    await vi.waitFor(() =>
      expect(b.doc.getObjectsForSlide(slide2).map((o) => o.id)).toEqual([added.id]),
    );
    // b reorders; a sees the new order
    b.doc.moveSlide(slide2, 0);
    await vi.waitFor(() => expect(a.doc.getSlideIds()).toEqual([slide2, slide1]));
    await saved(a);
    await saved(b);
    a.collab.stop();
    b.collab.stop();
    await first.stop();
    servers.splice(servers.indexOf(first), 1);

    const second = await server();
    const c = peer(second.url, board.id);
    c.collab.start();
    await connected(c);
    expect(c.doc.getSlideIds()).toEqual([slide2, slide1]);
    expect(c.doc.getPage()).toMatchObject({ width: 1920, height: 1080 });
    expect(c.doc.getObjectsForSlide(slide1)).toHaveLength(1);
    const stored = await second.repo.get(board.id);
    expect(stored!.board).toMatchObject({ kind: 'presentation', objectCount: 2 });
  });

  it('opens a design room and persists its page and objects', async () => {
    const s = await server();
    const seed = new BoardDoc();
    seed.setPage({ width: 1080, height: 1080, background: '#ffeedd', label: 'Post' });
    const board = await s.repo.create({
      title: 'Design',
      kind: 'design',
      state: seed.encodeState(),
      objectCount: 0,
    });
    const a = peer(s.url, board.id);
    a.collab.start();
    await connected(a);
    expect(a.doc.getPage()?.background).toBe('#ffeedd');
    a.doc.setPage({ width: 1080, height: 1920, background: '#112233' });
    a.doc.add(rect(5));
    await saved(a);
    const stored = await s.repo.get(board.id);
    const check = new BoardDoc();
    check.applyUpdate(stored!.state);
    expect(check.getPage()).toMatchObject({ height: 1920, background: '#112233' });
    expect(check.getObjects()).toHaveLength(1);
  });

  it('refuses to open a stored project whose structure is broken', async () => {
    const s = await server();
    const { emptyState } = await import('../boards/documentCodec');
    const board = await s.repo.create({
      title: 'Broken deck',
      kind: 'presentation',
      state: emptyState(), // a presentation with no page or slides
      objectCount: 0,
    });
    const a = peer(s.url, board.id);
    a.collab.start();
    await vi.waitFor(() => expect(a.collab.getSnapshot().connection).not.toBe('connecting'));
    expect(a.collab.getSnapshot().connection).not.toBe('connected');
  });
});

describe('reconnection', () => {
  it('rejoins after a dropped connection and merges edits made on both sides meanwhile', async () => {
    const s = await server();
    const board = await newBoard(s);
    const a = peer(s.url, board.id);
    const b = peer(s.url, board.id);
    a.collab.start();
    b.collab.start();
    await Promise.all([connected(a), connected(b)]);
    const base = a.doc.add(rect(0));
    await vi.waitFor(() => expect(b.doc.has(base.id)).toBe(true));
    await saved(a);

    // Kill A's transport (as a network failure would). socket.io reconnects by itself.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (a.socket.io as any).engine.close();
    await vi.waitFor(() => expect(a.collab.getSnapshot().connection).not.toBe('connected'));
    expect(a.collab.getSnapshot().participants).toHaveLength(0);

    const offlineEdit = a.doc.add(sticky('made offline'));
    a.doc.update(base.id, { x: 77 });
    expect(a.collab.getSnapshot().sync).toBe('pending'); // honest: not sent, not saved
    const whileAway = b.doc.add(rect(5)); // B keeps working

    await connected(a);
    await vi.waitFor(() => {
      expect(a.doc.has(whileAway.id)).toBe(true); // A caught up
      expect(b.doc.has(offlineEdit.id)).toBe(true); // B received A's offline work
      expect(b.doc.getObject(base.id)?.x).toBe(77);
    });
    await saved(a);
    expect(a.doc.getObjects()).toEqual(b.doc.getObjects());
    expect(s.manager.getLive(board.id)!.doc.getObjects()).toEqual(a.doc.getObjects());
    expect((await s.repo.get(board.id))!.board.objectCount).toBe(3);
    await vi.waitFor(() => expect(a.collab.getSnapshot().participants).toHaveLength(2));
  });

  it('keeps local edits across a server restart and resends them to the new server', async () => {
    const first = await server();
    const board = await newBoard(first);
    const a = peer(first.url, board.id);
    a.collab.start();
    await connected(a);
    const kept = a.doc.add(rect(1));
    await saved(a);

    // Server stops. A edits while it is gone.
    const port = new URL(first.url).port;
    await first.stop();
    servers.splice(servers.indexOf(first), 1);
    await vi.waitFor(() => expect(a.collab.getSnapshot().connection).not.toBe('connected'));
    const offline = a.doc.add(sticky('typed during the outage'));
    expect(a.collab.getSnapshot().sync).toBe('pending');

    // Same address comes back (new process: nothing in memory).
    const repo = new PgBoardRepository(t.db);
    const manager = new RoomManager(
      repo,
      logger,
      { onUpdate() {}, onPersisted() {}, onPersistFailed() {}, onMeta() {}, onDeleted() {} },
      FAST,
    );
    const http = createServer(createApp({ logger, boards: new BoardService(repo, manager) }));
    const realtime = attachRealtime(http, {
      manager,
      authorizer: new LocalDevAuthorizer(),
      logger,
      allowedOrigins: [],
    });
    await new Promise<void>((r) => http.listen(Number(port), '127.0.0.1', r));
    servers.push({
      url: first.url,
      http,
      manager,
      realtime,
      repo,
      stop: async () => {
        await realtime.close();
        await manager.flushAll();
      },
    });

    await connected(a);
    await saved(a);
    const stored = await repo.get(board.id);
    expect(stored!.board.objectCount).toBe(2);
    const check = new BoardDoc();
    check.applyUpdate(stored!.state);
    expect(check.has(kept.id) && check.has(offline.id)).toBe(true);
  });
});
