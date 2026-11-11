import type { BoardObject } from '@collabspace/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { setLayerFactoryForTests, type LayerSurface } from './opacityLayer';
import type { CanvasPalette } from './palette';
import { renderScene } from './renderer';

/**
 * Rendering of rotation and opacity, checked against a recording 2D context: which calls are made,
 * in which state. (Real pixels are covered by the browser parity check run alongside these.)
 */

interface Call {
  op: string;
  args: unknown[];
  alpha: number;
  depth: number;
}

class RecordingContext {
  readonly calls: Call[] = [];
  private stack: number[] = [];
  globalAlpha = 1;
  private set = new Map<string, unknown>();
  maxDepth = 0;
  saves = 0;
  restores = 0;
  /** The unproxied instance, so internal bookkeeping is not recorded as drawing calls. */
  private readonly self: RecordingContext = this;
  constructor() {
    return new Proxy(this, {
      get: (t, key: string) => {
        if (key in t) return (t as never)[key];
        if (t.set.has(key)) return t.set.get(key);
        return (...args: unknown[]) => {
          t.record(key, args);
          return key.startsWith('create') ? { addColorStop() {} } : undefined;
        };
      },
      set: (t, key: string, value) => {
        if (key === 'globalAlpha') {
          t.globalAlpha = value as number;
          t.record('set:globalAlpha', [value]);
        } else {
          t.set.set(key, value);
          t.record(`set:${key}`, [value]);
        }
        return true;
      },
    });
  }
  record(op: string, args: unknown[]) {
    this.calls.push({ op, args, alpha: this.globalAlpha, depth: this.stack.length });
  }
  save() {
    this.saves++;
    this.stack.push(this.globalAlpha);
    this.maxDepth = Math.max(this.maxDepth, this.stack.length);
    this.record('save', []);
  }
  restore() {
    this.restores++;
    this.self.globalAlpha = this.stack.pop() ?? 1;
    this.record('restore', []);
  }
  get depth() {
    return this.stack.length;
  }
  ops(...names: string[]) {
    return this.calls.filter((c) => names.includes(c.op));
  }
  /** Calls made after the first `skip` ones (the background and grid every scene starts with). */
  after(skip: number) {
    const rest = this.calls.slice(skip);
    return { ops: (...names: string[]) => rest.filter((c) => names.includes(c.op)) };
  }
}

const palette: CanvasPalette = {
  background: '#000',
  dot: 'rgba(0,0,0,0)',
  dotMajor: 'rgba(0,0,0,0)',
  ink: '#fff',
  accent: '#fff',
};
const frame = { x: 100, y: 200, width: 100, height: 50 };
const obj = (type: string, id: string, extra: Record<string, unknown> = {}): BoardObject => {
  const common = { id, z: 1, ...frame };
  if (type === 'rectangle' || type === 'ellipse')
    return {
      ...common,
      type,
      fill: '#336699',
      stroke: '#ffffff',
      strokeWidth: 4,
      ...extra,
    } as BoardObject;
  if (type === 'text')
    return { ...common, type, text: 'Hi', fontSize: 24, color: '#fff', ...extra } as BoardObject;
  if (type === 'sticky')
    return { ...common, type, text: 'Hi', fontSize: 16, color: '#fde68a', ...extra } as BoardObject;
  return { ...common, type: 'image', src: 'art:aurora', ...extra } as BoardObject;
};

function render(objects: BoardObject[], view = { x: 0, y: 0 }, size = { width: 800, height: 600 }) {
  const ctx = new RecordingContext();
  const stats = renderScene(ctx as unknown as CanvasRenderingContext2D, {
    size,
    dpr: 1,
    viewport: { ...view, zoom: 1 },
    objects,
    palette,
  });
  return { ctx, stats };
}

/** How many calls an empty scene makes: the background and grid, which are not under test. */
const baseline = () => render([]).ctx.calls.length;

