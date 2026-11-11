import { BoardDoc } from '@collabspace/collaboration';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ToolId } from '../state/uiSlice';
import { EditorController } from './editorController';
import { geometryBounds } from './geometry';
import { handleOffset } from './overlay';
import { frameCentre, rotatedCorners, rotatePoint } from './rotation';
import { handlePosition, type RectHandle } from './transform';
import { ViewportStore } from './viewportStore';

let doc: BoardDoc;
let ctl: EditorController;
let tool: ToolId;

function setup() {
  doc = new BoardDoc();
  const viewport = new ViewportStore();
  viewport.setSize({ width: 1000, height: 800 });
  viewport.set({ x: 0, y: 0, zoom: 1 });
  tool = 'select';
  ctl = new EditorController({
    doc,
    viewport,
    getTool: () => tool,
    requestTool: (t) => (tool = t),
  });
}
beforeEach(setup);

const near = (a: number, b: number, d = 6) => expect(a).toBeCloseTo(b, d);
const rect = (extra: Record<string, unknown> = {}) =>
  ({
    type: 'rectangle',
    x: 100,
    y: 200,
    width: 100,
    height: 50,
    fill: '#123456',
    stroke: '#fff',
    strokeWidth: 2,
    ...extra,
  }) as never;
const click = (x: number, y: number) => {
  ctl.pointerDown({ x, y });
  ctl.pointerUp({ x, y });
};
function drag(from: { x: number; y: number }, to: { x: number; y: number }, shiftKey = false) {
  ctl.pointerDown({ ...from, shiftKey });
  ctl.pointerMove({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, shiftKey });
  ctl.pointerMove({ ...to, shiftKey });
  ctl.pointerUp({ ...to, shiftKey });
}
const centre = { x: 150, y: 225 };

describe('selecting rotated objects', () => {
  it('selects by the rotated outline, not by its bounding box', () => {
    const o = doc.add(rect({ rotation: 45 }));
    const box = geometryBounds(doc.getObject(o.id)!);
    click(box.x + 2, box.y + 2); // empty corner of the bounding box
    expect(ctl.session.selectedIds).toEqual([]);
    click(centre.x, centre.y);
    expect(ctl.session.selectedIds).toEqual([o.id]);
  });

  it('keeps an object with opacity 0 selectable, movable and editable', () => {
    const o = doc.add(rect({ opacity: 0, rotation: 20 }));
    click(centre.x, centre.y);
    expect(ctl.session.selectedIds).toEqual([o.id]);
    drag(centre, { x: centre.x + 40, y: centre.y });
    expect(doc.getObject(o.id)).toMatchObject({ x: 140, opacity: 0, rotation: 20 });
    doc.update(o.id, { opacity: 0.5 });
    expect(doc.getObject(o.id)).toMatchObject({ opacity: 0.5 });
  });
});

