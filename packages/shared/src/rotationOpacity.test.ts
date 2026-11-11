import { describe, expect, it } from 'vitest';
import { normalizeRotation, parseBoardObject } from './objects';

/** Optional `rotation` (degrees) and `opacity` (0..1) on the five rectangle-framed types. */

const frame = { x: 10, y: 20, width: 100, height: 50 };
const samples = {
  rectangle: { type: 'rectangle', ...frame, fill: '#fff', stroke: '#000', strokeWidth: 2 },
  ellipse: { type: 'ellipse', ...frame, fill: '#fff', stroke: '#000', strokeWidth: 2 },
  text: { type: 'text', ...frame, text: 'Hi', fontSize: 20, color: 'auto' },
  sticky: { type: 'sticky', ...frame, text: 'Hi', fontSize: 16, color: '#fde68a' },
  image: { type: 'image', ...frame, src: 'art:aurora' },
} as const;
const withId = (o: object) => ({ id: 'o1', z: 1, ...o });

describe('rotation and opacity: supported types', () => {
  for (const [type, base] of Object.entries(samples)) {
    describe(type, () => {
      it('accepts the object with neither field, and does not invent them', () => {
        const parsed = parseBoardObject(withId(base));
        expect(parsed).not.toBeNull();
        expect(parsed).not.toHaveProperty('rotation');
        expect(parsed).not.toHaveProperty('opacity');
      });

      it('keeps rotation at positive, negative and boundary angles', () => {
        for (const rotation of [45, -45, 90, 180, -180, 360, -360, 0, 0.5])
          expect(parseBoardObject(withId({ ...base, rotation }))).toMatchObject({ rotation });
      });

      it('keeps opacity at 0, 0.5 and 1', () => {
        for (const opacity of [0, 0.5, 1])
          expect(parseBoardObject(withId({ ...base, opacity }))).toMatchObject({ opacity });
      });

      it('rejects NaN and infinite values', () => {
        for (const bad of [NaN, Infinity, -Infinity]) {
          expect(parseBoardObject(withId({ ...base, rotation: bad }))).toBeNull();
          expect(parseBoardObject(withId({ ...base, opacity: bad }))).toBeNull();
        }
      });

      it('rejects opacity outside 0..1 and rotation beyond a full turn', () => {
        for (const opacity of [-0.01, 1.01, 2, -1])
          expect(parseBoardObject(withId({ ...base, opacity }))).toBeNull();
        for (const rotation of [360.01, -360.01, 720])
          expect(parseBoardObject(withId({ ...base, rotation }))).toBeNull();
      });

      it('rejects non-numeric values', () => {
        expect(parseBoardObject(withId({ ...base, rotation: '45' }))).toBeNull();
        expect(parseBoardObject(withId({ ...base, opacity: null }))).toBeNull();
      });
    });
  }
});

describe('rotation and opacity: unsupported types are unchanged', () => {
  const line = { type: 'line', x: 0, y: 0, dx: 10, dy: 5, stroke: '#000', strokeWidth: 2 };
  const arrow = { ...line, type: 'arrow' };
  const freehand = {
    type: 'freehand',
    x: 0,
    y: 0,
    points: [0, 0, 5, 5],
    stroke: '#000',
    strokeWidth: 2,
  };
  const projectRef = {
    type: 'projectRef',
    ...frame,
    boardId: 'abcdefgh1234',
    title: 'Plan',
  };
  for (const [name, obj] of Object.entries({ line, arrow, freehand, projectRef })) {
    it(`${name} still validates and the new fields are not part of it`, () => {
      const plain = parseBoardObject(withId(obj));
      expect(plain).not.toBeNull();
      const extra = parseBoardObject(withId({ ...obj, rotation: 30, opacity: 0.5 }));
      expect(extra).not.toBeNull();
      expect(extra).not.toHaveProperty('rotation'); // stripped from the typed view (data stays stored)
      expect(extra).not.toHaveProperty('opacity');
    });
  }
});

describe('normalizeRotation', () => {
  it('maps every angle into (-180, 180] and equivalent angles to one value', () => {
    expect(normalizeRotation(0)).toBe(0);
    expect(normalizeRotation(180)).toBe(180);
    expect(normalizeRotation(-180)).toBe(180);
    expect(normalizeRotation(190)).toBe(-170);
    expect(normalizeRotation(-170)).toBe(-170);
    expect(normalizeRotation(360)).toBe(0);
    expect(normalizeRotation(-360)).toBe(0);
    expect(normalizeRotation(540)).toBe(180);
    expect(normalizeRotation(725)).toBe(5);
    expect(normalizeRotation(-725)).toBe(-5);
    expect(Object.is(normalizeRotation(-360), -0)).toBe(false);
    expect(normalizeRotation(NaN)).toBe(0);
    for (let d = -720; d <= 720; d += 15) {
      const n = normalizeRotation(d);
      expect(n).toBeGreaterThan(-180);
      expect(n).toBeLessThanOrEqual(180);
      expect(normalizeRotation(d + 360)).toBe(n);
    }
  });
});

describe('lock and group fields', () => {
  const base = {
    id: 'a',
    z: 1,
    type: 'rectangle',
    x: 0,
    y: 0,
    width: 5,
    height: 5,
    fill: '#fff',
    stroke: '#000',
    strokeWidth: 1,
  };
  it('are optional booleans/ids on every object type and are kept by the parser', () => {
    const o = parseBoardObject({ ...base, locked: true, groupId: 'g1' });
    expect(o).toMatchObject({ locked: true, groupId: 'g1' });
    const line = parseBoardObject({
      id: 'l',
      z: 1,
      type: 'line',
      x: 0,
      y: 0,
      dx: 1,
      dy: 1,
      stroke: '#000',
      strokeWidth: 1,
      locked: true,
      groupId: 'g',
    });
    expect(line).toMatchObject({ locked: true, groupId: 'g' });
  });
  it('reject wrong types, empty and oversized ids', () => {
    expect(parseBoardObject({ ...base, locked: 'yes' })).toBeNull();
    expect(parseBoardObject({ ...base, groupId: '' })).toBeNull();
    expect(parseBoardObject({ ...base, groupId: 'x'.repeat(65) })).toBeNull();
  });
  it('are absent on legacy objects', () => {
    const o = parseBoardObject(base)!;
    expect('locked' in o).toBe(false);
    expect('groupId' in o).toBe(false);
  });
});
