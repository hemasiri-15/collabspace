import type { BoardObject } from '@collabspace/shared';
import { frameOf, rotatedBounds, rotationOf } from './rotation';
import type { Rect } from './viewport';

const boundsCache = new WeakMap<BoardObject, Rect>();

/**
 * Axis-aligned world bounds of an object, including half its stroke. Results are cached per
 * object identity: BoardDoc returns a new object whenever fields change, so a stale entry can
 * never be read.
 */
export function objectBounds(obj: BoardObject): Rect {
  const cached = boundsCache.get(obj);
  if (cached) return cached;
  const bounds = computeBounds(obj);
  boundsCache.set(obj, bounds);
  return bounds;
}

function computeBounds(obj: BoardObject): Rect {
  // A rotated object: the box around its rotated frame, plus half the stroke (round joins make the
  // outline a disc-sum of the frame, so the inflation is exact). Everything else takes the
  // original path below, untouched.
  const deg = rotationOf(obj);
  if (deg !== 0) {
    const turned = rotatedBounds(frameOf(obj)!, deg);
    return obj.type === 'rectangle' || obj.type === 'ellipse'
      ? inflate(turned, obj.strokeWidth / 2)
      : turned;
  }
  switch (obj.type) {
    case 'rectangle':
    case 'ellipse':
      return inflate(
        { x: obj.x, y: obj.y, width: obj.width, height: obj.height },
        obj.strokeWidth / 2,
      );
    case 'text':
    case 'sticky':
    case 'image':
    case 'projectRef':
      return { x: obj.x, y: obj.y, width: obj.width, height: obj.height };
    case 'line':
    case 'arrow': {
      const half = obj.strokeWidth / 2 + (obj.type === 'arrow' ? obj.strokeWidth * 3 : 0);
      return inflate(
        {
          x: Math.min(obj.x, obj.x + obj.dx),
          y: Math.min(obj.y, obj.y + obj.dy),
          width: Math.abs(obj.dx),
          height: Math.abs(obj.dy),
        },
        half,
      );
    }
    case 'freehand': {
      let minX = 0;
      let minY = 0;
      let maxX = 0;
      let maxY = 0;
      for (let i = 0; i + 1 < obj.points.length; i += 2) {
        const px = obj.points[i]!;
        const py = obj.points[i + 1]!;
        if (i === 0) {
          minX = maxX = px;
          minY = maxY = py;
        } else {
          if (px < minX) minX = px;
          if (px > maxX) maxX = px;
          if (py < minY) minY = py;
          if (py > maxY) maxY = py;
        }
      }
      return inflate(
        { x: obj.x + minX, y: obj.y + minY, width: maxX - minX, height: maxY - minY },
        obj.strokeWidth / 2,
      );
    }
  }
}

/**
 * Bounds of the object's own geometry, WITHOUT stroke inflation. This is what selection boxes,
 * resize handles and marquee selection operate on, so transforms map exactly onto object fields.
 * For a rotated object this is the axis-aligned box around the rotated frame (its visual extent);
 * the frame itself, which the fields describe, is `frameOf` in rotation.ts.
 */
export function geometryBounds(obj: BoardObject): Rect {
  const deg = rotationOf(obj);
  if (deg !== 0) return rotatedBounds(frameOf(obj)!, deg); // the visual extent of a rotated object
  switch (obj.type) {
    case 'rectangle':
    case 'ellipse':
    case 'text':
    case 'sticky':
    case 'image':
    case 'projectRef':
      return { x: obj.x, y: obj.y, width: obj.width, height: obj.height };
    case 'line':
    case 'arrow':
      return {
        x: Math.min(obj.x, obj.x + obj.dx),
        y: Math.min(obj.y, obj.y + obj.dy),
        width: Math.abs(obj.dx),
        height: Math.abs(obj.dy),
      };
    case 'freehand': {
      const b = computeBounds({ ...obj, strokeWidth: 0 });
      return b;
    }
  }
}

export function selectionBounds(objects: readonly BoardObject[]): Rect | null {
  return unionBounds(objects.map(geometryBounds));
}

export function inflate(r: Rect, by: number): Rect {
  return { x: r.x - by, y: r.y - by, width: r.width + by * 2, height: r.height + by * 2 };
}

export function rectsIntersect(a: Rect, b: Rect): boolean {
  return (
    a.x <= b.x + b.width && a.x + a.width >= b.x && a.y <= b.y + b.height && a.y + a.height >= b.y
  );
}

export function unionBounds(rects: readonly Rect[]): Rect | null {
  if (rects.length === 0) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const r of rects) {
    minX = Math.min(minX, r.x);
    minY = Math.min(minY, r.y);
    maxX = Math.max(maxX, r.x + r.width);
    maxY = Math.max(maxY, r.y + r.height);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function contentBounds(objects: readonly BoardObject[]): Rect | null {
  return unionBounds(objects.map(objectBounds));
}
