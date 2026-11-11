import type { BoardObject } from '@collabspace/shared';
import { describe, expect, it } from 'vitest';
import { opacityPatch, parseNumber, rotationPatch, supportsVisual } from './visualModel';

const rect = (id: string, extra: Record<string, unknown> = {}) =>
  ({
    id,
    z: 1,
    type: 'rectangle',
    x: 0,
    y: 0,
    width: 10,
    height: 10,
    fill: '#fff',
    stroke: '#000',
    strokeWidth: 1,
    ...extra,
  }) as BoardObject;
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
} as BoardObject;

describe('parseNumber', () => {
  it('accepts plain and suffixed numbers and rejects everything else', () => {
    expect(parseNumber('45')).toBe(45);
    expect(parseNumber(' -30° ')).toBe(-30);
    expect(parseNumber('12.5%')).toBe(12.5);
    expect(parseNumber('.5')).toBe(0.5);
    for (const bad of ['', 'abc', '1e3', '--1', '1,5', 'Infinity', 'NaN', '0x10', '4 5'])
      expect(parseNumber(bad), bad).toBeNull();
  });
});

describe('rotationPatch', () => {
  it('normalises, drops the field at zero, and skips unchanged and unsupported objects', () => {
    expect(rotationPatch([rect('a')], '370')).toEqual([['a', { rotation: 10 }]]);
    expect(rotationPatch([rect('a')], '-190')).toEqual([['a', { rotation: 170 }]]);
    expect(rotationPatch([rect('a', { rotation: 30 })], '360')).toEqual([
      ['a', { rotation: undefined }],
    ]);
    expect(rotationPatch([rect('a', { rotation: 30 })], '30')).toEqual([]);
    expect(rotationPatch([rect('a')], '0')).toEqual([]); // already upright: nothing written
    expect(rotationPatch([line], '45')).toEqual([]);
    expect(rotationPatch([rect('a')], 'abc')).toEqual([]);
    expect(rotationPatch([rect('a'), rect('b', { locked: true })], '45').map(([id]) => id)).toEqual(
      ['a'],
    );
  });
});

describe('opacityPatch', () => {
  it('clamps to 0..100, removes the field at 100, and never writes for unchanged values', () => {
    expect(opacityPatch([rect('a')], '40')).toEqual([['a', { opacity: 0.4 }]]);
    expect(opacityPatch([rect('a')], '250')).toEqual([]); // clamps to 100: already opaque
    expect(opacityPatch([rect('a', { opacity: 0.5 })], '100')).toEqual([
      ['a', { opacity: undefined }],
    ]);
    expect(opacityPatch([rect('a')], '-5')).toEqual([['a', { opacity: 0 }]]);
    expect(opacityPatch([rect('a', { opacity: 0.4 })], '40')).toEqual([]);
    expect(opacityPatch([line], '50')).toEqual([]);
  });
  it('supportsVisual', () => {
    expect(supportsVisual([line])).toBe(false);
    expect(supportsVisual([line, rect('a')])).toBe(true);
  });
});
