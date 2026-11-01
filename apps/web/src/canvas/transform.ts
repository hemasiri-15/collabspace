import type { BoardObject, BoardObjectPatch } from '@collabspace/shared';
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
  if (objects.length === 1) {
    const o = objects[0]!;
    if (o.type === 'line' || o.type === 'arrow') return ['start', 'end'];
    if (o.type === 'text') return CORNERS;
  }
  return RECT_HANDLES;
}

/** World position of a handle for the given selection bounds / single object. */
export function handlePosition(handle: HandleId, bounds: Rect, single?: BoardObject): Point {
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
