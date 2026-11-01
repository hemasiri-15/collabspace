import { renderArtSvg, type BoardObject, type ImageObject } from '@collabspace/shared';

/**
 * Decoded pictures for `image` objects.
 *
 * Drawing is synchronous but decoding is not, so the first frame that meets a picture asks for it,
 * draws a neutral placeholder, and every subscriber (the live canvas, thumbnails, slide strips)
 * repaints when it arrives. Built-in artwork is generated at a quantised size, so zooming does not
 * create a new cache entry for every pixel of change; the cache is bounded.
 */

interface Entry {
  img: HTMLImageElement | null;
  state: 'loading' | 'ready' | 'error';
}

const MAX_ENTRIES = 96;
const cache = new Map<string, Entry>();
const listeners = new Set<() => void>();

/** Called whenever a picture finishes decoding. Returns the unsubscribe function. */
export function onImageLoaded(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

const quantise = (n: number): number => Math.min(1600, Math.max(64, Math.ceil(n / 64) * 64));

function keyFor(obj: ImageObject): { key: string; w: number; h: number } {
  if (obj.src.startsWith('art:')) {
    const w = quantise(obj.width);
    const h = quantise(obj.height);
    return { key: `${obj.src}|${w}x${h}`, w, h };
  }
  return { key: obj.src, w: 0, h: 0 };
}

function urlFor(obj: ImageObject, w: number, h: number): string | null {
  if (obj.src.startsWith('art:')) {
    const svg = renderArtSvg(obj.src, w, h, 'i');
    return svg ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}` : null;
  }
  return obj.src;
}

function start(key: string, url: string | null): Entry {
  const entry: Entry = { img: null, state: 'loading' };
  if (cache.size >= MAX_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, entry);
  if (!url || typeof Image === 'undefined') {
    entry.state = 'error';
    return entry;
  }
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    entry.img = img;
    entry.state = 'ready';
    for (const fn of [...listeners]) fn();
  };
  img.onerror = () => {
    entry.state = 'error';
  };
  img.src = url;
  return entry;
}

/** The decoded picture if it is ready; otherwise null (and it starts loading). */
export function getImage(obj: ImageObject): HTMLImageElement | null {
  const { key, w, h } = keyFor(obj);
  const entry = cache.get(key) ?? start(key, urlFor(obj, w, h));
  return entry.state === 'ready' ? entry.img : null;
}

/** Wait until every picture in `objects` has decoded (or failed). Used before exporting. */
export async function preloadImages(objects: readonly BoardObject[]): Promise<void> {
  const pending: Promise<void>[] = [];
  for (const obj of objects) {
    if (obj.type !== 'image') continue;
    if (getImage(obj)) continue;
    const { key } = keyFor(obj);
    const entry = cache.get(key);
    if (!entry || entry.state !== 'loading') continue;
    pending.push(
      new Promise<void>((resolve) => {
        const timeout = setTimeout(done, 4000);
        const off = onImageLoaded(() => {
          if (entry.state !== 'loading') done();
        });
        function done() {
          clearTimeout(timeout);
          off();
          resolve();
        }
      }),
    );
  }
  await Promise.all(pending);
}

/** Test hook. */
export function clearImageCache(): void {
  cache.clear();
}
