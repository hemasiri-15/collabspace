import { describe, expect, it } from 'vitest';
import {
  ART_NAMES,
  artSrc,
  boardObjectSchema,
  formatGradient,
  gradientCss,
  isAllowedImageSrc,
  linearGradient,
  linearGradientLine,
  parseArtSrc,
  parseGradient,
  radialGradient,
  renderArtSvg,
} from './index';

describe('gradient grammar', () => {
  it('round-trips authored gradients', () => {
    const g = linearGradient(135, '#1e1b4b', 'rgba(124,58,237,0.8)', '#0b0f19');
    const parsed = parseGradient(g);
    expect(parsed?.kind).toBe('linear');
    expect(parsed?.stops.map((s) => s.at)).toEqual([0, 0.5, 1]);
    expect(formatGradient(parsed!)).toBe(g);
    expect(parseGradient(radialGradient('#fff', '#000'))?.kind).toBe('radial');
  });

  it.each([
    '',
    'linear:90',
    'linear:90|#fff@0',
    'conic:90|#fff@0|#000@1',
    'linear:90|#fff@0|#000@2',
    'linear:90|#fff@0.8|#000@0.2',
    'linear:90|red@0|blue@1',
    'linear:90|url(javascript:alert(1))@0|#000@1',
    'linear:90|#fff@0|#00000;}</style>@1',
    'linear:999|#fff@0|#000@1',
    'linear:90|rgb(300,0,0)@0|#000@1',
    'linear:90|#fff@0|#eee@0.1|#ddd@0.2|#ccc@0.3|#bbb@0.4|#aaa@1',
  ])('rejects %j', (bad) => {
    expect(parseGradient(bad)).toBeNull();
  });

  it('produces CSS only for valid gradients', () => {
    expect(gradientCss(linearGradient(90, '#000', '#fff'))).toBe(
      'linear-gradient(90deg, #000 0%, #fff 100%)',
    );
    expect(gradientCss('nonsense')).toBe('');
  });

  it('uses the CSS gradient-line rule', () => {
    // 90deg on a 200x100 box runs left to right across the full width.
    const l = linearGradientLine(90, 0, 0, 200, 100);
    expect(l.x1).toBeCloseTo(0);
    expect(l.x2).toBeCloseTo(200);
    expect(l.y1).toBeCloseTo(50);
    expect(l.y2).toBeCloseTo(50);
  });
});

describe('built-in artwork', () => {
  it('renders every piece as a script-free standalone SVG, deterministically', () => {
    for (const name of ART_NAMES) {
      const src = artSrc(name, { s: 7 });
      const a = renderArtSvg(src, 400, 600, 'x');
      const b = renderArtSvg(src, 400, 600, 'x');
      expect(a, name).toBe(b);
      expect(a, name).toMatch(
        /^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 400 600"/,
      );
      expect(a, name).not.toMatch(/<script|onload|javascript:|href=/i);
      expect(a!.length, name).toBeGreaterThan(400);
      expect(a!.length, name).toBeLessThan(60_000);
      expect(a, name).not.toContain('NaN');
      expect(a, name).not.toContain('undefined');
    }
  });

  it('varies with the seed and the colours', () => {
    const a = renderArtSvg(artSrc('aurora', { s: 1 }), 300, 300);
    const b = renderArtSvg(artSrc('aurora', { s: 2 }), 300, 300);
    const c = renderArtSvg(artSrc('aurora', { s: 1, b: 'ff0000' }), 300, 300);
    expect(a).not.toBe(b);
    expect(a).not.toBe(c);
  });

  it('scopes internal ids so several pictures can share one document', () => {
    const a = renderArtSvg(artSrc('dunes'), 200, 200, 'one')!;
    const b = renderArtSvg(artSrc('dunes'), 200, 200, 'two')!;
    expect(a).toContain('id="one-sky"');
    expect(b).toContain('id="two-sky"');
  });

  it('refuses malformed references', () => {
    expect(parseArtSrc('art:nope')).toBeNull();
    expect(parseArtSrc('art:aurora?a=zzzzzz')).toBeNull();
    expect(parseArtSrc('art:aurora?evil=1')).toBeNull();
    expect(parseArtSrc('art:aurora?a=<script>')).toBeNull();
    expect(renderArtSvg('https://example.com/x.png', 100, 100)).toBeNull();
  });
});

describe('image objects', () => {
  const base = { id: 'i1', z: 1, type: 'image', x: 0, y: 0, width: 100, height: 80 };

  it('accepts built-in art and small embedded rasters', () => {
    expect(boardObjectSchema.safeParse({ ...base, src: artSrc('city') }).success).toBe(true);
    expect(
      boardObjectSchema.safeParse({ ...base, src: 'data:image/png;base64,iVBORw0KGgo=' }).success,
    ).toBe(true);
  });

  it.each([
    'https://example.com/a.png',
    'http://example.com/a.png',
    '//example.com/a.png',
    'javascript:alert(1)',
    'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
    'data:text/html;base64,PGgxPg==',
    'data:image/png;base64,@@@',
    'file:///etc/passwd',
    '/uploads/a.png',
  ])('rejects the source %j', (src) => {
    expect(isAllowedImageSrc(src)).toBe(false);
    expect(boardObjectSchema.safeParse({ ...base, src }).success).toBe(false);
  });

  it('rejects an oversized embedded raster', () => {
    const huge = 'data:image/png;base64,' + 'A'.repeat(500_000);
    expect(isAllowedImageSrc(huge)).toBe(false);
  });

  it('accepts a gradient on shapes and rejects a bad one', () => {
    const rect = {
      id: 'r1',
      z: 1,
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 10,
      height: 10,
      fill: '#fff',
      stroke: 'auto',
      strokeWidth: 0,
    };
    expect(
      boardObjectSchema.safeParse({ ...rect, fillGradient: linearGradient(90, '#000', '#fff') })
        .success,
    ).toBe(true);
    expect(boardObjectSchema.safeParse({ ...rect, fillGradient: 'bogus' }).success).toBe(false);
    // Old documents have no gradient and stay valid.
    expect(boardObjectSchema.safeParse(rect).success).toBe(true);
  });
});
