import type { AddressInfo } from 'node:net';
import { createServer, type Server as HttpServer } from 'node:http';
import { Server } from 'socket.io';
import { io as connect, type Socket } from 'socket.io-client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { PLAY_EVT, PLAY_NAMESPACE, type PlayState } from '@collabspace/shared';
import { attachPlay, type PlayServer } from './socket';

const logger = { warn() {}, error() {} };

let http: HttpServer;
let io: Server;
let play: PlayServer;
let url: string;
const sockets: Socket[] = [];

beforeEach(async () => {
  http = createServer();
  io = new Server(http, { serveClient: false });
  play = attachPlay(io, { logger });
  await new Promise<void>((r) => http.listen(0, '127.0.0.1', r));
  url = `http://127.0.0.1:${(http.address() as AddressInfo).port}${PLAY_NAMESPACE}`;
});

afterEach(async () => {
  for (const s of sockets.splice(0)) s.close();
  play.close();
  await io.close();
});

interface Client {
  socket: Socket;
  state: PlayState | null;
  canvas: Array<{ type: string; [k: string]: unknown }>;
  call<T = Record<string, unknown>>(
    event: string,
    payload?: unknown,
  ): Promise<T & { ok: boolean; error?: string }>;
  until(pred: (s: PlayState) => boolean): Promise<PlayState>;
}

async function client(): Promise<Client> {
  const socket = connect(url, { transports: ['websocket'], forceNew: true });
  sockets.push(socket);
  const c: Client = {
    socket,
    state: null,
    canvas: [],
    call: (event, payload) =>
      new Promise((resolve) => socket.emit(event, payload, (r: never) => resolve(r))),
    until: (pred) =>
      new Promise((resolve, reject) => {
        const t = setTimeout(() => reject(new Error('timed out waiting for state')), 3000);
        const check = () => {
          if (c.state && pred(c.state)) {
            clearTimeout(t);
            socket.off(PLAY_EVT.state, check);
            resolve(c.state);
          }
        };
        socket.on(PLAY_EVT.state, check);
        check();
      }),
  };
  socket.on(PLAY_EVT.state, (s: PlayState) => (c.state = s));
  socket.on(PLAY_EVT.canvas, (m) => c.canvas.push(m));
  await new Promise<void>((r) => socket.on('connect', () => r()));
  return c;
}

async function twoPlayers() {
  const host = await client();
  const created = await host.call<{ code: string; playerId: string; token: string }>(
    PLAY_EVT.create,
    {
      name: 'Asha',
    },
  );
  expect(created.ok).toBe(true);
  const guest = await client();
  const joined = await guest.call<{ playerId: string; token: string }>(PLAY_EVT.join, {
    code: created.code.toLowerCase(),
    name: 'Ben',
  });
  expect(joined.ok).toBe(true);
  return {
    host,
    guest,
    code: created.code,
    hostId: created.playerId,
    guestId: joined.playerId,
    created,
    joined,
  };
}

const stroke = (id: string) => ({ id, color: '#000000', width: 4, points: [1, 1, 40, 40] });

