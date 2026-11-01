import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { canvasPalettes } from '../canvas/palette';
import { DEFAULT_STYLE } from '../canvas/drawing';
import { FILL_SWATCHES, STICKY_SWATCHES, STROKE_SWATCHES } from '../board/styleModel';
import { contrastRatio } from './contrast';
import {
  DEFAULT_PALETTE_ID,
  getPalette,
  isPaletteId,
  PALETTES,
  paletteSwatches,
  styleDefaults,
} from './palettes';

// vitest runs with apps/web as the working directory
const css = readFileSync(resolve(process.cwd(), 'src/styles/global.css'), 'utf8');

/** The dark text drawn on sticky notes (canvas/renderer.ts drawSticky). */
const STICKY_INK = '#1f2430';

describe('palette catalogue', () => {
  it('offers the requested palettes, with the existing look first and as the default', () => {
    expect(PALETTES.map((p) => p.label)).toEqual([
      'Classic',
      'Lavender',
      'Powder blue',
      'Blush pink',
      'Mint',
      'Peach',
      'Warm neutral',
      'Midnight Studio',
      'Violet Aurora',
      'Oceanic',
      'Warm Editorial',
      'Minimal Monochrome',
      'Soft Pastel',
      'Sunset',
      'Botanical',
    ]);
    expect(DEFAULT_PALETTE_ID).toBe('default');
    expect(new Set(PALETTES.map((p) => p.id)).size).toBe(PALETTES.length);
  });

  it('validates ids (used to reject corrupt saved preferences)', () => {
    expect(isPaletteId('mint')).toBe(true);
    expect(isPaletteId('neon')).toBe(false);
    expect(isPaletteId(null)).toBe(false);
    expect(getPalette('mint').label).toBe('Mint');
  });
});

describe('what a palette gives NEW objects', () => {
  it('the classic palette is exactly the pre-palette behaviour', () => {
    expect(styleDefaults(getPalette('default'))).toEqual({
      stroke: DEFAULT_STYLE.stroke,
      fill: DEFAULT_STYLE.fill,
      stickyColor: DEFAULT_STYLE.stickyColor,
      textColor: 'auto',
    });
    const sw = paletteSwatches(getPalette('default'));
    expect(sw.stroke).toBe(STROKE_SWATCHES);
    expect(sw.fill).toBe(FILL_SWATCHES);
    expect(sw.note).toBe(STICKY_SWATCHES);
  });

  it.each(PALETTES.filter((p) => p.id !== 'default'))(
    '$label: pastel fill and note, a mid-tone outline, and text stays auto',
    (p) => {
      const d = styleDefaults(p);
      expect(d.fill).toBe(p.tones[0]!.pastel);
      expect(d.stickyColor).toBe(p.tones[0]!.pastel);
      expect(d.stroke).toBe(p.tones[0]!.deep);
      expect(d.textColor).toBe('auto');
      expect(p.tones).toHaveLength(5);
    },
  );

  it('palette swatch rows keep the theme-following Auto and No fill options', () => {
    const sw = paletteSwatches(getPalette('lavender'));
    expect(sw.stroke[0]!.value).toBe('auto');
    expect(sw.fill[0]!.value).toBe('transparent');
    expect(sw.note.map((s) => s.label)).toContain('Lavender');
    // every swatch is individually labelled for assistive tech
    for (const s of [...sw.stroke, ...sw.fill, ...sw.note])
      expect(s.label.length).toBeGreaterThan(0);
  });
});

describe('palette contrast (WCAG)', () => {
  const dark = canvasPalettes.dark.background;
  const light = canvasPalettes.light.background;

  it.each(PALETTES.flatMap((p) => p.tones.map((t) => [p.label, t] as const)))(
    '%s / $1.label: outline is at least 3:1 on BOTH canvases; note text is at least 7:1 on the pastel',
    (_label, tone) => {
      expect(contrastRatio(tone.deep, dark)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(tone.deep, light)).toBeGreaterThanOrEqual(3);
      expect(contrastRatio(STICKY_INK, tone.pastel)).toBeGreaterThanOrEqual(7);
    },
  );

  it('the classic sticky colours also meet 7:1 with the note ink', () => {
    for (const s of STICKY_SWATCHES)
      expect(contrastRatio(STICKY_INK, s.value)).toBeGreaterThanOrEqual(7);
  });
});

/** Parse `--token: #hex;` declarations from the first matching rule block of global.css. */
function tokens(selector: string): Record<string, string> {
  const start = css.indexOf(`${selector} {`);
  expect(start, `${selector} block`).toBeGreaterThanOrEqual(0);
  const body = css.slice(start, css.indexOf('}', start));
  const out: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]!] = m[2]!;
  return out;
}

describe('UI theme token contrast', () => {
  const dark = tokens(':root');
  const light = { ...dark, ...tokens(":root[data-theme='light']") };

  describe.each([
    ['dark', dark],
    ['light', light],
  ] as const)('%s theme', (_name, t) => {
    it.each([
      ['text', 'bg'],
      ['text', 'surface'],
      ['muted', 'bg'],
      ['muted', 'surface'],
      ['muted', 'surface-2'],
      ['muted', 'surface-hover'],
      ['accent', 'bg'],
      ['accent', 'surface'],
      ['accent-ink', 'accent'],
      ['warn', 'surface'],
    ])('%s on %s is at least 4.5:1 (text)', (fg, bg) => {
      expect(contrastRatio(t[fg]!, t[bg]!)).toBeGreaterThanOrEqual(4.5);
    });

    it.each(['surface', 'surface-2', 'bg'])(
      'input and swatch outlines (--control-border) are at least 3:1 on %s',
      (bg) => {
        expect(contrastRatio(t['control-border']!, t[bg]!)).toBeGreaterThanOrEqual(3);
      },
    );

    it('the focus ring colour (--accent) is at least 3:1 on the surfaces it sits on', () => {
      for (const bg of ['bg', 'surface', 'surface-2'])
        expect(contrastRatio(t.accent!, t[bg]!)).toBeGreaterThanOrEqual(3);
    });
  });
});

describe('stylesheet rules that keep controls usable', () => {
  it('respects reduced motion for transitions and animations', () => {
    const block = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(block).toMatch(/transition: none !important/);
    expect(block).toMatch(/animation: none !important/);
  });

  it('has a visible keyboard focus indicator and pressed/disabled button states', () => {
    expect(css).toMatch(/:focus-visible\s*\{\s*outline: 2px solid var\(--accent\)/);
    expect(css).toMatch(/\.btn:disabled/);
    expect(css).toMatch(/\.btn:active:not\(:disabled\)/);
    expect(css).toMatch(/\.palette-option:has\(input:focus-visible\)/);
  });
});
