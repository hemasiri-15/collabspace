import { describe, expect, it } from 'vitest';
import { LIMITS, createId, parseBoardObject } from './objects';

const rect = {
  id: 'a',
  z: 1,
  type: 'rectangle',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  fill: '#fff',
  stroke: '#000',
  strokeWidth: 2,
};

describe('parseBoardObject', () => {
  it('accepts a valid rectangle', () => {
    expect(parseBoardObject(rect)?.type).toBe('rectangle');
  });

  it('rejects unknown types and missing fields', () => {
    expect(parseBoardObject({ ...rect, type: 'hexagon' })).toBeNull();
    expect(parseBoardObject({ id: 'a', z: 1, type: 'rectangle' })).toBeNull();
  });

  it('rejects non-finite and out-of-range numbers', () => {
    expect(parseBoardObject({ ...rect, x: Number.NaN })).toBeNull();
    expect(parseBoardObject({ ...rect, x: Infinity })).toBeNull();
    expect(parseBoardObject({ ...rect, width: -1 })).toBeNull();
    expect(parseBoardObject({ ...rect, x: LIMITS.maxCoordinate + 1 })).toBeNull();
  });

  it('rejects freehand paths with odd coordinate counts or excess length', () => {
    const stroke = { id: 's', z: 1, type: 'freehand', x: 0, y: 0, stroke: '#000', strokeWidth: 2 };
    expect(parseBoardObject({ ...stroke, points: [0, 0, 1, 1] })?.type).toBe('freehand');
    expect(parseBoardObject({ ...stroke, points: [0, 0, 1] })).toBeNull();
    expect(
      parseBoardObject({ ...stroke, points: new Array(LIMITS.maxFreehandCoords + 2).fill(0) }),
    ).toBeNull();
  });

  it('rejects oversized text', () => {
    const text = {
      id: 't',
      z: 1,
      type: 'text',
      x: 0,
      y: 0,
      width: 5,
      height: 5,
      fontSize: 16,
      color: '#fff',
    };
    expect(parseBoardObject({ ...text, text: 'hi' })?.type).toBe('text');
    expect(parseBoardObject({ ...text, text: 'x'.repeat(LIMITS.maxTextLength + 1) })).toBeNull();
  });
});

describe('createId', () => {
  it('produces distinct ids', () => {
    const ids = new Set(Array.from({ length: 1000 }, createId));
    expect(ids.size).toBe(1000);
  });
});
