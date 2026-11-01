import { BoardDoc } from '@collabspace/collaboration';
import type { BoardObject } from '@collabspace/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ToolId } from '../state/uiSlice';
import { EditorController } from './editorController';
import { ViewportStore } from './viewportStore';

let doc: BoardDoc;
let viewport: ViewportStore;
let tool: ToolId;
let ctl: EditorController;

const rectInput = (x: number, y: number, w = 100, h = 60, fill = '#123456') =>
  ({ type: 'rectangle', x, y, width: w, height: h, fill, stroke: '#fff', strokeWidth: 2 }) as const;

function setup(zoom = 1) {
  doc = new BoardDoc();
  viewport = new ViewportStore();
  viewport.setSize({ width: 1000, height: 800 });
  viewport.set({ x: 0, y: 0, zoom });
  tool = 'select';
  ctl = new EditorController({
    doc,
    viewport,
    getTool: () => tool,
    requestTool: (t) => (tool = t),
  });
}

/** Press, move through intermediate points, release. Screen == world when zoom is 1 and x/y are 0. */
function drag(
  from: [number, number],
  to: [number, number],
  mods: { shiftKey?: boolean; altKey?: boolean } = {},
) {
  ctl.pointerDown({ x: from[0], y: from[1], ...mods });
  ctl.pointerMove({ x: (from[0] + to[0]) / 2, y: (from[1] + to[1]) / 2, ...mods });
  ctl.pointerMove({ x: to[0], y: to[1], ...mods });
  ctl.pointerUp({ x: to[0], y: to[1], ...mods });
}
const click = (x: number, y: number, mods: { shiftKey?: boolean } = {}) => {
  ctl.pointerDown({ x, y, ...mods });
  ctl.pointerUp({ x, y, ...mods });
};
const get = (id: string) => doc.getObject(id)!;

beforeEach(() => setup());

describe('selection', () => {
  it('selects the topmost object under the pointer and clears on empty space', () => {
    const a = doc.add(rectInput(0, 0));
    const b = doc.add(rectInput(50, 20)); // overlaps a, drawn on top
    click(70, 40);
    expect(ctl.session.selectedIds).toEqual([b.id]);
    click(10, 10);
    expect(ctl.session.selectedIds).toEqual([a.id]);
    click(600, 600);
    expect(ctl.session.selectedIds).toEqual([]);
  });

  it('shift-click toggles membership without moving anything', () => {
    const a = doc.add(rectInput(0, 0));
    const b = doc.add(rectInput(300, 0));
    click(10, 10);
    click(310, 10, { shiftKey: true });
    expect(ctl.session.selectedIds).toEqual([a.id, b.id]);
    click(310, 10, { shiftKey: true });
    expect(ctl.session.selectedIds).toEqual([a.id]);
  });

  it('clicking a member of a multi-selection narrows to it, but dragging keeps the group', () => {
    const a = doc.add(rectInput(0, 0));
    const b = doc.add(rectInput(300, 0));
    ctl.session.select([a.id, b.id]);
    drag([10, 10], [60, 10]);
    expect(ctl.session.selectedIds).toEqual([a.id, b.id]);
    expect(get(b.id).x).toBe(350);
    click(360, 10);
    expect(ctl.session.selectedIds).toEqual([b.id]);
  });

  it('marquee selects only fully enclosed objects; shift extends the selection', () => {
    const a = doc.add(rectInput(100, 100, 50, 50));
    const b = doc.add(rectInput(400, 100, 50, 50));
    const outside = doc.add(rectInput(90, 90, 400, 400, 'transparent')); // hollow frame, not enclosed
    drag([80, 80], [200, 200]);
    expect(ctl.session.selectedIds).toEqual([a.id]);
    drag([380, 80], [500, 200], { shiftKey: true });
    expect(ctl.session.selectedIds).toEqual([a.id, b.id]);
    expect(ctl.session.isSelected(outside.id)).toBe(false);
  });

  it('can select an object inside a hollow frame', () => {
    doc.add(rectInput(0, 0, 400, 400, 'transparent'));
    const inner = doc.add(rectInput(100, 100, 50, 50));
    click(120, 120);
    expect(ctl.session.selectedIds).toEqual([inner.id]);
  });

  it('drops deleted objects from the selection, including via undo', () => {
    const a = doc.add(rectInput(0, 0));
    click(10, 10);
    doc.undo(); // undoes the add
    expect(ctl.session.selectedIds).toEqual([]);
    doc.redo();
    expect(doc.has(a.id)).toBe(true);
  });
});

