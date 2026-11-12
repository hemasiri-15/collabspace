import type { Point } from './viewport';

/**
 * Pen settings for the freehand tool. Strokes stay vector objects: there is no pressure, no blend
 * mode and no raster layer. A preset is just a width, opacity and smoothing together.
 */
export type Symmetry = 'off' | 'vertical' | 'horizontal' | 'both' | 'radial';

export interface BrushSettings {
  preset: string;
  /** Stroke width in world units (1-64). */
  width: number;
  /** 0.1-1, applied to the whole stroke. */
  opacity: number;
  /** 0 = follow the hand exactly, 1 = heavily smoothed. */
  smoothing: number;
  symmetry: Symmetry;
  /** Number of radial copies when symmetry is radial (3-12). */
  radialCount: number;
  /** Eraser mode: dragging removes the freehand strokes it touches instead of drawing. */
  eraser: boolean;
}

export interface BrushPreset {
  id: string;
  label: string;
  width: number;
  opacity: number;
  smoothing: number;
}

export const BRUSH_PRESETS: readonly BrushPreset[] = [
  { id: 'fine', label: 'Fine pen', width: 2, opacity: 1, smoothing: 0.15 },
  { id: 'marker', label: 'Marker', width: 6, opacity: 1, smoothing: 0.3 },
  { id: 'brush', label: 'Round brush', width: 14, opacity: 0.9, smoothing: 0.6 },
  { id: 'highlighter', label: 'Highlighter', width: 24, opacity: 0.35, smoothing: 0.4 },
  { id: 'ink', label: 'Smooth ink', width: 4, opacity: 1, smoothing: 0.85 },
];

export const BRUSH_LIMITS = {
  minWidth: 1,
  maxWidth: 64,
  minOpacity: 0.1,
  minRadial: 3,
  maxRadial: 12,
} as const;

export const DEFAULT_BRUSH: BrushSettings = {
  preset: 'marker',
  width: 6,
  opacity: 1,
  smoothing: 0.3,
  symmetry: 'off',
  radialCount: 6,
  eraser: false,
};

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Force any input into valid ranges, so a bad value can never reach the document. */
export function normalizeBrush(b: Partial<BrushSettings>): BrushSettings {
  const base = { ...DEFAULT_BRUSH, ...b };
  const symmetries: Symmetry[] = ['off', 'vertical', 'horizontal', 'both', 'radial'];
  return {
    preset: typeof base.preset === 'string' ? base.preset : 'custom',
    width: Math.round(
      clamp(
        Number(base.width) || DEFAULT_BRUSH.width,
        BRUSH_LIMITS.minWidth,
        BRUSH_LIMITS.maxWidth,
      ),
    ),
    opacity:
      Math.round(
        clamp(
          Number.isFinite(Number(base.opacity)) ? Number(base.opacity) : 1,
          BRUSH_LIMITS.minOpacity,
          1,
        ) * 100,
      ) / 100,
    smoothing: clamp(Number.isFinite(Number(base.smoothing)) ? Number(base.smoothing) : 0, 0, 1),
    symmetry: symmetries.includes(base.symmetry) ? base.symmetry : 'off',
    radialCount: Math.round(
      clamp(Number(base.radialCount) || 6, BRUSH_LIMITS.minRadial, BRUSH_LIMITS.maxRadial),
    ),
    eraser: !!base.eraser,
  };
}

/**
 * Smooth a path with repeated three-point averaging. The first and last points are kept, so a
 * stroke ends where the hand ended. `amount` 0 returns the path unchanged.
 */
export function smoothPoints(points: readonly Point[], amount: number): Point[] {
  const passes = Math.round(clamp(amount, 0, 1) * 6);
  let cur = points.map((p) => ({ ...p }));
  if (cur.length < 3) return cur;
  for (let k = 0; k < passes; k++) {
    const next = cur.map((p) => ({ ...p }));
    for (let i = 1; i < cur.length - 1; i++) {
      next[i] = {
        x: (cur[i - 1]!.x + cur[i]!.x * 2 + cur[i + 1]!.x) / 4,
        y: (cur[i - 1]!.y + cur[i]!.y * 2 + cur[i + 1]!.y) / 4,
      };
    }
    cur = next;
  }
  return cur;
}

/** The mirrored / rotated copies of a stroke about `center` (the original is not included). */
export function symmetryCopies(
  points: readonly Point[],
  symmetry: Symmetry,
  center: Point,
  radialCount = 6,
): Point[][] {
  const map = (f: (p: Point) => Point) => points.map(f);
  const mx = (p: Point): Point => ({ x: 2 * center.x - p.x, y: p.y });
  const my = (p: Point): Point => ({ x: p.x, y: 2 * center.y - p.y });
  switch (symmetry) {
    case 'vertical':
      return [map(mx)];
    case 'horizontal':
      return [map(my)];
    case 'both':
      return [map(mx), map(my), map((p) => mx(my(p)))];
    case 'radial': {
      const n = Math.round(clamp(radialCount, BRUSH_LIMITS.minRadial, BRUSH_LIMITS.maxRadial));
      const out: Point[][] = [];
      for (let k = 1; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        const cos = Math.cos(a);
        const sin = Math.sin(a);
        out.push(
          map((p) => ({
            x: center.x + (p.x - center.x) * cos - (p.y - center.y) * sin,
            y: center.y + (p.x - center.x) * sin + (p.y - center.y) * cos,
          })),
        );
      }
      return out;
    }
    default:
      return [];
  }
}

/** Visible guide lines for the symmetry mode, as segments the renderer can draw. */
export function symmetryGuides(
  symmetry: Symmetry,
  center: Point,
  extent: number,
  radialCount = 6,
): Array<[Point, Point]> {
  const v: [Point, Point] = [
    { x: center.x, y: center.y - extent },
    { x: center.x, y: center.y + extent },
  ];
  const h: [Point, Point] = [
    { x: center.x - extent, y: center.y },
    { x: center.x + extent, y: center.y },
  ];
  switch (symmetry) {
    case 'vertical':
      return [v];
    case 'horizontal':
      return [h];
    case 'both':
      return [v, h];
    case 'radial': {
      const n = Math.round(clamp(radialCount, BRUSH_LIMITS.minRadial, BRUSH_LIMITS.maxRadial));
      return Array.from({ length: n }, (_, k) => {
        const a = (k / n) * Math.PI * 2;
        return [
          center,
          { x: center.x + Math.cos(a) * extent, y: center.y + Math.sin(a) * extent },
        ] as [Point, Point];
      });
    }
    default:
      return [];
  }
}

/**
 * The stroke colour with the brush opacity folded in as alpha. Freehand strokes have no opacity
 * field, so a translucent brush (highlighter) is a translucent colour: one path, so overlapping
 * parts of a single stroke do not darken. Colours that are not plain hex are returned unchanged.
 */
export function withAlpha(color: string, opacity: number): string {
  if (opacity >= 1) return color;
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  let hex = m[1]!;
  if (hex.length === 3) hex = hex.replace(/./g, (c) => c + c);
  const n = parseInt(hex, 16);
  const a = Math.round(clamp(opacity, 0, 1) * 100) / 100;
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}
