import type { BoardObject } from '@collabspace/shared';
import { describe, expect, it } from 'vitest';
import { geometryBounds, objectBounds, selectionBounds } from './geometry';
import { hitTestAt, hitTestObject, objectsInRect } from './hitTest';
import { frameCentre, rotatedCorners, rotatePoint } from './rotation';
import {
  handlePosition,
  handlesFor,
  mustScaleUniformly,
  resizeRotatedPatch,
  resizeStartBounds,
  scaleObjectPatch,
  type RectHandle,
} from './transform';

const near = (a: number, b: number, d = 6) => expect(a).toBeCloseTo(b, d);
const frame = { x: 100, y: 200, width: 100, height: 50 }; // centre (150, 225)
const make = (type: string, extra: Record<string, unknown> = {}): BoardObject => {
  const common = { id: type, z: 1, ...frame };
  switch (type) {
    case 'rectangle':
    case 'ellipse':
      return {
        ...common,
        type,
        fill: '#fff',
        stroke: '#000',
        strokeWidth: 4,
        ...extra,
      } as BoardObject;
    case 'text':
      return { ...common, type, text: 'Hi', fontSize: 24, color: 'auto', ...extra } as BoardObject;
    case 'sticky':
      return {
        ...common,
        type,
        text: 'Hi',
        fontSize: 16,
        color: '#fde68a',
        ...extra,
      } as BoardObject;
    default:
      return { ...common, type: 'image', src: 'art:aurora', ...extra } as BoardObject;
  }
};

describe('bounds of rotated objects', () => {
  it('legacy objects are unchanged, to the bit', () => {
    expect(objectBounds(make('rectangle'))).toEqual({ x: 98, y: 198, width: 104, height: 54 });
    expect(geometryBounds(make('rectangle'))).toEqual(frame);
    expect(geometryBounds(make('text'))).toEqual(frame);
    // A full turn is "no rotation" as well.
    expect(geometryBounds(make('text', { rotation: 360 }))).toEqual(frame);
  });

  it('uses the rotated corners, not the original width and height', () => {
    const turned = geometryBounds(make('image', { rotation: 90 }));
    near(turned.width, 50);
    near(turned.height, 100);
    near(turned.x, 125);
    near(turned.y, 175);
    const diag = geometryBounds(make('sticky', { rotation: 45 }));
    near(diag.width, 150 * Math.SQRT1_2);
    near(diag.height, 150 * Math.SQRT1_2);
  });

  it('is the same for equivalent and mirrored angles', () => {
    for (const type of ['rectangle', 'ellipse', 'text', 'sticky', 'image']) {
      expect(geometryBounds(make(type, { rotation: 190 }))).toEqual(
        geometryBounds(make(type, { rotation: -170 })),
      );
      const a = geometryBounds(make(type, { rotation: 45 }));
      const b = geometryBounds(make(type, { rotation: -45 }));
      near(a.width, b.width);
      near(a.height, b.height);
      const c = geometryBounds(make(type, { rotation: 180 }));
      near(c.width, 100);
      near(c.height, 50);
    }
  });

  it('adds half the stroke around a rotated shape, and nothing around text or images', () => {
    const geo = geometryBounds(make('rectangle', { rotation: 30 }));
    const withStroke = objectBounds(make('rectangle', { rotation: 30 }));
    near(withStroke.x, geo.x - 2);
    near(withStroke.width, geo.width + 4);
    expect(objectBounds(make('text', { rotation: 30 }))).toEqual(
      geometryBounds(make('text', { rotation: 30 })),
    );
  });

  it('a selection of rotated and plain objects is the union of their visual extents', () => {
    const b = selectionBounds([
      make('text', { rotation: 90 }),
      { ...make('rectangle'), id: 'b', x: 400 } as BoardObject,
    ]);
    near(b!.x, 125);
    near(b!.x + b!.width, 500);
  });
});