describe('moving', () => {
  it('moves the selection by the drag distance and commits as exactly one undo step', () => {
    const a = doc.add(rectInput(100, 100));
    doc.clearHistory();
    drag([120, 120], [170, 150]);
    expect(get(a.id)).toMatchObject({ x: 150, y: 130 });
    expect(doc.undo()).toBe(true);
    expect(get(a.id)).toMatchObject({ x: 100, y: 100 });
    expect(doc.canUndo()).toBe(false);
  });

  it('does not write to the document until release (preview only)', () => {
    const a = doc.add(rectInput(100, 100));
    const versionBefore = doc.getVersion();
    ctl.pointerDown({ x: 120, y: 120 });
    ctl.pointerMove({ x: 200, y: 220 });
    expect(doc.getVersion()).toBe(versionBefore);
    expect(ctl.getRenderState().overrides.get(a.id)).toMatchObject({ x: 180, y: 200 });
    ctl.pointerUp({ x: 200, y: 220 });
    expect(get(a.id)).toMatchObject({ x: 180, y: 200 });
  });

  it('treats a tiny wobble as a click, not a move', () => {
    const a = doc.add(rectInput(100, 100));
    doc.clearHistory();
    drag([120, 120], [121, 121]);
    expect(get(a.id)).toMatchObject({ x: 100, y: 100 });
    expect(doc.canUndo()).toBe(false);
  });

  it('Escape cancels a drag with no document change and no undo entry', () => {
    const a = doc.add(rectInput(100, 100));
    doc.clearHistory();
    ctl.pointerDown({ x: 120, y: 120 });
    ctl.pointerMove({ x: 300, y: 300 });
    expect(ctl.handleKey({ key: 'Escape' })).toBe(true);
    ctl.pointerUp({ x: 300, y: 300 });
    expect(get(a.id)).toMatchObject({ x: 100, y: 100 });
    expect(doc.canUndo()).toBe(false);
  });

  it('shift locks movement to the dominant axis', () => {
    const a = doc.add(rectInput(100, 100));
    ctl.pointerDown({ x: 120, y: 120 });
    ctl.pointerMove({ x: 200, y: 130, shiftKey: true }); // Shift is pressed during the drag
    ctl.pointerUp({ x: 200, y: 130, shiftKey: true });
    expect(get(a.id)).toMatchObject({ x: 180, y: 100 });
  });

  it('respects zoom and pan when converting screen to world', () => {
    setup(2);
    viewport.set({ x: 50, y: 50, zoom: 2 });
    const a = doc.add(rectInput(100, 100)); // screen position (100,100) at this view
    drag([110, 110], [150, 130]); // 40x20 screen px = 20x10 world units
    expect(get(a.id)).toMatchObject({ x: 120, y: 110 });
  });
});

