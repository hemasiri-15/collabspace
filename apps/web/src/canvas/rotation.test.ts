import type { BoardObject } from '@collabspace/shared';
import { describe, expect, it } from 'vitest';
import {
  frameCentre,
  opacityOf,
  rotatedBounds,
  rotatedCorners,
  rotatePoint,
  rotationOf,
  sinCos,
  toLocalPoint,
} from './rotation';

const frame = { x: 100, y: 200, width: 100, height: 50 }; // centre (150, 225)
const rect = (extra: Record<string, unknown> = {}): BoardObject =>
  ({
    id: 'r',
    z: 1,
    type: 'rectangle',
    ...frame,
    fill: '#fff',
    stroke: '#000',
    strokeWidth: 2,
    ...extra,
  }) as BoardObject;
const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 9);

describe('sinCos', () => {
  it('is exact for multiples of 90 and matches Math for others', () => {
    expect(sinCos(0)).toEqual({ sin: 0, cos: 1 });
    expect(sinCos(90)).toEqual({ sin: 1, cos: 0 });
    expect(sinCos(180)).toEqual({ sin: 0, cos: -1 });
    expect(sinCos(-90)).toEqual({ sin: -1, cos: 0 });
    expect(sinCos(270)).toEqual({ sin: -1, cos: 0 });
    near(sinCos(30).sin, 0.5);
  });
  it('treats equivalent angles identically', () => {
    expect(sinCos(190)).toEqual(sinCos(-170));
    expect(sinCos(360)).toEqual(sinCos(0));
  });
});

describe('rotatePoint (positive is clockwise on screen)', () => {
  const c = { x: 0, y: 0 };
  it('turns +x towards +y for +90 (clockwise with y down)', () => {
    expect(rotatePoint({ x: 10, y: 0 }, c, 90)).toEqual({ x: 0, y: 10 });
    expect(rotatePoint({ x: 0, y: 10 }, c, 90)).toEqual({ x: -10, y: 0 });
  });
  it('is undone by the negative angle and leaves the centre alone', () => {
    const p = { x: 7, y: -3 };
    const back = rotatePoint(rotatePoint(p, { x: 2, y: 2 }, 37), { x: 2, y: 2 }, -37);
    near(back.x, p.x);
    near(back.y, p.y);
    expect(rotatePoint({ x: 2, y: 2 }, { x: 2, y: 2 }, 123)).toEqual({ x: 2, y: 2 });
  });
});

describe('rotatedBounds', () => {
  const cases: Array<[number, number, number]> = [
    [0, 100, 50],
    [90, 50, 100],
    [-90, 50, 100],
    [180, 100, 50],
    [45, 150 * Math.SQRT1_2, 150 * Math.SQRT1_2],
    [-45, 150 * Math.SQRT1_2, 150 * Math.SQRT1_2],
  ];
  for (const [deg, w, h] of cases) {
    it(`${deg} degrees: ${w.toFixed(2)} x ${h.toFixed(2)} about the same centre`, () => {
      const b = rotatedBounds(frame, deg);
      near(b.width, w);
      near(b.height, h);
      const c = frameCentre(b);
      near(c.x, 150);
      near(c.y, 225);
    });
  }
  it('returns the frame itself for no rotation (no allocation)', () => {
    expect(rotatedBounds(frame, 0)).toBe(frame);
    expect(rotatedBounds(frame, 360)).toBe(frame);
  });
  it('equals the box around the four rotated corners', () => {
    for (const deg of [17, -63, 135, -170]) {
      const pts = rotatedCorners(frame, deg);
      const xs = pts.map((p) => p.x);
      const ys = pts.map((p) => p.y);
      const b = rotatedBounds(frame, deg);
      near(b.x, Math.min(...xs));
      near(b.y, Math.min(...ys));
      near(b.x + b.width, Math.max(...xs));
      near(b.y + b.height, Math.max(...ys));
    }
  });
});

describe('rotationOf / opacityOf', () => {
  it('are 0 and 1 for legacy objects and unsupported types', () => {
    expect(rotationOf(rect())).toBe(0);
    expect(opacityOf(rect())).toBe(1);
    const line = {
      id: 'l',
      z: 1,
      type: 'line',
      x: 0,
      y: 0,
      dx: 5,
      dy: 5,
      stroke: '#000',
      strokeWidth: 1,
    };
    expect(rotationOf({ ...line, rotation: 40 } as unknown as BoardObject)).toBe(0);
    expect(opacityOf({ ...line, opacity: 0.2 } as unknown as BoardObject)).toBe(1);
  });
  it('normalise and report supported values', () => {
    expect(rotationOf(rect({ rotation: 190 }))).toBe(-170);
    expect(rotationOf(rect({ rotation: 360 }))).toBe(0);
    expect(opacityOf(rect({ opacity: 0 }))).toBe(0);
    expect(opacityOf(rect({ opacity: 0.25 }))).toBe(0.25);
  });
});

describe('toLocalPoint', () => {
  it('returns the very same point for an unrotated object', () => {
    const p = { x: 1, y: 2 };
    expect(toLocalPoint(rect(), p)).toBe(p);
  });
  it('maps a rotated corner back to the frame corner', () => {
    const o = rect({ rotation: 30 });
    const [nw, , se] = rotatedCorners(frame, 30);
    const a = toLocalPoint(o, nw);
    const b = toLocalPoint(o, se);
    near(a.x, 100);
    near(a.y, 200);
    near(b.x, 200);
    near(b.y, 250);
  });
});
