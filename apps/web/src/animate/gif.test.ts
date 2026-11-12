import { describe, expect, it } from 'vitest';
import { buildPalette, encodeGif, GifError, gifDelay, lzwEncode } from './gif';

// ---- a small spec-following decoder, so the encoder is checked against something independent

function lzwDecode(data: Uint8Array, minCode: number, expected: number): Uint8Array {
  const clear = 1 << minCode;
  const eoi = clear + 1;
  let size = minCode + 1;
  let table: number[][] = [];
  const init = () => {
    table = [];
    for (let i = 0; i < clear; i++) table.push([i]);
    table.push([], []);
    size = minCode + 1;
  };
  init();
  const out: number[] = [];
  let bits = 0;
  let cur = 0;
  let pos = 0;
  let prev: number[] | null = null;
  while (out.length < expected) {
    while (bits < size) {
      if (pos >= data.length) throw new Error('ran out of data');
      cur |= data[pos++]! << bits;
      bits += 8;
    }
    const code = cur & ((1 << size) - 1);
    cur >>>= size;
    bits -= size;
    if (code === clear) {
      init();
      prev = null;
      continue;
    }
    if (code === eoi) break;
    let entry: number[];
    if (code < table.length) entry = table[code]!;
    else if (prev) entry = [...prev, prev[0]!];
    else throw new Error('bad code');
    out.push(...entry);
    if (prev && table.length < 4096) {
      table.push([...prev, entry[0]!]);
      if (table.length === 1 << size && size < 12) size++;
    }
    prev = entry;
  }
  return Uint8Array.from(out);
}

interface Decoded {
  width: number;
  height: number;
  palette: Uint8Array;
  loop: boolean;
  frames: Array<{ delayCs: number; indices: Uint8Array }>;
}

function decodeGif(b: Uint8Array): Decoded {
  const text = String.fromCharCode(...b.subarray(0, 6));
  if (text !== 'GIF89a') throw new Error('bad header');
  const width = b[6]! | (b[7]! << 8);
  const height = b[8]! | (b[9]! << 8);
  const flags = b[10]!;
  const tableSize = 1 << ((flags & 7) + 1);
  let p = 13;
  const palette = b.slice(p, p + tableSize * 3);
  p += tableSize * 3;
  let loop = false;
  const frames: Decoded['frames'] = [];
  let delayCs = 0;
  for (;;) {
    const marker = b[p++]!;
    if (marker === 0x3b) break;
    if (marker === 0x21) {
      const label = b[p++]!;
      if (label === 0xf9) {
        delayCs = b[p + 2]! | (b[p + 3]! << 8);
        p += 1 + 4 + 1;
      } else {
        if (label === 0xff && String.fromCharCode(...b.subarray(p + 1, p + 12)) === 'NETSCAPE2.0')
          loop = true;
        while (b[p] !== 0) p += b[p]! + 1;
        p++;
      }
    } else if (marker === 0x2c) {
      const w = b[p + 4]! | (b[p + 5]! << 8);
      const h = b[p + 6]! | (b[p + 7]! << 8);
      p += 9;
      const min = b[p++]!;
      const chunks: number[] = [];
      while (b[p] !== 0) {
        chunks.push(...b.subarray(p + 1, p + 1 + b[p]!));
        p += b[p]! + 1;
      }
      p++;
      frames.push({ delayCs, indices: lzwDecode(Uint8Array.from(chunks), min, w * h) });
    } else throw new Error(`unexpected block ${marker}`);
  }
  return { width, height, palette, loop, frames };
}

const solid = (w: number, h: number, rgb: [number, number, number][]) => {
  const a = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const c = rgb[i % rgb.length]!;
    a.set([c[0], c[1], c[2], 255], i * 4);
  }
  return a;
};

const colourAt = (d: Decoded, f: number, px: number) => {
  const i = d.frames[f]!.indices[px]!;
  return [d.palette[i * 3], d.palette[i * 3 + 1], d.palette[i * 3 + 2]];
};

