import type { NewBoardObject } from '@collabspace/shared';
import { snapAngle } from './transform';
import { measureText } from './text';
import type { Point, Rect } from './viewport';

/** Style applied to newly created objects. `auto` resolves to the theme's ink colour at draw time. */
export const DEFAULT_STYLE = {
  stroke: 'auto',
  fill: 'transparent',
  strokeWidth: 3,
  radius: 10,
  textColor: 'auto',
  fontSize: 24,
  stickyColor: '#fde68a',
  stickyFontSize: 17,
  stickySize: { width: 170, height: 130 },
  clickShapeSize: { width: 160, height: 100 },
} as const;

export interface DragModifiers {
  /** Constrain to a square/circle, or snap lines to 15° steps. */
  shift?: boolean;
  /** Treat the first point as the centre. */
  alt?: boolean;
}

/** Rectangle spanned by a drag, normalised so width/height are never negative. */
export function rectFromDrag(a: Point, b: Point, { shift, alt }: DragModifiers = {}): Rect {
  let dx = b.x - a.x;
  let dy = b.y - a.y;
  if (shift) {
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    dx = Math.sign(dx || 1) * m;
    dy = Math.sign(dy || 1) * m;
  }
  if (alt) {
    return {
      x: a.x - Math.abs(dx),
      y: a.y - Math.abs(dy),
      width: Math.abs(dx) * 2,
      height: Math.abs(dy) * 2,
    };
  }
  return {
    x: Math.min(a.x, a.x + dx),
    y: Math.min(a.y, a.y + dy),
    width: Math.abs(dx),
    height: Math.abs(dy),
  };
}

/** End offset for a line/arrow drag from `a` to `b` (shift snaps to 15° steps). */
export function lineFromDrag(
  a: Point,
  b: Point,
  { shift }: DragModifiers = {},
): { dx: number; dy: number } {
  const p = shift ? snapAngle(a, b) : b;
  return { dx: p.x - a.x, dy: p.y - a.y };
}

/**
 * Ramer–Douglas–Peucker simplification (iterative, so long strokes cannot overflow the stack).
 * Always keeps the first and last point.
 */
export function simplifyPath(points: readonly Point[], epsilon: number): Point[] {
  if (points.length <= 2) return [...points];
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: Array<[number, number]> = [[0, points.length - 1]];
  while (stack.length) {
    const [lo, hi] = stack.pop()!;
    const a = points[lo]!;
    const b = points[hi]!;
    let maxDist = 0;
    let index = -1;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.hypot(dx, dy);
    for (let i = lo + 1; i < hi; i++) {
      const p = points[i]!;
      const d =
        len === 0
          ? Math.hypot(p.x - a.x, p.y - a.y)
          : Math.abs(dy * (p.x - a.x) - dx * (p.y - a.y)) / len;
      if (d > maxDist) {
        maxDist = d;
        index = i;
      }
    }
    if (index !== -1 && maxDist > epsilon) {
      keep[index] = 1;
      stack.push([lo, index], [index, hi]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Origin plus flat relative coordinates, the storage format of freehand objects. */
export function toFreehandGeometry(points: readonly Point[]): {
  x: number;
  y: number;
  points: number[];
} {
  const origin = points[0] ?? { x: 0, y: 0 };
  const flat: number[] = [];
  for (const p of points) flat.push(p.x - origin.x, p.y - origin.y);
  if (flat.length === 0) flat.push(0, 0);
  return { x: origin.x, y: origin.y, points: flat };
}

export function newTextObject(at: Point, text = ''): NewBoardObject {
  const m = measureText(text || ' ', DEFAULT_STYLE.fontSize);
  return {
    type: 'text',
    x: at.x,
    y: at.y,
    width: m.width,
    height: m.height,
    text,
    fontSize: DEFAULT_STYLE.fontSize,
    color: DEFAULT_STYLE.textColor,
  };
}

export function newStickyObject(
  at: Point,
  text = '',
  color: string = DEFAULT_STYLE.stickyColor,
): NewBoardObject {
  return {
    type: 'sticky',
    x: at.x,
    y: at.y,
    width: DEFAULT_STYLE.stickySize.width,
    height: DEFAULT_STYLE.stickySize.height,
    text,
    fontSize: DEFAULT_STYLE.stickyFontSize,
    color,
  };
}
