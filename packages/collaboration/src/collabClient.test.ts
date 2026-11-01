import { describe, expect, it, vi } from 'vitest';
import { EVT, type JoinResult } from '@collabspace/shared';
import { BoardDoc } from './boardDoc';
import { CollabClient, type RealtimeSocket } from './collabClient';

type Handler = (...args: unknown[]) => void;

/** A scriptable socket: records emits and lets a test decide how the "server" answers. */
class ScriptSocket implements RealtimeSocket {
  connected = false;
  handlers = new Map<string, Handler[]>();
  emitted: Array<{ event: string; args: unknown[] }> = [];
  connects = 0;
  on(event: string, l: Handler) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), l]);
  }
  emit(event: string, ...args: unknown[]) {
    this.emitted.push({ event, args });
  }
  connect() {
    this.connects++;
    this.connected = true;
    this.fire('connect');
  }
  disconnect() {
    this.connected = false;
  }
  fire(event: string, ...args: unknown[]) {
    (this.handlers.get(event) ?? []).forEach((h) => h(...args));
  }
  join(): { ack: (r: JoinResult) => void } {
    const j = this.emitted.filter((e) => e.event === EVT.join).at(-1)!;
    return { ack: j.args[1] as (r: JoinResult) => void };
  }
}

/** start() connects on the next tick (see CollabClient.start); wait for it. */
const tick = () => new Promise<void>((r) => setTimeout(r, 0));
async function begin(c: CollabClient): Promise<void> {
  c.start();
  await tick();
}

const you = { id: 'me', name: 'Me', color: '#fff', role: 'editor' as const };
const okJoin = (
  doc: BoardDoc,
  over: Partial<Extract<JoinResult, { ok: true }>> = {},
): Extract<JoinResult, { ok: true }> => ({
  ok: true,
  update: doc.encodeState(),
  stateVector: doc.encodeStateVector(),
  you,
  participants: [you],
  title: 'T',
  epoch: 'e1',
  seq: 0,
  persistedSeq: 0,
  ...over,
});

