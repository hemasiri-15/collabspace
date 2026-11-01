import { afterEach, describe, expect, it } from 'vitest';
import type { ProjectRefObject } from '@collabspace/shared';
import { drawProjectCard } from './projectCard';
import { configureProjectPreviews, clearProjectPreviews } from './projectPreviews';

const card: ProjectRefObject = {
  id: 'c1',
  z: 1,
  type: 'projectRef',
  x: 10,
  y: 20,
  width: 300,
  height: 200,
  boardId: 'abcdefgh12345678',
  title: 'Quarterly roadmap',
  projectKind: 'whiteboard',
};

/** A recording stand-in for CanvasRenderingContext2D: draws nothing, remembers what was asked. */
function fakeCtx() {
  const calls: Array<[string, unknown[]]> = [];
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, {
    get(_t, prop: string) {
      if (prop === 'measureText') return (t: string) => ({ width: t.length * 8 });
      if (prop in target) return target[prop];
      return (...args: unknown[]) => void calls.push([prop, args]);
    },
    set(_t, prop: string, value) {
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, calls, texts: () => calls.filter(([n]) => n === 'fillText').map(([, a]) => a[0]) };
}

afterEach(() => {
  configureProjectPreviews(null);
  clearProjectPreviews();
});

describe('drawProjectCard', () => {
  it('draws the cached title and a loading note when no loader is configured', () => {
    const { ctx, texts } = fakeCtx();
    drawProjectCard(ctx, card, '#e6e9ef');
    expect(texts()).toContain('Quarterly roadmap');
    expect(texts()).toContain('Whiteboard');
    expect(texts()).toContain('Loading preview…');
  });

  it('draws the picture once it is ready, fitted inside the body without distortion', async () => {
    const image = {} as CanvasImageSource;
    configureProjectPreviews(async () => ({
      title: 'Renamed',
      kind: 'design',
      image,
      width: 400,
      height: 100,
    }));
    drawProjectCard(fakeCtx().ctx, card, '#000'); // triggers the load
    await new Promise((r) => setTimeout(r, 0));
    const { ctx, calls, texts } = fakeCtx();
    drawProjectCard(ctx, card, '#000');
    expect(texts()).toContain('Renamed'); // the live title wins over the cached one
    const draw = calls.find(([n]) => n === 'drawImage')!;
    const [, , , dw = 0, dh = 1] = draw[1] as number[];
    expect(dw / dh).toBeCloseTo(4, 5);
  });

  it('says so when the project is gone, and does not throw on a degenerate frame', async () => {
    configureProjectPreviews(async () => null);
    drawProjectCard(fakeCtx().ctx, card, '#000');
    await new Promise((r) => setTimeout(r, 0));
    const { ctx, texts } = fakeCtx();
    drawProjectCard(ctx, card, '#000');
    expect(texts()).toContain('This project no longer exists');
    expect(() => drawProjectCard(fakeCtx().ctx, { ...card, width: 0 }, '#000')).not.toThrow();
  });
});
