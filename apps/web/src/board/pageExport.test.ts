import { describe, expect, it } from 'vitest';
import type { BoardObject, PageSpec } from '@collabspace/shared';
import { exportBoardJson, exportBoardSvg } from './exporters';
import { drawPage, planPageExport } from './pageExport';
import { ExportError, MAX_PNG_SIDE } from './pngExport';
import { buildPdf } from './pdfExport';

const page: PageSpec = { width: 1080, height: 1350, background: '#101820', label: 'Portrait' };
const text: BoardObject = {
  id: 't1',
  z: 1,
  type: 'text',
  x: 100,
  y: 100,
  width: 300,
  height: 60,
  text: 'Hello <world> & "friends"',
  fontSize: 40,
  color: 'auto',
};

describe('planPageExport', () => {
  it('is the real page size at 1× and scales up with the scale factor', () => {
    expect(planPageExport(page)).toEqual({ scale: 1, pixelWidth: 1080, pixelHeight: 1350 });
    expect(planPageExport(page, 2)).toMatchObject({ pixelWidth: 2160, pixelHeight: 2700 });
  });

  it('lowers the scale instead of exceeding the canvas limit', () => {
    const big = { ...page, width: 7000, height: 7000 };
    const plan = planPageExport(big, 4);
    expect(Math.max(plan.pixelWidth, plan.pixelHeight)).toBeLessThanOrEqual(MAX_PNG_SIDE);
    expect(plan.scale).toBeLessThan(4);
  });
});

describe('drawPage', () => {
  it('fails clearly when no canvas context is available', () => {
    expect(() => drawPage(document.createElement('canvas'), [text], page)).toThrow(ExportError);
  });
});

describe('SVG export of a page', () => {
  const svg = exportBoardSvg([text], { ink: '#000000', page });

  it('is exactly the page: its size, its viewBox and its background', () => {
    expect(svg).toContain('viewBox="0 0 1080 1350"');
    expect(svg).toContain('width="1080" height="1350"');
    expect(svg).toContain('fill="#101820"');
  });

  it('resolves auto ink against the page colour, not the app theme', () => {
    expect(svg).toContain('fill="#f5f7fa"'); // light ink on a dark page
    const light = exportBoardSvg([text], {
      ink: '#ffffff',
      page: { ...page, background: '#ffffff' },
    });
    expect(light).toContain('fill="#1b2230"');
  });

  it('escapes text and stays well-formed', () => {
    expect(svg).toContain('Hello &lt;world&gt; &amp; &quot;friends&quot;');
  });

  it('keeps the whiteboard export unchanged when there is no page', () => {
    const plain = exportBoardSvg([text], { ink: '#000000' });
    expect(plain).not.toContain('viewBox="0 0 1080 1350"');
  });
});

describe('JSON export', () => {
  it('keeps the whiteboard shape (objects, no page)', () => {
    const json = JSON.parse(exportBoardJson([text], { title: 'WB' }));
    expect(json).toMatchObject({ format: 'collabspace-board', version: 1, title: 'WB' });
    expect(json.objects).toHaveLength(1);
    expect(json.page).toBeUndefined();
    expect(json.slides).toBeUndefined();
  });

  it('adds the page for a design', () => {
    const json = JSON.parse(exportBoardJson([text], { page }));
    expect(json.page).toEqual(page);
    expect(json.objects).toHaveLength(1);
  });

  it('exports every slide in order for a deck, without a flat object list', () => {
    const json = JSON.parse(
      exportBoardJson([], {
        page,
        slides: [
          { id: 'a', objects: [text] },
          { id: 'b', objects: [] },
        ],
      }),
    );
    expect(json.slides.map((s: { id: string }) => s.id)).toEqual(['a', 'b']);
    expect(json.slides[0].objects).toHaveLength(1);
    expect(json.objects).toBeUndefined();
  });
});

describe('buildPdf', () => {
  const jpeg = (n: number) => new Uint8Array([0xff, 0xd8, n, n, n, 0xff, 0xd9]);
  const pages = [1, 2, 3].map((n) => ({
    jpeg: jpeg(n),
    pixelWidth: 1920,
    pixelHeight: 1080,
    widthPt: 1440,
    heightPt: 810,
  }));
  const bytes = buildPdf(pages);
  const text = new TextDecoder('latin1').decode(bytes);

  it('is a PDF with one page object per slide, sized in points', () => {
    expect(text.startsWith('%PDF-1.4')).toBe(true);
    expect(text.trimEnd().endsWith('%%EOF')).toBe(true);
    expect(text).toContain('/Count 3');
    expect(text.match(/\/Type \/Page /g)).toHaveLength(3);
    expect(text).toContain('/MediaBox [0 0 1440 810]');
  });

  it('has a cross-reference table whose offsets point at each object', () => {
    const start = Number(/startxref\n(\d+)\n/.exec(text)![1]);
    expect(text.slice(start, start + 4)).toBe('xref');
    const entries = [...text.slice(start).matchAll(/(\d{10}) 00000 n /g)].map((m) => Number(m[1]));
    expect(entries).toHaveLength(3 * 3 + 2);
    entries.forEach((off, i) =>
      expect(text.slice(off, off + 12)).toMatch(new RegExp(`^${i + 1} 0 obj`)),
    );
  });

  it('embeds each slide image untouched, in order', () => {
    const find = (b: Uint8Array) =>
      [...bytes].findIndex((_, i) => b.every((v, j) => bytes[i + j] === v));
    const positions = [1, 2, 3].map((n) => find(jpeg(n)));
    expect(positions.every((p) => p > 0)).toBe(true);
    expect(positions).toEqual([...positions].sort((a, b) => a - b));
    expect(text).toContain('/Filter /DCTDecode');
  });

  it('refuses an empty document', () => {
    expect(() => buildPdf([])).toThrow();
  });
});
