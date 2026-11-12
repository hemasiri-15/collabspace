import type { BoardDoc } from '@collabspace/collaboration';
import { frameDurationMs, type AnimationSpec, type PageSpec } from '@collabspace/shared';
import { drawPage } from '../board/pageExport';
import { preloadImages } from '../canvas/imageCache';
import { encodeGif, GifError, type GifFrame } from './gif';

export interface GifExportOptions {
  /** Longest side of the output in pixels. Frames are scaled down to fit, never up. */
  maxSide: number;
  signal?: AbortSignal;
  onProgress?: (stage: 'render' | 'encode', done: number, total: number) => void;
}

/** What can be exported from an animation today, and what cannot. Shown to the person as is. */
export const ANIMATION_EXPORTS = [
  {
    id: 'gif',
    label: 'Animated GIF',
    available: true,
    note: 'Up to 256 colours; timing rounds to 10 ms.',
  },
  { id: 'png', label: 'PNG of the current frame', available: true, note: 'From the Export menu.' },
  {
    id: 'pdf',
    label: 'PDF with every frame',
    available: true,
    note: 'From the Export menu, one page per frame.',
  },
  {
    id: 'mp4',
    label: 'MP4 / WebM video',
    available: false,
    note: 'Not available: needs a video encoder.',
  },
] as const;

/** Render every frame (slide) with the editor's own renderer, then encode them as one GIF. */
export async function exportAnimationGif(
  doc: BoardDoc,
  slideIds: readonly string[],
  page: PageSpec,
  spec: AnimationSpec,
  opts: GifExportOptions,
): Promise<Blob> {
  if (slideIds.length === 0) throw new GifError('There are no frames to export.');
  const scale = Math.min(1, opts.maxSide / Math.max(page.width, page.height));
  const frames: GifFrame[] = [];
  let width = 0;
  let height = 0;
  for (let i = 0; i < slideIds.length; i++) {
    if (opts.signal?.aborted) throw new GifError('The export was cancelled.');
    const id = slideIds[i]!;
    const objects = doc.getObjectsForSlide(id);
    await preloadImages(objects);
    const canvas = document.createElement('canvas');
    const plan = drawPage(canvas, objects, page, scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new GifError('Your browser could not create an image canvas.');
    width = plan.pixelWidth;
    height = plan.pixelHeight;
    const data = ctx.getImageData(0, 0, width, height).data;
    frames.push({ rgba: data, delayMs: frameDurationMs(spec, id) });
    opts.onProgress?.('render', i + 1, slideIds.length);
    await new Promise((r) => setTimeout(r, 0));
  }
  const bytes = await encodeGif(
    { width, height, frames, loop: spec.loop },
    {
      ...(opts.signal && { signal: opts.signal }),
      onProgress: (d, t) => opts.onProgress?.('encode', d, t),
    },
  );
  return new Blob([bytes as BlobPart], { type: 'image/gif' });
}
