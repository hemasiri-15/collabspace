import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { LIMITS } from '@collabspace/shared';
import { BoardDoc } from './boardDoc';

/**
 * Forward compatibility: a board written by a NEWER build can hold object types and fields this
 * build does not know. They must survive load, validation, purge, save and sync untouched, while
 * everything this build DOES know stays strictly validated.
 */

const rawObjects = (d: BoardDoc) => d.doc.getMap<Y.Map<unknown>>('objects');

/** Write an object straight into the Yjs document, bypassing this build's validation (as a newer build would). */
function writeRaw(d: BoardDoc, id: string, fields: Record<string, unknown>): void {
  d.doc.transact(() => {
    const m = new Y.Map<unknown>();
    for (const [k, v] of Object.entries(fields)) m.set(k, v);
    rawObjects(d).set(id, m);
  });
}

const rawOf = (d: BoardDoc, id: string) => rawObjects(d).get(id)?.toJSON();

const rect = {
  type: 'rectangle',
  z: 1,
  x: 10,
  y: 20,
  width: 100,
  height: 50,
  fill: '#ffffff',
  stroke: '#000000',
  strokeWidth: 2,
};

function reload(d: BoardDoc): BoardDoc {
  const next = new BoardDoc();
  next.applyUpdate(d.encodeState());
  return next;
}

describe('objects of a type this build does not know', () => {
  const future = { type: 'hologram', z: 5, x: 1, y: 2, intensity: 0.8, layers: [1, 2, 3] };

  it('are kept: not drawn, not invalid, not purged', () => {
    const d = new BoardDoc();
    writeRaw(d, 'f1', future);
    expect(d.getObjects()).toEqual([]);
    expect(d.size).toBe(0);
    expect(d.foreignIds.has('f1')).toBe(true);
    expect(d.invalidIds.size).toBe(0);
    expect(d.purgeInvalid()).toEqual([]);
    expect(rawOf(d, 'f1')).toMatchObject(future);
  });

  it('survive a save and reload byte for byte, alongside known objects', () => {
    const d = new BoardDoc();
    writeRaw(d, 'known', rect);
    writeRaw(d, 'f1', future);
    const again = reload(d);
    expect(again.getObjects().map((o) => o.id)).toEqual(['known']);
    expect(again.foreignIds.has('f1')).toBe(true);
    expect(rawOf(again, 'f1')).toEqual(rawOf(d, 'f1'));
  });

  it('survive syncing between two replicas and editing the known objects next to them', () => {
    const a = new BoardDoc();
    const b = new BoardDoc();
    writeRaw(a, 'f1', future);
    writeRaw(a, 'known', rect);
    b.applyUpdate(a.encodeState());
    b.update('known', { x: 300 });
    a.applyUpdate(b.encodeState());
    expect(a.getObject('known')?.x).toBe(300);
    expect(rawOf(a, 'f1')).toMatchObject(future);
    expect(rawOf(b, 'f1')).toMatchObject(future);
  });

  it('disappear normally when a replica deletes them', () => {
    const a = new BoardDoc();
    writeRaw(a, 'f1', future);
    const b = reload(a);
    expect(b.foreignIds.has('f1')).toBe(true);
    a.doc.transact(() => rawObjects(a).delete('f1'));
    b.applyUpdate(a.encodeState());
    expect(b.foreignIds.has('f1')).toBe(false);
    expect(rawOf(b, 'f1')).toBeUndefined();
  });

  it('are bounded: only a safe envelope is kept', () => {
    const d = new BoardDoc();
    writeRaw(d, 'toolarge', { type: 'hologram', blob: 'x'.repeat(LIMITS.maxForeignObjectBytes) });
    writeRaw(d, 'badname1', { type: '__proto__', a: 1 });
    writeRaw(d, 'badname2', { type: 'has space', a: 1 });
    writeRaw(d, 'badname3', { type: 'a'.repeat(33), a: 1 });
    writeRaw(d, 'notype', { a: 1 });
    writeRaw(d, 'numtype', { type: 5 });
    expect(d.foreignIds.size).toBe(0);
    expect([...d.invalidIds].sort()).toEqual(
      ['badname1', 'badname2', 'badname3', 'notype', 'numtype', 'toolarge'].sort(),
    );
    expect(d.purgeInvalid().sort()).toEqual(
      ['badname1', 'badname2', 'badname3', 'notype', 'numtype', 'toolarge'].sort(),
    );
  });

  it('are never trimmed to fit a limit: too many are reported, none is deleted', () => {
    const d = new BoardDoc();
    const total = LIMITS.maxForeignObjects + 5;
    d.doc.transact(() => {
      for (let i = 0; i < total; i++) {
        const m = new Y.Map<unknown>();
        m.set('type', 'hologram');
        rawObjects(d).set(`f${String(i).padStart(5, '0')}`, m);
      }
    });
    expect(d.foreignIds.size).toBe(total);
    expect(d.foreignLimitsExceeded()).toBe(true);
    expect(d.purgeInvalid()).toEqual([]);
    expect(d.foreignIds.size).toBe(total);
  });
});

