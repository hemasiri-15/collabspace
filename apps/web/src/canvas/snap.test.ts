import { describe, expect, it } from 'vitest';
import { findAlignmentSnap } from './snap';

describe('findAlignmentSnap', () => {
  it('snaps the left edge to a target right edge', () => {
    expect(findAlignmentSnap(
      { x: 205, y: 200, width: 100, height: 60 },
      [{ x: 100, y: 200, width: 100, height: 60 }],
      8,
      { y: false },
    )).toEqual({
      dx: -5,
      dy: 0,
      guides: [{ axis: 'x', position: 200 }],
    });
  });

  it('snaps centres and edges on both axes', () => {
    expect(findAlignmentSnap(
      { x: 104, y: 204, width: 100, height: 60 },
      [{ x: 100, y: 200, width: 100, height: 60 }],
      8,
    )).toEqual({
      dx: -4,
      dy: -4,
      guides: [
        { axis: 'x', position: 100 },
        { axis: 'y', position: 200 },
      ],
    });
  });

  it('does not snap beyond the tolerance', () => {
    expect(findAlignmentSnap(
      { x: 120, y: 120, width: 100, height: 60 },
      [{ x: 0, y: 0, width: 100, height: 60 }],
      8,
    )).toEqual({ dx: 0, dy: 0, guides: [] });
  });

  it('can disable one axis', () => {
    expect(findAlignmentSnap(
      { x: 104, y: 204, width: 100, height: 60 },
      [{ x: 100, y: 200, width: 100, height: 60 }],
      8,
      { y: false },
    )).toMatchObject({ dx: -4, dy: 0, guides: [{ axis: 'x', position: 100 }] });
  });
  it('chooses the nearest alignment target', () => {
    expect(findAlignmentSnap(
      { x: 104, y: 200, width: 100, height: 60 },
      [
        { x: 100, y: 200, width: 100, height: 60 },
        { x: 102, y: 200, width: 100, height: 60 },
      ],
      8,
      { y: false },
    )).toMatchObject({
      dx: -2,
      dy: 0,
      guides: [{ axis: 'x', position: 102 }],
    });
  });
});
