/**
 * Camera maths for the infinite canvas. Everything here is pure so it can be unit tested.
 *
 * A viewport stores the WORLD coordinate that sits at the top-left corner of the canvas, plus a
 * zoom factor (screen pixels per world unit):
 *
 *   screen = (world - (vp.x, vp.y)) * zoom        world = screen / zoom + (vp.x, vp.y)
 *
 * "Screen" means CSS pixels relative to the canvas element. Device-pixel scaling is applied once,
 * by the renderer, and never leaks into these functions.
 */

export interface Point {
  x: number;
  y: number;
}
export interface Size {
  width: number;
  height: number;
}
export interface Rect extends Point, Size {}
export interface Viewport extends Point {
  zoom: number;
}

export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;
export const DEFAULT_VIEWPORT: Viewport = { x: 0, y: 0, zoom: 1 };

export function clampZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom));
}

export function screenToWorld(vp: Viewport, screen: Point): Point {
  return { x: screen.x / vp.zoom + vp.x, y: screen.y / vp.zoom + vp.y };
}

export function worldToScreen(vp: Viewport, world: Point): Point {
  return { x: (world.x - vp.x) * vp.zoom, y: (world.y - vp.y) * vp.zoom };
}

/** Move the camera by a screen-space delta (dragging the canvas right moves content right). */
export function panBy(vp: Viewport, dxScreen: number, dyScreen: number): Viewport {
  return { ...vp, x: vp.x - dxScreen / vp.zoom, y: vp.y - dyScreen / vp.zoom };
}

/** Change zoom while keeping the world point under `anchor` (screen px) fixed. */
export function zoomAt(vp: Viewport, anchor: Point, nextZoom: number): Viewport {
  const zoom = clampZoom(nextZoom);
  const world = screenToWorld(vp, anchor);
  return { zoom, x: world.x - anchor.x / zoom, y: world.y - anchor.y / zoom };
}

/** The world-space rectangle currently visible in a canvas of `size` CSS pixels. */
export function visibleWorldRect(vp: Viewport, size: Size): Rect {
  return { x: vp.x, y: vp.y, width: size.width / vp.zoom, height: size.height / vp.zoom };
}

export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}
export const NO_INSETS: Insets = { top: 0, right: 0, bottom: 0, left: 0 };

/**
 * A viewport that centres `bounds` in the free area of `size` with `padding` screen pixels around
 * it. `insets` describe floating UI (tool rail, toolbars) that content should not slide under.
 */
export function fitBounds(
  bounds: Rect,
  size: Size,
  padding = 64,
  maxZoom = 1.5,
  insets: Insets = NO_INSETS,
): Viewport {
  const freeW = size.width - insets.left - insets.right;
  const freeH = size.height - insets.top - insets.bottom;
  if (freeW <= 0 || freeH <= 0) return DEFAULT_VIEWPORT;
  const availW = Math.max(1, freeW - padding * 2);
  const availH = Math.max(1, freeH - padding * 2);
  const zoom = clampZoom(
    Math.min(availW / Math.max(1, bounds.width), availH / Math.max(1, bounds.height), maxZoom),
  );
  // The content centre should land on the centre of the free area.
  const screenCx = insets.left + freeW / 2;
  const screenCy = insets.top + freeH / 2;
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  return { zoom, x: cx - screenCx / zoom, y: cy - screenCy / zoom };
}

/**
 * Convert a wheel delta to a multiplicative zoom factor.
 *
 * Browsers report trackpad pinch as ctrl+wheel with small deltas, but a real mouse wheel with
 * Ctrl held sends ~100 per notch. Pinch deltas are therefore clamped tightly so one notch is a
 * modest step (about 1.3x) instead of a jump.
 */
export function wheelZoomFactor(deltaY: number, isPinch: boolean): number {
  const limit = isPinch ? 25 : 100;
  const clamped = Math.max(-limit, Math.min(limit, deltaY));
  return Math.exp(-clamped * (isPinch ? 0.01 : 0.0015));
}
