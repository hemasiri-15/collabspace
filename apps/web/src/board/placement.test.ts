import { describe, expect, it } from 'vitest';
import type { BoardObject } from '@collabspace/shared';
import { placementOf, placementPatch, radiusPatch } from './placement';

const rect = {
  id: 'r',
  z: 1,
  type: 'rectangle',
  x: 10,
  y: 20,
  width: 100,
  height: 60,
  fill: 'transparent',
  stroke: 'auto',
  strokeWidth: 2,
} as BoardObject;
const text = {
  id: 't',
  z: 2,
  type: 'text',
  x: 0,
  y: 0,
  width: 50,
  height: 20,
  text: 'hi',
  fontSize: 16,
  color: 'auto',
} as BoardObject;

describe('placementPatch', () => {
  it('parses numbers, rounds to 2 decimals and ignores junk', () => {
    expect(placementPatch(rect, 'x', ' 42.567 ')).toEqual({ x: 42.57 });
    expect(placementPatch(rect, 'x', '')).toBeNull();
    expect(placementPatch(rect, 'x', 'abc')).toBeNull();
    expect(placementPatch(rect, 'x', 'Infinity')).toBeNull();
  });
  it('clamps to schema limits instead of producing invalid objects', () => {
    expect(placementPatch(rect, 'x', '9999999999')).toEqual({ x: 1_000_000 });
    expect(placementPatch(rect, 'width', '0')).toEqual({ width: 1 });
    expect(placementPatch(rect, 'height', '-5')).toEqual({ height: 1 });
    expect(placementPatch(rect, 'width', '999999')).toEqual({ width: 100_000 });
  });
  it('does not offer width/height for text, whose size follows its content', () => {
    expect(placementOf(text, 'width')).toBeUndefined();
    expect(placementPatch(text, 'width', '10')).toBeNull();
    expect(placementPatch(text, 'x', '5')).toEqual({ x: 5 });
  });
});

describe('radiusPatch', () => {
  it('applies only to rectangles and never exceeds half the shorter side', () => {
    expect(radiusPatch([rect, text], '12')).toEqual([['r', { radius: 12 }]]);
    expect(radiusPatch([rect], '500')).toEqual([['r', { radius: 30 }]]);
    expect(radiusPatch([rect], '-3')).toEqual([['r', { radius: 0 }]]);
    expect(radiusPatch([rect], 'x')).toEqual([]);
  });
});
