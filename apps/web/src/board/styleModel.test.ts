import { isValidGradient } from '@collabspace/shared';
import type { BoardObject } from '@collabspace/shared';
import { describe, expect, it } from 'vitest';
import {
  capabilities,
  commonValue,
  fillPatch,
  fontSizeOf,
  fontSizePatch,
  GRADIENT_PRESETS,
  gradientPatch,
  noteColorPatch,
  strokeOf,
  strokePatch,
  strokeWidthPatch,
  FILL_SWATCHES,
  STROKE_SWATCHES,
  textColorPatch,
} from './styleModel';

const rect = {
  id: 'r',
  z: 1,
  type: 'rectangle',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  fill: '#111',
  stroke: '#fff',
  strokeWidth: 2,
} as BoardObject;
const ell = { ...rect, id: 'e', type: 'ellipse', stroke: '#f00' } as BoardObject;
const line = {
  id: 'l',
  z: 1,
  type: 'line',
  x: 0,
  y: 0,
  dx: 5,
  dy: 5,
  stroke: '#fff',
  strokeWidth: 4,
} as BoardObject;
const text = {
  id: 't',
  z: 1,
  type: 'text',
  x: 0,
  y: 0,
  width: 40,
  height: 30,
  text: 'hello',
  fontSize: 24,
  color: 'auto',
} as BoardObject;
const note = {
  id: 's',
  z: 1,
  type: 'sticky',
  x: 0,
  y: 0,
  width: 170,
  height: 130,
  text: 'n',
  fontSize: 17,
  color: '#fde68a',
} as BoardObject;

describe('capabilities', () => {
  it('reports which property groups apply', () => {
    expect(capabilities([rect])).toEqual({
      stroke: true,
      fill: true,
      gradient: true,
      strokeWidth: true,
      textColor: false,
      noteColor: false,
      fontSize: false,
    });
    expect(capabilities([line])).toMatchObject({ stroke: true, fill: false, gradient: false });
    expect(capabilities([text])).toMatchObject({
      stroke: false,
      textColor: true,
      noteColor: false,
      fontSize: true,
    });
    expect(capabilities([note])).toMatchObject({
      noteColor: true,
      textColor: false,
      fontSize: true,
    });
    expect(capabilities([rect, note])).toMatchObject({ fill: true, noteColor: true });
    expect(capabilities([])).toEqual({
      stroke: false,
      fill: false,
      gradient: false,
      strokeWidth: false,
      textColor: false,
      noteColor: false,
      fontSize: false,
    });
  });
});

describe('commonValue', () => {
  it('returns the shared value, mixed, or undefined', () => {
    expect(commonValue([rect, line], strokeOf)).toBe('#fff');
    expect(commonValue([rect, ell], strokeOf)).toBe('mixed');
    expect(commonValue([text], strokeOf)).toBeUndefined();
    expect(commonValue([rect, text], strokeOf)).toBe('#fff'); // text ignored
    expect(commonValue([text, note], fontSizeOf)).toBe('mixed');
  });
});

describe('patch builders touch only applicable objects', () => {
  const all = [rect, ell, line, text, note];
  it('stroke / width apply to shapes and lines, not text or notes', () => {
    expect(strokePatch(all, '#00f').map(([id]) => id)).toEqual(['r', 'e', 'l']);
    expect(strokeWidthPatch(all, 6).map(([id]) => id)).toEqual(['r', 'e', 'l']);
    expect(strokePatch(all, '#00f')[0]![1]).toEqual({ stroke: '#00f' });
  });
  it('fill applies to rectangles and ellipses only', () => {
    expect(fillPatch(all, 'transparent').map(([id]) => id)).toEqual(['r', 'e']);
  });
  it('colour applies to text and note colours separately', () => {
    expect(textColorPatch(all, '#f00').map(([id]) => id)).toEqual(['t']);
    expect(noteColorPatch(all, '#bfdbfe').map(([id]) => id)).toEqual(['s']);
  });
  it('font size remeasures text but only sets the size on notes', () => {
    const entries = new Map(fontSizePatch(all, 48));
    expect(entries.get('t')).toMatchObject({ fontSize: 48 });
    expect((entries.get('t') as { width: number }).width).toBeGreaterThan(40);
    expect(entries.get('s')).toEqual({ fontSize: 48 });
    expect(entries.size).toBe(2);
  });
});

describe('gradient patches', () => {
  it('applies to shapes only and removes the key when cleared', () => {
    const entries = gradientPatch([rect, text], GRADIENT_PRESETS[0]!.value);
    expect(entries).toEqual([['r', { fillGradient: GRADIENT_PRESETS[0]!.value }]]);
    expect(gradientPatch([rect], null)).toEqual([['r', { fillGradient: undefined }]]);
  });

  it('only offers presets the shared schema accepts', () => {
    for (const g of GRADIENT_PRESETS) expect(isValidGradient(g.value), g.label).toBe(true);
  });
});
describe('colour swatches', () => {
  it('offers 20 labelled stroke colours including Auto', () => {
    expect(STROKE_SWATCHES).toHaveLength(20);
    expect(STROKE_SWATCHES[0]).toEqual({
      value: 'auto',
      label: 'Auto (follows theme)',
    });

    expect(new Set(STROKE_SWATCHES.map((s) => s.value)).size).toBe(20);

    for (const swatch of STROKE_SWATCHES) {
      expect(swatch.label.length).toBeGreaterThan(0);
    }
  });

  it('offers all stroke colours as fill options except Auto', () => {
    expect(FILL_SWATCHES[0]).toEqual({
      value: 'transparent',
      label: 'No fill',
    });

    expect(FILL_SWATCHES.slice(1)).toEqual(STROKE_SWATCHES.slice(1));
  });
});