/** Byte equality without toEqual, which is slow enough on multi-MB arrays to time out. */
const sameBytes = (a: Uint8Array, b: Uint8Array) =>
  a.length === b.length && a.every((v, i) => v === b[i]);

describe('aggregate limit on preserved data', () => {
  /** One preserved object of about 30 KB, below the 32 KiB per-object limit. */
  const bulky = (n: number) => ({ type: 'hologram', n, payload: 'x'.repeat(30_000) });
  const addBulky = (d: BoardDoc, from: number, count: number) =>
    d.doc.transact(() => {
      for (let i = from; i < from + count; i++) {
        const m = new Y.Map<unknown>();
        for (const [k, v] of Object.entries(bulky(i))) m.set(k, v);
        rawObjects(d).set(`b${String(i).padStart(4, '0')}`, m);
      }
    });
  const fitsInOneMiB = 30;
  const exceedsTwoMiB = 70;

  it('keeps everything below the limit and tracks the total exactly', () => {
    const d = new BoardDoc();
    addBulky(d, 0, 60); // about 1.8 MiB
    expect(d.foreignIds.size).toBe(60);
    expect(d.foreignBytes).toBeGreaterThan(1.7 * 1024 * 1024);
    expect(d.foreignBytes).toBeLessThan(LIMITS.maxForeignBytes);
    expect(d.foreignLimitsExceeded()).toBe(false);
    expect(d.purgeInvalid()).toEqual([]);
    const before = d.foreignBytes;
    d.doc.transact(() => rawObjects(d).delete('b0000'));
    expect(d.foreignBytes).toBeLessThan(before);
    expect(d.foreignIds.size).toBe(59);
    // Rewriting an object's content changes the total by the difference, not the sum.
    d.doc.transact(() => rawObjects(d).get('b0001')!.set('payload', 'y'));
    expect(d.foreignBytes).toBeLessThan(before - 30_000);
  });

  it('reports a document over the aggregate limit and still deletes nothing', () => {
    const d = new BoardDoc();
    addBulky(d, 0, exceedsTwoMiB);
    expect(d.foreignBytes).toBeGreaterThan(LIMITS.maxForeignBytes);
    expect(d.foreignLimitsExceeded()).toBe(true);
    expect(d.purgeInvalid()).toEqual([]);
    expect(d.foreignIds.size).toBe(exceedsTwoMiB);
    expect(reload(d).foreignIds.size).toBe(exceedsTwoMiB);
  });

  it('wouldBreakLimits refuses only growth past the limit and changes nothing', () => {
    const live = new BoardDoc();
    addBulky(live, 0, 60); // 1.8 MiB, under the limit
    const grower = new BoardDoc();
    grower.applyUpdate(live.encodeState());
    addBulky(grower, 100, fitsInOneMiB); // +0.9 MiB: 2.7 MiB in total
    const growth = grower.encodeUpdateSince(live.encodeStateVector());
    const before = live.encodeState();

    expect(live.wouldBreakLimits(growth)).toBe('foreign');
    expect(live.foreignIds.size).toBe(60); // the check never touched the live document
    // Compare bytes directly: toEqual on a multi-MB array is slow enough to time out.
    expect(sameBytes(live.encodeState(), before)).toBe(true);

    const small = new BoardDoc();
    small.applyUpdate(live.encodeState());
    addBulky(small, 100, 2); // +60 KB, still under the limit
    expect(live.wouldBreakLimits(small.encodeUpdateSince(live.encodeStateVector()))).toBe(null);
  });

  it('lets a document that is already over the limit shrink or stay unchanged', () => {
    const over = new BoardDoc();
    addBulky(over, 0, exceedsTwoMiB);
    const editor = new BoardDoc();
    editor.applyUpdate(over.encodeState());
    editor.doc.transact(() => rawObjects(editor).delete('b0000'));
    const shrink = editor.encodeUpdateSince(over.encodeStateVector());
    expect(over.wouldBreakLimits(shrink)).toBe(null);
    // An unrelated edit to a known object is not growth either.
    const known = new BoardDoc();
    known.applyUpdate(over.encodeState());
    known.add(rect as never, { id: 'k' });
    expect(over.wouldBreakLimits(known.encodeUpdateSince(over.encodeStateVector()))).toBe(null);
  });
});

