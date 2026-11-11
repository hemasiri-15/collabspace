/**
 * The shared offscreen surface used to draw ONE object as a group before it is composited with
 * partial opacity.
 *
 * Why: `globalAlpha` applies to each drawing operation. A shape with a fill and a stroke would show
 * a darker band where the two overlap, and a sticky note's text would blend with the paper behind
 * it. Drawing the whole object at full strength into a transparent layer and compositing that once
 * gives the same result as a group opacity in SVG.
 *
 * One surface is kept for the whole page and only ever grows, so a frame allocates nothing in the
 * steady state. It is cleared (over the area about to be used) before every object and the 2D state
 * is reset with save/restore, so nothing - shadow, clip, dash, alpha - can leak from one object to
 * the next or into the visible canvas.
 */

export interface LayerSurface {
  canvas: CanvasImageSource;
  ctx: CanvasRenderingContext2D;
  /** Current pixel capacity. */
  width: number;
  height: number;
}

type Factory = (width: number, height: number) => LayerSurface | null;

const GROW_STEP = 256; // round capacity up so a slowly growing object does not reallocate each frame

const defaultFactory: Factory = (width, height) => {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  return ctx ? { canvas, ctx, width, height } : null;
};

let factory: Factory = defaultFactory;
let surface: LayerSurface | null = null;

/** A surface at least `width` x `height` pixels, cleared over that area; null if none can be made. */
export function acquireLayer(width: number, height: number): LayerSurface | null {
  if (!surface || surface.width < width || surface.height < height) {
    const w = Math.ceil(Math.max(width, surface?.width ?? 0) / GROW_STEP) * GROW_STEP;
    const h = Math.ceil(Math.max(height, surface?.height ?? 0) / GROW_STEP) * GROW_STEP;
    surface = factory(w, h);
    if (!surface) return null;
    // A fresh canvas is already transparent and in its default state.
  } else {
    const { ctx } = surface;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height); // ignores alpha, shadow and compositing: pixels become 0
    ctx.restore();
  }
  return surface;
}

/** Forget the surface so the next use allocates a fresh one (after a failure). */
export function discardLayer(): void {
  surface = null;
}

/** For tests: replace the surface factory (and forget the current surface). */
export function setLayerFactoryForTests(next: Factory | null): void {
  factory = next ?? defaultFactory;
  surface = null;
}