describe('resizing', () => {
  it('drags a corner handle and undoes in one step', () => {
    const a = doc.add(rectInput(100, 100, 200, 100));
    doc.clearHistory();
    click(150, 150); // select
    // The SE handle is drawn just outside the corner (300,200); grab it.
    drag([304, 204], [404, 304]);
    expect(get(a.id)).toMatchObject({ x: 100, y: 100, width: 300, height: 200 });
    doc.undo();
    expect(get(a.id)).toMatchObject({ width: 200, height: 100 });
  });

  it('shift keeps the aspect ratio', () => {
    const a = doc.add(rectInput(100, 100, 200, 100));
    click(150, 150);
    drag([304, 204], [504, 254], { shiftKey: true });
    const o = get(a.id) as Extract<BoardObject, { type: 'rectangle' }>;
    expect(o.width / o.height).toBeCloseTo(2);
  });

  it('cannot shrink below the minimum size', () => {
    const a = doc.add(rectInput(100, 100, 200, 100));
    click(150, 150);
    drag([304, 204], [0, 0]);
    const o = get(a.id) as Extract<BoardObject, { type: 'rectangle' }>;
    expect(o.width).toBeGreaterThanOrEqual(8);
    expect(o.height).toBeGreaterThanOrEqual(8);
  });

  it('scales a multi-selection as a group', () => {
    const a = doc.add(rectInput(0, 0, 100, 100));
    const b = doc.add(rectInput(200, 0, 100, 100));
    ctl.selectAll();
    drag([304, 104], [604, 104]); // widen the group bounds (300 wide) to 600
    expect(get(a.id)).toMatchObject({ x: 0, width: 200 });
    expect(get(b.id)).toMatchObject({ x: 400, width: 200 });
  });

  it('moves a line endpoint and leaves the other end fixed', () => {
    const l = doc.add({
      type: 'arrow',
      x: 100,
      y: 100,
      dx: 100,
      dy: 0,
      stroke: '#fff',
      strokeWidth: 2,
    });
    click(150, 100);
    drag([200, 100], [260, 160]);
    expect(get(l.id)).toMatchObject({ x: 100, y: 100, dx: 160, dy: 60 });
  });
});

describe('creating shapes', () => {
  it('draws a rectangle by dragging, selects it, and returns to the select tool', () => {
    tool = 'rectangle';
    drag([100, 100], [250, 180]);
    const [o] = doc.getObjects();
    expect(o).toMatchObject({ type: 'rectangle', x: 100, y: 100, width: 150, height: 80 });
    expect(ctl.session.selectedIds).toEqual([o!.id]);
    expect(tool).toBe('select');
    expect(doc.undo()).toBe(true);
    expect(doc.size).toBe(0);
  });

  it('normalises drags in any direction and supports shift/alt', () => {
    tool = 'ellipse';
    drag([300, 300], [200, 250]);
    expect(doc.getObjects()[0]).toMatchObject({
      type: 'ellipse',
      x: 200,
      y: 250,
      width: 100,
      height: 50,
    });
    tool = 'rectangle';
    drag([500, 500], [540, 520], { shiftKey: true });
    expect(doc.getObjects()[1]).toMatchObject({ width: 40, height: 40 });
    tool = 'rectangle';
    drag([700, 500], [730, 520], { altKey: true });
    expect(doc.getObjects()[2]).toMatchObject({ x: 670, y: 480, width: 60, height: 40 });
  });

  it('a plain click with a shape tool creates a default-size shape centred on the click', () => {
    tool = 'rectangle';
    click(400, 300);
    expect(doc.getObjects()[0]).toMatchObject({
      type: 'rectangle',
      x: 320,
      y: 250,
      width: 160,
      height: 100,
    });
  });

  it('draws lines and arrows, and a click does not create one', () => {
    tool = 'arrow';
    click(100, 100);
    expect(doc.size).toBe(0);
    drag([100, 100], [200, 150]);
    expect(doc.getObjects()[0]).toMatchObject({ type: 'arrow', x: 100, y: 100, dx: 100, dy: 50 });
  });

  it('shift snaps a line to 15 degree steps', () => {
    tool = 'line';
    drag([100, 100], [300, 108], { shiftKey: true });
    const o = doc.getObjects()[0] as Extract<BoardObject, { type: 'line' }>;
    expect(o.dy).toBeCloseTo(0);
  });

  it('shows a draft while dragging that is not in the document until release', () => {
    tool = 'rectangle';
    ctl.pointerDown({ x: 100, y: 100 });
    ctl.pointerMove({ x: 200, y: 200 });
    expect(doc.size).toBe(0);
    expect(ctl.getRenderState().extra).toHaveLength(1);
    ctl.pointerUp({ x: 200, y: 200 });
    expect(ctl.getRenderState().extra).toHaveLength(0);
    expect(doc.size).toBe(1);
  });

  it('Escape mid-draw creates nothing', () => {
    tool = 'rectangle';
    ctl.pointerDown({ x: 100, y: 100 });
    ctl.pointerMove({ x: 200, y: 200 });
    ctl.handleKey({ key: 'Escape' });
    ctl.pointerUp({ x: 200, y: 200 });
    expect(doc.size).toBe(0);
  });
});

