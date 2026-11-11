import type { BoardObject } from '@collabspace/shared';
import { describe, expect, it, vi } from 'vitest';
import { exportBoardSvg } from './exporters';
import { planPng } from './pngExport';
import { planPageExport } from './pageExport';
import { linearGradient } from '@collabspace/shared';
import pngSource from './pngExport.ts?raw';
import pageSource from './pageExport.ts?raw';

const make = (extra: Record<string, unknown>, type = 'rectangle', id = 'r1'): BoardObject => {
  const base = { id, z: 1, x: 100, y: 200, width: 100, height: 50 };
  if (type === 'text')
    return { ...base, type, text: 'Hi', fontSize: 20, color: '#ffffff', ...extra } as BoardObject;
  if (type === 'sticky')
    return { ...base, type, text: 'Hi', fontSize: 16, color: '#fde68a', ...extra } as BoardObject;
  if (type === 'ellipse')
    return {
      ...base,
      type,
      fill: '#123456',
      stroke: '#ffffff',
      strokeWidth: 2,
      ...extra,
    } as BoardObject;
  return {
    ...base,
    type: 'rectangle',
    fill: '#123456',
    stroke: '#ffffff',
    strokeWidth: 2,
    ...extra,
  } as BoardObject;
};
const svg = (objects: BoardObject[]) => exportBoardSvg(objects, { ink: '#000000', padding: 0 });
const parse = (s: string) => {
  const doc = new DOMParser().parseFromString(s, 'image/svg+xml');
  expect(doc.querySelector('parsererror')).toBeNull();
  return doc;
};

describe('SVG export of rotation and opacity', () => {
  it('legacy objects get no wrapper at all', () => {
    const out = svg([make({}), make({}, 'ellipse', 'e'), make({}, 'text', 't')]);
    expect(out).not.toMatch(/<g transform|<g opacity/);
    expect(out).not.toContain('opacity');
    expect(out).not.toContain('rotate');
  });

  it('explicit defaults (rotation 0, opacity 1) are also unwrapped', () => {
    expect(svg([make({ rotation: 0, opacity: 1 })])).toBe(svg([make({})]));
  });

  it('wraps a rotated object in a rotate() about the frame centre', () => {
    const g = parse(svg([make({ rotation: 30 })])).querySelector('g')!;
    expect(g.getAttribute('transform')).toBe('rotate(30 150 225)');
    expect(g.getAttribute('opacity')).toBeNull();
    expect(g.querySelector('rect')!.getAttribute('x')).toBe('100');
  });

  it('wraps a translucent object in a single group opacity (not per-attribute)', () => {
    const doc = parse(svg([make({ opacity: 0.4 })]));
    const g = doc.querySelector('g')!;
    expect(g.getAttribute('opacity')).toBe('0.4');
    expect(g.getAttribute('transform')).toBeNull();
    const rect = g.querySelector('rect')!;
    for (const a of ['opacity', 'fill-opacity', 'stroke-opacity'])
      expect(rect.getAttribute(a)).toBeNull();
  });

  it('carries both, for every supported type', () => {
    for (const type of ['rectangle', 'ellipse', 'text', 'sticky']) {
      const g = parse(svg([make({ rotation: -45, opacity: 0.5 }, type)])).querySelector('g')!;
      expect(g.getAttribute('transform')).toBe('rotate(-45 150 225)');
      expect(g.getAttribute('opacity')).toBe('0.5');
    }
  });

  it('equivalent angles produce the same rotation', () => {
    const a = svg([make({ rotation: -350 })]);
    const b = svg([make({ rotation: 10 })]);
    expect(a).toBe(b);
    expect(svg([make({ rotation: -180 })])).toBe(svg([make({ rotation: 180 })]));
  });

  it('keeps gradient definitions inside the group so the gradient rotates with the shape', () => {
    const g = parse(
      svg([make({ rotation: 20, fillGradient: linearGradient(90, '#ff0000', '#0000ff') })]),
    ).querySelector('g')!;
    expect(g.querySelector('linearGradient')).not.toBeNull();
    expect(g.querySelector('rect')!.getAttribute('fill')).toMatch(/^url\(#grad-r1\)$/);
  });

  it('is well-formed with hostile ids and text', () => {
    const out = svg([make({ id: '"><x', rotation: 15, opacity: 0.5, text: '<&>' }, 'sticky')]);
    parse(out);
  });

  it('a zero-opacity object is still exported (it is only invisible)', () => {
    expect(svg([make({ opacity: 0 })])).toContain('opacity="0"');
  });

  it('sizes the viewBox to the rotated extent', () => {
    // 100x50 rotated 90deg is visually 50x100 about the same centre, plus half the 2px stroke each side.
    const doc = parse(svg([make({ rotation: 90 })]));
    expect(doc.documentElement.getAttribute('viewBox')).toBe('124 174 52 102');
  });
});

describe('PNG and PDF sizing follow the visual extent', () => {
  it('planPng uses rotated bounds', () => {
    const plan = planPng([make({ rotation: 90 })], { padding: 0, scale: 1 })!;
    expect([plan.x, plan.y, plan.width, plan.height]).toEqual([124, 174, 52, 102]);
  });
  it('planPng is unchanged for legacy objects', () => {
    const plan = planPng([make({})], { padding: 10, scale: 1 })!;
    expect([plan.x, plan.y, plan.width, plan.height]).toEqual([89, 189, 122, 72]);
  });
  it('page exports do not depend on object bounds', () => {
    expect(
      planPageExport({ width: 800, height: 600, background: '#fff' } as never, 1).pixelWidth,
    ).toBe(800);
  });
});

describe('PNG and PDF still use the canonical renderer', () => {
  it('both export paths call renderScene and neither re-implements transforms or alpha', () => {
    for (const src of [pngSource, pageSource]) {
      expect(src).toContain('renderScene(');
      expect(src).not.toMatch(/globalAlpha|\.rotate\(/);
    }
  });
});

describe('image export refuses to produce a wrong image', () => {
  it('drawPage throws when the group-opacity layer is unavailable', async () => {
    const { setLayerFactoryForTests } = await import('../canvas/opacityLayer');
    const { drawPage } = await import('./pageExport');
    const { ExportError } = await import('./pngExport');
    setLayerFactoryForTests(() => null);
    const ctx = new Proxy({}, { get: () => () => ({ addColorStop() {} }), set: () => true });
    const canvas = { getContext: () => ctx } as unknown as HTMLCanvasElement;
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() =>
        drawPage(canvas, [make({ opacity: 0.5 })], {
          width: 400,
          height: 300,
          background: '#ffffff',
        } as never),
      ).toThrow(ExportError);
      // Without a translucent group the same page exports fine.
      expect(() =>
        drawPage(canvas, [make({ rotation: 20 })], {
          width: 400,
          height: 300,
          background: '#ffffff',
        } as never),
      ).not.toThrow();
    } finally {
      errors.mockRestore();
      setLayerFactoryForTests(null);
    }
  });
});