describe('hit testing in the rotated frame', () => {
  const rect = make('rectangle', { rotation: 45, fill: '#123456' });
  const centre = { x: 150, y: 225 };

  it('hits the centre and along the long axis, but not the empty corners of the bounding box', () => {
    expect(hitTestObject(rect, centre, 0)).toBe(true);
    const along = rotatePoint({ x: 150 + 45, y: 225 }, centre, 45); // inside, on the long axis
    expect(hitTestObject(rect, along, 0)).toBe(true);
    const box = geometryBounds(rect);
    // The corners of the axis-aligned box lie outside a 45-degree rectangle of 100 x 50.
    for (const corner of [
      { x: box.x + 1, y: box.y + 1 },
      { x: box.x + box.width - 1, y: box.y + 1 },
      { x: box.x + 1, y: box.y + box.height - 1 },
      { x: box.x + box.width - 1, y: box.y + box.height - 1 },
    ])
      expect(hitTestObject(rect, corner, 0)).toBe(false);
  });

  it('matches the rotated outline exactly at the corners (with tolerance)', () => {
    const [nw] = rotatedCorners(frame, 45);
    expect(hitTestObject(make('image', { rotation: 45 }), { x: nw!.x, y: nw!.y + 0.5 }, 2)).toBe(
      true,
    );
    const outside = rotatePoint({ x: 100 - 12, y: 200 - 12 }, centre, 45);
    expect(hitTestObject(make('image', { rotation: 45 }), outside, 2)).toBe(false);
  });

  it('works for text, sticky and image, and a quarter turn swaps the hit area', () => {
    for (const type of ['text', 'sticky', 'image']) {
      const o = make(type, { rotation: 90 });
      expect(hitTestObject(o, { x: 150, y: 190 }, 0)).toBe(true); // above the centre: now inside
      expect(hitTestObject(o, { x: 105, y: 225 }, 0)).toBe(false); // far left: now outside
    }
  });

  it('keeps a hollow rotated rectangle selectable only near its outline', () => {
    const hollow = make('rectangle', { rotation: 30, fill: 'transparent' });
    expect(hitTestObject(hollow, centre, 0)).toBe(false);
    const edge = rotatePoint({ x: 150, y: 200 }, centre, 30); // middle of the top edge
    expect(hitTestObject(hollow, edge, 0)).toBe(true);
  });

  it('handles a rotated ellipse in its own axes', () => {
    const e = make('ellipse', { rotation: 90, fill: '#fff' });
    expect(hitTestObject(e, { x: 150, y: 195 }, 0)).toBe(true); // along the (now vertical) long axis
    expect(hitTestObject(e, { x: 195, y: 225 }, 0)).toBe(false);
  });

  it('picks the topmost object and lets opacity 0 be hit', () => {
    const under = make('rectangle', { rotation: 10 });
    const over = {
      ...make('rectangle', { rotation: 10, opacity: 0 }),
      id: 'over',
      z: 2,
    } as BoardObject;
    expect(hitTestAt([under, over], centre, 0)?.id).toBe('over');
  });

  it('marquee selection uses the visual extent', () => {
    const o = make('rectangle', { rotation: 45 });
    expect(objectsInRect([o], { x: 90, y: 170, width: 120, height: 110 })).toHaveLength(1);
    expect(objectsInRect([o], { x: 100, y: 200, width: 100, height: 50 })).toHaveLength(0); // the unrotated frame is too small
  });
});

describe('handles of a rotated object', () => {
  it('sit on the rotated corners and edge midpoints', () => {
    const o = make('rectangle', { rotation: 30 });
    const corners = rotatedCorners(frame, 30);
    const expected: Record<string, number> = { nw: 0, ne: 1, se: 2, sw: 3 };
    for (const [h, i] of Object.entries(expected)) {
      const p = handlePosition(h as RectHandle, geometryBounds(o), o);
      near(p.x, corners[i]!.x);
      near(p.y, corners[i]!.y);
    }
    const n = handlePosition('n', geometryBounds(o), o);
    const top = rotatePoint({ x: 150, y: 200 }, frameCentre(frame), 30);
    near(n.x, top.x);
    near(n.y, top.y);
  });

  it('are unchanged for plain objects, which still use the selection box', () => {
    const o = make('rectangle');
    expect(handlePosition('se', selectionBounds([o])!, o)).toEqual({ x: 200, y: 250 });
  });

  it('are corners only for a multi-selection with a rotated object, and the frame for one', () => {
    const a = make('rectangle', { rotation: 20 });
    const b = { ...make('rectangle'), id: 'b' } as BoardObject;
    expect(handlesFor([a, b])).toEqual(['nw', 'ne', 'se', 'sw']);
    expect(handlesFor([b, { ...b, id: 'c' } as BoardObject])).toHaveLength(8);
    expect(handlesFor([a])).toHaveLength(8);
    expect(mustScaleUniformly([a, b])).toBe(true);
    expect(mustScaleUniformly([a])).toBe(false);
    expect(resizeStartBounds([a])).toEqual(frame);
    expect(resizeStartBounds([b])).toEqual(selectionBounds([b]));
  });
});

