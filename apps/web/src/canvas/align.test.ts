import { describe, expect, it } from 'vitest';
import { BoardDoc } from '@collabspace/collaboration';
import type { NewBoardObject } from '@collabspace/shared';
import { alignEntries, distributeEntries } from './align';
import { geometryBounds } from './geometry';

const box = (x: number, y: number, width: number, height: number): NewBoardObject => ({
  type: 'rectangle',
  x,
  y,
  width,
  height,
  fill: 'transparent',
  stroke: 'auto',
  strokeWidth: 2,
});

function setup(...items: NewBoardObject[]) {
  const doc = new BoardDoc();
  const ids = items.map((i) => doc.add(i).id);
  const apply = (entries: ReturnType<typeof alignEntries>) => doc.updateMany(entries);
  const bounds = () => ids.map((id) => geometryBounds(doc.getObject(id)!));
  const objs = () => ids.map((id) => doc.getObject(id)!);
  return { doc, ids, apply, bounds, objs };
}

describe('alignEntries', () => {
  it('aligns left, right and centre to the selection box', () => {
    const t = setup(box(0, 0, 40, 20), box(100, 50, 60, 20), box(30, 100, 10, 20));
    t.apply(alignEntries(t.objs(), 'left'));
    expect(t.bounds().map((b) => b.x)).toEqual([0, 0, 0]);
    const r = setup(box(0, 0, 40, 20), box(100, 50, 60, 20));
    r.apply(alignEntries(r.objs(), 'right'));
    expect(r.bounds().map((b) => b.x + b.width)).toEqual([160, 160]);
    const c = setup(box(0, 0, 40, 20), box(100, 50, 60, 20));
    c.apply(alignEntries(c.objs(), 'hcenter'));
    expect(c.bounds().map((b) => b.x + b.width / 2)).toEqual([80, 80]);
  });

  it('aligns vertically', () => {
    const t = setup(box(0, 0, 10, 20), box(0, 90, 10, 10));
    t.apply(alignEntries(t.objs(), 'bottom'));
    expect(t.bounds().map((b) => b.y + b.height)).toEqual([100, 100]);
    const m = setup(box(0, 0, 10, 20), box(0, 80, 10, 20));
    m.apply(alignEntries(m.objs(), 'vmiddle'));
    expect(m.bounds().map((b) => b.y + b.height / 2)).toEqual([50, 50]);
  });

  it('does nothing for fewer than two objects or when already aligned', () => {
    const t = setup(box(0, 0, 10, 10));
    expect(alignEntries(t.objs(), 'left')).toEqual([]);
    const u = setup(box(0, 0, 10, 10), box(0, 50, 20, 10));
    expect(alignEntries(u.objs(), 'left')).toEqual([]);
  });

  it('moves lines and freehand by translating their origin', () => {
    const doc = new BoardDoc();
    const a = doc.add(box(100, 0, 20, 20));
    const l = doc.add({
      type: 'line',
      x: 10,
      y: 50,
      dx: 40,
      dy: 0,
      stroke: 'auto',
      strokeWidth: 2,
    });
    doc.updateMany(
      alignEntries(
        [a, l].map((o) => doc.getObject(o.id)!),
        'left',
      ),
    );
    expect(geometryBounds(doc.getObject(l.id)!).x).toBe(10);
    expect(geometryBounds(doc.getObject(a.id)!).x).toBe(10);
  });
});

describe('distributeEntries', () => {
  it('equalises horizontal gaps and keeps the outer objects fixed', () => {
    const t = setup(box(0, 0, 20, 10), box(30, 0, 20, 10), box(200, 0, 20, 10));
    t.apply(distributeEntries(t.objs(), 'horizontal'));
    const b = t.bounds();
    expect(b[0]!.x).toBe(0);
    expect(b[2]!.x).toBe(200);
    expect(b[1]!.x - (b[0]!.x + b[0]!.width)).toBeCloseTo(b[2]!.x - (b[1]!.x + b[1]!.width));
  });

  it('works vertically, with unequal sizes and regardless of selection order', () => {
    const t = setup(box(0, 300, 10, 50), box(0, 0, 10, 10), box(0, 40, 10, 100));
    t.apply(distributeEntries(t.objs(), 'vertical'));
    const sorted = t.bounds().sort((a, b) => a.y - b.y);
    const g1 = sorted[1]!.y - (sorted[0]!.y + sorted[0]!.height);
    const g2 = sorted[2]!.y - (sorted[1]!.y + sorted[1]!.height);
    expect(g1).toBeCloseTo(g2);
    expect(sorted[0]!.y).toBe(0);
  });

  it('needs three objects', () => {
    const t = setup(box(0, 0, 10, 10), box(50, 0, 10, 10));
    expect(distributeEntries(t.objs(), 'horizontal')).toEqual([]);
  });
});
