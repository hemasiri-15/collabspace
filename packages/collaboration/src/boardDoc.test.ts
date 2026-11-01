import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import type { NewBoardObject } from '@collabspace/shared';
import { BoardDoc } from './boardDoc';

const rect = (
  over: Partial<Extract<NewBoardObject, { type: 'rectangle' }>> = {},
): NewBoardObject => ({
  type: 'rectangle',
  x: 0,
  y: 0,
  width: 100,
  height: 50,
  fill: '#ffffff',
  stroke: '#000000',
  strokeWidth: 2,
  ...over,
});

/** Exchange whatever each side is missing, like a reconnect handshake. */
function sync(a: BoardDoc, b: BoardDoc): void {
  const toB = a.encodeUpdateSince(b.encodeStateVector());
  const toA = b.encodeUpdateSince(a.encodeStateVector());
  b.applyUpdate(toB);
  a.applyUpdate(toA);
}

function snapshot(d: BoardDoc) {
  return JSON.stringify(d.getObjects());
}

function pair(): [BoardDoc, BoardDoc] {
  const a = new BoardDoc();
  const b = new BoardDoc();
  return [a, b];
}

describe('BoardDoc basics', () => {
  it('adds, updates and removes objects', () => {
    const d = new BoardDoc();
    const obj = d.add(rect());
    expect(d.getObject(obj.id)).toMatchObject({ type: 'rectangle', width: 100 });

    d.update(obj.id, { x: 40, fill: '#ff0000' });
    expect(d.getObject(obj.id)).toMatchObject({ x: 40, fill: '#ff0000' });

    d.remove([obj.id]);
    expect(d.has(obj.id)).toBe(false);
    expect(d.size).toBe(0);
  });

  it('stacks new objects on top and supports reordering', () => {
    const d = new BoardDoc();
    const a = d.add(rect());
    const b = d.add(rect());
    const c = d.add(rect());
    expect(d.getObjects().map((o) => o.id)).toEqual([a.id, b.id, c.id]);

    d.bringToFront([a.id]);
    expect(d.getObjects().map((o) => o.id)).toEqual([b.id, c.id, a.id]);

    d.sendToBack([c.id]);
    expect(d.getObjects().map((o) => o.id)).toEqual([c.id, b.id, a.id]);
  });

  it('rejects invalid objects and invalid updates without changing state', () => {
    const d = new BoardDoc();
    expect(() => d.add(rect({ width: -5 }))).toThrow();
    expect(d.size).toBe(0);

    const obj = d.add(rect());
    expect(() => d.update(obj.id, { width: Number.NaN })).toThrow();
    expect(d.getObject(obj.id)).toMatchObject({ width: 100 });
  });

  it('does not write anything for a no-op update', () => {
    const d = new BoardDoc();
    const obj = d.add(rect());
    let updates = 0;
    d.onUpdate(() => updates++);
    d.update(obj.id, { x: 0, fill: '#ffffff' });
    expect(updates).toBe(0);
  });

  it('notifies subscribers and bumps the version once per transaction', () => {
    const d = new BoardDoc();
    const a = d.add(rect());
    const b = d.add(rect());
    let calls = 0;
    d.subscribe(() => calls++);
    const before = d.getVersion();
    d.updateMany([
      [a.id, { x: 1 }],
      [b.id, { x: 2 }],
    ]);
    expect(calls).toBe(1);
    expect(d.getVersion()).toBe(before + 1);
  });
});

