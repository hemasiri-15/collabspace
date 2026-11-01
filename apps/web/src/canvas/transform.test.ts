import type { BoardObject } from '@collabspace/shared';
import { describe, expect, it } from 'vitest';
import { geometryBounds, selectionBounds } from './geometry';
import {
  handlePosition,
  handlesFor,
  moveEndpointPatch,
  resizeRect,
  scaleObjectPatch,
  snapAngle,
} from './transform';

const start = { x: 100, y: 100, width: 200, height: 100 };

describe('resizeRect', () => {
  it('moves only the dragged edges and keeps the opposite ones fixed', () => {
    expect(resizeRect(start, 'e', { x: 400, y: 999 })).toEqual({
      x: 100,
      y: 100,
      width: 300,
      height: 100,
    });
    expect(resizeRect(start, 'w', { x: 50, y: 0 })).toEqual({
      x: 50,
      y: 100,
      width: 250,
      height: 100,
    });
    expect(resizeRect(start, 'se', { x: 350, y: 260 })).toEqual({
      x: 100,
      y: 100,
      width: 250,
      height: 160,
    });
    expect(resizeRect(start, 'nw', { x: 60, y: 40 })).toEqual({
      x: 60,
      y: 40,
      width: 240,
      height: 160,
    });
  });

  it('never goes below the minimum size or flips', () => {
    const r = resizeRect(start, 'e', { x: 0, y: 0 }, { minSize: 10 });
    expect(r.width).toBe(10);
    expect(r.x).toBe(100);
    const r2 = resizeRect(start, 'n', { x: 0, y: 900 }, { minSize: 10 });
    expect(r2.height).toBe(10);
    expect(r2.y + r2.height).toBe(200);
  });

  it('keeps the aspect ratio on corner drags, anchored at the opposite corner', () => {
    const r = resizeRect(start, 'se', { x: 500, y: 150 }, { keepAspect: true });
    expect(r.x).toBe(100);
    expect(r.y).toBe(100);
    expect(r.width / r.height).toBeCloseTo(2);
    const nw = resizeRect(start, 'nw', { x: 0, y: 50 }, { keepAspect: true });
    expect(nw.x + nw.width).toBeCloseTo(300);
    expect(nw.y + nw.height).toBeCloseTo(200);
    expect(nw.width / nw.height).toBeCloseTo(2);
  });
});

describe('scaleObjectPatch', () => {
  const to = { x: 0, y: 0, width: 400, height: 100 }; // 2x wide, 0.5x tall, moved
  const from = { x: 100, y: 100, width: 200, height: 200 };

  it('maps rectangles, ellipses and stickies', () => {
    const rect: BoardObject = {
      id: 'a',
      z: 1,
      type: 'rectangle',
      x: 150,
      y: 150,
      width: 100,
      height: 100,
      fill: '#000',
      stroke: '#fff',
      strokeWidth: 2,
    };
    expect(scaleObjectPatch(rect, from, to)).toEqual({ x: 100, y: 25, width: 200, height: 50 });
  });

  it('maps line endpoints', () => {
    const line: BoardObject = {
      id: 'l',
      z: 1,
      type: 'line',
      x: 100,
      y: 100,
      dx: 200,
      dy: 200,
      stroke: '#fff',
      strokeWidth: 2,
    };
    expect(scaleObjectPatch(line, from, to)).toEqual({ x: 0, y: 0, dx: 400, dy: 100 });
  });

  it('scales freehand points relative to the origin', () => {
    const ink: BoardObject = {
      id: 'f',
      z: 1,
      type: 'freehand',
      x: 100,
      y: 100,
      points: [0, 0, 100, 100],
      stroke: '#fff',
      strokeWidth: 2,
    };
    expect(scaleObjectPatch(ink, from, to)).toEqual({ x: 0, y: 0, points: [0, 0, 200, 50] });
  });

  it('scales text by font size and remeasures', () => {
    const text: BoardObject = {
      id: 't',
      z: 1,
      type: 'text',
      x: 100,
      y: 100,
      width: 50,
      height: 30,
      text: 'Hello',
      fontSize: 20,
      color: 'auto',
    };
    const patch = scaleObjectPatch(
      text,
      { x: 100, y: 100, width: 50, height: 30 },
      { x: 100, y: 100, width: 100, height: 60 },
    );
    expect(patch.fontSize).toBe(40);
    expect(patch.width as number).toBeGreaterThan(50);
  });

  it('is the identity when from equals to', () => {
    const rect: BoardObject = {
      id: 'a',
      z: 1,
      type: 'rectangle',
      x: 10,
      y: 20,
      width: 30,
      height: 40,
      fill: '#000',
      stroke: '#fff',
      strokeWidth: 2,
    };
    expect(scaleObjectPatch(rect, geometryBounds(rect), geometryBounds(rect))).toEqual({
      x: 10,
      y: 20,
      width: 30,
      height: 40,
    });
  });

  it('handles zero-size source bounds without NaN', () => {
    const line: BoardObject = {
      id: 'l',
      z: 1,
      type: 'line',
      x: 0,
      y: 0,
      dx: 100,
      dy: 0,
      stroke: '#fff',
      strokeWidth: 2,
    };
    const patch = scaleObjectPatch(line, geometryBounds(line), {
      x: 0,
      y: 0,
      width: 200,
      height: 40,
    });
    expect(Object.values(patch).every((v) => Number.isFinite(v as number))).toBe(true);
    expect(patch.dx).toBe(200);
  });
});

