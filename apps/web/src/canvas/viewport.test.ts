import { describe, expect, it } from 'vitest';
import {
  clampZoom,
  fitBounds,
  MAX_ZOOM,
  MIN_ZOOM,
  panBy,
  screenToWorld,
  visibleWorldRect,
  wheelZoomFactor,
  worldToScreen,
  zoomAt,
  type Viewport,
} from './viewport';

const vp: Viewport = { x: 100, y: -50, zoom: 2 };

describe('coordinate transforms', () => {
  it('maps screen to world and back', () => {
    const w = screenToWorld(vp, { x: 40, y: 60 });
    expect(w).toEqual({ x: 120, y: -20 });
    expect(worldToScreen(vp, w)).toEqual({ x: 40, y: 60 });
  });

  it('round-trips arbitrary points', () => {
    const v: Viewport = { x: -333.3, y: 812.7, zoom: 0.37 };
    for (const p of [
      { x: 0, y: 0 },
      { x: 999, y: 1.5 },
      { x: -20, y: 300 },
    ]) {
      const back = worldToScreen(v, screenToWorld(v, p));
      expect(back.x).toBeCloseTo(p.x, 9);
      expect(back.y).toBeCloseTo(p.y, 9);
    }
  });
});

describe('panBy', () => {
  it('moves content with the pointer, independent of zoom', () => {
    const next = panBy(vp, 20, -10);
    // Content under the pointer moved by exactly (20, -10) screen pixels.
    const before = worldToScreen(vp, { x: 0, y: 0 });
    const after = worldToScreen(next, { x: 0, y: 0 });
    expect(after.x - before.x).toBeCloseTo(20);
    expect(after.y - before.y).toBeCloseTo(-10);
  });
});

describe('zoomAt', () => {
  it('keeps the world point under the anchor fixed', () => {
    const anchor = { x: 300, y: 220 };
    const worldBefore = screenToWorld(vp, anchor);
    const next = zoomAt(vp, anchor, 3.4);
    const worldAfter = screenToWorld(next, anchor);
    expect(next.zoom).toBe(3.4);
    expect(worldAfter.x).toBeCloseTo(worldBefore.x, 9);
    expect(worldAfter.y).toBeCloseTo(worldBefore.y, 9);
  });

  it('clamps zoom and stays anchored at the limit', () => {
    const anchor = { x: 10, y: 10 };
    const next = zoomAt(vp, anchor, 1000);
    expect(next.zoom).toBe(MAX_ZOOM);
    const a = screenToWorld(vp, anchor);
    const b = screenToWorld(next, anchor);
    expect(b.x).toBeCloseTo(a.x, 9);
  });

  it('clampZoom handles bounds and non-finite values', () => {
    expect(clampZoom(0)).toBe(MIN_ZOOM);
    expect(clampZoom(99)).toBe(MAX_ZOOM);
    expect(clampZoom(NaN)).toBe(1);
  });
});

describe('visibleWorldRect and fitBounds', () => {
  it('computes the visible region', () => {
    expect(visibleWorldRect(vp, { width: 400, height: 200 })).toEqual({
      x: 100,
      y: -50,
      width: 200,
      height: 100,
    });
  });

  it('centres content and keeps it inside the padded viewport', () => {
    const size = { width: 800, height: 600 };
    const bounds = { x: 1000, y: 500, width: 400, height: 200 };
    const fitted = fitBounds(bounds, size, 50);
    const topLeft = worldToScreen(fitted, { x: bounds.x, y: bounds.y });
    const bottomRight = worldToScreen(fitted, {
      x: bounds.x + bounds.width,
      y: bounds.y + bounds.height,
    });
    expect(topLeft.x).toBeGreaterThanOrEqual(50 - 1e-6);
    expect(bottomRight.x).toBeLessThanOrEqual(750 + 1e-6);
    // Centred on both axes.
    expect((topLeft.x + bottomRight.x) / 2).toBeCloseTo(400);
    expect((topLeft.y + bottomRight.y) / 2).toBeCloseTo(300);
  });

  it('keeps content out of areas covered by floating UI', () => {
    const size = { width: 800, height: 600 };
    const bounds = { x: 0, y: 0, width: 4000, height: 1000 };
    const insets = { top: 0, right: 0, bottom: 100, left: 80 };
    const fitted = fitBounds(bounds, size, 20, 1.5, insets);
    const tl = worldToScreen(fitted, { x: 0, y: 0 });
    const br = worldToScreen(fitted, { x: 4000, y: 1000 });
    expect(tl.x).toBeGreaterThanOrEqual(80 + 20 - 1e-6);
    expect(br.y).toBeLessThanOrEqual(500 - 20 + 1e-6);
    // Centred in the free area, not the whole canvas.
    expect((tl.x + br.x) / 2).toBeCloseTo(80 + (800 - 80) / 2);
    expect((tl.y + br.y) / 2).toBeCloseTo((600 - 100) / 2);
  });

  it('does not zoom in past maxZoom for tiny content', () => {
    expect(
      fitBounds({ x: 0, y: 0, width: 1, height: 1 }, { width: 800, height: 600 }, 64, 1.5).zoom,
    ).toBe(1.5);
  });
});

describe('wheelZoomFactor', () => {
  it('zooms in for negative delta and out for positive', () => {
    expect(wheelZoomFactor(-50, false)).toBeGreaterThan(1);
    expect(wheelZoomFactor(50, false)).toBeLessThan(1);
  });
  it('bounds extreme deltas', () => {
    expect(wheelZoomFactor(-1e6, true)).toBe(wheelZoomFactor(-25, true));
    // One mouse-wheel notch with Ctrl held is a modest step, not a jump.
    expect(wheelZoomFactor(-100, true)).toBeLessThan(1.4);
  });
});
