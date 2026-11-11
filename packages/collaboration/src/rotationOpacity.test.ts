import { describe, expect, it } from 'vitest';
import type * as Y from 'yjs';
import { BoardDoc } from './boardDoc';

const rawObjects = (d: BoardDoc) => d.doc.getMap<Y.Map<unknown>>('objects');
const rawOf = (d: BoardDoc, id: string) => rawObjects(d).get(id)?.toJSON();
const rectInput = {
  type: 'rectangle' as const,
  x: 10,
  y: 20,
  width: 100,
  height: 50,
  fill: '#ffffff',
  stroke: '#000000',
  strokeWidth: 2,
};
const sync = (a: BoardDoc, b: BoardDoc) => {
  const ua = a.encodeUpdateSince(b.encodeStateVector());
  const ub = b.encodeUpdateSince(a.encodeStateVector());
  b.applyUpdate(ua);
  a.applyUpdate(ub);
};
const reload = (d: BoardDoc) => {
  const next = new BoardDoc();
  next.applyUpdate(d.encodeState());
  return next;
};

describe('rotation and opacity in the Yjs document', () => {
  it('legacy objects stay free of the new fields: nothing is injected on add or update', () => {
    const d = new BoardDoc();
    const o = d.add(rectInput);
    d.update(o.id, { x: 50 });
    const raw = rawOf(d, o.id)!;
    expect('rotation' in raw).toBe(false);
    expect('opacity' in raw).toBe(false);
  });

  it('stores and round-trips rotation and opacity through save and reload', () => {
    const d = new BoardDoc();
    const o = d.add({ ...rectInput, rotation: 33.5, opacity: 0.25 });
    expect(rawOf(d, o.id)).toMatchObject({ rotation: 33.5, opacity: 0.25 });
    expect(reload(d).getObject(o.id)).toMatchObject({ rotation: 33.5, opacity: 0.25 });
  });

  it('supports every rotatable type and no others gain fields by accident', () => {
    const d = new BoardDoc();
    const text = d.add({
      type: 'text',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      text: 'a',
      fontSize: 12,
      color: '#fff',
      rotation: 10,
      opacity: 0.5,
    });
    const sticky = d.add({
      type: 'sticky',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      text: 'a',
      fontSize: 12,
      color: '#fde68a',
      rotation: -10,
      opacity: 0.5,
    });
    const image = d.add({
      type: 'image',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      src: 'art:aurora',
      rotation: 90,
      opacity: 0.5,
    } as never);
    for (const o of [text, sticky, image])
      expect(d.getObject(o.id)).toMatchObject({ opacity: 0.5 });
    expect(d.invalidIds.size).toBe(0);
  });

  it('removing the fields (resetting) deletes them, back to the legacy shape', () => {
    const d = new BoardDoc();
    const o = d.add({ ...rectInput, rotation: 45, opacity: 0.5 });
    d.update(o.id, { rotation: undefined, opacity: undefined });
    const raw = rawOf(d, o.id)!;
    expect('rotation' in raw).toBe(false);
    expect('opacity' in raw).toBe(false);
  });

  it('rotating is one undo step and undo restores the legacy shape', () => {
    const d = new BoardDoc();
    const o = d.add(rectInput);
    d.clearHistory();
    d.update(o.id, { rotation: 30, opacity: 0.5 });
    expect(d.getObject(o.id)).toMatchObject({ rotation: 30 });
    expect(d.undo()).toBe(true);
    const raw = rawOf(d, o.id)!;
    expect('rotation' in raw).toBe(false);
    expect('opacity' in raw).toBe(false);
    expect(d.redo()).toBe(true);
    expect(d.getObject(o.id)).toMatchObject({ rotation: 30, opacity: 0.5 });
  });

  it('a gesture (drag-rotate) collapses into a single undo step', () => {
    const d = new BoardDoc();
    const o = d.add(rectInput);
    d.clearHistory();
    d.beginGesture();
    for (const r of [5, 10, 20, 40]) d.update(o.id, { rotation: r });
    d.endGesture();
    expect(d.undo()).toBe(true);
    expect(d.canUndo()).toBe(false);
    expect('rotation' in rawOf(d, o.id)!).toBe(false);
  });

  it('concurrent move and rotate by two clients both survive (separate registers)', () => {
    const a = new BoardDoc();
    const o = a.add(rectInput);
    const b = reload(a);
    a.update(o.id, { x: 300, y: 400 });
    b.update(o.id, { rotation: 60, opacity: 0.5 });
    sync(a, b);
    for (const d of [a, b])
      expect(d.getObject(o.id)).toMatchObject({ x: 300, y: 400, rotation: 60, opacity: 0.5 });
  });

  it('concurrent rotations converge to one value on both sides', () => {
    const a = new BoardDoc();
    const o = a.add(rectInput);
    const b = reload(a);
    a.update(o.id, { rotation: 10 });
    b.update(o.id, { rotation: 80 });
    sync(a, b);
    expect((a.getObject(o.id) as { rotation?: number }).rotation).toBe(
      (b.getObject(o.id) as { rotation?: number }).rotation,
    );
  });

  it('an out-of-range value written by a faulty client makes only that object invalid', () => {
    const d = new BoardDoc();
    const ok = d.add(rectInput);
    const bad = d.add(rectInput);
    d.doc.transact(() => rawObjects(d).get(bad.id)!.set('opacity', 3));
    expect(d.invalidIds.has(bad.id)).toBe(true);
    expect(d.getObject(ok.id)).toBeDefined();
    expect(d.purgeInvalid()).toEqual([bad.id]);
  });
});