describe('handles', () => {
  const rect: BoardObject = {
    id: 'r',
    z: 1,
    type: 'rectangle',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    fill: '#000',
    stroke: '#fff',
    strokeWidth: 1,
  };
  const arrow: BoardObject = {
    id: 'a',
    z: 1,
    type: 'arrow',
    x: 5,
    y: 5,
    dx: 20,
    dy: -10,
    stroke: '#fff',
    strokeWidth: 1,
  };
  const text: BoardObject = {
    id: 't',
    z: 1,
    type: 'text',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    text: 'x',
    fontSize: 12,
    color: 'auto',
  };

  it('offers endpoints for a lone line, corners for text, eight handles otherwise', () => {
    expect(handlesFor([arrow])).toEqual(['start', 'end']);
    expect(handlesFor([text])).toEqual(['nw', 'ne', 'se', 'sw']);
    expect(handlesFor([rect])).toHaveLength(8);
    expect(handlesFor([rect, arrow])).toHaveLength(8);
    expect(handlesFor([])).toEqual([]);
  });

  it('positions handles on the bounds and at line endpoints', () => {
    const b = { x: 10, y: 20, width: 100, height: 50 };
    expect(handlePosition('se', b)).toEqual({ x: 110, y: 70 });
    expect(handlePosition('n', b)).toEqual({ x: 60, y: 20 });
    expect(handlePosition('start', b, arrow)).toEqual({ x: 5, y: 5 });
    expect(handlePosition('end', b, arrow)).toEqual({ x: 25, y: -5 });
  });

  it('selectionBounds unions geometry bounds', () => {
    expect(selectionBounds([rect, arrow])).toEqual({ x: 0, y: -5, width: 25, height: 15 });
  });
});

describe('line endpoints and snapping', () => {
  const arrow = {
    id: 'a',
    z: 1,
    type: 'arrow',
    x: 0,
    y: 0,
    dx: 100,
    dy: 0,
    stroke: '#fff',
    strokeWidth: 2,
  } as const;

  it('moving the end keeps the start fixed', () => {
    expect(moveEndpointPatch(arrow, 'end', { x: 50, y: 50 })).toEqual({ dx: 50, dy: 50 });
  });

  it('moving the start keeps the end fixed', () => {
    const patch = moveEndpointPatch(arrow, 'start', { x: 20, y: 30 });
    expect(patch).toEqual({ x: 20, y: 30, dx: 80, dy: -30 });
  });

  it('snaps to 15 degree increments', () => {
    const p = snapAngle({ x: 0, y: 0 }, { x: 100, y: 3 });
    expect(p.y).toBeCloseTo(0);
    expect(Math.hypot(p.x, p.y)).toBeCloseTo(Math.hypot(100, 3));
    const d = snapAngle({ x: 0, y: 0 }, { x: 50, y: 52 });
    expect(d.x).toBeCloseTo(d.y);
  });
});