describe('dragging, resizing and undo of a rotated object', () => {
  it('moves by the drag distance, keeps its rotation, and undoes as one step', () => {
    const o = doc.add(rect({ rotation: 30 }));
    drag(centre, { x: centre.x + 25, y: centre.y + 10 });
    expect(doc.getObject(o.id)).toMatchObject({ x: 125, y: 210, rotation: 30 });
    expect(doc.undo()).toBe(true);
    expect(doc.getObject(o.id)).toMatchObject({ x: 100, y: 200, rotation: 30 });
  });

  const resizeVia = (handle: RectHandle, deg: number, outward: { x: number; y: number }) => {
    const o = doc.add(rect({ rotation: deg }));
    ctl.session.select([o.id]);
    const obj = doc.getObject(o.id)!;
    const p = handlePosition(handle, geometryBounds(obj), obj);
    const off = handleOffset(handle, deg); // where the handle is drawn, outside the frame
    const from = { x: p.x + off.x, y: p.y + off.y };
    const delta = rotatePoint(outward, { x: 0, y: 0 }, deg);
    drag(from, { x: from.x + delta.x, y: from.y + delta.y });
    return o.id;
  };

  it('grabbing a rotated corner handle resizes in the object axes and keeps the opposite corner', () => {
    for (const deg of [30, -120, 90]) {
      setup();
      const id = resizeVia('se', deg, { x: 20, y: 10 });
      const after = doc.getObject(id) as unknown as {
        x: number;
        y: number;
        width: number;
        height: number;
        rotation: number;
      };
      near(after.width, 120, 5);
      near(after.height, 60, 5);
      expect(after.rotation).toBe(deg);
      const nwBefore = rotatedCorners({ x: 100, y: 200, width: 100, height: 50 }, deg)[0]!;
      const nwAfter = rotatedCorners(after, deg)[0]!;
      near(nwAfter.x, nwBefore.x, 5);
      near(nwAfter.y, nwBefore.y, 5);
      expect(doc.undo()).toBe(true); // exactly one step
      expect(doc.getObject(id)).toMatchObject({
        x: 100,
        y: 200,
        width: 100,
        height: 50,
        rotation: deg,
      });
    }
  });

  it('every edge handle also keeps its anchor', () => {
    const deg = 55;
    for (const [h, out] of [
      ['e', { x: 30, y: 0 }],
      ['w', { x: -30, y: 0 }],
      ['n', { x: 0, y: -20 }],
      ['s', { x: 0, y: 20 }],
    ] as const) {
      setup();
      const id = resizeVia(h, deg, out);
      const after = doc.getObject(id) as unknown as {
        x: number;
        y: number;
        width: number;
        height: number;
      };
      const fx = h === 'w' ? 1 : h === 'e' ? 0 : 0.5;
      const fy = h === 'n' ? 1 : h === 's' ? 0 : 0.5;
      const f0 = { x: 100, y: 200, width: 100, height: 50 };
      const anchor = (f: typeof f0) =>
        rotatePoint({ x: f.x + fx * f.width, y: f.y + fy * f.height }, frameCentre(f), deg);
      near(anchor(after).x, anchor(f0).x, 5);
      near(anchor(after).y, anchor(f0).y, 5);
    }
  });
});

describe('multi-selection with a rotated object', () => {
  it('scales uniformly from a corner and preserves every rotation', () => {
    const a = doc.add(rect({ rotation: 30 }));
    const b = doc.add(rect({ x: 300, y: 260, rotation: -60, width: 80, height: 40 }));
    ctl.session.select([a.id, b.id]);
    expect(ctl.getRenderState().handles).toEqual(['nw', 'ne', 'se', 'sw']); // corners only
    const before = [a.id, b.id].map(
      (id) => doc.getObject(id) as unknown as { width: number; height: number },
    );
    const aabbs = [a.id, b.id].map((id) => geometryBounds(doc.getObject(id)!));
    const maxX = Math.max(...aabbs.map((r) => r.x + r.width));
    const maxY = Math.max(...aabbs.map((r) => r.y + r.height));
    const off = handleOffset('se');
    // Drag the bottom-right corner sideways only: a uniform scale must still result.
    drag({ x: maxX + off.x, y: maxY + off.y }, { x: maxX + off.x + 60, y: maxY + off.y });
    const after = [a.id, b.id].map(
      (id) => doc.getObject(id) as unknown as { width: number; height: number; rotation: number },
    );
    const sx = after[0]!.width / before[0]!.width;
    expect(sx).toBeGreaterThan(1);
    for (let i = 0; i < 2; i++) {
      near(after[i]!.width / before[i]!.width, sx, 6);
      near(after[i]!.height / before[i]!.height, sx, 6);
    }
    expect(after[0]!.rotation).toBe(30);
    expect(after[1]!.rotation).toBe(-60);
    expect(doc.undo()).toBe(true);
    expect(doc.getObject(a.id)).toMatchObject({ width: 100, rotation: 30 });
  });
});

describe('duplicating keeps the new fields', () => {
  it('copies rotation and opacity onto the duplicate', () => {
    const o = doc.add(rect({ rotation: 33, opacity: 0.4 }));
    ctl.session.select([o.id]);
    ctl.duplicateSelection();
    const copies = doc.getObjects().filter((x) => x.id !== o.id);
    expect(copies).toHaveLength(1);
    expect(copies[0]).toMatchObject({ rotation: 33, opacity: 0.4 });
  });
});