describe('freehand', () => {
  it('records a stroke, simplifies it, stores points relative to the origin, and keeps the pen active', () => {
    tool = 'pen';
    ctl.pointerDown({ x: 100, y: 100 });
    for (let x = 105; x <= 300; x += 5) ctl.pointerMove({ x, y: 100 });
    ctl.pointerUp({ x: 300, y: 100 });
    const o = doc.getObjects()[0] as Extract<BoardObject, { type: 'freehand' }>;
    expect(o.type).toBe('freehand');
    expect(o.x).toBe(100);
    expect(o.y).toBe(100);
    expect(o.points.slice(0, 2)).toEqual([0, 0]);
    expect(o.points.length).toBeLessThan(2 * 40); // straight line collapses
    expect(o.points.at(-2)).toBe(200);
    expect(tool).toBe('pen');
  });

  it('a single click makes a dot', () => {
    tool = 'pen';
    click(50, 60);
    expect(doc.getObjects()[0]).toMatchObject({ type: 'freehand', points: [0, 0] });
  });
});

describe('text and sticky editing', () => {
  it('text tool: click, type, commit creates a measured text object as one undo step', () => {
    tool = 'text';
    click(200, 200);
    expect(ctl.session.getSnapshot().editing?.isNew).toBe(true);
    expect(doc.size).toBe(0); // nothing is written while typing
    ctl.setEditText('Hello world');
    ctl.commitEdit();
    const o = doc.getObjects()[0] as Extract<BoardObject, { type: 'text' }>;
    expect(o).toMatchObject({ type: 'text', text: 'Hello world', x: 200, y: 200 });
    expect(o.width).toBeGreaterThan(0);
    expect(tool).toBe('select');
    expect(ctl.session.selectedIds).toEqual([o.id]);
    doc.undo();
    expect(doc.size).toBe(0);
  });

  it('empty new text is discarded without touching history', () => {
    tool = 'text';
    click(200, 200);
    ctl.commitEdit();
    expect(doc.size).toBe(0);
    expect(doc.canUndo()).toBe(false);
  });

  it('Escape-style cancel discards a new object', () => {
    tool = 'sticky';
    click(300, 300);
    ctl.setEditText('draft');
    ctl.cancelEdit();
    expect(doc.size).toBe(0);
    expect(ctl.session.getSnapshot().editing).toBeNull();
  });

  it('sticky tool: click creates a centred note with the typed text', () => {
    tool = 'sticky';
    click(300, 300);
    ctl.setEditText('Idea');
    ctl.commitEdit();
    expect(doc.getObjects()[0]).toMatchObject({
      type: 'sticky',
      text: 'Idea',
      x: 215,
      y: 235,
      width: 170,
      height: 130,
    });
  });

  it('clicking away while editing only commits: it never starts a second note, even with a stale tool', () => {
    tool = 'sticky';
    click(300, 300);
    ctl.setEditText('kept');
    // The tool is still 'sticky' here, exactly as in the UI before React applies requestTool('select').
    ctl.pointerDown({ x: 700, y: 700 });
    ctl.pointerUp({ x: 700, y: 700 });
    expect(doc.size).toBe(1);
    expect(doc.getObjects()[0]).toMatchObject({ type: 'sticky', text: 'kept' });
    expect(ctl.session.getSnapshot().editing).toBeNull();
  });

  it('with the select tool, the click that ends an edit can still select another object', () => {
    const other = doc.add(rectInput(500, 500, 100, 100));
    tool = 'select';
    const s = doc.add({
      type: 'sticky',
      x: 0,
      y: 0,
      width: 170,
      height: 130,
      text: 'a',
      fontSize: 17,
      color: '#ff0',
    });
    ctl.startEdit(s.id);
    ctl.setEditText('b');
    click(550, 550);
    expect(get(s.id)).toMatchObject({ text: 'b' });
    expect(ctl.session.selectedIds).toEqual([other.id]);
  });

  it('double-click edits an existing sticky; commit updates it in one undo step', () => {
    const s = doc.add({
      type: 'sticky',
      x: 100,
      y: 100,
      width: 170,
      height: 130,
      text: 'old',
      fontSize: 17,
      color: '#ff0',
    });
    doc.clearHistory();
    ctl.doubleClick({ x: 150, y: 150 });
    expect(ctl.getEditText()).toBe('old');
    expect(ctl.getRenderState().hiddenIds.has(s.id)).toBe(true);
    ctl.setEditText('new text');
    ctl.commitEdit();
    expect(get(s.id)).toMatchObject({ text: 'new text' });
    doc.undo();
    expect(get(s.id)).toMatchObject({ text: 'old' });
    expect(doc.canUndo()).toBe(false);
  });

  it('emptying an existing text object deletes it; cancelling leaves it unchanged', () => {
    const t = doc.add({
      type: 'text',
      x: 50,
      y: 50,
      width: 60,
      height: 30,
      text: 'bye',
      fontSize: 24,
      color: 'auto',
    });
    ctl.startEdit(t.id);
    ctl.setEditText('changed');
    ctl.cancelEdit();
    expect(get(t.id)).toMatchObject({ text: 'bye' });
    ctl.startEdit(t.id);
    ctl.setEditText('   ');
    ctl.commitEdit();
    expect(doc.has(t.id)).toBe(false);
  });

  it('Enter edits a single selected note; the text box owns the keyboard while editing', () => {
    const s = doc.add({
      type: 'sticky',
      x: 0,
      y: 0,
      width: 170,
      height: 130,
      text: 'x',
      fontSize: 17,
      color: '#ff0',
    });
    ctl.session.select([s.id]);
    expect(ctl.handleKey({ key: 'Enter' })).toBe(true);
    expect(ctl.session.getSnapshot().editing?.id).toBe(s.id);
    expect(ctl.handleKey({ key: 'Delete' })).toBe(false);
    expect(doc.has(s.id)).toBe(true);
  });

  it('truncates text beyond the schema limit instead of throwing', () => {
    tool = 'sticky';
    click(300, 300);
    ctl.setEditText('a'.repeat(6000));
    expect(() => ctl.commitEdit()).not.toThrow();
    expect((doc.getObjects()[0] as { text: string }).text).toHaveLength(5000);
  });
});