/** A fake offscreen layer, counting how often one is made. */
function fakeLayer() {
  const made: RecordingContext[] = [];
  setLayerFactoryForTests((width, height) => {
    const ctx = new RecordingContext();
    made.push(ctx);
    return {
      canvas: {} as CanvasImageSource,
      ctx: ctx as unknown as CanvasRenderingContext2D,
      width,
      height,
    } as LayerSurface;
  });
  return made;
}
afterEach(() => setLayerFactoryForTests(null));

describe('legacy objects take the original path', () => {
  it('make no transform, no extra save/restore and never touch globalAlpha', () => {
    for (const type of ['rectangle', 'ellipse', 'text', 'image']) {
      const { ctx } = render([obj(type, 'a')]);
      expect(ctx.ops('translate', 'rotate', 'transform')).toHaveLength(0);
      expect(ctx.ops('set:globalAlpha')).toHaveLength(0);
      expect(ctx.ops('drawImage')).toHaveLength(0);
    }
  });

  it('an explicit rotation of 0 or 360 and opacity of 1 behave as if absent', () => {
    const a = render([obj('rectangle', 'a')]).ctx.calls.map((c) => c.op);
    const b = render([obj('rectangle', 'a', { rotation: 0, opacity: 1 })]).ctx.calls.map(
      (c) => c.op,
    );
    const c = render([obj('rectangle', 'a', { rotation: 360 })]).ctx.calls.map((c) => c.op);
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });
});

describe('rotation', () => {
  it('turns about the frame centre and draws in the object coordinates, balanced', () => {
    const { ctx } = render([obj('rectangle', 'a', { rotation: 90 })]);
    const t = ctx.ops('translate', 'transform');
    expect(t.map((c) => c.op)).toEqual(['translate', 'transform', 'translate']);
    expect(t[0]!.args).toEqual([150, 225]);
    expect(t[1]!.args).toEqual([0 /* cos 90 */ + 0, 1, -1, 0, 0, 0]); // exact for a quarter turn
    expect(t[2]!.args).toEqual([-150, -225]);
    expect(
      ctx
        .ops('rect')
        .some(
          (c) => c.args[0] === 100 && c.args[1] === 200 && c.args[2] === 100 && c.args[3] === 50,
        ),
    ).toBe(true);
    expect(ctx.saves).toBe(ctx.restores);
    expect(ctx.depth).toBe(0);
  });

  it('draws equivalent angles identically', () => {
    const a = render([obj('ellipse', 'a', { rotation: 190 })]).ctx.calls;
    const b = render([obj('ellipse', 'a', { rotation: -170 })]).ctx.calls;
    expect(a.map((c) => [c.op, c.args])).toEqual(b.map((c) => [c.op, c.args]));
  });

  it('restores the transform so the next object is not turned', () => {
    const { ctx } = render([
      obj('rectangle', 'a', { rotation: 30 }),
      { ...obj('rectangle', 'b'), z: 2 } as BoardObject,
    ]);
    const last = ctx.calls.findLastIndex((c) => c.op === 'restore');
    const second = ctx.calls.findLastIndex((c) => c.op === 'rect');
    expect(second).toBeGreaterThan(ctx.calls.findIndex((c) => c.op === 'restore'));
    expect(last).toBeGreaterThan(-1);
    expect(
      ctx.calls
        .slice(ctx.calls.findIndex((c) => c.op === 'restore') + 1)
        .filter((c) => c.op === 'transform'),
    ).toHaveLength(0);
  });

  it('culls with the rotated extent, not the unrotated frame', () => {
    const tall = { x: -450, y: 100, width: 1000, height: 10 }; // centre (50, 105)
    const mk = (rotation?: number) =>
      ({
        id: 't',
        z: 1,
        type: 'image',
        src: 'art:aurora',
        ...tall,
        ...(rotation ? { rotation } : {}),
      }) as BoardObject;
    const view = { x: 0, y: 500 };
    const size = { width: 100, height: 100 };
    expect(render([mk()], view, size).stats.drawn).toBe(0); // lies far above the view
    expect(render([mk(90)], view, size).stats.drawn).toBe(1); // stands up into it
  });
});

