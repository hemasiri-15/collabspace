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
  it('accepts binary delivered as ArrayBuffer (what socket.io gives browsers)', () => {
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
    const c = new CollabClient({ doc, boardId: 'b', accessToken: 'test-access-token-12345678901234567890', socket: sock });
    c.start();
    const asBuf = (u: Uint8Array) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
    sock.join().ack({
      ...okJoin(server),
      update: asBuf(server.encodeState()) as unknown as Uint8Array,
      stateVector: asBuf(server.encodeStateVector()) as unknown as Uint8Array,
    });
    expect(doc.size).toBe(1);
    expect(c.getSnapshot().connection).toBe('connected');
  });

  it('survives stop() then start() on the same socket without double-handling events', () => {
    const doc = new BoardDoc();
    const sock = new ScriptSocket();
    const c = new CollabClient({ doc, boardId: 'b', accessToken: 'test-access-token-12345678901234567890', socket: sock });
    c.start();
    c.stop();
    c.start();
    expect(sock.handlers.get('connect')).toHaveLength(1);
    expect(sock.emitted.filter((e) => e.event === EVT.join)).toHaveLength(2); // one per start
    sock.join().ack(okJoin(doc));
    expect(c.getSnapshot().connection).toBe('connected');
    c.stop();
  });

  it('does not report saved until the server confirms persistence', () => {
    const doc = new BoardDoc();
    const sock = new ScriptSocket();
    const c = new CollabClient({ doc, boardId: 'b', accessToken: 'test-access-token-12345678901234567890', socket: sock });
    c.start();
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
    expect(c.getSnapshot().sync).toBe('saving');
    sock.fire(EVT.persistFailed, { epoch: 'e1' });
    expect(c.getSnapshot().sync).toBe('delayed');
    sock.fire(EVT.persisted, { epoch: 'e1', seq: 1 });
    expect(c.getSnapshot().sync).toBe('saved');
    c.stop();
  });

  it('does not report saved when the server rejects an update as forbidden', () => {
    const doc = new BoardDoc();
    const sock = new ScriptSocket();
    const c = new CollabClient({ doc, boardId: 'b', accessToken: 'test-access-token-12345678901234567890', socket: sock });
    c.start();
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

    const upd = sock.emitted.filter((e) => e.event === EVT.update).at(-1)!;
    (upd.args[1] as (r: unknown) => void)({ ok: false, code: 'forbidden' });

    expect(c.getSnapshot().sync).not.toBe('saved');
    expect(c.getSnapshot().message).toContain('not saved');
    c.stop();
  });

  it('treats a missing acknowledgement as a dead connection and rejoins', () => {
    vi.useFakeTimers();
    try {
      const doc = new BoardDoc();
      const sock = new ScriptSocket();
      const c = new CollabClient({ doc, boardId: 'b', accessToken: 'test-access-token-12345678901234567890', socket: sock, ackTimeoutMs: 1000 });
      c.start();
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
  ] as const)('join failure %s ends in %s and stops retrying', (code, connection) => {
    const sock = new ScriptSocket();
    const c = new CollabClient({ doc: new BoardDoc(), boardId: 'b', accessToken: 'test-access-token-12345678901234567890', socket: sock });
    c.start();
    sock.join().ack({ ok: false, code });
    expect(c.getSnapshot().connection).toBe(connection);
    expect(c.getSnapshot().participants).toEqual([]);
    c.stop();
  });

  it('forgets the previous server counter when the server epoch changes', () => {
    const doc = new BoardDoc();
    const sock = new ScriptSocket();
    const c = new CollabClient({ doc, boardId: 'b', accessToken: 'test-access-token-12345678901234567890', socket: sock });
    c.start();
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

  it('queues edits while the browser is offline and syncs them after reconnecting', () => {
    const browserEvents = new EventTarget();
    vi.stubGlobal('window', browserEvents);

    const doc = new BoardDoc();
    const sock = new ScriptSocket();
    const c = new CollabClient({ doc, boardId: 'b', accessToken: 'test-access-token-12345678901234567890', socket: sock });

    try {
      c.start();
      sock.join().ack(okJoin(doc));
      const serverStateVector = doc.encodeStateVector();
      const updatesBeforeOffline = sock.emitted.filter((e) => e.event === EVT.update).length;

      browserEvents.dispatchEvent(new Event('offline'));
      expect(c.getSnapshot().connection).toBe('offline');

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

      expect(sock.emitted.filter((e) => e.event === EVT.update)).toHaveLength(updatesBeforeOffline);
      expect(c.getSnapshot().sync).toBe('pending');

      browserEvents.dispatchEvent(new Event('online'));
      expect(sock.connects).toBe(2);

      sock.join().ack(okJoin(doc, { stateVector: serverStateVector }));

      const updatesAfterReconnect = sock.emitted.filter((e) => e.event === EVT.update);
      expect(updatesAfterReconnect).toHaveLength(updatesBeforeOffline + 1);
      expect(c.getSnapshot().connection).toBe('connected');

      const ack = updatesAfterReconnect.at(-1)!.args[1] as (r: unknown) => void;
      ack({ ok: true, seq: 1 });
    } finally {
      c.stop();
      vi.unstubAllGlobals();
    }
  });

});
