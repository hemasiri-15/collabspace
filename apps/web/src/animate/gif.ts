/**
 * A small GIF89a encoder (no dependency): a global palette from a median cut, nearest-colour
 * mapping, and variable-width LZW. Frames are full-size and opaque, which is what a page is.
 *
 * GIF limits worth knowing: at most 256 colours (smooth gradients band), and delays are whole
 * hundredths of a second, so durations are rounded to 10 ms.
 */

export interface GifFrame {
  /** RGBA, width * height * 4 bytes. */
  rgba: Uint8ClampedArray | Uint8Array;
  delayMs: number;
}

export interface GifOptions {
  width: number;
  height: number;
  frames: readonly GifFrame[];
  /** Repeat forever (true) or play once (false). */
  loop: boolean;
}

export interface GifProgress {
  onProgress?: (done: number, total: number) => void;
  signal?: AbortSignal;
}

export const GIF_LIMITS = { maxSide: 4096, maxFrames: 200, maxTotalPixels: 120_000_000 } as const;

export class GifError extends Error {}

const nextTask = () => new Promise<void>((r) => setTimeout(r, 0));

// ---------------------------------------------------------------- palette

/** Up to 256 colours as RGB triples, from every frame. Exact when the images use few colours. */
export function buildPalette(frames: readonly GifFrame[]): Uint8Array {
  const exact = new Map<number, number>();
  let overflow = false;
  const hist = new Map<number, number>(); // 5-5-5 bins
  for (const f of frames) {
    const d = f.rgba;
    // Sample large frames: every pixel up to ~250k per frame, then a stride.
    const step = Math.max(1, Math.floor(d.length / 4 / 250_000));
    for (let i = 0; i < d.length; i += 4 * step) {
      const c = (d[i]! << 16) | (d[i + 1]! << 8) | d[i + 2]!;
      if (!overflow) {
        exact.set(c, (exact.get(c) ?? 0) + 1);
        if (exact.size > 256) overflow = true;
      }
      const bin = ((d[i]! >> 3) << 10) | ((d[i + 1]! >> 3) << 5) | (d[i + 2]! >> 3);
      hist.set(bin, (hist.get(bin) ?? 0) + 1);
    }
  }
  if (!overflow) {
    const out = new Uint8Array(Math.max(2, exact.size) * 3);
    let k = 0;
    for (const c of exact.keys()) {
      out[k++] = (c >> 16) & 255;
      out[k++] = (c >> 8) & 255;
      out[k++] = c & 255;
    }
    return out;
  }

  interface Box {
    bins: Array<[number, number]>; // [bin, count]
    count: number;
  }
  const rgb = (bin: number) =>
    [((bin >> 10) & 31) << 3, ((bin >> 5) & 31) << 3, (bin & 31) << 3] as const;
  const all: Array<[number, number]> = [...hist.entries()];
  const boxes: Box[] = [{ bins: all, count: all.reduce((s, b) => s + b[1], 0) }];
  const range = (b: Box) => {
    const lo = [255, 255, 255];
    const hi = [0, 0, 0];
    for (const [bin] of b.bins) {
      const c = rgb(bin);
      for (let i = 0; i < 3; i++) {
        lo[i] = Math.min(lo[i]!, c[i]!);
        hi[i] = Math.max(hi[i]!, c[i]!);
      }
    }
    const spans = [hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!];
    const axis = spans.indexOf(Math.max(...spans));
    return { axis, span: spans[axis]! };
  };
  while (boxes.length < 256) {
    let pick = -1;
    let best = -1;
    boxes.forEach((b, i) => {
      if (b.bins.length < 2) return;
      const score = range(b).span * Math.log2(b.count + 1);
      if (score > best) {
        best = score;
        pick = i;
      }
    });
    if (pick < 0) break;
    const b = boxes[pick]!;
    const { axis } = range(b);
    b.bins.sort((x, y) => rgb(x[0])[axis]! - rgb(y[0])[axis]!);
    let acc = 0;
    let cut = 1;
    for (let i = 0; i < b.bins.length - 1; i++) {
      acc += b.bins[i]![1];
      cut = i + 1;
      if (acc >= b.count / 2) break;
    }
    const a = b.bins.slice(0, cut);
    const c = b.bins.slice(cut);
    const ac = a.reduce((s, x) => s + x[1], 0);
    boxes.splice(pick, 1, { bins: a, count: ac }, { bins: c, count: b.count - ac });
  }
  const out = new Uint8Array(boxes.length * 3);
  boxes.forEach((b, i) => {
    let r = 0;
    let g = 0;
    let bl = 0;
    for (const [bin, n] of b.bins) {
      const c = rgb(bin);
      r += (c[0] + 4) * n;
      g += (c[1] + 4) * n;
      bl += (c[2] + 4) * n;
    }
    out[i * 3] = Math.min(255, Math.round(r / b.count));
    out[i * 3 + 1] = Math.min(255, Math.round(g / b.count));
    out[i * 3 + 2] = Math.min(255, Math.round(bl / b.count));
  });
  return out;
}

