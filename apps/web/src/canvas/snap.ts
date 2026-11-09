import type { Rect } from './viewport';

export interface AlignmentGuide {
  axis: 'x' | 'y';
  position: number;
}

export interface SnapResult {
  dx: number;
  dy: number;
  guides: AlignmentGuide[];
}

const anchors = (r: Rect, axis: 'x' | 'y'): number[] => {
  const start = axis === 'x' ? r.x : r.y;
  const size = axis === 'x' ? r.width : r.height;
  return [start, start + size / 2, start + size];
};

/**
 * Find the smallest edge or centre alignment correction within a world-space tolerance.
 */
export function findAlignmentSnap(
  moving: Rect,
  targets: readonly Rect[],
  tolerance: number,
  axes: { x?: boolean; y?: boolean } = {},
): SnapResult {
  let dx = 0;
  let dy = 0;
  const guides: AlignmentGuide[] = [];

  for (const axis of ['x', 'y'] as const) {
    if (axes[axis] === false) continue;

    const movingAnchors = anchors(moving, axis);
    let bestCorrection = 0;
    let bestDistance = tolerance + Number.EPSILON;
    let bestPosition: number | null = null;

    for (const target of targets) {
      for (const targetAnchor of anchors(target, axis)) {
        for (const movingAnchor of movingAnchors) {
          const correction = targetAnchor - movingAnchor;
          const distance = Math.abs(correction);

          if (distance <= tolerance && distance < bestDistance) {
            bestCorrection = correction;
            bestDistance = distance;
            bestPosition = targetAnchor;
          }
        }
      }
    }

    if (bestPosition !== null) {
      if (axis === 'x') dx = bestCorrection;
      else dy = bestCorrection;
      guides.push({ axis, position: bestPosition });
    }
  }

  return { dx, dy, guides };
}
