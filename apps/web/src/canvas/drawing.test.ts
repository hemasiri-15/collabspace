import { describe, expect, it } from 'vitest';
import {
  lineFromDrag,
  newStickyObject,
  newTextObject,
  rectFromDrag,
  simplifyPath,
  toFreehandGeometry,
} from './drawing';

describe('rectFromDrag', () => {
  it('normalises drags in any direction', () => {
    expect(rectFromDrag({ x: 100, y: 100 }, { x: 40, y: 160 })).toEqual({
      x: 40,
      y: 100,
      width: 60,
      height: 60,
    });
    expect(rectFromDrag({ x: 0, y: 0 }, { x: 30, y: 10 })).toEqual({
      x: 0,
      y: 0,
      width: 30,
      height: 10,
    });
  });

  it('shift makes a square following the larger side and keeps the drag direction', () => {
    expect(rectFromDrag({ x: 0, y: 0 }, { x: 50, y: -20 }, { shift: true })).toEqual({
      x: 0,
      y: -50,
      width: 50,
      height: 50,
    });
  });

  it('alt draws from the centre', () => {
    expect(rectFromDrag({ x: 100, y: 100 }, { x: 130, y: 110 }, { alt: true })).toEqual({
      x: 70,
      y: 90,
      width: 60,
      height: 20,
    });
  });
});

describe('lineFromDrag', () => {
  it('returns the raw offset, or a snapped one with shift', () => {
    expect(lineFromDrag({ x: 10, y: 10 }, { x: 60, y: 40 })).toEqual({ dx: 50, dy: 30 });
    const s = lineFromDrag({ x: 0, y: 0 }, { x: 100, y: 4 }, { shift: true });
    expect(s.dy).toBeCloseTo(0);
  });
});

describe('simplifyPath', () => {
  it('collapses collinear points but keeps both ends', () => {
    const pts = Array.from({ length: 50 }, (_, i) => ({ x: i, y: 0 }));
    expect(simplifyPath(pts, 0.5)).toEqual([pts[0], pts[49]]);
  });

  it('keeps corners that exceed epsilon', () => {
    const pts = [
      { x: 0, y: 0 },
      { x: 10, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 10 },
      { x: 20, y: 20 },
    ];
    expect(simplifyPath(pts, 1)).toEqual([
      { x: 0, y: 0 },
      { x: 20, y: 0 },
      { x: 20, y: 20 },
    ]);
  });

  it('handles tiny inputs and very long strokes without recursion limits', () => {
    expect(simplifyPath([], 1)).toEqual([]);
    expect(simplifyPath([{ x: 1, y: 1 }], 1)).toHaveLength(1);
    const long = Array.from({ length: 10_000 }, (_, i) => ({ x: i, y: Math.sin(i / 50) * 100 }));
    const out = simplifyPath(long, 0.5);
    expect(out.length).toBeLessThan(long.length);
    expect(out[0]).toBe(long[0]);
    expect(out.at(-1)).toBe(long.at(-1));
  });
});

describe('toFreehandGeometry', () => {
  it('stores points relative to the first point', () => {
    expect(
      toFreehandGeometry([
        { x: 100, y: 50 },
        { x: 110, y: 40 },
      ]),
    ).toEqual({ x: 100, y: 50, points: [0, 0, 10, -10] });
  });
  it('is safe for empty input', () => {
    expect(toFreehandGeometry([]).points).toEqual([0, 0]);
  });
});

describe('new object factories', () => {
  it('create valid starting objects', () => {
    expect(newTextObject({ x: 5, y: 6 }, 'hi')).toMatchObject({
      type: 'text',
      x: 5,
      y: 6,
      text: 'hi',
      color: 'auto',
    });
    expect(newStickyObject({ x: 1, y: 2 })).toMatchObject({
      type: 'sticky',
      width: 170,
      height: 130,
      text: '',
    });
  });
});
