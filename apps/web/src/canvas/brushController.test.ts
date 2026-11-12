import { BoardDoc } from '@collabspace/collaboration';
import { LIMITS } from '@collabspace/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { EditorController } from './editorController';
import { ViewportStore } from './viewportStore';

let doc: BoardDoc;
let ctl: EditorController;

beforeEach(() => {
  doc = new BoardDoc();
  const view = new ViewportStore();
  view.setSize({ width: 1000, height: 800 });
  view.set({ x: 0, y: 0, zoom: 1 });
  ctl = new EditorController({ doc, viewport: view, getTool: () => 'pen', requestTool: () => {} });
});

const drag = (pts: Array<[number, number]>) => {
  const [first, ...rest] = pts;
  ctl.pointerDown({ x: first![0], y: first![1], button: 0 } as never);
  for (const [x, y] of rest) ctl.pointerMove({ x, y } as never);
  const last = pts[pts.length - 1]!;
  ctl.pointerUp({ x: last[0], y: last[1] } as never);
};
const wave = (): Array<[number, number]> =>
  Array.from(
    { length: 30 },
    (_, i) =>
      [200 + i * 10, i === 0 || i === 29 ? 300 : 300 + (i % 2 ? 6 : -6)] as [number, number],
  );

describe('brush in the pen tool', () => {
  it('draws one freehand stroke with the brush width and opacity', () => {
    ctl.setBrush({ width: 20, opacity: 0.4, smoothing: 0 });
    drag(wave());
    const all = doc.getObjects();
    expect(all).toHaveLength(1);
    const s = all[0]! as { type: string; strokeWidth: number; stroke: string };
    expect(s.type).toBe('freehand');
    expect(s.strokeWidth).toBe(20);
    expect(s.stroke).toMatch(/^rgba\(\d+,\d+,\d+,0\.4\)$/); // the 'auto' ink becomes a real colour
  });

  it('an opaque brush stores a plain colour, exactly as before', () => {
    ctl.setBrush({ opacity: 1 });
    drag(wave());
    expect((doc.getObjects()[0]! as { stroke: string }).stroke).toBe('auto');
  });

  it('smoothing makes a steadier stroke than none', () => {
    const height = (smoothing: number) => {
      doc = new BoardDoc();
      const view = new ViewportStore();
      view.setSize({ width: 1000, height: 800 });
      view.set({ x: 0, y: 0, zoom: 1 });
      ctl = new EditorController({
        doc,
        viewport: view,
        getTool: () => 'pen',
        requestTool: () => {},
      });
      ctl.setBrush({ smoothing });
      drag(wave());
      const pts = (doc.getObjects()[0]! as { points: number[] }).points;
      const ys = pts.filter((_, i) => i % 2 === 1);
      return Math.max(...ys) - Math.min(...ys);
    };
    expect(height(1)).toBeLessThan(height(0));
  });

  it('vertical symmetry adds a mirrored copy, grouped, as one undo step', () => {
    doc.setPage({ width: 1000, height: 800, background: '#ffffff', label: 'Test' });
    ctl.setBrush({ symmetry: 'vertical' });
    drag(wave());
    const all = doc.getObjects();
    expect(all).toHaveLength(2);
    expect(all[0]!.groupId).toBeTruthy();
    expect(all[0]!.groupId).toBe(all[1]!.groupId);
    const centre = (o: unknown) => {
      const f = o as { x: number; points: number[] };
      const xs = f.points.filter((_, i) => i % 2 === 0);
      return f.x + (Math.min(...xs) + Math.max(...xs)) / 2;
    };
    // Mirrored about x = 500: the two strokes' centres sit symmetrically.
    expect(centre(all[0]) + centre(all[1])).toBeCloseTo(1000, 0);
    doc.undo();
    expect(doc.getObjects()).toHaveLength(0);
  });

  it('radial symmetry makes n strokes; guides are reported only when symmetry is on', () => {
    doc.setPage({ width: 1000, height: 800, background: '#ffffff', label: 'Test' });
    expect(ctl.getSymmetryGuides()).toEqual([]);
    ctl.setBrush({ symmetry: 'radial', radialCount: 5 });
    expect(ctl.getSymmetryGuides()).toHaveLength(5);
    drag(wave());
    expect(doc.getObjects()).toHaveLength(5);
  });

  it('refuses a symmetric stroke that would not fit instead of drawing part of it', () => {
    doc.setPage({ width: 1000, height: 800, background: '#ffffff', label: 'Test' });
    ctl.setBrush({ symmetry: 'both' });
    // Fill the board to just under the limit.
    const room = 3;
    const limit = LIMITS.maxObjectsPerBoard;
    for (let i = 0; i < limit - room; i++)
      doc.add({
        type: 'rectangle',
        x: i,
        y: 0,
        width: 1,
        height: 1,
        fill: '#000',
        stroke: '#000',
        strokeWidth: 1,
      } as never);
    drag(wave());
    expect(doc.getObjects()).toHaveLength(limit - room);
  });

  it('eraser removes only the freehand strokes it touches, in one undo step, and leaves other objects', () => {
    drag(wave()); // stroke A near y=300
    drag(wave().map(([x, y]) => [x, y + 200] as [number, number])); // stroke B near y=500
    doc.add({
      type: 'rectangle',
      x: 300,
      y: 290,
      width: 50,
      height: 20,
      fill: '#000',
      stroke: '#000',
      strokeWidth: 1,
    } as never);
    expect(doc.getObjects()).toHaveLength(3);
    ctl.setBrush({ eraser: true, width: 12 });
    drag([
      [300, 300],
      [380, 300],
    ]);
    const left = doc.getObjects();
    expect(left.map((o) => o.type).sort()).toEqual(['freehand', 'rectangle']);
    doc.undo();
    expect(doc.getObjects()).toHaveLength(3);
  });

  it('the eraser leaves locked strokes alone', () => {
    drag(wave());
    const [s] = doc.getObjects();
    doc.update(s!.id, { locked: true } as never);
    ctl.setBrush({ eraser: true, width: 30 });
    drag([
      [300, 300],
      [320, 300],
    ]);
    expect(doc.getObjects()).toHaveLength(1);
  });

  it('normalises bad brush values', () => {
    ctl.setBrush({ width: 100000, opacity: 0, smoothing: -5 });
    expect(ctl.getBrush()).toMatchObject({ width: 64, opacity: 0.1, smoothing: 0 });
  });
});
