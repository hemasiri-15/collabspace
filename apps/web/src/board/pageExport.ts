import { contrastInk, type BoardObject, type PageSpec } from '@collabspace/shared';
import { preloadImages } from '../canvas/imageCache';
import { renderScene } from '../canvas/renderer';
import type { CanvasPalette } from '../canvas/palette';
import { ExportError, MAX_PNG_SIDE } from './pngExport';
import { buildPdf, type PdfPage } from './pdfExport';

export interface PagePlan {
  /** Device pixels per page unit actually used (lowered if the page would exceed the canvas limit). */
  scale: number;
  pixelWidth: number;
  pixelHeight: number;
}

/** Pure sizing for a page export: 1× is the page's real pixel size. */
export function planPageExport(page: PageSpec, scale = 1): PagePlan {
  const fit = Math.min(scale, MAX_PNG_SIDE / page.width, MAX_PNG_SIDE / page.height);
  if (!(fit > 0.01)) throw new ExportError('This page is too large to export as an image.');
  return {
    scale: fit,
    pixelWidth: Math.max(1, Math.round(page.width * fit)),
    pixelHeight: Math.max(1, Math.round(page.height * fit)),
  };
}

/** Draw exactly the page (nothing outside it) with the editor's own renderer. */
export function drawPage(
  canvas: HTMLCanvasElement,
  objects: readonly BoardObject[],
  page: PageSpec,
  scale = 1,
): PagePlan {
  const plan = planPageExport(page, scale);
  canvas.width = plan.pixelWidth;
  canvas.height = plan.pixelHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new ExportError('Your browser could not create an image canvas.');
  const ink = contrastInk(page.background);
  const palette: CanvasPalette = {
    background: page.background,
    dot: 'rgba(0,0,0,0)',
    dotMajor: 'rgba(0,0,0,0)',
    ink,
    accent: ink,
  };
  const stats = renderScene(ctx, {
    size: { width: page.width, height: page.height },
    dpr: plan.scale,
    viewport: { x: 0, y: 0, zoom: 1 },
    objects,
    palette,
  });
  if (stats.groupFailures > 0)
    throw new ExportError(
      'Some translucent objects could not be drawn, so the image was not created. Try a smaller scale or reload the page.',
    );
  return plan;
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));

/** PNG of one page at `scale`× its real size. */
export async function exportPagePng(
  objects: readonly BoardObject[],
  page: PageSpec,
  scale = 1,
): Promise<{ blob: Blob; plan: PagePlan }> {
  await preloadImages(objects);
  const canvas = document.createElement('canvas');
  const plan = drawPage(canvas, objects, page, scale);
  const blob = await toBlob(canvas, 'image/png');
  if (!blob) throw new ExportError('The image could not be created.');
  return { blob, plan };
}

/** One PDF page per slide, in order. Each slide is drawn at its real size and embedded as JPEG. */
export async function exportDeckPdf(
  slides: ReadonlyArray<{ objects: readonly BoardObject[] }>,
  page: PageSpec,
): Promise<Blob> {
  if (slides.length === 0) throw new ExportError('There are no slides to export.');
  const pages: PdfPage[] = [];
  for (const slide of slides) {
    await preloadImages(slide.objects);
    const canvas = document.createElement('canvas');
    const plan = drawPage(canvas, slide.objects, page, 1);
    const blob = await toBlob(canvas, 'image/jpeg', 0.92);
    if (!blob) throw new ExportError('A slide could not be rendered for the PDF.');
    pages.push({
      jpeg: new Uint8Array(await blob.arrayBuffer()),
      pixelWidth: plan.pixelWidth,
      pixelHeight: plan.pixelHeight,
      // CSS pixels are 1/96 in; PDF points are 1/72 in.
      widthPt: (page.width * 72) / 96,
      heightPt: (page.height * 72) / 96,
    });
  }
  const bytes = buildPdf(pages);
  return new Blob([bytes as BlobPart], { type: 'application/pdf' });
}