describe('known types stay strictly validated (the guard does not weaken validation)', () => {
  it('still rejects and purges a known type with an invalid field', () => {
    const d = new BoardDoc();
    writeRaw(d, 'badwidth', { ...rect, width: -1 });
    writeRaw(d, 'badx', { ...rect, x: 'not-a-number' });
    writeRaw(d, 'missing', { type: 'rectangle', z: 1 });
    expect([...d.invalidIds].sort()).toEqual(['badwidth', 'badx', 'missing']);
    expect(d.foreignIds.size).toBe(0);
    expect(d.purgeInvalid().sort()).toEqual(['badwidth', 'badx', 'missing']);
    expect(d.has('badwidth')).toBe(false);
  });

  it('does not let a known type name be smuggled in as foreign', () => {
    const d = new BoardDoc();
    writeRaw(d, 'sneaky', { type: 'image', z: 1, src: 'https://evil.example/x.png' });
    expect(d.foreignIds.size).toBe(0);
    expect(d.invalidIds.has('sneaky')).toBe(true);
  });

  it('still refuses an invalid update to a known object', () => {
    const d = new BoardDoc();
    writeRaw(d, 'r', rect);
    expect(() => d.update('r', { width: -5 })).toThrow();
  });
});

describe('unknown optional fields on a known type', () => {
  const extra = { futureTint: '#ff0000', futureNested: { a: [1, 2] }, futureFlag: true };

  it('are ignored by this build but stay stored, through edits, saves and syncs', () => {
    const d = new BoardDoc();
    writeRaw(d, 'r', { ...rect, ...extra });
    // This build validates and draws only what it knows ...
    expect(d.invalidIds.size).toBe(0);
    expect(d.getObject('r')).toMatchObject({ x: 10, width: 100 });
    expect(d.getObject('r')).not.toHaveProperty('futureTint');
    // ... but the stored object still carries them.
    expect(rawOf(d, 'r')).toMatchObject(extra);

    d.update('r', { x: 55, fill: '#00ff00' });
    expect(rawOf(d, 'r')).toMatchObject({ ...extra, x: 55, fill: '#00ff00' });

    expect(d.purgeInvalid()).toEqual([]);
    expect(rawOf(d, 'r')).toMatchObject(extra);

    const other = new BoardDoc();
    other.applyUpdate(d.encodeState());
    other.update('r', { y: 99 });
    d.applyUpdate(other.encodeState());
    expect(rawOf(d, 'r')).toMatchObject({ ...extra, y: 99 });
  });

  it('survive undo and redo of an edit to a known field', () => {
    const d = new BoardDoc();
    const { z: _z, ...unstacked } = rect;
    d.add(unstacked as Parameters<BoardDoc['add']>[0], { id: 'r2' });
    d.doc.transact(() => rawObjects(d).get('r2')!.set('futureTint', '#123456'));
    d.update('r2', { x: 77 });
    d.undo();
    expect(rawOf(d, 'r2')).toMatchObject({ futureTint: '#123456' });
    d.redo();
    expect(rawOf(d, 'r2')).toMatchObject({ futureTint: '#123456', x: 77 });
  });
});