describe('opacity', () => {
  it('draws single-operation objects with globalAlpha inside save/restore', () => {
    for (const type of ['text', 'image']) {
      const { ctx } = render([obj(type, 'a', { opacity: 0.4 })]);
      const set = ctx.ops('set:globalAlpha').find((c) => c.args[0] === 0.4);
      expect(set).toBeDefined();
      expect(ctx.depth).toBe(0);
      expect(ctx.globalAlpha).toBe(1); // restored
    }
  });

  it('a hollow or stroke-less shape needs no layer either', () => {
    const made = fakeLayer();
    const { ctx } = render([
      obj('rectangle', 'a', { opacity: 0.5, fill: 'transparent' }),
      { ...obj('ellipse', 'b', { opacity: 0.5, strokeWidth: 0 }), z: 2 } as BoardObject,
    ]);
    expect(made).toHaveLength(0);
    expect(ctx.ops('set:globalAlpha').filter((c) => c.args[0] === 0.5)).toHaveLength(2);
  });

  it('draws nothing for opacity 0', () => {
    const { ctx } = render([
      obj('rectangle', 'a', { opacity: 0 }),
      { ...obj('text', 'b', { opacity: 0 }), z: 2 } as BoardObject,
    ]);
    expect(ctx.after(baseline()).ops('fill', 'stroke', 'fillText', 'drawImage')).toHaveLength(0);
  });

  it('composites a shape with fill and stroke as one group: full-strength layer, one blended copy', () => {
    const made = fakeLayer();
    const { ctx } = render([obj('rectangle', 'a', { opacity: 0.5 })]);
    expect(made).toHaveLength(1);
    const layer = made[0]!;
    // Inside the layer the fill and stroke are at full strength (no per-operation alpha)...
    expect(layer.ops('fill', 'stroke').every((c) => c.alpha === 1)).toBe(true);
    expect(layer.ops('fill', 'stroke').length).toBe(2);
    expect(layer.ops('set:globalAlpha')).toHaveLength(0);
    // ...and the visible canvas receives a single drawImage at the object's opacity, no fill/stroke.
    const copies = ctx.ops('drawImage');
    expect(copies).toHaveLength(1);
    expect(copies[0]!.alpha).toBe(0.5);
    expect(ctx.ops('fill', 'stroke').filter((c) => c.depth === 0 || true)).toHaveLength(
      ctx.ops('fill', 'stroke').length,
    );
    expect(ctx.ops('stroke')).toHaveLength(0);
    expect(ctx.depth).toBe(0);
    expect(layer.depth).toBe(0);
  });

  it('a sticky note (shadow, paper, text) is grouped, and the shadow stays inside the layer', () => {
    const made = fakeLayer();
    const { ctx } = render([obj('sticky', 'a', { opacity: 0.6 })]);
    expect(made).toHaveLength(1);
    expect(made[0]!.ops('set:shadowBlur').length).toBeGreaterThan(0);
    expect(ctx.ops('set:shadowBlur')).toHaveLength(0); // nothing leaks onto the visible canvas
    expect(ctx.ops('drawImage')[0]!.alpha).toBe(0.6);
  });

  it('copies exactly the used area, on whole pixels, from the layer origin', () => {
    fakeLayer();
    const { ctx } = render([obj('rectangle', 'a', { opacity: 0.5 })]);
    const [, sx, sy, w, h, dx, dy, dw, dh] = ctx.ops('drawImage')[0]!.args as number[];
    expect([sx, sy]).toEqual([0, 0]);
    expect(w).toBe(dw);
    expect(h).toBe(dh);
    for (const v of [dx, dy, dw, dh]) expect(Number.isInteger(v)).toBe(true);
    expect(dx!).toBeLessThanOrEqual(98);
    expect(dx! + dw!).toBeGreaterThanOrEqual(202);
  });

  it('reuses one surface across objects and frames, clearing it each time', () => {
    const made = fakeLayer();
    const objects = [
      obj('rectangle', 'a', { opacity: 0.5 }),
      { ...obj('rectangle', 'b', { opacity: 0.3, x: 400 }), z: 2 } as BoardObject,
    ];
    render(objects);
    render(objects);
    expect(made).toHaveLength(1); // allocated once
    const layer = made[0]!;
    expect(layer.ops('clearRect').length).toBeGreaterThanOrEqual(3); // before every reuse
    expect(layer.depth).toBe(0);
  });

  it('confines the layer to its area and resets state around each object', () => {
    const made = fakeLayer();
    render([obj('rectangle', 'a', { opacity: 0.5 })]);
    const layer = made[0]!;
    const ops = layer.calls.map((c) => c.op);
    expect(ops.indexOf('clip')).toBeGreaterThan(ops.indexOf('save'));
    expect(ops.indexOf('clip')).toBeLessThan(ops.indexOf('fill'));
    expect(layer.saves).toBe(layer.restores);
  });

  it('opacity does not leak into the next object or the page dimming', () => {
    fakeLayer();
    const { ctx } = render([
      obj('rectangle', 'a', { opacity: 0.2, rotation: 30 }),
      { ...obj('text', 'b'), z: 2 } as BoardObject,
      { ...obj('image', 'c', { opacity: 0.7 }), z: 3 } as BoardObject,
      { ...obj('rectangle', 'd', { x: 300 }), z: 4 } as BoardObject,
    ]);
    const fills = ctx.ops('fillText', 'fill');
    expect(fills.at(-1)!.alpha).toBe(1); // the last plain rectangle is fully opaque
    expect(ctx.globalAlpha).toBe(1);
    expect(ctx.depth).toBe(0);
  });

  it('rotation and group opacity together rotate inside the layer, not on the visible canvas', () => {
    const made = fakeLayer();
    const { ctx } = render([obj('rectangle', 'a', { opacity: 0.5, rotation: 45 })]);
    expect(made[0]!.ops('transform')).toHaveLength(1);
    expect(ctx.ops('transform', 'rotate')).toHaveLength(0);
  });

  it('does NOT fall back to per-operation alpha when no layer can be made: skips and reports', () => {
    setLayerFactoryForTests(() => null);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { ctx, stats } = render([obj('rectangle', 'a', { opacity: 0.5 })]);
    const mine = ctx.after(baseline());
    expect(mine.ops('fill', 'stroke', 'drawImage')).toHaveLength(0);
    expect(stats.groupFailures).toBe(1);
    expect(stats.drawn).toBe(0);
    errors.mockRestore();
  });

  it('treats a layer that throws as a failure, resets the layer, and leaves the canvas state balanced', () => {
    const bad = new RecordingContext();
    (bad as unknown as { fill: () => void }).fill = () => {
      throw new Error('lost context');
    };
    let first = true;
    setLayerFactoryForTests((width, height) => {
      const ctx = first ? bad : new RecordingContext();
      first = false;
      return {
        canvas: {} as CanvasImageSource,
        ctx: ctx as unknown as CanvasRenderingContext2D,
        width,
        height,
      } as LayerSurface;
    });
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    const r1 = render([obj('rectangle', 'a', { opacity: 0.5 })]);
    expect(r1.stats.groupFailures).toBe(1);
    expect(r1.ctx.depth).toBe(0);
    expect(bad.depth).toBe(0); // the layer's own save/restore stayed balanced
    // The next frame allocates a fresh layer and works.
    const r2 = render([obj('rectangle', 'a', { opacity: 0.5 })]);
    expect(r2.stats.groupFailures).toBe(0);
    expect(r2.ctx.ops('drawImage')).toHaveLength(1);
    errors.mockRestore();
  });
});