describe('commands and keyboard', () => {
  it('Delete removes the selection and undo restores it', () => {
    const a = doc.add(rectInput(0, 0));
    const b = doc.add(rectInput(300, 0));
    doc.clearHistory();
    ctl.session.select([a.id, b.id]);
    expect(ctl.handleKey({ key: 'Delete' })).toBe(true);
    expect(doc.size).toBe(0);
    expect(ctl.session.selectedIds).toEqual([]);
    expect(ctl.handleKey({ key: 'z', ctrlKey: true })).toBe(true);
    expect(doc.size).toBe(2);
    expect(ctl.handleKey({ key: 'z', ctrlKey: true, shiftKey: true })).toBe(true);
    expect(doc.size).toBe(0);
  });

  it('Delete with nothing selected is not handled', () => {
    expect(ctl.handleKey({ key: 'Delete' })).toBe(false);
  });

  it('supports Cmd+Z and Ctrl+Y', () => {
    const a = doc.add(rectInput(0, 0));
    ctl.session.select([a.id]);
    ctl.deleteSelection();
    ctl.handleKey({ key: 'z', metaKey: true });
    expect(doc.has(a.id)).toBe(true);
    ctl.session.select([a.id]);
    ctl.deleteSelection();
    ctl.handleKey({ key: 'z', ctrlKey: true });
    ctl.handleKey({ key: 'y', ctrlKey: true });
    expect(doc.has(a.id)).toBe(false);
  });

  it('undo only reverts this client: a remote edit made after ours survives', () => {
    const a = doc.add(rectInput(0, 0));
    doc.clearHistory();
    ctl.session.select([a.id]);
    ctl.nudge(10, 0); // local edit
    const remote = new BoardDoc();
    remote.applyUpdate(doc.encodeState());
    remote.update(a.id, { fill: '#ff0000' }); // collaborator recolours
    doc.applyUpdate(remote.encodeState());
    ctl.undo();
    expect(get(a.id)).toMatchObject({ x: 0, fill: '#ff0000' });
  });

  it('duplicates the selection offset by 24, selects the copies, and undoes in one step', () => {
    const a = doc.add(rectInput(0, 0));
    const b = doc.add(rectInput(300, 0));
    doc.clearHistory();
    ctl.session.select([a.id, b.id]);
    ctl.handleKey({ key: 'd', ctrlKey: true });
    expect(doc.size).toBe(4);
    const copies = ctl.session.selectedIds;
    expect(copies).toHaveLength(2);
    expect(copies).not.toContain(a.id);
    expect(get(copies[0]!)).toMatchObject({ x: 24, y: 24 });
    doc.undo();
    expect(doc.size).toBe(2);
  });

  it('select all, arrow-key nudging (shift = 10) and z-order', () => {
    const a = doc.add(rectInput(0, 0));
    const b = doc.add(rectInput(300, 0));
    ctl.handleKey({ key: 'a', ctrlKey: true });
    expect(ctl.session.selectedIds).toHaveLength(2);
    ctl.handleKey({ key: 'ArrowRight' });
    ctl.handleKey({ key: 'ArrowDown', shiftKey: true });
    expect(get(a.id)).toMatchObject({ x: 1, y: 10 });
    expect(get(b.id)).toMatchObject({ x: 301, y: 10 });
    ctl.session.select([a.id]);
    ctl.handleKey({ key: ']' });
    expect(doc.getObjects().at(-1)!.id).toBe(a.id);
    ctl.handleKey({ key: '[' });
    expect(doc.getObjects()[0]!.id).toBe(a.id);
  });

  it('Escape clears the selection, then falls back to the select tool', () => {
    const a = doc.add(rectInput(0, 0));
    ctl.session.select([a.id]);
    tool = 'rectangle';
    ctl.handleKey({ key: 'Escape' });
    expect(ctl.session.selectedIds).toEqual([]);
    expect(tool).toBe('rectangle');
    ctl.handleKey({ key: 'Escape' });
    expect(tool).toBe('select');
    expect(ctl.handleKey({ key: 'Escape' })).toBe(false);
  });
});