describe('play sockets', () => {
  it('creates and joins a room, showing both players in the lobby', async () => {
    const { host, guest, code } = await twoPlayers();
    expect(code).toMatch(/^[A-Z0-9]{5}$/);
    const s = await host.until((x) => x.players.length === 2);
    expect(s.phase).toBe('lobby');
    expect(guest.state?.youId).not.toBe(host.state?.youId);
  });

  it('rejects unknown rooms and malformed payloads without crashing', async () => {
    const c = await client();
    expect((await c.call(PLAY_EVT.join, { code: 'ZZZZZ', name: 'X' })).error).toBe('not_found');
    expect((await c.call(PLAY_EVT.join, { code: 'bad', name: 'X' })).error).toBe('invalid');
    expect((await c.call(PLAY_EVT.create, { name: 'X', extra: 1 })).error).toBe('invalid');
    expect((await c.call(PLAY_EVT.start)).error).toBe('forbidden'); // not in a room
    expect((await c.call(PLAY_EVT.create, { name: 'X' })).ok).toBe(true);
  });

  it('plays a turn: secret stays with the drawer, strokes reach guessers, a guess scores', async () => {
    const { host, guest, hostId } = await twoPlayers();
    expect((await guest.call(PLAY_EVT.start)).error).toBe('forbidden');
    expect((await host.call(PLAY_EVT.start)).ok).toBe(true);

    const hostState = await host.until((s) => s.phase === 'choosing');
    const drawer = hostState.turn!.drawerId === hostId ? host : guest;
    const guesser = drawer === host ? guest : host;

    const choosing = await drawer.until((s) => !!s.options);
    expect((await guesser.until((s) => s.phase === 'choosing')).options).toBeNull();
    const word = choosing.options![0]!;
    expect((await guesser.call(PLAY_EVT.choose, { word })).error).toBe('forbidden');
    expect((await drawer.call(PLAY_EVT.choose, { word })).ok).toBe(true);

    const seen = await guesser.until((s) => s.phase === 'drawing');
    expect(seen.word).toBeNull();
    expect(JSON.stringify(seen)).not.toContain(`"word":"${word}"`);

    expect((await guesser.call(PLAY_EVT.stroke, { stroke: stroke('x') })).error).toBe('forbidden');
    expect((await drawer.call(PLAY_EVT.stroke, { stroke: stroke('a') })).ok).toBe(true);
    expect(
      (await drawer.call(PLAY_EVT.stroke, { stroke: { ...stroke('b'), points: [1, 2, 3] } })).error,
    ).toBe('invalid');
    await new Promise((r) => setTimeout(r, 100));
    expect(guesser.canvas.map((m) => m.type)).toEqual(['stroke']);
    expect(drawer.canvas).toHaveLength(0); // not echoed to the drawer

    await drawer.call(PLAY_EVT.undo);
    await new Promise((r) => setTimeout(r, 100));
    expect(guesser.canvas.map((m) => m.type)).toEqual(['stroke', 'undo']);

    expect((await drawer.call(PLAY_EVT.guess, { text: word })).error).toBe('forbidden');
    const wrong = await guesser.call<{ result: string }>(PLAY_EVT.guess, { text: 'qqqqqqqq' });
    expect(wrong.result).toBe('wrong');
    const right = await guesser.call<{ result: string }>(PLAY_EVT.guess, { text: word });
    expect(right.result).toBe('correct');
    const done = await guesser.until((s) => s.phase === 'reveal');
    expect(done.word).toBe(word);
    expect(done.players.find((p) => p.id === done.youId)!.score).toBeGreaterThan(0);
  });

  it('marks a dropped player disconnected and lets them rejoin only with their token', async () => {
    const { host, guest, code, joined, guestId } = await twoPlayers();
    guest.socket.close();
    await host.until((s) => s.players.some((p) => p.id === guestId && !p.connected));

    const back = await client();
    const bad = await back.call(PLAY_EVT.rejoin, {
      code,
      playerId: guestId,
      token: 'wrong-token-1234',
    });
    expect(bad.ok).toBe(false);
    const ok = await back.call<{ state: PlayState }>(PLAY_EVT.rejoin, {
      code,
      playerId: guestId,
      token: joined.token,
    });
    expect(ok.ok).toBe(true);
    expect(ok.state.youId).toBe(guestId);
    await host.until((s) => s.players.every((p) => p.connected));
  });

  it('removes a room when its last player leaves', async () => {
    const c = await client();
    const made = await c.call<{ code: string }>(PLAY_EVT.create, { name: 'Solo' });
    expect(play.manager.size()).toBe(1);
    await c.call(PLAY_EVT.leave);
    expect(play.manager.size()).toBe(0);
    const other = await client();
    expect((await other.call(PLAY_EVT.join, { code: made.code, name: 'Late' })).error).toBe(
      'not_found',
    );
  });

  it('is capped: too many rooms is refused cleanly', async () => {
    const { PlayManager } = await import('./manager');
    const m = new PlayManager({ changed() {}, removed() {} }, undefined, {
      maxRooms: 2,
      emptyRoomMs: 1e9,
      idleRoomMs: 1e9,
      tickMs: 1e9,
    });
    m.create(undefined);
    m.create(undefined);
    expect(() => m.create(undefined)).toThrow(/busy/);
    m.stop();
  });
});
