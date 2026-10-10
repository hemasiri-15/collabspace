import type { BoardObject } from '@collabspace/shared';
import { describe, expect, it } from 'vitest';
import { contentBounds, objectBounds, rectsIntersect, unionBounds } from './geometry';

const base = { z: 1 };
const rect: BoardObject = {
  ...base,
  id: 'r',
  type: 'rectangle',
  x: 10,
  y: 20,
  width: 100,
  height: 50,
  fill: '#000',
  stroke: '#fff',
  strokeWidth: 4,
};
const arrow: BoardObject = {
  ...base,
  id: 'a',
  type: 'arrow',
  x: 100,
  y: 100,
  dx: -40,
  dy: 30,
  stroke: '#fff',
  strokeWidth: 2,
};
const ink: BoardObject = {
  ...base,
  id: 'f',
  type: 'freehand',
  x: 50,
  y: 50,
  points: [0, 0, 10, -20, 30, 5],
  stroke: '#fff',
  strokeWidth: 2,
};

describe('objectBounds', () => {
  it('includes half the stroke for shapes', () => {
    expect(objectBounds(rect)).toEqual({ x: 8, y: 18, width: 104, height: 54 });
  });

  it('normalises lines with negative offsets', () => {
    const b = objectBounds(arrow);
    expect(b.x).toBeLessThan(60);
    expect(b.x + b.width).toBeGreaterThan(100);
    expect(b.y).toBeLessThan(100);
    expect(b.y + b.height).toBeGreaterThan(130);
  });

  it('covers every freehand point', () => {
    const b = objectBounds(ink);
    for (const [px, py] of [
      [50, 50],
      [60, 30],
      [80, 55],
    ] as const) {
      expect(px).toBeGreaterThanOrEqual(b.x);
      expect(px).toBeLessThanOrEqual(b.x + b.width);
      expect(py).toBeGreaterThanOrEqual(b.y);
      expect(py).toBeLessThanOrEqual(b.y + b.height);
    }
  });

  it('caches per object identity and recomputes for a changed object', () => {
    expect(objectBounds(rect)).toBe(objectBounds(rect));
    const moved = { ...rect, x: 500 };
    expect(objectBounds(moved).x).toBe(498);
  });
});

describe('rect helpers', () => {
  it('detects intersection including touching edges', () => {
    const a = { x: 0, y: 0, width: 10, height: 10 };
    expect(rectsIntersect(a, { x: 10, y: 10, width: 5, height: 5 })).toBe(true);
    expect(rectsIntersect(a, { x: 11, y: 0, width: 5, height: 5 })).toBe(false);
    expect(rectsIntersect(a, { x: 2, y: 2, width: 1, height: 1 })).toBe(true);
  });

  it('unions rectangles and handles empty input', () => {
    expect(unionBounds([])).toBeNull();
    expect(
      unionBounds([
        { x: 0, y: 0, width: 10, height: 10 },
        { x: 20, y: -5, width: 5, height: 5 },
      ]),
    ).toEqual({
      x: 0,
      y: -5,
      width: 25,
      height: 15,
    });
    expect(contentBounds([])).toBeNull();
  });
});
