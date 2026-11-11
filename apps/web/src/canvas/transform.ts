import type { BoardObject, BoardObjectPatch } from '@collabspace/shared';
import { frameCentre, frameOf, rotatePoint, rotationOf } from './rotation';
import { selectionBounds } from './geometry';
import { measureText } from './text';
import type { Point, Rect } from './viewport';

export type RectHandle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
export type EndpointHandle = 'start' | 'end';
export type HandleId = RectHandle | EndpointHandle;

export const MIN_SIZE = 8;

export function isEndpointHandle(h: HandleId): h is EndpointHandle {
  return h === 'start' || h === 'end';
}

const RECT_HANDLES: RectHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];
const CORNERS: RectHandle[] = ['nw', 'ne', 'se', 'sw'];

/** Which handles apply to a selection. A lone line/arrow gets endpoints; text only scales. */
export function handlesFor(objects: readonly BoardObject[]): HandleId[] {
  if (objects.length === 0) return [];
  // A selection that includes a locked object cannot be resized or reshaped.
  if (objects.some((o) => o.locked === true)) return [];
  // Several objects scale uniformly when any of them is rotated (a non-uniform scale would shear
  // a rotated frame), and only the corner handles scale uniformly.
  if (objects.length > 1 && objects.some((o) => rotationOf(o) !== 0)) return CORNERS;
  if (objects.length === 1) {
    const o = objects[0]!;
    if (o.type === 'line' || o.type === 'arrow') return ['start', 'end'];
    if (o.type === 'text') return CORNERS;
  }
  return RECT_HANDLES;
}

/** World position of a handle for the given selection bounds / single object. */
export function handlePosition(handle: HandleId, bounds: Rect, single?: BoardObject): Point {
  // A single rotated object: the handle sits on the matching corner/edge of its ROTATED frame.
  if (single && !isEndpointHandle(handle) && rotationOf(single) !== 0) {
    const frame = frameOf(single)!;
    return rotatePoint(handlePosition(handle, frame), frameCentre(frame), rotationOf(single));
  }
  if (isEndpointHandle(handle)) {
    const o = single as Extract<BoardObject, { type: 'line' | 'arrow' }>;
    return handle === 'start' ? { x: o.x, y: o.y } : { x: o.x + o.dx, y: o.y + o.dy };
  }
  const { x, y, width: w, height: h } = bounds;
  const cx = x + w / 2;
  const cy = y + h / 2;
  switch (handle) {
    case 'nw':
      return { x, y };
    case 'n':
      return { x: cx, y };
    case 'ne':
      return { x: x + w, y };
    case 'e':
      return { x: x + w, y: cy };
    case 'se':
      return { x: x + w, y: y + h };
    case 's':
      return { x: cx, y: y + h };
    case 'sw':
      return { x, y: y + h };
    case 'w':
      return { x, y: cy };
  }
}

export interface ResizeOptions {
  keepAspect?: boolean;
  minSize?: number;
}

/**
 * New rectangle after dragging `handle` to `point`. The opposite edge/corner stays fixed.
 * Sizes never go below `minSize` (no flipping), so the result is always valid for the schema.
 */
