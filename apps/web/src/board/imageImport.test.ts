import { describe, expect, it } from 'vitest';
import { fitWithin, sniffImageType } from './imageImport';

const bytes = (...n: number[]) => Uint8Array.from(n);

describe('image import helpers', () => {
  it('identifies pictures by their bytes, not their names', () => {
    expect(sniffImageType(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe('image/png');
    expect(sniffImageType(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe('image/jpeg');
    expect(sniffImageType(bytes(0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50))).toBe(
      'image/webp',
    );
  });

  it('rejects SVG, GIF, HTML and empty input', () => {
    const enc = (s: string) => new TextEncoder().encode(s);
    expect(sniffImageType(enc('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(sniffImageType(enc('GIF89a....'))).toBeNull();
    expect(sniffImageType(enc('<html><script>'))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });

  it('shrinks to a maximum side without upscaling', () => {
    expect(fitWithin(4000, 2000, 1000)).toEqual({ width: 1000, height: 500 });
    expect(fitWithin(300, 200, 1000)).toEqual({ width: 300, height: 200 });
    expect(fitWithin(1, 5000, 100)).toEqual({ width: 1, height: 100 });
  });
});