describe('editing rotated text', () => {
  const text = (extra: Record<string, unknown> = {}) =>
    ({
      type: 'text',
      x: 100,
      y: 200,
      width: 60,
      height: 30,
      text: 'Hi',
      fontSize: 24,
      color: '#fff',
      ...extra,
    }) as never;

  it('commit keeps the rotated top-left corner fixed and the rotation unchanged', () => {
    const o = doc.add(text({ rotation: 40, opacity: 0.6 })) as {
      id: string;
      x: number;
      y: number;
      width: number;
      height: number;
    };
    const before = rotatedCorners({ x: o.x, y: o.y, width: o.width, height: o.height }, 40)[0]!;
    ctl.startEdit(o.id);
    ctl.setEditText('A much longer line of text');
    ctl.commitEdit();
    const after = doc.getObject(o.id) as Extract<
      ReturnType<typeof doc.getObjects>[number],
      { type: 'text' }
    >;
    expect(after.text).toBe('A much longer line of text');
    expect(after.width).toBeGreaterThan(60);
    expect(after.rotation).toBe(40);
    expect(after.opacity).toBe(0.6);
    const corner = rotatedCorners(
      { x: after.x, y: after.y, width: after.width, height: after.height },
      40,
    )[0]!;
    near(corner.x, before.x, 6);
    near(corner.y, before.y, 6);
  });

  it('an unrotated text commit is unchanged: x and y are not written', () => {
    const o = doc.add(text());
    ctl.startEdit(o.id);
    ctl.setEditText('wider text here');
    ctl.commitEdit();
    const after = doc.getObject(o.id)!;
    expect(after).toMatchObject({ x: 100, y: 200 });
  });

  it('opacity 0 text can still be entered and edited', () => {
    const o = doc.add(text({ opacity: 0 }));
    ctl.startEdit(o.id);
    expect(ctl.session.getSnapshot().editing?.id).toBe(o.id);
    ctl.setEditText('visible later');
    ctl.commitEdit();
    expect(doc.getObject(o.id)).toMatchObject({ text: 'visible later', opacity: 0 });
  });
});

describe('selecting and moving several objects, some rotated', () => {
  it('shift-click adds a rotated object, and a drag moves all of them as one undo step', () => {
    const a = doc.add(rect({ rotation: 30 }));
    const b = doc.add(rect({ x: 400, y: 100, rotation: -60, width: 80, height: 40, opacity: 0.5 }));
    click(150, 225);
    ctl.pointerDown({ x: 440, y: 120, shiftKey: true });
    ctl.pointerUp({ x: 440, y: 120, shiftKey: true });
    expect(new Set(ctl.session.selectedIds)).toEqual(new Set([a.id, b.id]));
    doc.clearHistory();
    drag({ x: 150, y: 225 }, { x: 190, y: 265 });
    expect(doc.getObject(a.id)).toMatchObject({ x: 140, y: 240, rotation: 30 });
    expect(doc.getObject(b.id)).toMatchObject({ x: 440, y: 140, rotation: -60, opacity: 0.5 });
    expect(doc.undo()).toBe(true);
    expect(doc.getObject(a.id)).toMatchObject({ x: 100, y: 200, rotation: 30 });
    expect(doc.getObject(b.id)).toMatchObject({ x: 400, y: 100, rotation: -60 });
    expect(doc.canUndo()).toBe(false); // one step for the whole drag
  });

  it('a marquee selects rotated objects by their visual extent', () => {
    const a = doc.add(rect({ rotation: 90 })); // visually 50 wide by 100 tall about (150, 225)
    const far = doc.add(rect({ x: 600, y: 600 }));
    drag({ x: 100, y: 150 }, { x: 200, y: 300 });
    expect(ctl.session.selectedIds).toEqual([a.id]);
    expect(ctl.session.selectedIds).not.toContain(far.id);
  });
});