describe('gif encoder', () => {
  it('writes a valid file: header, size, loop extension, one frame per input, trailer', async () => {
    const gif = await encodeGif({
      width: 8,
      height: 4,
      loop: true,
      frames: [
        { rgba: solid(8, 4, [[255, 0, 0]]), delayMs: 100 },
        { rgba: solid(8, 4, [[0, 0, 255]]), delayMs: 250 },
      ],
    });
    const d = decodeGif(gif);
    expect([d.width, d.height]).toEqual([8, 4]);
    expect(d.loop).toBe(true);
    expect(d.frames).toHaveLength(2);
    expect(d.frames.map((f) => f.delayCs)).toEqual([10, 25]);
    expect(colourAt(d, 0, 0)).toEqual([255, 0, 0]);
    expect(colourAt(d, 1, 31)).toEqual([0, 0, 255]);
    expect(gif[gif.length - 1]).toBe(0x3b);
  });

  it('omits the loop extension for a play-once animation', async () => {
    const gif = await encodeGif({
      width: 2,
      height: 2,
      loop: false,
      frames: [{ rgba: solid(2, 2, [[1, 2, 3]]), delayMs: 40 }],
    });
    expect(decodeGif(gif).loop).toBe(false);
  });

  it('round-trips an image with few colours exactly', async () => {
    const cols: [number, number, number][] = [
      [10, 20, 30],
      [200, 100, 50],
      [255, 255, 255],
      [0, 0, 0],
      [17, 99, 250],
    ];
    const rgba = solid(37, 23, cols);
    const d = decodeGif(
      await encodeGif({ width: 37, height: 23, loop: true, frames: [{ rgba, delayMs: 100 }] }),
    );
    for (let i = 0; i < 37 * 23; i++) expect(colourAt(d, 0, i)).toEqual(cols[i % cols.length]);
  });

  it('LZW survives long, varied data that fills and resets the dictionary', () => {
    let seed = 1;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) >> 8) & 255;
    for (const [n, min] of [
      [50_000, 8],
      [20_000, 2],
      [30_000, 4],
    ] as const) {
      const data = Uint8Array.from(
        { length: n },
        (_, i) => (i % 97 < 40 ? i % 5 : rnd()) % (1 << min),
      );
      const back = lzwDecode(lzwEncode(data, min), min, data.length);
      expect(Array.from(back)).toEqual(Array.from(data));
    }
  });

  it('quantises a photographic image to at most 256 colours with bounded error', async () => {
    const w = 64;
    const h = 64;
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) rgba.set([x * 4, y * 4, (x + y) * 2, 255], (y * w + x) * 4);
    expect(buildPalette([{ rgba, delayMs: 100 }]).length / 3).toBeLessThanOrEqual(256);
    const d = decodeGif(
      await encodeGif({ width: w, height: h, loop: true, frames: [{ rgba, delayMs: 100 }] }),
    );
    let worst = 0;
    for (let i = 0; i < w * h; i++) {
      const c = colourAt(d, 0, i);
      for (let k = 0; k < 3; k++) worst = Math.max(worst, Math.abs(c[k]! - rgba[i * 4 + k]!));
    }
    expect(worst).toBeLessThan(40);
  });

  it('rounds delays to hundredths of a second with a floor', () => {
    expect(gifDelay(40)).toBe(4);
    expect(gifDelay(83)).toBe(8);
    expect(gifDelay(1)).toBe(2);
  });

  it('refuses bad input instead of producing a corrupt file', async () => {
    const f = { rgba: solid(2, 2, [[0, 0, 0]]), delayMs: 100 };
    await expect(encodeGif({ width: 2, height: 2, loop: true, frames: [] })).rejects.toThrow(
      GifError,
    );
    await expect(encodeGif({ width: 3, height: 2, loop: true, frames: [f] })).rejects.toThrow(
      /match/,
    );
    await expect(encodeGif({ width: 0, height: 2, loop: true, frames: [f] })).rejects.toThrow(
      GifError,
    );
    const ctl = new AbortController();
    ctl.abort();
    await expect(
      encodeGif({ width: 2, height: 2, loop: true, frames: [f] }, { signal: ctl.signal }),
    ).rejects.toThrow(/cancel/);
  });

  it('reports progress per frame', async () => {
    const seen: number[] = [];
    const f = { rgba: solid(2, 2, [[0, 0, 0]]), delayMs: 100 };
    await encodeGif(
      { width: 2, height: 2, loop: true, frames: [f, f, f] },
      { onProgress: (d) => seen.push(d) },
    );
    expect(seen).toEqual([1, 2, 3]);
  });
});
