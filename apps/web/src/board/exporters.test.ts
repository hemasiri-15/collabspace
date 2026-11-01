import type { BoardObject } from '@collabspace/shared';
import { parseBoardObject } from '@collabspace/shared';
import { describe, expect, it } from 'vitest';
import { SAMPLE_BOARDS } from './sampleBoards';
import { BoardDoc } from '@collabspace/collaboration';
import { escapeXml, exportBoardJson, exportBoardSvg, JSON_FORMAT, slugify } from './exporters';

const one = (o: Omit<BoardObject, 'id' | 'z'> & Record<string, unknown>, id = 'o1') =>
  ({ id, z: 1, ...o }) as BoardObject;
const rect = one({
  type: 'rectangle',
  x: 10,
  y: 20,
  width: 100,
  height: 50,
  fill: '#123456',
  stroke: 'auto',
  strokeWidth: 2,
  radius: 8,
});
const sticky = one(
  {
    type: 'sticky',
    x: 0,
    y: 100,
    width: 170,
    height: 130,
    text: 'A <b>"bold"</b> & more',
    fontSize: 17,
    color: '#fde68a',
  },
  'o2',
);

function parseSvg(svg: string): Document {
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
  expect(doc.querySelector('parsererror')).toBeNull();
  return doc;
}

describe('exportBoardJson', () => {
  it('wraps objects in a versioned envelope and every object still validates', () => {
    const json = JSON.parse(
      exportBoardJson([rect, sticky], {
        title: 'My board',
        exportedAt: new Date('2026-01-02T03:04:05Z'),
      }),
    );
    expect(json).toMatchObject({
      format: JSON_FORMAT,
      version: 1,
      title: 'My board',
      exportedAt: '2026-01-02T03:04:05.000Z',
    });
    expect(json.objects).toHaveLength(2);
    for (const o of json.objects) expect(parseBoardObject(o)).not.toBeNull();
  });

  it('round-trips the real sample boards without loss', () => {
    for (const sample of SAMPLE_BOARDS) {
      const doc = new BoardDoc();
      sample.build(doc);
      const parsed = JSON.parse(exportBoardJson(doc.getObjects()));
      expect(parsed.objects).toEqual(JSON.parse(JSON.stringify(doc.getObjects())));
      for (const o of parsed.objects) expect(parseBoardObject(o)).not.toBeNull();
    }
  });
});

describe('exportBoardSvg', () => {
  it('produces well-formed SVG for every sample board', () => {
    for (const sample of SAMPLE_BOARDS) {
      const doc = new BoardDoc();
      sample.build(doc);
      const svg = parseSvg(exportBoardSvg(doc.getObjects(), { ink: '#111', background: '#fff' }));
      expect(svg.documentElement.tagName).toBe('svg');
      expect(svg.querySelectorAll('[data-id]').length).toBe(doc.size);
    }
  });

  it('draws each object type with the right element', () => {
    const objects = [
      rect,
      one(
        {
          type: 'ellipse',
          x: 0,
          y: 0,
          width: 40,
          height: 20,
          fill: 'transparent',
          stroke: '#f00',
          strokeWidth: 1,
        },
        'e',
      ),
      one({ type: 'line', x: 0, y: 0, dx: 50, dy: 0, stroke: '#0f0', strokeWidth: 2 }, 'l'),
      one({ type: 'arrow', x: 0, y: 0, dx: 50, dy: 50, stroke: '#00f', strokeWidth: 2 }, 'a'),
      one(
        {
          type: 'freehand',
          x: 5,
          y: 5,
          points: [0, 0, 10, 5, 20, 0, 30, 10],
          stroke: '#f0f',
          strokeWidth: 3,
        },
        'f',
      ),
      one({ type: 'freehand', x: 5, y: 5, points: [0, 0], stroke: '#f0f', strokeWidth: 3 }, 'dot'),
      one(
        {
          type: 'text',
          x: 0,
          y: 0,
          width: 50,
          height: 30,
          text: 'one\ntwo',
          fontSize: 20,
          color: 'auto',
        },
        't',
      ),
      sticky,
    ];
    const svg = parseSvg(exportBoardSvg(objects, { ink: '#111' }));
    expect(svg.querySelectorAll('rect').length).toBe(2); // rectangle + sticky (no background)
    expect(svg.querySelectorAll('ellipse')).toHaveLength(1);
    expect(svg.querySelectorAll('line')).toHaveLength(2);
    expect(svg.querySelectorAll('polyline')).toHaveLength(1); // arrow head only on the arrow
    expect(svg.querySelectorAll('path')).toHaveLength(1);
    expect(svg.querySelectorAll('circle')).toHaveLength(1);
    expect(svg.querySelectorAll('tspan').length).toBeGreaterThanOrEqual(3);
  });

  it('resolves auto colours to the supplied ink and maps transparent to none', () => {
    const svg = parseSvg(
      exportBoardSvg(
        [
          rect,
          one(
            {
              type: 'ellipse',
              x: 0,
              y: 0,
              width: 4,
              height: 4,
              fill: 'transparent',
              stroke: 'auto',
              strokeWidth: 1,
            },
            'e',
          ),
        ],
        { ink: '#abcdef' },
      ),
    );
    expect(svg.querySelector('rect')!.getAttribute('stroke')).toBe('#abcdef');
    expect(svg.querySelector('ellipse')!.getAttribute('fill')).toBe('none');
    expect(svg.documentElement.outerHTML).not.toContain('"auto"');
  });

  it('sizes the viewBox around the content with padding, and adds a background only when asked', () => {
    const plain = parseSvg(exportBoardSvg([rect], { ink: '#000', padding: 10 }));
    // Content bounds include half the stroke: (9,19)-(111,71); plus 10 padding on each side.
    expect(plain.documentElement.getAttribute('viewBox')).toBe('-1 9 122 72');
    expect(plain.querySelectorAll('rect')).toHaveLength(1);
    const withBg = parseSvg(
      exportBoardSvg([rect], { ink: '#000', background: '#fff', padding: 10 }),
    );
    expect(withBg.querySelectorAll('rect')).toHaveLength(2);
  });

  it('exports an empty board as a valid, non-degenerate SVG', () => {
    const svg = parseSvg(exportBoardSvg([], { ink: '#000' }));
    expect(Number(svg.documentElement.getAttribute('width'))).toBeGreaterThan(0);
  });

  it('escapes hostile text, ids and colours so the file cannot be broken or injected into', () => {
    const evil = one(
      {
        type: 'sticky',
        x: 0,
        y: 0,
        width: 170,
        height: 130,
        text: '</text><script>alert(1)</script>',
        fontSize: 17,
        color: '"/><script>x</script>',
      },
      'id"><script>',
    );
    const raw = exportBoardSvg([evil], { ink: '#000' });
    const svg = parseSvg(raw);
    expect(svg.querySelector('script')).toBeNull();
    expect(raw).not.toContain('<script>');
    const text = [...svg.querySelectorAll('tspan')].map((t) => t.textContent).join('');
    expect(text).toContain('<script>alert(1)</script>'); // preserved as text, not markup
  });

  it('escapeXml handles all special and illegal characters', () => {
    expect(escapeXml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&apos;&amp;&apos;&lt;/a&gt;',
    );
    expect(escapeXml('a\u0000b\u0008c')).toBe('abc');
  });
});

