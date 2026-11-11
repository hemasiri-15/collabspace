import type { BoardObject } from '@collabspace/shared';
import { geometryBounds, inflate, rectsIntersect } from './geometry';
import { frameOf, toLocalPoint } from './rotation';
import type { Point, Rect } from './viewport';

/** Distance from point p to the segment a-b. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

export function pointInRect(p: Point, r: Rect): boolean {
  return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
}

export function rectContains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

/** The object's own frame (what its x/y/width/height describe), not its rotated bounding box. */
const frameBox = (obj: BoardObject): Rect => frameOf(obj) ?? geometryBounds(obj);

const isHollow = (fill: string) => fill === 'transparent' || fill === 'none' || fill === '';

function distanceToRectBorder(p: Point, r: Rect): number {
  const cx = Math.max(r.x, Math.min(p.x, r.x + r.width));
  const cy = Math.max(r.y, Math.min(p.y, r.y + r.height));
  const inside = cx === p.x && cy === p.y;
  if (!inside) return Math.hypot(p.x - cx, p.y - cy);
  return Math.min(p.x - r.x, r.x + r.width - p.x, p.y - r.y, r.y + r.height - p.y);
}

/**
 * Does `p` (world coordinates) hit the object? `tolerance` is in world units (callers divide a
 * screen-pixel slop by the zoom). Hollow shapes only respond near their outline, so objects drawn
 * inside a transparent frame stay reachable.
 */
export function hitTestObject(obj: BoardObject, world: Point, tolerance: number): boolean {
  // A rotated object is tested in its own unrotated frame (inverse rotation about its centre), so
  // the empty corners of its bounding box never select it. Unrotated objects get `world` back as is.
  const p = toLocalPoint(obj, world);
  switch (obj.type) {
    case 'text':
    case 'sticky':
    case 'image':
    case 'projectRef':
      return pointInRect(p, inflate(frameBox(obj), tolerance));

    case 'rectangle': {
      const r = frameBox(obj);
      if (!isHollow(obj.fill)) return pointInRect(p, inflate(r, tolerance + obj.strokeWidth / 2));
      return (
        pointInRect(p, inflate(r, tolerance + obj.strokeWidth / 2)) &&
        distanceToRectBorder(p, r) <= tolerance + obj.strokeWidth / 2
      );
    }

    case 'ellipse': {
      const rx = obj.width / 2;
      const ry = obj.height / 2;
      if (rx === 0 || ry === 0) return false;
      const d = Math.hypot((p.x - (obj.x + rx)) / rx, (p.y - (obj.y + ry)) / ry);
      const slop = (tolerance + obj.strokeWidth / 2) / Math.min(rx, ry);
      return isHollow(obj.fill) ? Math.abs(d - 1) <= slop : d <= 1 + slop;
    }

    case 'line':
    case 'arrow':
      return (
        distanceToSegment(p, { x: obj.x, y: obj.y }, { x: obj.x + obj.dx, y: obj.y + obj.dy }) <=
        tolerance + obj.strokeWidth / 2
      );

    case 'freehand': {
      const reach = tolerance + obj.strokeWidth / 2;
      if (!pointInRect(p, inflate(geometryBounds(obj), reach))) return false;
      const pts = obj.points;
      if (pts.length === 2)
        return Math.hypot(p.x - (obj.x + pts[0]!), p.y - (obj.y + pts[1]!)) <= reach;
      for (let i = 0; i + 3 < pts.length; i += 2) {
        const a = { x: obj.x + pts[i]!, y: obj.y + pts[i + 1]! };
        const b = { x: obj.x + pts[i + 2]!, y: obj.y + pts[i + 3]! };
        if (distanceToSegment(p, a, b) <= reach) return true;
      }
      return false;
    }
  }
}

/** The topmost object under `p`. `objects` must be in paint order (as BoardDoc returns them). */
export function hitTestAt(
  objects: readonly BoardObject[],
  p: Point,
  tolerance: number,
): BoardObject | null {
  for (let i = objects.length - 1; i >= 0; i--) {
    const obj = objects[i]!;
    if (hitTestObject(obj, p, tolerance)) return obj;
  }
  return null;
}

/** Objects fully inside `rect` (marquee selection). */
export function objectsInRect(objects: readonly BoardObject[], rect: Rect): BoardObject[] {
  return objects.filter((o) => {
    const b = geometryBounds(o);
    return rectsIntersect(b, rect) && rectContains(rect, b);
  });
}
