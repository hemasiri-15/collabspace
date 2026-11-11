import type { BoardObject } from '@collabspace/shared';
import { objectBounds, unionBounds } from '../canvas/geometry';
import { preloadImages } from '../canvas/imageCache';
import { renderScene } from '../canvas/renderer';
import type { CanvasPalette } from '../canvas/palette';

/** Browsers refuse canvases beyond roughly this; stay well inside it. */
export const MAX_PNG_SIDE = 8192;

export class ExportError extends Error {}

export interface PngPlan {
  /** World-space rectangle that is drawn. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Device pixels per world unit actually used (may be lower than requested for huge boards). */
  scale: number;
  pixelWidth: number;
  pixelHeight: number;
}

/** Pure sizing logic, separate from the canvas so it can be tested without one. */
export function planPng(
  objects: readonly BoardObject[],
  { padding = 40, scale = 2 }: { padding?: number; scale?: number } = {},
): PngPlan | null {
  const b = unionBounds(objects.map(objectBounds));
  if (!b) return null;
  const width = Math.max(1, b.width + padding * 2);
  const height = Math.max(1, b.height + padding * 2);
  const fit = Math.min(scale, MAX_PNG_SIDE / width, MAX_PNG_SIDE / height);
  if (fit < 0.01) throw new ExportError('This board is too large to export as an image.');
  return {
    x: b.x - padding,
    y: b.y - padding,
    width,
    height,
    scale: fit,
    pixelWidth: Math.max(1, Math.round(width * fit)),
    pixelHeight: Math.max(1, Math.round(height * fit)),
  };
}

/** Render the whole board with the editor's own renderer, so the image matches what you see. */
export async function exportBoardPng(
  objects: readonly BoardObject[],
  options: { ink: string; background?: string; scale?: number },
): Promise<{ blob: Blob; plan: PngPlan }> {
  await preloadImages(objects);
  const plan = planPng(objects, options.scale ? { scale: options.scale } : {});
  if (!plan) throw new ExportError('There is nothing on the board to export yet.');
  const canvas = document.createElement('canvas');
  canvas.width = plan.pixelWidth;
  canvas.height = plan.pixelHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ExportError('Your browser could not create an image canvas.');
  const palette: CanvasPalette = {
    background: options.background ?? 'rgba(0,0,0,0)',
    dot: 'rgba(0,0,0,0)',
    dotMajor: 'rgba(0,0,0,0)',
    ink: options.ink,
    accent: options.ink,
  };
  const stats = renderScene(ctx, {
    size: { width: plan.width, height: plan.height },
    dpr: plan.scale,
    viewport: { x: plan.x, y: plan.y, zoom: 1 },
    objects,
    palette,
  });
  if (stats.groupFailures > 0)
    throw new ExportError(
      'Some translucent objects could not be drawn, so the image was not created. Try a smaller scale or reload the page.',
    );
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new ExportError('The image could not be created.');
  return { blob, plan };
}