describe('concurrent editing', () => {
  it('keeps both edits when different fields of one object change concurrently', () => {
    const [a, b] = pair();
    const obj = a.add(rect());
    sync(a, b);

    a.update(obj.id, { x: 250 }); // user A moves it
    b.update(obj.id, { fill: '#00ff00' }); // user B recolours it, at the same time
    sync(a, b);

    for (const d of [a, b]) {
      expect(d.getObject(obj.id)).toMatchObject({ x: 250, fill: '#00ff00' });
    }
    expect(snapshot(a)).toBe(snapshot(b));
  });

  it('converges on one winner when the same field is edited concurrently', () => {
    const [a, b] = pair();
    const obj = a.add(rect());
    sync(a, b);

    a.update(obj.id, { x: 111 });
    b.update(obj.id, { x: 222 });
    sync(a, b);

    expect(a.getObject(obj.id)?.x).toBe(b.getObject(obj.id)?.x);
    expect([111, 222]).toContain(a.getObject(obj.id)?.x);
  });

  it('converges when one user deletes while another edits', () => {
    const [a, b] = pair();
    const obj = a.add(rect());
    sync(a, b);

    a.remove([obj.id]);
    b.update(obj.id, { x: 500 });
    sync(a, b);

    expect(snapshot(a)).toBe(snapshot(b));
    expect(a.has(obj.id)).toBe(b.has(obj.id));
  });

  it('merges objects created concurrently and orders ties deterministically', () => {
    const [a, b] = pair();
    a.add(rect({ x: 1 }), { id: 'from-a' });
    b.add(rect({ x: 2 }), { id: 'from-b' }); // both get z = 1
    sync(a, b);

    expect(a.size).toBe(2);
    expect(a.getObjects().map((o) => o.id)).toEqual(b.getObjects().map((o) => o.id));
  });

  it('converges across three replicas regardless of delivery order', () => {
    const [a, b] = pair();
    const c = new BoardDoc();
    const obj = a.add(rect());
    sync(a, b);
    sync(a, c);

    a.update(obj.id, { x: 1 });
    b.update(obj.id, { y: 2 });
    c.update(obj.id, { fill: '#123456' });

    // Different pairwise orders on each replica.
    sync(a, b);
    sync(b, c);
    sync(c, a);
    sync(a, b);

    expect(snapshot(a)).toBe(snapshot(b));
    expect(snapshot(b)).toBe(snapshot(c));
    expect(a.getObject(obj.id)).toMatchObject({ x: 1, y: 2, fill: '#123456' });
  });
});

describe('duplicate and offline delivery', () => {
  it('is idempotent when the same update is delivered repeatedly', () => {
    const [a, b] = pair();
    const updates: Uint8Array[] = [];
    a.onUpdate((u) => updates.push(u));

    const obj = a.add(rect());
    a.update(obj.id, { x: 9 });

    for (const u of updates) b.applyUpdate(u);
    const once = snapshot(b);
    for (const u of [...updates, ...updates]) b.applyUpdate(u);

    expect(snapshot(b)).toBe(once);
    expect(b.getObject(obj.id)?.x).toBe(9);
  });

  it('tolerates out-of-order delivery by applying updates once their dependencies arrive', () => {
    const [a, b] = pair();
    const updates: Uint8Array[] = [];
    a.onUpdate((u) => updates.push(u));
    const obj = a.add(rect());
    a.update(obj.id, { x: 5 });
    a.update(obj.id, { x: 6 });

    for (const u of [...updates].reverse()) b.applyUpdate(u);
    expect(b.getObject(obj.id)?.x).toBe(6);
  });

  it('reconciles two replicas that edited independently while disconnected', () => {
    const [a, b] = pair();
    const shared = a.add(rect());
    sync(a, b);

    // Both go offline and keep working.
    const aNew = a.add(rect({ x: 10 }));
    a.update(shared.id, { fill: '#aa0000' });
    const bNew = b.add(rect({ x: 20 }));
    b.update(shared.id, { width: 300 });
    b.remove([bNew.id]);

    // Reconnect: a state-vector handshake is enough, no history replay.
    sync(a, b);

    expect(snapshot(a)).toBe(snapshot(b));
    expect(a.has(aNew.id)).toBe(true);
    expect(a.has(bNew.id)).toBe(false);
    expect(a.getObject(shared.id)).toMatchObject({ fill: '#aa0000', width: 300 });
  });

  it('can be rebuilt from a persisted state snapshot', () => {
    const a = new BoardDoc();
    const obj = a.add(rect({ x: 77 }));
    const saved = a.encodeState();

    const restored = new BoardDoc();
    restored.applyUpdate(saved);
    expect(restored.getObject(obj.id)?.x).toBe(77);
  });
});