describe('older builds that do not know the fields', () => {
  /** An older build's schema treats `rotation` and `opacity` as unknown fields. We model it with a field THIS build does not know. */
  it('in-place edits of other fields keep unknown fields on a known object (Gate 1)', () => {
    const d = new BoardDoc();
    const o = d.add(rectInput);
    d.doc.transact(() => {
      rawObjects(d).get(o.id)!.set('futureField', { a: 1 });
    });
    d.update(o.id, { x: 99 });
    expect(rawOf(d, o.id)).toMatchObject({ x: 99, futureField: { a: 1 } });
    expect(reload(d).getObject(o.id)).toBeDefined();
    expect(d.invalidIds.size).toBe(0);
  });

  it('DOCUMENTED LIMITATION: re-adding an object through `add` drops fields the schema does not know', () => {
    const d = new BoardDoc();
    const o = d.add(rectInput);
    d.doc.transact(() => rawObjects(d).get(o.id)!.set('futureField', 1));
    const copy = d.add({ ...(d.getObject(o.id) as object), ...{ id: undefined } } as never);
    expect('futureField' in rawOf(d, copy.id)!).toBe(false);
    // The original is untouched.
    expect(rawOf(d, o.id)).toMatchObject({ futureField: 1 });
  });

  it('this build preserves rotation and opacity through duplicate-style re-add', () => {
    const d = new BoardDoc();
    const o = d.add({ ...rectInput, rotation: 20, opacity: 0.4 });
    const { id: _id, z: _z, ...rest } = d.getObject(o.id) as Record<string, unknown>;
    const copy = d.add(rest as never);
    expect(d.getObject(copy.id)).toMatchObject({ rotation: 20, opacity: 0.4 });
  });
});

describe('canonical rotation at the write paths', () => {
  it('add normalises to (-180, 180]', () => {
    const d = new BoardDoc();
    const cases: Array<[number, number]> = [
      [370, 10],
      [-350, 10],
      [360, 0],
      [-360, 0],
      [190, -170],
      [-180, 180],
      [180, 180],
      [-190, 170],
      [45.5, 45.5],
    ];
    for (const [given, stored] of cases) {
      const o = d.add({ ...rectInput, rotation: given });
      expect(rawOf(d, o.id)!.rotation, `${given}`).toBe(stored);
    }
  });

  it('update and updateMany normalise, and equivalent angles are a no-op (no needless write)', () => {
    const d = new BoardDoc();
    const a = d.add({ ...rectInput, rotation: 10 });
    const b = d.add(rectInput);
    d.clearHistory();
    d.update(a.id, { rotation: 370 }); // same angle as 10
    expect(d.canUndo()).toBe(false);
    d.updateMany([
      [a.id, { rotation: 200 }],
      [b.id, { rotation: -200 }],
    ]);
    expect(rawOf(d, a.id)!.rotation).toBe(-160);
    expect(rawOf(d, b.id)!.rotation).toBe(160);
  });

  it('keeps reset (undefined) and still rejects non-finite values', () => {
    const d = new BoardDoc();
    const o = d.add({ ...rectInput, rotation: 20 });
    d.update(o.id, { rotation: undefined });
    expect('rotation' in rawOf(d, o.id)!).toBe(false);
    expect(() => d.update(o.id, { rotation: Number.NaN })).toThrow();
    expect(() => d.update(o.id, { rotation: Infinity })).toThrow();
  });

  it('values beyond the schema range are normalised on write, so they are accepted', () => {
    const d = new BoardDoc();
    const o = d.add({ ...rectInput, rotation: 7210 });
    expect(rawOf(d, o.id)!.rotation).toBe(10);
  });
});

describe('lock and group in the Yjs document', () => {
  it('persist through reload, merge with a concurrent move, and undo cleanly', () => {
    const a = new BoardDoc();
    const o = a.add(rectInput);
    const b = reload(a);
    a.clearHistory();
    a.update(o.id, { locked: true, groupId: 'g1' });
    b.update(o.id, { x: 77 });
    sync(a, b);
    for (const d of [a, b])
      expect(d.getObject(o.id)).toMatchObject({ locked: true, groupId: 'g1', x: 77 });
    expect(reload(a).getObject(o.id)).toMatchObject({ locked: true, groupId: 'g1' });
    a.undo();
    expect('locked' in rawOf(a, o.id)!).toBe(false);
    expect('groupId' in rawOf(a, o.id)!).toBe(false);
  });
  it('an invalid value from another client invalidates only that object', () => {
    const d = new BoardDoc();
    const ok = d.add(rectInput);
    const bad = d.add(rectInput);
    d.doc.transact(() => rawObjects(d).get(bad.id)!.set('groupId', ''));
    expect(d.invalidIds.has(bad.id)).toBe(true);
    expect(d.invalidIds.has(ok.id)).toBe(false);
  });
});
