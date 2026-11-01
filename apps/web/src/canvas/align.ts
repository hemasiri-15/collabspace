import type { BoardObject, BoardObjectPatch } from '@collabspace/shared';
import { geometryBounds, selectionBounds } from './geometry';
import { translatePatch } from './transform';

export type AlignEdge = 'left' | 'hcenter' | 'right' | 'top' | 'vmiddle' | 'bottom';
export type DistributeAxis = 'horizontal' | 'vertical';
export type PatchEntries = Array<[string, BoardObjectPatch]>;

/** Move every object so the chosen edge/centre matches the selection's bounding box. */
export function alignEntries(objects: readonly BoardObject[], edge: AlignEdge): PatchEntries {
  if (objects.length < 2) return [];
  const box = selectionBounds(objects);
  if (!box) return [];
  const entries: PatchEntries = [];
  for (const o of objects) {
    const b = geometryBounds(o);
    let dx = 0;
    let dy = 0;
    switch (edge) {
      case 'left':
        dx = box.x - b.x;
        break;
      case 'hcenter':
        dx = box.x + box.width / 2 - (b.x + b.width / 2);
        break;
      case 'right':
        dx = box.x + box.width - (b.x + b.width);
        break;
      case 'top':
        dy = box.y - b.y;
        break;
      case 'vmiddle':
        dy = box.y + box.height / 2 - (b.y + b.height / 2);
        break;
      case 'bottom':
        dy = box.y + box.height - (b.y + b.height);
        break;
    }
    if (dx !== 0 || dy !== 0) entries.push([o.id, translatePatch(o, dx, dy)]);
  }
  return entries;
}

/**
 * Equalise the gaps between objects along one axis. The two outermost objects stay where they
 * are; needs at least three objects. Order is by current position, ties broken by id.
 */
export function distributeEntries(
  objects: readonly BoardObject[],
  axis: DistributeAxis,
): PatchEntries {
  if (objects.length < 3) return [];
  const h = axis === 'horizontal';
  const items = objects
    .map((o) => ({ o, b: geometryBounds(o) }))
    .sort((a, b) => (h ? a.b.x - b.b.x : a.b.y - b.b.y) || (a.o.id < b.o.id ? -1 : 1));
  const first = items[0]!.b;
  const last = items[items.length - 1]!.b;
  const size = (r: { width: number; height: number }) => (h ? r.width : r.height);
  const start = (r: { x: number; y: number }) => (h ? r.x : r.y);
  const span = start(last) + size(last) - start(first);
  const total = items.reduce((sum, i) => sum + size(i.b), 0);
  const gap = (span - total) / (items.length - 1);
  const entries: PatchEntries = [];
  let cursor = start(first);
  for (const { o, b } of items) {
    const delta = cursor - start(b);
    if (Math.abs(delta) > 1e-9)
      entries.push([o.id, translatePatch(o, h ? delta : 0, h ? 0 : delta)]);
    cursor += size(b) + gap;
  }
  return entries;
}
