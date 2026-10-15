import { describe, expect, it } from 'vitest';
import { BoardDoc } from '@collabspace/collaboration';
import { exportBoardPng, ExportError, MAX_PNG_SIDE, planPng } from './pngExport';

const box = (w: number, h: number, x = 0, y = 0) =>
  ({
    type: 'rectangle',
    x,
    y,
    width: w,
    height: h,
    fill: 'transparent',
    stroke: 'auto',
    strokeWidth: 2,
  }) as const;

describe('planPng', () => {
  it('sizes the image to the content plus padding at the requested scale', () => {
    const doc = new BoardDoc();
    doc.add(box(200, 100, 50, 50));
    const p = planPng(doc.getObjects(), { padding: 40, scale: 2 })!;
    expect(p.width).toBe(200 + 2 + 80); // stroke is part of the bounds
    expect(p.height).toBe(100 + 2 + 80);
    expect(p.pixelWidth).toBe(p.width * 2);
    expect(p.x).toBe(50 - 1 - 40);
  });
  it('returns null for an empty board', () => {
    expect(planPng([])).toBeNull();
  });
  it('lowers the scale rather than exceeding the canvas limit', () => {
    const doc = new BoardDoc();
    doc.add(box(20_000, 100));
    const p = planPng(doc.getObjects(), { scale: 2 })!;
    expect(p.pixelWidth).toBeLessThanOrEqual(MAX_PNG_SIDE);
    expect(p.scale).toBeLessThan(2);
  });
  it('refuses absurdly large boards with a clear error', () => {
    const doc = new BoardDoc();
    doc.add(box(100_000, 100_000));
    doc.add(box(10, 10, 900_000, 900_000));
    expect(() => planPng(doc.getObjects())).toThrow(ExportError);
  });
});

describe('exportBoardPng', () => {
  it('reports an empty board instead of producing a blank image', async () => {
    await expect(exportBoardPng([], { ink: '#000' })).rejects.toThrow(/nothing on the board/i);
  });
});