/** Map each pixel to its nearest palette index. */
export function indexFrame(rgba: ArrayLike<number>, palette: Uint8Array): Uint8Array {
  const n = rgba.length / 4;
  const out = new Uint8Array(n);
  const size = palette.length / 3;
  const cache = new Map<number, number>();
  for (let p = 0; p < n; p++) {
    const r = rgba[p * 4]!;
    const g = rgba[p * 4 + 1]!;
    const b = rgba[p * 4 + 2]!;
    const key = (r << 16) | (g << 8) | b;
    let idx = cache.get(key);
    if (idx === undefined) {
      let best = Infinity;
      idx = 0;
      for (let i = 0; i < size; i++) {
        const dr = r - palette[i * 3]!;
        const dg = g - palette[i * 3 + 1]!;
        const db = b - palette[i * 3 + 2]!;
        const d = dr * dr * 2 + dg * dg * 4 + db * db * 3; // eye is most sensitive to green
        if (d < best) {
          best = d;
          idx = i;
          if (d === 0) break;
        }
      }
      cache.set(key, idx);
    }
    out[p] = idx;
  }
  return out;
}

// ---------------------------------------------------------------- LZW

/** GIF-flavoured LZW of palette indices. Returns the raw code stream (not yet in sub-blocks). */
export function lzwEncode(indices: Uint8Array, minCodeSize: number): Uint8Array {
  const clear = 1 << minCodeSize;
  const eoi = clear + 1;
  const out: number[] = [];
  let cur = 0;
  let bits = 0;
  let size = minCodeSize + 1;
  const emit = (code: number) => {
    cur |= code << bits;
    bits += size;
    while (bits >= 8) {
      out.push(cur & 255);
      cur >>>= 8;
      bits -= 8;
    }
  };
  let dict = new Map<number, number>();
  let next = eoi + 1;
  const reset = () => {
    dict = new Map();
    next = eoi + 1;
    size = minCodeSize + 1;
  };
  emit(clear);
  if (indices.length === 0) {
    emit(eoi);
  } else {
    let prefix = indices[0]!;
    for (let i = 1; i < indices.length; i++) {
      const k = indices[i]!;
      const key = (prefix << 8) | k;
      const hit = dict.get(key);
      if (hit !== undefined) {
        prefix = hit;
        continue;
      }
      emit(prefix);
      if (next < 4096) {
        dict.set(key, next++);
        // The code width grows once the next free code no longer fits.
        if (next - 1 === 1 << size && size < 12) size++;
      } else {
        emit(clear);
        reset();
      }
      prefix = k;
    }
    emit(prefix);
    // The decoder adds an entry after this code too, which can bump its width.
    if (next < 4096 && next === 1 << size && size < 12) size++;
    emit(eoi);
  }
  if (bits > 0) out.push(cur & 255);
  return Uint8Array.from(out);
}

// ---------------------------------------------------------------- file

const u16 = (n: number) => [n & 255, (n >> 8) & 255];

function subBlocks(data: Uint8Array, into: number[]): void {
  for (let i = 0; i < data.length; i += 255) {
    const chunk = data.subarray(i, i + 255);
    into.push(chunk.length);
    for (const b of chunk) into.push(b);
  }
  into.push(0);
}

export function gifDelay(ms: number): number {
  return Math.max(2, Math.round(ms / 10));
}

/** Encode frames as an animated GIF. Yields to the browser between frames so the page stays responsive. */
export async function encodeGif(opts: GifOptions, hooks: GifProgress = {}): Promise<Uint8Array> {
  const { width, height, frames, loop } = opts;
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
    throw new GifError('The image size is not valid.');
  }
  if (width > GIF_LIMITS.maxSide || height > GIF_LIMITS.maxSide)
    throw new GifError('The image is too large for a GIF.');
  if (frames.length === 0) throw new GifError('There are no frames to export.');
  if (frames.length > GIF_LIMITS.maxFrames)
    throw new GifError(`A GIF can have at most ${GIF_LIMITS.maxFrames} frames here.`);
  if (width * height * frames.length > GIF_LIMITS.maxTotalPixels) {
    throw new GifError(
      'This animation is too large to encode. Try fewer frames or a smaller size.',
    );
  }
  for (const f of frames) {
    if (f.rgba.length !== width * height * 4)
      throw new GifError('A frame does not match the image size.');
  }

  const palette = buildPalette(frames);
  const colours = palette.length / 3;
  let depth = 1;
  while (1 << depth < colours) depth++;
  const tableSize = 1 << depth;
  const table = new Uint8Array(tableSize * 3);
  table.set(palette);
  const minCode = Math.max(2, depth);

  const out: number[] = [];
  const push = (...b: number[]) => out.push(...b);
  for (const c of 'GIF89a') push(c.charCodeAt(0));
  push(...u16(width), ...u16(height), 0x80 | 0x70 | (depth - 1), 0, 0);
  for (const b of table) out.push(b);
  if (loop) {
    push(0x21, 0xff, 11);
    for (const c of 'NETSCAPE2.0') push(c.charCodeAt(0));
    push(3, 1, 0, 0, 0);
  }

  for (let i = 0; i < frames.length; i++) {
    if (hooks.signal?.aborted) throw new GifError('The export was cancelled.');
    const f = frames[i]!;
    // Graphic control extension: keep the previous frame (disposal 1), no transparency.
    push(0x21, 0xf9, 4, 0x04, ...u16(gifDelay(f.delayMs)), 0, 0);
    push(0x2c, 0, 0, 0, 0, ...u16(width), ...u16(height), 0);
    push(minCode);
    subBlocks(lzwEncode(indexFrame(f.rgba, palette), minCode), out);
    hooks.onProgress?.(i + 1, frames.length);
    await nextTask();
  }
  push(0x3b);
  return Uint8Array.from(out);
}