export function resizeRect(
  start: Rect,
  handle: RectHandle,
  point: Point,
  { keepAspect = false, minSize = MIN_SIZE }: ResizeOptions = {},
): Rect {
  let left = start.x;
  let right = start.x + start.width;
  let top = start.y;
  let bottom = start.y + start.height;

  if (handle.includes('w')) left = Math.min(point.x, right - minSize);
  if (handle.includes('e')) right = Math.max(point.x, left + minSize);
  if (handle.includes('n')) top = Math.min(point.y, bottom - minSize);
  if (handle.includes('s')) bottom = Math.max(point.y, top + minSize);

  if (keepAspect && handle.length === 2 && start.width > 0 && start.height > 0) {
    const scale = Math.max((right - left) / start.width, (bottom - top) / start.height);
    const w = Math.max(minSize, start.width * scale);
    const h = Math.max(minSize, start.height * scale);
    // Anchor at the corner opposite the dragged one.
    if (handle.includes('w')) left = right - w;
    else right = left + w;
    if (handle.includes('n')) top = bottom - h;
    else bottom = top + h;
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Patch that maps `obj` from the selection bounds `from` onto `to` (translate + scale).
 * Works for single objects and for whole multi-selections.
 */
export function scaleObjectPatch(obj: BoardObject, from: Rect, to: Rect): BoardObjectPatch {
  const sx = from.width > 0 ? to.width / from.width : 1;
  const sy = from.height > 0 ? to.height / from.height : 1;
  const x = to.x + (obj.x - from.x) * sx;
  const y = to.y + (obj.y - from.y) * sy;

  switch (obj.type) {
    case 'rectangle':
    case 'ellipse':
    case 'sticky':
    case 'image':
    case 'projectRef':
      return { x, y, width: Math.max(0, obj.width * sx), height: Math.max(0, obj.height * sy) };
    case 'text': {
      const fontSize = Math.min(
        512,
        Math.max(6, Math.round(obj.fontSize * ((sx + sy) / 2) * 2) / 2),
      );
      const m = measureText(obj.text, fontSize);
      return { x, y, fontSize, width: m.width, height: m.height };
    }
    case 'line':
    case 'arrow':
      return { x, y, dx: obj.dx * sx, dy: obj.dy * sy };
    case 'freehand':
      return { x, y, points: obj.points.map((v, i) => (i % 2 === 0 ? v * sx : v * sy)) };
  }
}

/** Snap the direction from `anchor` to `point` to the nearest `stepDeg` increment. */
export function snapAngle(anchor: Point, point: Point, stepDeg = 15): Point {
  const dx = point.x - anchor.x;
  const dy = point.y - anchor.y;
  const len = Math.hypot(dx, dy);
  if (len === 0) return point;
  const step = (stepDeg * Math.PI) / 180;
  const angle = Math.round(Math.atan2(dy, dx) / step) * step;
  return { x: anchor.x + Math.cos(angle) * len, y: anchor.y + Math.sin(angle) * len };
}

/** Patch for dragging one end of a line or arrow; the other end stays where it is. */
export function moveEndpointPatch(
  obj: Extract<BoardObject, { type: 'line' | 'arrow' }>,
  handle: EndpointHandle,
  point: Point,
  snap = false,
): BoardObjectPatch {
  const start = { x: obj.x, y: obj.y };
  const end = { x: obj.x + obj.dx, y: obj.y + obj.dy };
  if (handle === 'end') {
    const p = snap ? snapAngle(start, point) : point;
    return { dx: p.x - start.x, dy: p.y - start.y };
  }
  const p = snap ? snapAngle(end, point) : point;
  return { x: p.x, y: p.y, dx: end.x - p.x, dy: end.y - p.y };
}

export function translatePatch(obj: BoardObject, dx: number, dy: number): BoardObjectPatch {
  return { x: obj.x + dx, y: obj.y + dy };
}

/**
 * The rectangle a resize gesture starts from. For one rotated object that is its own (unrotated)
 * frame, so the handles and the resize maths work in the object's local axes; otherwise it is the
 * selection's bounding box, as before.
 */
export function resizeStartBounds(objects: readonly BoardObject[]): Rect | null {
  if (objects.length === 1 && rotationOf(objects[0]!) !== 0) return frameOf(objects[0]!);
  return selectionBounds(objects);
}

/** True when the gesture must keep the aspect ratio (several objects, one or more rotated). */
export function mustScaleUniformly(objects: readonly BoardObject[]): boolean {
  return objects.length > 1 && objects.some((o) => rotationOf(o) !== 0);
}

/**
 * Patch for dragging `handle` of ONE rotated object to world point `world`. The pointer is taken
 * into the object's local axes (inverse rotation about its centre), the frame is resized there, and
 * the result is placed so the opposite edge/corner stays exactly where it was in the world. The
 * rotation is not touched, and the dimensions follow the same rules as an unrotated resize
 * (minimum size, aspect lock, text scaling).
 */
export function resizeRotatedPatch(
  obj: BoardObject,
  handle: RectHandle,
  world: Point,
  options: ResizeOptions = {},
): BoardObjectPatch {
  const frame = frameOf(obj);
  const deg = rotationOf(obj);
  if (!frame || deg === 0) {
    const next = resizeRect(frame ?? selectionBounds([obj])!, handle, world, options);
    return scaleObjectPatch(obj, frame ?? selectionBounds([obj])!, next);
  }
  const centre = frameCentre(frame);
  const local = rotatePoint(world, centre, -deg);
  const next = resizeRect(frame, handle, local, options);
  const patch = scaleObjectPatch(obj, frame, next) as { width?: number; height?: number };
  const w = patch.width ?? next.width;
  const h = patch.height ?? next.height;

  // The anchor is the edge/corner OPPOSITE the handle (as fractions of the frame: 0, 0.5, 1).
  const fx = handle.includes('w') ? 1 : handle.includes('e') ? 0 : 0.5;
  const fy = handle.includes('n') ? 1 : handle.includes('s') ? 0 : 0.5;
  const placed = anchoredFrame(frame, deg, w, h, fx, fy);
  return { ...patch, x: placed.x, y: placed.y };
}

/**
 * The frame of size (w, h), rotated by `degrees` about its own centre, positioned so that the point
 * at fractions (fx, fy) of it lands exactly where the same point of `frame` lands in the world.
 * (0, 0) is the top-left corner, (1, 1) the bottom-right, (0.5, 0.5) the centre.
 */
export function anchoredFrame(
  frame: Rect,
  degrees: number,
  w: number,
  h: number,
  fx: number,
  fy: number,
): Rect {
  const anchor = rotatePoint(
    { x: frame.x + fx * frame.width, y: frame.y + fy * frame.height },
    frameCentre(frame),
    degrees,
  );
  // New centre such that the rotated anchor of the new size lands on the old anchor.
  const off = rotatePoint({ x: (fx - 0.5) * w, y: (fy - 0.5) * h }, { x: 0, y: 0 }, degrees);
  return { x: anchor.x - off.x - w / 2, y: anchor.y - off.y - h / 2, width: w, height: h };
}