describe('slugify', () => {
  it('makes safe file names', () => {
    expect(slugify('Checkout: request flow!')).toBe('checkout-request-flow');
    expect(slugify('Café Ünïcode')).toBe('cafe-unicode');
    expect(slugify('../../etc/passwd')).toBe('etc-passwd');
    expect(slugify('   ')).toBe('board');
    expect(slugify('日本語')).toBe('board');
  });
});

describe('gradient and image export', () => {
  const grad = one({
    type: 'rectangle',
    x: 0,
    y: 0,
    width: 200,
    height: 100,
    fill: '#000000',
    fillGradient: 'linear:90|#ff0000@0|#0000ff@1',
    stroke: 'transparent',
    strokeWidth: 0,
  });
  const ell = one(
    {
      type: 'ellipse',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      fill: '#000000',
      fillGradient: 'radial:0|#ffffff@0|#000000@1',
      stroke: 'transparent',
      strokeWidth: 0,
    },
    'e1',
  );
  const art = one(
    {
      type: 'image',
      x: 10,
      y: 10,
      width: 300,
      height: 200,
      src: 'art:aurora?s=3',
      alt: 'Aurora <x>',
    },
    'img1',
  );
  const raster = one(
    {
      type: 'image',
      x: 0,
      y: 0,
      width: 50,
      height: 50,
      src: 'data:image/png;base64,iVBORw0KGgo=',
      fit: 'contain',
      radius: 8,
    },
    'img2',
  );

  it('writes gradients as real SVG gradients that match the canvas geometry', () => {
    const svg = exportBoardSvg([grad, ell], { ink: '#000' });
    expect(svg).toContain('<linearGradient id="grad-o1" gradientUnits="userSpaceOnUse"');
    expect(svg).toContain('x1="0" y1="50" x2="200" y2="50"');
    expect(svg).toContain('fill="url(#grad-o1)"');
    expect(svg).toContain('<radialGradient id="grad-e1"');
    expect(svg).toContain('fill="url(#grad-e1)"');
  });

  it('embeds built-in art as vector, escapes the alt text and scopes ids', () => {
    const svg = exportBoardSvg([art], { ink: '#000' });
    expect(svg).toContain('<svg x="10" y="10" width="300" height="200"');
    expect(svg).toContain('id="img1-sky"');
    expect(svg).toContain('<title>Aurora &lt;x&gt;</title>');
    expect(svg).not.toContain('<script');
  });

  it('embeds rasters with the right fit and a rounded clip', () => {
    const svg = exportBoardSvg([raster], { ink: '#000' });
    expect(svg).toContain('preserveAspectRatio="xMidYMid meet"');
    expect(svg).toContain('href="data:image/png;base64,iVBORw0KGgo="');
    expect(svg).toContain('<clipPath id="clip-img2">');
  });

  it('is well-formed XML for a mixed board', () => {
    const svg = exportBoardSvg([grad, ell, art, raster], { ink: '#000', background: '#fff' });
    const doc = new DOMParser().parseFromString(svg, 'image/svg+xml');
    expect(doc.querySelector('parsererror')).toBeNull();
  });

  it('keeps images in the JSON export unchanged', () => {
    const json = JSON.parse(exportBoardJson([art, grad]));
    expect(json.objects[0].src).toBe('art:aurora?s=3');
    expect(json.objects[1].fillGradient).toBe('linear:90|#ff0000@0|#0000ff@1');
  });
});