describe('undo / redo', () => {
  it('undoes and redoes local edits', () => {
    const d = new BoardDoc();
    const obj = d.add(rect());
    d.update(obj.id, { x: 50 });

    expect(d.undo()).toBe(true);
    expect(d.getObject(obj.id)?.x).toBe(0);
    expect(d.redo()).toBe(true);
    expect(d.getObject(obj.id)?.x).toBe(50);
  });

  it('undoes creation and restores a deleted object', () => {
    const d = new BoardDoc();
    const obj = d.add(rect({ x: 12 }));
    d.remove([obj.id]);
    expect(d.has(obj.id)).toBe(false);

    d.undo();
    expect(d.getObject(obj.id)).toMatchObject({ x: 12, type: 'rectangle' });
    d.undo();
    expect(d.has(obj.id)).toBe(false);
  });

  it('groups a gesture into a single undo step', () => {
    const d = new BoardDoc();
    const obj = d.add(rect());

    d.beginGesture();
    for (let x = 1; x <= 30; x++) d.update(obj.id, { x });
    d.endGesture();

    expect(d.getObject(obj.id)?.x).toBe(30);
    d.undo();
    expect(d.getObject(obj.id)?.x).toBe(0);
  });

  it('never reverts a collaborator’s edits', () => {
    const [a, b] = pair();
    const obj = a.add(rect());
    sync(a, b);
    a.clearHistory();

    a.update(obj.id, { x: 300 }); // A moves
    sync(a, b);
    b.update(obj.id, { fill: '#0000ff' }); // B recolours afterwards
    sync(a, b);

    a.undo(); // A undoes ITS move only

    expect(a.getObject(obj.id)).toMatchObject({ x: 0, fill: '#0000ff' });
    sync(a, b);
    expect(b.getObject(obj.id)).toMatchObject({ x: 0, fill: '#0000ff' });
  });

  it('does not let a user undo another user’s creation', () => {
    const [a, b] = pair();
    const fromB = b.add(rect());
    sync(a, b);

    expect(a.canUndo()).toBe(false);
    expect(a.undo()).toBe(false);
    expect(a.has(fromB.id)).toBe(true);
  });

  it('reports history changes to subscribers', () => {
    const d = new BoardDoc();
    let calls = 0;
    d.subscribeHistory(() => calls++);
    d.add(rect());
    expect(d.canUndo()).toBe(true);
    expect(calls).toBeGreaterThan(0);
  });
});

describe('untrusted remote data', () => {
  it('drops objects whose stored fields fail validation instead of rendering them', () => {
    const receiver = new BoardDoc();

    // A misbehaving peer writes straight into a raw Y.Doc, bypassing BoardDoc validation.
    const rogue = new Y.Doc();
    const objects = rogue.getMap<Y.Map<unknown>>('objects');
    const bad = new Y.Map<unknown>();
    objects.set('bad', bad);
    for (const [k, v] of Object.entries({
      type: 'rectangle',
      z: 1,
      x: 0,
      y: 0,
      width: -999,
      height: 5,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 1,
    })) {
      bad.set(k, v);
    }
    receiver.applyUpdate(Y.encodeStateAsUpdate(rogue));

    expect(receiver.has('bad')).toBe(false);
    expect(receiver.invalidIds.has('bad')).toBe(true);
  });

  it('uses the map key as identity, ignoring a spoofed id field', () => {
    const receiver = new BoardDoc();
    const rogue = new Y.Doc();
    const m = new Y.Map<unknown>();
    rogue.getMap<Y.Map<unknown>>('objects').set('real-key', m);
    for (const [k, v] of Object.entries({
      id: 'spoofed',
      type: 'ellipse',
      z: 1,
      x: 0,
      y: 0,
      width: 5,
      height: 5,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 1,
    })) {
      m.set(k, v);
    }
    receiver.applyUpdate(Y.encodeStateAsUpdate(rogue));

    expect(receiver.has('real-key')).toBe(true);
    expect(receiver.has('spoofed')).toBe(false);
  });
});