describe('resizing a rotated object keeps the opposite anchor', () => {
  const anchorOf = (handle: RectHandle, f: typeof frame, deg: number) => {
    const fx = handle.includes('w') ? 1 : handle.includes('e') ? 0 : 0.5;
    const fy = handle.includes('n') ? 1 : handle.includes('s') ? 0 : 0.5;
    return rotatePoint({ x: f.x + fx * f.width, y: f.y + fy * f.height }, frameCentre(f), deg);
  };
  const handles: RectHandle[] = ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w'];

  for (const deg of [30, -75, 90, 180, 137]) {
    it(`all eight handles at ${deg} degrees: anchor fixed, rotation and other dimension kept`, () => {
      for (const type of ['rectangle', 'ellipse', 'sticky', 'image']) {
        const o = make(type, { rotation: deg });
        for (const h of handles) {
          // Drag the handle 30 units outward along the rotated axes.
          const from = handlePosition(h, geometryBounds(o), o);
          const out = rotatePoint(
            {
              x: h.includes('w') ? -30 : h.includes('e') ? 30 : 0,
              y: h.includes('n') ? -30 : h.includes('s') ? 30 : 0,
            },
            { x: 0, y: 0 },
            deg,
          );
          const patch = resizeRotatedPatch(o, h, { x: from.x + out.x, y: from.y + out.y }) as {
            x: number;
            y: number;
            width: number;
            height: number;
            rotation?: number;
          };
          expect(patch.rotation).toBeUndefined(); // rotation is never touched
          const grown = { x: patch.x, y: patch.y, width: patch.width, height: patch.height };
          const after = anchorOf(h, grown, deg);
          const before = anchorOf(h, frame, deg);
          near(after.x, before.x, 6);
          near(after.y, before.y, 6);
          if (h.includes('e') || h.includes('w')) near(patch.width, 130);
          else near(patch.width, 100);
          if (h.includes('n') || h.includes('s')) near(patch.height, 80);
          else near(patch.height, 50);
        }
      }
    });
  }

  it('a plain (unrotated) frame behaves exactly like the existing resize', () => {
    const o = make('rectangle', { rotation: 0 });
    const patch = resizeRotatedPatch(o, 'se', { x: 230, y: 280 });
    near((patch as { width: number }).width, 130);
    near((patch as { height: number }).height, 80);
  });

  it('respects the minimum size and the aspect lock', () => {
    const o = make('rectangle', { rotation: 40 });
    const from = handlePosition('se', geometryBounds(o), o);
    const squashed = resizeRotatedPatch(
      o,
      'se',
      rotatePoint({ x: 100, y: 200 }, frameCentre(frame), 40),
    ) as {
      width: number;
      height: number;
    };
    expect(squashed.width).toBeGreaterThanOrEqual(8);
    expect(squashed.height).toBeGreaterThanOrEqual(8);
    const locked = resizeRotatedPatch(
      o,
      'se',
      { x: from.x + 40, y: from.y + 10 },
      { keepAspect: true },
    ) as {
      width: number;
      height: number;
    };
    near(locked.width / locked.height, 2, 6);
  });

  it('a rotated text object scales its font and keeps the opposite corner', () => {
    const o = make('text', { rotation: 25 });
    const from = handlePosition('se', geometryBounds(o), o);
    const patch = resizeRotatedPatch(
      o,
      'se',
      { x: from.x + 50, y: from.y + 20 },
      { keepAspect: true },
    ) as {
      x: number;
      y: number;
      width: number;
      height: number;
      fontSize: number;
    };
    expect(patch.fontSize).toBeGreaterThan(24);
    const grown = { x: patch.x, y: patch.y, width: patch.width, height: patch.height };
    const nwBefore = rotatePoint({ x: 100, y: 200 }, frameCentre(frame), 25);
    const nwAfter = rotatePoint({ x: grown.x, y: grown.y }, frameCentre(grown), 25);
    near(nwAfter.x, nwBefore.x, 6);
    near(nwAfter.y, nwBefore.y, 6);
  });
});

describe('uniform scaling of a selection that contains rotated objects', () => {
  it('maps each frame by the same similarity and leaves every rotation alone', () => {
    const a = make('rectangle', { rotation: 30 });
    const b = { ...make('image', { rotation: -60 }), id: 'b', x: 300, y: 260 } as BoardObject;
    const from = selectionBounds([a, b])!;
    const to = { x: from.x, y: from.y, width: from.width * 1.5, height: from.height * 1.5 };
    for (const o of [a, b]) {
      const p = scaleObjectPatch(o, from, to) as {
        x: number;
        y: number;
        width: number;
        height: number;
        rotation?: number;
      };
      expect(p.rotation).toBeUndefined();
      near(p.width, (o as { width: number }).width * 1.5);
      near(p.height, (o as { height: number }).height * 1.5);
      // The centre moves exactly as a point of the plane under the same scale about the corner.
      const c0 = {
        x: (o as { x: number }).x + (o as { width: number }).width / 2,
        y: (o as { y: number }).y + (o as { height: number }).height / 2,
      };
      const c1 = { x: p.x + p.width / 2, y: p.y + p.height / 2 };
      near(c1.x, from.x + (c0.x - from.x) * 1.5);
      near(c1.y, from.y + (c0.y - from.y) * 1.5);
    }
  });
});