describe('CollabClient', () => {
  it('accepts binary delivered as ArrayBuffer (what socket.io gives browsers)', async () => {
    const server = new BoardDoc();
    server.add({
      type: 'rectangle',
      x: 1,
      y: 1,
      width: 5,
      height: 5,
      fill: 'transparent',
      stroke: 'auto',
      strokeWidth: 2,
    });
    const doc = new BoardDoc();
    const sock = new ScriptSocket();
    const c = new CollabClient({ doc, boardId: 'b', socket: sock });
    await begin(c);
    const asBuf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
    sock.join().ack({
      ...okJoin(server),
      update: asBuf(server.encodeState()) as unknown as Uint8Array,
      stateVector: asBuf(server.encodeStateVector()) as unknown as Uint8Array,
    });
    expect(doc.size).toBe(1);
    expect(c.getSnapshot().connection).toBe('connected');
  });

  it('survives stop() then start() on the same socket without double-handling events', async () => {
    const doc = new BoardDoc();
    const sock = new ScriptSocket();
    const c = new CollabClient({ doc, boardId: 'b', socket: sock });
    await begin(c);
    c.stop();
    await begin(c);
    expect(sock.handlers.get('connect')).toHaveLength(1);
    expect(sock.emitted.filter((e) => e.event === EVT.join)).toHaveLength(2); // one per started connection
    sock.join().ack(okJoin(doc));
    expect(c.getSnapshot().connection).toBe('connected');
    c.stop();
  });

  it('does not report saved until the server confirms persistence', async () => {
    const doc = new BoardDoc();
    const sock = new ScriptSocket();
    const c = new CollabClient({ doc, boardId: 'b', socket: sock });
    await begin(c);
    sock.join().ack(okJoin(doc));
    expect(c.getSnapshot().sync).toBe('saved');
    doc.add({
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 5,
      height: 5,
      fill: 'transparent',
      stroke: 'auto',
      strokeWidth: 2,
    });
    const upd = sock.emitted.filter((e) => e.event === EVT.update).at(-1)!;
    (upd.args[1] as (r: unknown) => void)({ ok: true, seq: 1 });
    expect(c.getSnapshot().sync).toBe('saving'); // acknowledged is not durable
    sock.fire(EVT.persistFailed, { epoch: 'e1' });
    expect(c.getSnapshot().sync).toBe('delayed');
    sock.fire(EVT.persisted, { epoch: 'e1', seq: 1 });
    expect(c.getSnapshot().sync).toBe('saved');
    c.stop();
  });

  it('treats a missing acknowledgement as a dead connection and rejoins', () => {
    vi.useFakeTimers();
    try {
      const doc = new BoardDoc();
      const sock = new ScriptSocket();
      const c = new CollabClient({ doc, boardId: 'b', socket: sock, ackTimeoutMs: 1000 });
      c.start();
      vi.advanceTimersByTime(0); // deferred connect
      sock.join().ack(okJoin(doc));
      doc.add({
        type: 'rectangle',
        x: 0,
        y: 0,
        width: 5,
        height: 5,
        fill: 'transparent',
        stroke: 'auto',
        strokeWidth: 2,
      });
      vi.advanceTimersByTime(1100); // no ack
      expect(c.getSnapshot().sync).not.toBe('saved');
      vi.advanceTimersByTime(600); // reconnect timer
      expect(sock.connects).toBeGreaterThanOrEqual(2);
      c.stop();
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ['forbidden', 'denied'],
    ['not_found', 'not-found'],
    ['unsupported', 'error'],
  ] as const)('join failure %s ends in %s and stops retrying', async (code, connection) => {
    const sock = new ScriptSocket();
    const c = new CollabClient({ doc: new BoardDoc(), boardId: 'b', socket: sock });
    await begin(c);
    sock.join().ack({ ok: false, code });
    expect(c.getSnapshot().connection).toBe(connection);
    expect(c.getSnapshot().participants).toEqual([]);
    c.stop();
  });

  it('forgets the previous server counter when the server epoch changes', async () => {
    const doc = new BoardDoc();
    const sock = new ScriptSocket();
    const c = new CollabClient({ doc, boardId: 'b', socket: sock });
    await begin(c);
    sock.join().ack(okJoin(doc, { epoch: 'e1' }));
    doc.add({
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 5,
      height: 5,
      fill: 'transparent',
      stroke: 'auto',
      strokeWidth: 2,
    });
    (sock.emitted.filter((e) => e.event === EVT.update).at(-1)!.args[1] as (r: unknown) => void)({
      ok: true,
      seq: 50,
    });
    sock.fire(EVT.persisted, { epoch: 'e1', seq: 50 });
    expect(c.getSnapshot().sync).toBe('saved');
    // Server restarted: new epoch, counter back to 0, and it already has our data.
    sock.fire('disconnect', 'transport close');
    sock.fire('connect');
    sock.join().ack(okJoin(doc, { epoch: 'e2', persistedSeq: 0 }));
    expect(c.getSnapshot().sync).toBe('saved');
    c.stop();
  });

  describe('connection lifecycle (React StrictMode: mount, cleanup, mount)', () => {
    it('opens nothing synchronously, then connects once on the next tick', async () => {
      const sock = new ScriptSocket();
      const c = new CollabClient({ doc: new BoardDoc(), boardId: 'b', socket: sock });
      c.start();
      expect(sock.connects).toBe(0);
      await tick();
      expect(sock.connects).toBe(1);
      expect(sock.emitted.filter((e) => e.event === EVT.join)).toHaveLength(1);
      c.stop();
    });

    it('start -> stop -> start in one tick never connects or disconnects a connecting socket', async () => {
      const sock = new ScriptSocket();
      const disconnect = vi.spyOn(sock, 'disconnect');
      const c = new CollabClient({ doc: new BoardDoc(), boardId: 'b', socket: sock });
      c.start();
      c.stop(); // StrictMode cleanup
      c.start(); // StrictMode remount
      expect(sock.connects).toBe(0);
      expect(disconnect).not.toHaveBeenCalled(); // the call that makes browsers log the warning
      await tick();
      expect(sock.connects).toBe(1); // exactly one attempt, not two
      expect(sock.emitted.filter((e) => e.event === EVT.join)).toHaveLength(1);
      c.stop();
      expect(disconnect).toHaveBeenCalledTimes(1); // a real connection is still torn down
    });

    it('stop() before the deferred connect cancels it and leaves no timer behind', () => {
      vi.useFakeTimers();
      try {
        const sock = new ScriptSocket();
        const c = new CollabClient({ doc: new BoardDoc(), boardId: 'b', socket: sock });
        c.start();
        expect(vi.getTimerCount()).toBe(1);
        c.stop();
        expect(vi.getTimerCount()).toBe(0);
        vi.advanceTimersByTime(10_000);
        expect(sock.connects).toBe(0);
      } finally {
        vi.useRealTimers();
      }
    });

    it('repeated start() calls open one connection; repeated stop() calls are harmless', async () => {
      const sock = new ScriptSocket();
      const disconnect = vi.spyOn(sock, 'disconnect');
      const c = new CollabClient({ doc: new BoardDoc(), boardId: 'b', socket: sock });
      c.start();
      c.start();
      c.start();
      await tick();
      expect(sock.connects).toBe(1);
      c.stop();
      c.stop();
      expect(disconnect).toHaveBeenCalledTimes(1);
    });

    it('stop() after a connection was made disconnects it', async () => {
      const sock = new ScriptSocket();
      const c = new CollabClient({ doc: new BoardDoc(), boardId: 'b', socket: sock });
      await begin(c);
      expect(sock.connected).toBe(true);
      c.stop();
      expect(sock.connected).toBe(false);
    });

    it('an already-connected socket is joined immediately, with no extra connect', () => {
      const sock = new ScriptSocket();
      sock.connected = true;
      const c = new CollabClient({ doc: new BoardDoc(), boardId: 'b', socket: sock });
      c.start();
      expect(sock.emitted.filter((e) => e.event === EVT.join)).toHaveLength(1);
      expect(sock.connects).toBe(0);
      c.stop();
    });

    it('reconnects after a drop and after stop/start, still without a duplicate attempt', async () => {
      vi.useFakeTimers();
      try {
        const doc = new BoardDoc();
        const sock = new ScriptSocket();
        const c = new CollabClient({ doc, boardId: 'b', socket: sock, ackTimeoutMs: 1000 });
        c.start();
        vi.advanceTimersByTime(0);
        sock.join().ack(okJoin(doc));
        // server-initiated kick: the client schedules its own reconnect
        sock.connected = false;
        sock.fire('disconnect', 'io server disconnect');
        vi.advanceTimersByTime(2100);
        expect(sock.connects).toBe(2);
        // remount cycle after that
        c.stop();
        c.start();
        c.stop();
        c.start();
        vi.advanceTimersByTime(0);
        expect(sock.connects).toBe(3);
        c.stop();
      } finally {
        vi.useRealTimers();
      }
    });
  });
});