describe('cursor and tool behaviour', () => {
  it('picks a cursor from the tool and, for select, from what is under the pointer', () => {
    const a = doc.add(rectInput(100, 100, 200, 100));
    expect(ctl.cursorAt({ x: 600, y: 600 })).toBe('default');
    expect(ctl.cursorAt({ x: 150, y: 150 })).toBe('pointer');
    click(150, 150);
    expect(ctl.cursorAt({ x: 150, y: 150 })).toBe('move');
    expect(ctl.cursorAt({ x: 304, y: 204 })).toBe('nwse-resize');
    expect(ctl.session.isSelected(a.id)).toBe(true);
    tool = 'hand';
    expect(ctl.cursorAt({ x: 0, y: 0 })).toBe('grab');
    tool = 'rectangle';
    expect(ctl.cursorAt({ x: 0, y: 0 })).toBe('crosshair');
    tool = 'text';
    expect(ctl.cursorAt({ x: 0, y: 0 })).toBe('text');
  });

  it('the hand tool never selects or edits', () => {
    doc.add(rectInput(0, 0));
    tool = 'hand';
    click(10, 10);
    expect(ctl.session.selectedIds).toEqual([]);
  });

  it('cancelGesture is safe to call at any time', () => {
    expect(() => ctl.cancelGesture()).not.toThrow();
  });
});

describe('align and distribute', () => {
  it('aligns the selection as one undoable step that other clients would receive as one update', () => {
    const a = doc.add(rectInput(0, 0, 40, 20));
    const b = doc.add(rectInput(100, 50, 60, 20));
    ctl.session.select([a.id, b.id]);
    expect(ctl.align('left')).toBe(true);
    expect(doc.getObject(b.id)!.x).toBe(0);
    doc.undo();
    expect(doc.getObject(b.id)!.x).toBe(100); // a single undo restores everything
    expect(doc.getObject(a.id)!.x).toBe(0);
  });

  it('distributes three objects and reports false when nothing would move', () => {
    const ids = [rectInput(0, 0, 20, 10), rectInput(30, 0, 20, 10), rectInput(200, 0, 20, 10)].map(
      (i) => doc.add(i).id,
    );
    ctl.session.select(ids);
    expect(ctl.distribute('horizontal')).toBe(true);
    expect(doc.getObject(ids[1]!)!.x).toBe(100);
    expect(ctl.distribute('horizontal')).toBe(false);
    ctl.session.select([ids[0]!]);
    expect(ctl.align('top')).toBe(false);
  });
});

