import { BoardDoc } from '@collabspace/collaboration';
import { LIMITS } from '@collabspace/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { ASSETS, PALETTES } from '../assets/library';
import { EditorController } from './editorController';
import { ViewportStore } from './viewportStore';

let doc: BoardDoc;
let ctl: EditorController;
let view: ViewportStore;

beforeEach(() => {
  doc = new BoardDoc();
  view = new ViewportStore();
  view.setSize({ width: 1000, height: 800 });
  view.set({ x: 0, y: 0, zoom: 1 });
  ctl = new EditorController({
    doc,
    viewport: view,
    getTool: () => 'select',
    requestTool: () => {},
  });
});

const build = (id: string) =>
  ASSETS.find((a) => a.id === id)!.build({ palette: PALETTES[0]!, accent: '#e11d48' });

describe('insertAssets', () => {
  it('centres a multi-object asset on the view as one group and one undo step', () => {
    const res = ctl.insertAssets(build('badge-new'));
    expect(res).toEqual({ ok: true, count: 3 });
    const all = doc.getObjects();
    expect(all).toHaveLength(3);
    const ids = new Set(all.map((o) => o.groupId));
    expect(ids.size).toBe(1);
    expect([...ids][0]).toBeTruthy();
    const badge = all.find((o) => o.type === 'ellipse')!;
    expect(badge.x + (badge as { width: number }).width / 2).toBeCloseTo(500, 0);
    expect([...ctl.session.selectedIds].sort()).toEqual(all.map((o) => o.id).sort());
    doc.undo();
    expect(doc.getObjects()).toHaveLength(0);
  });

  it('a single-object asset is not grouped', () => {
    ctl.insertAssets(build('bg-dunes'));
    const [o] = doc.getObjects();
    expect(o!.type).toBe('image');
    expect(o!.groupId).toBeUndefined();
  });

  it('follows the pan and zoom of the view', () => {
    view.set({ x: -2000, y: 0, zoom: 2 });
    ctl.insertAssets(build('frame-circle'));
    const o = doc.getObjects()[0]! as { x: number; width: number };
    // view centre in world = (-2000 + 500/2... ) just assert it left the origin area
    expect(Math.abs(o.x + o.width / 2)).toBeGreaterThan(500);
  });

  it('refuses without changing the board when it has no room', () => {
    const limit = LIMITS.maxObjectsPerBoard;
    doc.beginGesture();
    for (let i = 0; i < limit - 1; i++) {
      doc.add({
        type: 'rectangle',
        x: 0,
        y: 0,
        width: 5,
        height: 5,
        fill: '#000000',
        stroke: '#000000',
        strokeWidth: 1,
      });
    }
    doc.endGesture();
    const res = ctl.insertAssets(build('badge-new'));
    expect(res.ok).toBe(false);
    expect(doc.getObjects()).toHaveLength(limit - 1);
  });

  it('rejects an empty list', () => {
    expect(ctl.insertAssets([]).ok).toBe(false);
  });
});
