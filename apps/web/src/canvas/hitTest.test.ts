import type { BoardObject } from '@collabspace/shared';
import { describe, expect, it } from 'vitest';
import { distanceToSegment, hitTestAt, hitTestObject, objectsInRect } from './hitTest';

const z = { z: 1 };
const filledRect: BoardObject = {
  ...z,
  id: 'rect',
  type: 'rectangle',
  x: 0,
  y: 0,
  width: 100,
  height: 60,
  fill: '#123',
  stroke: '#fff',
  strokeWidth: 2,
};
const frame: BoardObject = { ...filledRect, id: 'frame', fill: 'transparent' };
const ellipse: BoardObject = {
  ...z,
  id: 'ell',
  type: 'ellipse',
  x: 0,
  y: 0,
  width: 100,
  height: 60,
  fill: '#123',
  stroke: '#fff',
  strokeWidth: 2,
};
const hollowEllipse: BoardObject = { ...ellipse, id: 'hell', fill: 'transparent' };
const line: BoardObject = {
  ...z,
  id: 'line',
  type: 'line',
  x: 0,
  y: 0,
  dx: 100,
  dy: 0,
  stroke: '#fff',
  strokeWidth: 4,
};
const ink: BoardObject = {
  ...z,
  id: 'ink',
  type: 'freehand',
  x: 10,
  y: 10,
  points: [0, 0, 50, 0, 50, 50],
  stroke: '#fff',
  strokeWidth: 4,
};
const sticky: BoardObject = {
  ...z,
  id: 'st',
  type: 'sticky',
  x: 20,
  y: 20,
  width: 40,
  height: 40,
  text: 'hi',
  fontSize: 16,
  color: '#ff0',
};

describe('distanceToSegment', () => {
  it('measures perpendicular and endpoint distances', () => {
    expect(distanceToSegment({ x: 5, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(3);
    expect(distanceToSegment({ x: 14, y: 3 }, { x: 0, y: 0 }, { x: 10, y: 0 })).toBe(5);
    expect(distanceToSegment({ x: 3, y: 4 }, { x: 0, y: 0 }, { x: 0, y: 0 })).toBe(5);
  });
});

describe('hitTestObject', () => {
  it('hits the inside of a filled rectangle and misses far outside', () => {
    expect(hitTestObject(filledRect, { x: 50, y: 30 }, 0)).toBe(true);
    expect(hitTestObject(filledRect, { x: 130, y: 30 }, 4)).toBe(false);
  });

  it('applies tolerance around the edge', () => {
    expect(hitTestObject(filledRect, { x: 104, y: 30 }, 4)).toBe(true);
    expect(hitTestObject(filledRect, { x: 108, y: 30 }, 4)).toBe(false);
  });

  it('only hits a hollow rectangle near its outline, so the inside stays clickable-through', () => {
    expect(hitTestObject(frame, { x: 50, y: 30 }, 4)).toBe(false);
    expect(hitTestObject(frame, { x: 1, y: 30 }, 4)).toBe(true);
    expect(hitTestObject(frame, { x: 50, y: 59 }, 4)).toBe(true);
  });

  it('uses the ellipse equation, not its bounding box', () => {
    expect(hitTestObject(ellipse, { x: 50, y: 30 }, 0)).toBe(true);
    // Bounding-box corner is outside the ellipse.
    expect(hitTestObject(ellipse, { x: 3, y: 3 }, 0)).toBe(false);
    expect(hitTestObject(hollowEllipse, { x: 50, y: 30 }, 2)).toBe(false);
    expect(hitTestObject(hollowEllipse, { x: 0, y: 30 }, 2)).toBe(true);
  });

  it('hits lines within half the stroke plus tolerance', () => {
    expect(hitTestObject(line, { x: 50, y: 5 }, 4)).toBe(true); // 5 <= 2 + 4
    expect(hitTestObject(line, { x: 50, y: 9 }, 4)).toBe(false);
    expect(hitTestObject(line, { x: 120, y: 0 }, 4)).toBe(false);
  });

  it('hits freehand strokes along their segments only', () => {
    expect(hitTestObject(ink, { x: 35, y: 10 }, 3)).toBe(true); // on first segment
    expect(hitTestObject(ink, { x: 60, y: 35 }, 3)).toBe(true); // on second segment
    expect(hitTestObject(ink, { x: 20, y: 50 }, 3)).toBe(false); // inside the bounds, far from ink
  });

  it('hits text and sticky notes anywhere inside their box', () => {
    expect(hitTestObject(sticky, { x: 40, y: 40 }, 0)).toBe(true);
    expect(hitTestObject(sticky, { x: 70, y: 40 }, 2)).toBe(false);
  });
});

describe('hitTestAt', () => {
  it('returns the topmost object (last in paint order)', () => {
    const top: BoardObject = { ...filledRect, id: 'top' };
    expect(hitTestAt([filledRect, top], { x: 50, y: 30 }, 0)?.id).toBe('top');
  });

  it('reaches an object inside a hollow frame', () => {
    expect(hitTestAt([frame, sticky], { x: 40, y: 40 }, 4)?.id).toBe('st');
  });

  it('returns null on empty space', () => {
    expect(hitTestAt([filledRect], { x: 500, y: 500 }, 4)).toBeNull();
    expect(hitTestAt([], { x: 0, y: 0 }, 4)).toBeNull();
  });
});

describe('objectsInRect', () => {
  it('selects only objects fully inside the marquee', () => {
    const ids = objectsInRect([filledRect, sticky, line], {
      x: -10,
      y: -10,
      width: 120,
      height: 80,
    }).map((o) => o.id);
    expect(ids.sort()).toEqual(['line', 'rect', 'st']);
    expect(
      objectsInRect([filledRect, sticky], { x: 10, y: 10, width: 60, height: 60 }).map((o) => o.id),
    ).toEqual(['st']);
  });
});