describe('selection and history regressions', () => {
  it('drops a selected object that a collaborator deletes, without touching local history', () => {
    const a = doc.add(rectInput(0, 0));
    const b = doc.add(rectInput(200, 0));
    ctl.session.select([a.id, b.id]);
    const remote = new BoardDoc();
    remote.applyUpdate(doc.encodeState());
    let update: Uint8Array | null = null;
    remote.onUpdate((u) => (update = u));
    remote.remove([a.id]);
    doc.applyUpdate(update!, 'remote');
    expect(ctl.session.selectedIds).toEqual([b.id]);
    expect(ctl.selectedObjects().map((o) => o.id)).toEqual([b.id]);
    doc.undo(); // undoes only this client's own add of b, never the remote delete
    expect(doc.has(a.id)).toBe(false);
  });

  it('selection, tool and viewport changes never create undo steps', () => {
    const a = doc.add(rectInput(0, 0));
    ctl.session.select([a.id]);
    ctl.session.clear();
    viewport.set({ x: 50, y: 50, zoom: 2 });
    ctl.cursorAt({ x: 1, y: 1 });
    doc.undo();
    expect(doc.has(a.id)).toBe(false); // exactly one step: the add
    expect(doc.canUndo()).toBe(false);
  });

  it('undo of a delete restores the object; undo of an inspector patch restores its fields', () => {
    const a = doc.add(rectInput(0, 0, 100, 60, '#111111'));
    ctl.session.select([a.id]);
    doc.updateMany([[a.id, { fill: '#222222', x: 5 }]]);
    ctl.deleteSelection();
    expect(doc.has(a.id)).toBe(false);
    expect(ctl.session.selectedIds).toEqual([]);
    doc.undo();
    expect(doc.getObject(a.id)).toMatchObject({ fill: '#222222', x: 5 });
    doc.undo();
    expect(doc.getObject(a.id)).toMatchObject({ fill: '#111111', x: 0 });
  });

  it('ignores operations on a stale (deleted) selection instead of throwing', () => {
    const a = doc.add(rectInput(0, 0));
    ctl.session.select([a.id]);
    doc.remove([a.id]);
    expect(() => ctl.duplicateSelection()).not.toThrow();
    expect(() => ctl.nudge(5, 5)).not.toThrow();
    expect(ctl.align('left')).toBe(false);
    expect(doc.size).toBe(0);
  });
});

