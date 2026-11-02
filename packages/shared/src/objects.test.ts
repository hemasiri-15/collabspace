import { describe, expect, it } from 'vitest';
import {
  KNOWN_OBJECT_TYPES,
  LIMITS,
  createId,
  isPreservableForeignObject,
  parseBoardObject,
} from './objects';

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

describe('projectRef', () => {
  const ref = {
    id: 'p',
    z: 1,
    type: 'projectRef',
    x: 0,
    y: 0,
    width: 320,
    height: 240,
    boardId: 'abcdefgh12345678',
    title: 'Roadmap',
    projectKind: 'design',
  };
  it('accepts a reference with a well-formed board id', () => {
    expect(parseBoardObject(ref)?.type).toBe('projectRef');
  });
  it('rejects ids that could be paths or are too short or long', () => {
    for (const boardId of ['../x', 'short', 'a'.repeat(65), 'has space ok', '']) {
      expect(parseBoardObject({ ...ref, boardId })).toBeNull();
    }
  });
  it('rejects a missing id, a negative size and an over-long title', () => {
    const { boardId: _b, ...noId } = ref;
    expect(parseBoardObject(noId)).toBeNull();
    expect(parseBoardObject({ ...ref, width: -1 })).toBeNull();
    expect(parseBoardObject({ ...ref, title: 'x'.repeat(121) })).toBeNull();
  });
});

describe('isPreservableForeignObject (forward compatibility)', () => {
  it('accepts a plain object of a type this build does not know', () => {
    expect(isPreservableForeignObject({ type: 'hologram', x: 1 })).toBe(true);
    expect(isPreservableForeignObject({ type: 'vector-path_2', d: 'M0 0' })).toBe(true);
  });

  it('never accepts a type this build knows, valid or not', () => {
    for (const type of KNOWN_OBJECT_TYPES)
      expect(isPreservableForeignObject({ type, x: 'broken' })).toBe(false);
    expect([...KNOWN_OBJECT_TYPES].sort()).toEqual(
      [
        'arrow',
        'ellipse',
        'freehand',
        'image',
        'line',
        'projectRef',
        'rectangle',
        'sticky',
        'text',
      ].sort(),
    );
  });

  it('rejects unsafe or malformed envelopes', () => {
    for (const bad of [
      null,
      undefined,
      'hologram',
      42,
      [],
      {},
      { type: 7 },
      { type: '' },
      { type: '__proto__' },
      { type: 'constructor prototype' },
      { type: 'a'.repeat(33) },
      { type: 'hologram', blob: 'x'.repeat(LIMITS.maxForeignObjectBytes) },
    ])
      expect(isPreservableForeignObject(bad)).toBe(false);
  });

  it('does not change validation: unknown types still fail parseBoardObject', () => {
    expect(parseBoardObject({ id: 'a', z: 1, type: 'hologram' })).toBeNull();
  });
});
