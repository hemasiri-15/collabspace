import { MAX_IMAGE_DATA_LENGTH } from '@collabspace/shared';

/** What the file picker offers. SVG and GIF are deliberately excluded (scripts, animation). */
export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp';
export const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const START_SIDE = 1280;

export class ImageImportError extends Error {}

export type SniffedType = 'image/png' | 'image/jpeg' | 'image/webp';

/** The real type from the first bytes. The file name and the browser-reported type are not trusted. */
export function sniffImageType(b: Uint8Array): SniffedType | null {
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return 'image/png';
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (
    b.length >= 12 &&
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

/** Scale (w, h) down so the longer side is at most `max`. Never scales up. */
export function fitWithin(w: number, h: number, max: number): { width: number; height: number } {
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

export interface ImportedImage {
  src: string;
  /** Natural aspect of the stored picture. */
  width: number;
  height: number;
  alt: string;
}

/**
 * Validate, decode and shrink a picked file into a small embedded data URI. The picture is
 * re-encoded through a canvas, so the stored bytes are always a clean raster (no metadata, no
 * trailing data) and fit the per-image limit that keeps shared documents small.
 */
export async function readImageFile(file: File): Promise<ImportedImage> {
  if (file.size > MAX_SOURCE_BYTES)
    throw new ImageImportError('That picture is larger than 12 MB.');
  const head = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (!sniffImageType(head)) {
    throw new ImageImportError('Only PNG, JPEG and WebP pictures can be added.');
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ImageImportError('That picture could not be read. It may be damaged.');
  }
  try {
    let side = START_SIDE;
    let quality = 0.86;
    for (let attempt = 0; attempt < 7; attempt++) {
      const { width, height } = fitWithin(bitmap.width, bitmap.height, side);
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new ImageImportError('Your browser could not process the picture.');
      ctx.drawImage(bitmap, 0, 0, width, height);
      let src = canvas.toDataURL('image/webp', quality);
      if (!src.startsWith('data:image/webp')) src = canvas.toDataURL('image/jpeg', quality);
      if (src.length <= MAX_IMAGE_DATA_LENGTH) {
        const alt = file.name.replace(/\.[^.]+$/, '').slice(0, 120);
        return { src, width, height, alt };
      }
      side = Math.round(side * 0.75);
      quality = Math.max(0.5, quality - 0.06);
    }
    throw new ImageImportError('That picture is too detailed to embed. Try a smaller one.');
  } finally {
    bitmap.close();
  }
}
