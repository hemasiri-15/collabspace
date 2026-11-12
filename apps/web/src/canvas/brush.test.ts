import { describe, expect, it } from 'vitest';
import {
  withAlpha,
  BRUSH_PRESETS,
  DEFAULT_BRUSH,
  normalizeBrush,
  smoothPoints,
  symmetryCopies,
  symmetryGuides,
} from './brush';

const line = [
  { x: 0, y: 0 },
  { x: 10, y: 8 },
  { x: 20, y: 0 },
  { x: 30, y: 9 },
  { x: 40, y: 0 },
];

describe('brush settings', () => {
  it('presets are valid and distinct', () => {
    expect(new Set(BRUSH_PRESETS.map((p) => p.id)).size).toBe(BRUSH_PRESETS.length);
    for (const p of BRUSH_PRESETS) {
      expect(
        normalizeBrush({ width: p.width, opacity: p.opacity, smoothing: p.smoothing }),
      ).toMatchObject({
        width: p.width,
        opacity: p.opacity,
      });
    }
  });

  it('clamps hostile values into valid ranges', () => {
    const b = normalizeBrush({
      width: 9999,
      opacity: -3,
      smoothing: 7,
      radialCount: 100,
      symmetry: 'bogus' as never,
    });
    expect(b.width).toBe(64);
    expect(b.opacity).toBe(0.1); // never fully invisible
    expect(b.smoothing).toBe(1);
    expect(b.radialCount).toBe(12);
    expect(b.symmetry).toBe('off');
    expect(normalizeBrush({ width: NaN, opacity: 0.01 })).toMatchObject({
      width: DEFAULT_BRUSH.width,
      opacity: 0.1,
    });
  });
});

describe('smoothing', () => {
  it('keeps the endpoints and reduces wobble; zero changes nothing', () => {
    const s = smoothPoints(line, 1);
    expect(s[0]).toEqual(line[0]);
    expect(s[s.length - 1]).toEqual(line[line.length - 1]);
    const span = (pts: typeof line) =>
      Math.max(...pts.map((p) => p.y)) - Math.min(...pts.map((p) => p.y));
    expect(span(s)).toBeLessThan(span(line));
    expect(smoothPoints(line, 0)).toEqual(line);
    expect(smoothPoints(line.slice(0, 2), 1)).toEqual(line.slice(0, 2));
  });
  it('does not mutate its input', () => {
    const copy = structuredClone(line);
    smoothPoints(line, 1);
    expect(line).toEqual(copy);
  });
});

describe('symmetry', () => {
  const c = { x: 100, y: 50 };
  it('off makes no copies', () => expect(symmetryCopies(line, 'off', c)).toEqual([]));
  it('mirrors about the centre', () => {
    const [m] = symmetryCopies([{ x: 70, y: 20 }], 'vertical', c);
    expect(m).toEqual([{ x: 130, y: 20 }]);
    const [h] = symmetryCopies([{ x: 70, y: 20 }], 'horizontal', c);
    expect(h).toEqual([{ x: 70, y: 80 }]);
  });
  it('both gives three copies including the point reflection', () => {
    const copies = symmetryCopies([{ x: 70, y: 20 }], 'both', c);
    expect(copies).toHaveLength(3);
    expect(copies[2]).toEqual([{ x: 130, y: 80 }]);
  });
  it('radial gives n-1 rotated copies at the same distance from the centre', () => {
    const copies = symmetryCopies([{ x: 150, y: 50 }], 'radial', c, 6);
    expect(copies).toHaveLength(5);
    for (const [p] of copies) expect(Math.hypot(p!.x - c.x, p!.y - c.y)).toBeCloseTo(50, 6);
    expect(copies[2]![0]!.x).toBeCloseTo(50, 6); // 180 degrees
  });
  it('guides match the mode', () => {
    expect(symmetryGuides('off', c, 100)).toEqual([]);
    expect(symmetryGuides('vertical', c, 100)).toHaveLength(1);
    expect(symmetryGuides('both', c, 100)).toHaveLength(2);
    expect(symmetryGuides('radial', c, 100, 8)).toHaveLength(8);
  });
});

describe('withAlpha', () => {
  it('folds opacity into hex colours and leaves everything else alone', () => {
    expect(withAlpha('#ff0000', 0.5)).toBe('rgba(255,0,0,0.5)');
    expect(withAlpha('#0f0', 0.35)).toBe('rgba(0,255,0,0.35)');
    expect(withAlpha('#ff0000', 1)).toBe('#ff0000');
    expect(withAlpha('red', 0.5)).toBe('red');
    expect(withAlpha('rgba(1,2,3,0.5)', 0.5)).toBe('rgba(1,2,3,0.5)');
    expect(withAlpha('#ff0000', 0.5).length).toBeLessThanOrEqual(32);
  });
});
