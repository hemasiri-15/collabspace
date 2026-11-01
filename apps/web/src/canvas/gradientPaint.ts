import { linearGradientLine, parseGradient } from '@collabspace/shared';

/**
 * A canvas gradient for a shape's `fillGradient`, or null when the stored value is not a valid
 * gradient (the caller then falls back to the plain `fill`).
 */
export function canvasGradient(
  ctx: CanvasRenderingContext2D,
  value: string | undefined,
  x: number,
  y: number,
  width: number,
  height: number,
): CanvasGradient | null {
  if (!value) return null;
  const g = parseGradient(value);
  if (!g || width <= 0 || height <= 0) return null;
  let paint: CanvasGradient;
  if (g.kind === 'radial') {
    const cx = x + width / 2;
    const cy = y + height / 2;
    // A circle sized to the larger side, centred in the box (the SVG exporter does the same).
    paint = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(width, height) / 2);
  } else {
    const l = linearGradientLine(g.angle, x, y, width, height);
    paint = ctx.createLinearGradient(l.x1, l.y1, l.x2, l.y2);
  }
  for (const stop of g.stops) paint.addColorStop(stop.at, stop.color);
  return paint;
}