describe('palette: colours of new objects', () => {
  const lavender = { stroke: '#8a74e0', fill: '#e0d7ff', stickyColor: '#e0d7ff' };
  let style = { stroke: 'auto', fill: 'transparent', stickyColor: '#fde68a' };

  function withStyle() {
    style = { stroke: 'auto', fill: 'transparent', stickyColor: '#fde68a' };
    doc = new BoardDoc();
    viewport = new ViewportStore();
    viewport.setSize({ width: 1000, height: 800 });
    viewport.set({ x: 0, y: 0, zoom: 1 });
    tool = 'select';
    ctl = new EditorController({
      doc,
      viewport,
      getTool: () => tool,
      requestTool: (t) => (tool = t),
      getStyle: () => style,
    });
  }
  beforeEach(withStyle);

  it('without a palette, new objects keep the original defaults', () => {
    ctl = new EditorController({
      doc,
      viewport,
      getTool: () => tool,
      requestTool: (t) => (tool = t),
    });
    tool = 'rectangle';
    drag([10, 10], [110, 80]);
    expect(doc.getObjects()[0]).toMatchObject({ fill: 'transparent', stroke: 'auto' });
  });

  it('shapes, lines, pen strokes and sticky notes take the active palette', () => {
    style = lavender;
    tool = 'rectangle';
    drag([10, 10], [110, 80]);
    tool = 'ellipse';
    drag([200, 10], [300, 80]);
    tool = 'line';
    drag([10, 200], [200, 200]);
    tool = 'pen';
    drag([10, 300], [200, 320]);
    tool = 'sticky';
    click(600, 500);
    ctl.setEditText('Hi');
    ctl.commitEdit();

    const by = (t: string) => doc.getObjects().find((o) => o.type === t)!;
    expect(by('rectangle')).toMatchObject({ fill: '#e0d7ff', stroke: '#8a74e0' });
    expect(by('ellipse')).toMatchObject({ fill: '#e0d7ff', stroke: '#8a74e0' });
    expect(by('line')).toMatchObject({ stroke: '#8a74e0' });
    expect(by('freehand')).toMatchObject({ stroke: '#8a74e0' });
    expect(by('sticky')).toMatchObject({ color: '#e0d7ff' });
  });

  it('text stays on the theme-following ink in every palette', () => {
    style = lavender;
    tool = 'text';
    click(300, 300);
    ctl.setEditText('Hello');
    ctl.commitEdit();
    expect(doc.getObjects()[0]).toMatchObject({ type: 'text', color: 'auto' });
  });

  it('changing the palette recolours nothing that already exists; only later objects differ', () => {
    tool = 'rectangle';
    drag([10, 10], [110, 80]);
    const before = JSON.stringify(doc.getObjects());

    style = lavender; // the user picks another palette
    expect(JSON.stringify(doc.getObjects())).toBe(before);

    tool = 'rectangle';
    drag([200, 10], [300, 80]);
    const [first, second] = doc.getObjects();
    expect(first).toMatchObject({ fill: 'transparent', stroke: 'auto' });
    expect(second).toMatchObject({ fill: '#e0d7ff', stroke: '#8a74e0' });
    expect(JSON.stringify(doc.getObjects().slice(0, 1))).toBe(JSON.stringify(JSON.parse(before)));
  });

  it('the draft shown while dragging already uses the active palette', () => {
    style = lavender;
    tool = 'rectangle';
    ctl.pointerDown({ x: 100, y: 100 });
    ctl.pointerMove({ x: 200, y: 200 });
    expect(ctl.getRenderState().extra[0]).toMatchObject({ fill: '#e0d7ff', stroke: '#8a74e0' });
    ctl.pointerUp({ x: 200, y: 200 });
  });
});

describe('workspace cards', () => {
  it('double-click opens the referenced project instead of editing text', () => {
    const opened: string[] = [];
    const d = new BoardDoc();
    const v = new ViewportStore();
    v.setSize({ width: 1000, height: 800 });
    v.set({ x: 0, y: 0, zoom: 1 });
    const c = new EditorController({
      doc: d,
      viewport: v,
      getTool: () => 'select',
      requestTool: () => {},
      onOpenProject: (id) => opened.push(id),
    });
    d.add({
      type: 'projectRef',
      x: 100,
      y: 100,
      width: 300,
      height: 200,
      boardId: 'abcdefgh12345678',
      title: 'Roadmap',
    });
    c.doubleClick({ x: 200, y: 200 });
    expect(opened).toEqual(['abcdefgh12345678']);
    c.doubleClick({ x: 900, y: 700 }); // empty space does nothing
    expect(opened).toHaveLength(1);
  });

  it('cards move and resize like any object, as single undo steps', () => {
    const d = new BoardDoc();
    const card = d.add({
      type: 'projectRef',
      x: 0,
      y: 0,
      width: 300,
      height: 200,
      boardId: 'abcdefgh12345678',
      title: 'Roadmap',
    });
    d.clearHistory();
    d.update(card.id, { x: 50, y: 60, width: 400, height: 260 });
    expect(d.getObject(card.id)).toMatchObject({ x: 50, y: 60, width: 400, height: 260 });
    d.undo();
    expect(d.getObject(card.id)).toMatchObject({ x: 0, y: 0, width: 300, height: 200 });
  });
});
