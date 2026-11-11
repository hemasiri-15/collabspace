import { normalizeRotation, type BoardObject } from '@collabspace/shared';
import type { Point, Rect } from './viewport';

/**
 * Rotation and opacity helpers shared by geometry, hit-testing, resizing, rendering and export.
 *
 * Convention: y points down, `rotation` is in degrees and positive is CLOCKWISE on screen (the
 * same as Canvas `rotate()` and SVG `rotate()`). The origin is the centre of the object's own
 * (x, y, width, height) frame. A point p maps to c + R(θ)(p - c) with R = [[cos, -sin], [sin, cos]].
 *
 * Only the rectangle-framed types carry these fields (see `TRANSFORMABLE`). Every function here
 * answers "no rotation" / "opaque" for the others, and for legacy objects, without allocating.
 */

export type TransformableObject = Extract<
  BoardObject,
  { type: 'rectangle' | 'ellipse' | 'text' | 'sticky' | 'image' }
>;

const TRANSFORMABLE = new Set<string>(['rectangle', 'ellipse', 'text', 'sticky', 'image']);

export function isTransformable(obj: BoardObject): obj is TransformableObject {
  return TRANSFORMABLE.has(obj.type);
}

/**
 * The object's rotation in degrees, normalised to (-180, 180]; 0 when absent, for a full turn and
 * for types that cannot rotate. Equivalent stored angles (190 and -170) therefore give the same
 * value, so they render, hit-test and export identically.
 */
export function rotationOf(obj: BoardObject): number {
  if (!isTransformable(obj)) return 0;
  const r = obj.rotation;
  if (r === undefined || r === 0) return 0;
  return normalizeRotation(r);
}

/** The object's opacity: 1 when absent and for types that do not support it. */
export function opacityOf(obj: BoardObject): number {
  if (!isTransformable(obj)) return 1;
  return obj.opacity ?? 1;
}

/** Sine and cosine of an angle in degrees, exact for multiples of 90 (no 6e-17 noise). */
export function sinCos(degrees: number): { sin: number; cos: number } {
  const d = normalizeRotation(degrees);
  if (d === 0) return { sin: 0, cos: 1 };
  if (d === 90) return { sin: 1, cos: 0 };
  if (d === 180) return { sin: 0, cos: -1 };
  if (d === -90) return { sin: -1, cos: 0 };
  const rad = (d * Math.PI) / 180;
  return { sin: Math.sin(rad), cos: Math.cos(rad) };
}

export function frameCentre(frame: Rect): Point {
  return { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
}

/** Rotate `p` about `c` by `degrees` (clockwise on screen). */
export function rotatePoint(p: Point, c: Point, degrees: number): Point {
  const { sin, cos } = sinCos(degrees);
  const dx = p.x - c.x;
  const dy = p.y - c.y;
  return { x: c.x + dx * cos - dy * sin, y: c.y + dx * sin + dy * cos };
}

/** The frame (x, y, width, height) of a transformable object, before rotation. */
export function frameOf(obj: BoardObject): Rect | null {
  return isTransformable(obj) ? { x: obj.x, y: obj.y, width: obj.width, height: obj.height } : null;
}

/** The four corners of `frame` rotated about its centre, in order nw, ne, se, sw. */
export function rotatedCorners(frame: Rect, degrees: number): [Point, Point, Point, Point] {
  const c = frameCentre(frame);
  const { x, y, width: w, height: h } = frame;
  return [
    rotatePoint({ x, y }, c, degrees),
    rotatePoint({ x: x + w, y }, c, degrees),
    rotatePoint({ x: x + w, y: y + h }, c, degrees),
    rotatePoint({ x, y: y + h }, c, degrees),
  ];
}

/**
 * Axis-aligned bounds of `frame` rotated about its centre. Half-extents are
 * hx = (|cos|·w + |sin|·h) / 2 and hy = (|sin|·w + |cos|·h) / 2, around the (unchanged) centre.
 */
export function rotatedBounds(frame: Rect, degrees: number): Rect {
  if (normalizeRotation(degrees) === 0) return frame;
  const { sin, cos } = sinCos(degrees);
  const hx = (Math.abs(cos) * frame.width + Math.abs(sin) * frame.height) / 2;
  const hy = (Math.abs(sin) * frame.width + Math.abs(cos) * frame.height) / 2;
  const c = frameCentre(frame);
  return { x: c.x - hx, y: c.y - hy, width: hx * 2, height: hy * 2 };
}

/**
 * Map a world point into the object's own unrotated frame (the inverse rotation about the
 * centre). Hit-testing then runs against the plain rectangle or ellipse, so the empty corners of
 * the rotated bounding box never select the object.
 */
export function toLocalPoint(obj: BoardObject, p: Point): Point {
  const deg = rotationOf(obj);
  if (deg === 0) return p;
  const frame = frameOf(obj)!;
  return rotatePoint(p, frameCentre(frame), -deg);
}
