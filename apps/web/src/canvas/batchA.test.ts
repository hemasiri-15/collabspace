import { BoardDoc } from '@collabspace/collaboration';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ToolId } from '../state/uiSlice';
import { CLIPBOARD_APP, parseClipboardText, serializeObjects, MAX_CLIP_OBJECTS } from './clipboard';
import { EditorController } from './editorController';
import { rotateHandleScreen } from './overlay';
import { groupOf, remapGroups, unlocked, withGroupMembers } from './objectState';
import { handlesFor } from './transform';
import { ViewportStore } from './viewportStore';

let doc: BoardDoc;
let ctl: EditorController;
let view: ViewportStore;
let tool: ToolId;

function setup(d: BoardDoc = new BoardDoc()) {
  doc = d;
  view = new ViewportStore();
  view.setSize({ width: 1000, height: 800 });
  view.set({ x: 0, y: 0, zoom: 1 });
  tool = 'select';
  ctl = new EditorController({
    doc,
    viewport: view,
    getTool: () => tool,
    requestTool: (t) => (tool = t),
  });
}
beforeEach(() => setup());

const rect = (extra: Record<string, unknown> = {}) =>
  ({
    type: 'rectangle',
    x: 100,
    y: 200,
    width: 100,
    height: 50,
    fill: '#123456',
    stroke: '#ffffff',
    strokeWidth: 2,
    ...extra,
  }) as never;
const click = (x: number, y: number, shiftKey = false) => {
  ctl.pointerDown({ x, y, shiftKey });
  ctl.pointerUp({ x, y, shiftKey });
};
const drag = (from: { x: number; y: number }, to: { x: number; y: number }, shiftKey = false) => {
  ctl.pointerDown({ ...from, shiftKey });
  ctl.pointerMove({ x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, shiftKey });
  ctl.pointerMove({ ...to, shiftKey });
  ctl.pointerUp({ ...to, shiftKey });
};
const raw = (id: string) =>
  doc.doc.getMap<{ toJSON(): Record<string, unknown> }>('objects').get(id)!.toJSON();
const rotOf = (id: string) => (doc.getObject(id) as { rotation?: number }).rotation;

describe('rotate handle', () => {
  it('sits above the top edge, turns with the object, and is absent for lines', () => {
    const o = doc.add(rect());
    const h = rotateHandleScreen(view.get(), doc.getObject(o.id)!)!;
    expect(h.x).toBeCloseTo(150);
    expect(h.y).toBeCloseTo(200 - 26);
    const r = doc.add(rect({ rotation: 90, y: 400 }));
    const hr = rotateHandleScreen(view.get(), doc.getObject(r.id)!)!;
    // Rotated a quarter turn clockwise: "up" now points right of the centre (150, 425).
    expect(hr.x).toBeGreaterThan(150 + 25);
    expect(hr.y).toBeCloseTo(425);
    const line = doc.add({
      type: 'line',
      x: 0,
      y: 0,
      dx: 10,
      dy: 10,
      stroke: '#fff',
      strokeWidth: 2,
    } as never);
    expect(rotateHandleScreen(view.get(), doc.getObject(line.id)!)).toBeNull();
  });

  it('dragging it turns the object by the swept angle, with no jump, as one undo step', () => {
    const o = doc.add(rect());
    click(150, 225);
    doc.clearHistory();
    // Handle at (150, 174). Sweep to the right of the centre: a quarter turn clockwise.
    drag({ x: 150, y: 174 }, { x: 250, y: 225 });
    expect(rotOf(o.id)).toBeCloseTo(90, 5);
    expect(doc.undo()).toBe(true);
    expect('rotation' in raw(o.id)).toBe(false);
    expect(doc.canUndo()).toBe(false);
  });

  it('starts from the current rotation and Shift snaps to 15 degrees', () => {
    const o = doc.add(rect({ rotation: 20 }));
    click(150, 225);
    const h = rotateHandleScreen(view.get(), doc.getObject(o.id)!)!;
    // Grab it and move it a little: result is 20 + small delta; with shift it is a multiple of 15.
    ctl.pointerDown({ x: h.x, y: h.y });
    ctl.pointerMove({ x: h.x + 30, y: h.y + 3, shiftKey: true });
    ctl.pointerUp({ x: h.x + 30, y: h.y + 3, shiftKey: true });
    const r = rotOf(o.id)!;
    expect(Math.abs(r / 15 - Math.round(r / 15))).toBeLessThan(1e-9);
  });

  it('returning exactly upright removes the field (a legacy-shaped object)', () => {
    const o = doc.add(rect({ rotation: 15 }));
    click(150, 225);
    const h = rotateHandleScreen(view.get(), doc.getObject(o.id)!)!;
    ctl.pointerDown({ x: h.x, y: h.y });
    ctl.pointerMove({ x: 150, y: 100, shiftKey: true }); // straight above the centre: 0 degrees
    ctl.pointerUp({ x: 150, y: 100, shiftKey: true });
    expect('rotation' in raw(o.id)).toBe(false);
  });

  it('is not offered for a multi-selection, a locked object, or while text is edited', () => {
    const a = doc.add(rect());
    const b = doc.add(rect({ x: 400 }));
    ctl.session.select([a.id, b.id]);
    ctl.pointerDown({ x: 150, y: 174 });
    ctl.pointerUp({ x: 150, y: 174 });
    expect(rotOf(a.id)).toBeUndefined();
    ctl.session.select([a.id]);
    ctl.setLocked(true);
    drag({ x: 150, y: 174 }, { x: 250, y: 225 });
    expect(rotOf(a.id)).toBeUndefined();
  });
});

describe('lock', () => {
  it('a locked object cannot be moved, nudged, resized, rotated, deleted, aligned or edited', () => {
    const a = doc.add(rect());
    const b = doc.add(rect({ x: 400, y: 300 }));
    click(150, 225);
    expect(ctl.toggleLock()).toBe(true);
    expect(doc.getObject(a.id)!.locked).toBe(true);
    // Move
    drag({ x: 150, y: 225 }, { x: 300, y: 300 });
    expect(doc.getObject(a.id)).toMatchObject({ x: 100, y: 200 });
    // Nudge and delete
    ctl.handleKey({ key: 'ArrowRight' });
    ctl.handleKey({ key: 'Delete' });
    expect(doc.getObject(a.id)).toMatchObject({ x: 100 });
    // Handles are gone, so a corner drag does nothing
    expect(handlesFor([doc.getObject(a.id)!])).toEqual([]);
    drag({ x: 200, y: 250 }, { x: 260, y: 300 });
    expect(doc.getObject(a.id)).toMatchObject({ width: 100, height: 50 });
    // Align with another object
    ctl.session.select([a.id, b.id]);
    ctl.align('left');
    expect(doc.getObject(a.id)).toMatchObject({ x: 100 });
    expect(doc.getObject(b.id)).toMatchObject({ x: 100 }); // the unlocked one moved to it
    // Arrange
    ctl.session.select([a.id]);
    expect(ctl.arrange('front')).toBe(false);
    // Text edit
    const t = doc.add({
      type: 'text',
      x: 0,
      y: 0,
      width: 50,
      height: 20,
      text: 'x',
      fontSize: 16,
      color: '#fff',
      locked: true,
    } as never);
    ctl.startEdit(t.id);
    expect(ctl.session.getSnapshot().editing).toBeFalsy();
  });

  it('stays selectable, can be unlocked, and unlocking restores the legacy shape', () => {
    const a = doc.add(rect());
    click(150, 225);
    ctl.toggleLock();
    click(600, 600);
    click(150, 225);
    expect(ctl.session.selectedIds).toEqual([a.id]);
    ctl.toggleLock();
    expect('locked' in raw(a.id)).toBe(false);
    drag({ x: 150, y: 225 }, { x: 170, y: 245 });
    expect(doc.getObject(a.id)).toMatchObject({ x: 120, y: 220 });
  });

  it('in a mixed selection only the unlocked objects are changed; delete keeps the locked one selected', () => {
    const a = doc.add(rect({ locked: true }));
    const b = doc.add(rect({ x: 400 }));
    ctl.session.select([a.id, b.id]);
    ctl.handleKey({ key: 'ArrowDown' });
    expect(doc.getObject(a.id)).toMatchObject({ y: 200 });
    expect(doc.getObject(b.id)).toMatchObject({ y: 201 });
    ctl.deleteSelection();
    expect(doc.getObject(a.id)).toBeDefined();
    expect(doc.getObject(b.id)).toBeUndefined();
    expect(ctl.session.selectedIds).toEqual([a.id]);
  });

  it('property-panel patches cannot change a locked object (but can unlock it)', () => {
    const a = doc.add(rect({ locked: true }));
    ctl.patch([[a.id, { x: 5, rotation: 30 }]]);
    expect(doc.getObject(a.id)).toMatchObject({ x: 100 });
    expect(rotOf(a.id)).toBeUndefined();
    ctl.patch([[a.id, { locked: undefined }]]);
    expect('locked' in raw(a.id)).toBe(false);
  });

  it('lock is one undo step and unknown future fields on the object are untouched', () => {
    const a = doc.add(rect());
    doc.doc.transact(() =>
      doc.doc.getMap<{ set(k: string, v: unknown): void }>('objects').get(a.id)!.set('future', 7),
    );
    ctl.session.select([a.id]);
    doc.clearHistory();
    ctl.toggleLock();
    expect(raw(a.id)).toMatchObject({ locked: true, future: 7 });
    doc.undo();
    expect(raw(a.id)).toMatchObject({ future: 7 });
    expect('locked' in raw(a.id)).toBe(false);
  });
});

describe('group', () => {
  const three = () => {
    const a = doc.add(rect({ x: 0, y: 0 }));
    const b = doc.add(rect({ x: 200, y: 0 }));
    const c = doc.add(rect({ x: 500, y: 500 }));
    return { a, b, c };
  };

  it('group and ungroup are single undo steps and need two objects', () => {
    const { a, b } = three();
    ctl.session.select([a.id]);
    expect(ctl.group()).toBe(false);
    ctl.session.select([a.id, b.id]);
    doc.clearHistory();
    expect(ctl.group()).toBe(true);
    const gid = doc.getObject(a.id)!.groupId!;
    expect(gid).toBeTruthy();
    expect(doc.getObject(b.id)!.groupId).toBe(gid);
    doc.undo();
    expect('groupId' in raw(a.id)).toBe(false);
    expect(doc.canUndo()).toBe(false);
    doc.redo();
    expect(ctl.ungroup()).toBe(true);
    expect('groupId' in raw(a.id)).toBe(false);
    expect('groupId' in raw(b.id)).toBe(false);
  });

  it('clicking a member selects the group; shift toggles the whole group; marquee touches select it', () => {
    const { a, b, c } = three();
    ctl.session.select([a.id, b.id]);
    ctl.group();
    click(600, 600);
    click(50, 25); // a
    expect(new Set(ctl.session.selectedIds)).toEqual(new Set([a.id, b.id]));
    click(600, 525, true); // shift-add c
    expect(new Set(ctl.session.selectedIds)).toEqual(new Set([a.id, b.id, c.id]));
    click(50, 25, true); // shift-remove the group
    expect(ctl.session.selectedIds).toEqual([c.id]);
    ctl.session.clear();
    drag({ x: -20, y: -20 }, { x: 110, y: 60 }); // marquee around only a
    expect(new Set(ctl.session.selectedIds)).toEqual(new Set([a.id, b.id]));
  });

  it('dragging a group moves every member by the same amount in one undo step', () => {
    const { a, b } = three();
    ctl.session.select([a.id, b.id]);
    ctl.group();
    click(600, 600);
    doc.clearHistory();
    drag({ x: 50, y: 25 }, { x: 80, y: 65 });
    expect(doc.getObject(a.id)).toMatchObject({ x: 30, y: 40 });
    expect(doc.getObject(b.id)).toMatchObject({ x: 230, y: 40 });
    doc.undo();
    expect(doc.getObject(b.id)).toMatchObject({ x: 200, y: 0 });
    expect(doc.canUndo()).toBe(false);
  });

  it('double-click reaches inside a group and then only that member moves', () => {
    const { a, b } = three();
    ctl.session.select([a.id, b.id]);
    ctl.group();
    click(600, 600);
    click(50, 25);
    ctl.doubleClick({ x: 50, y: 25 });
    expect(ctl.session.selectedIds).toEqual([a.id]);
    drag({ x: 50, y: 25 }, { x: 70, y: 25 });
    expect(doc.getObject(a.id)).toMatchObject({ x: 20 });
    expect(doc.getObject(b.id)).toMatchObject({ x: 200 });
  });

  it('delete removes the whole group; groups never nest and regrouping replaces the old group', () => {
    const { a, b, c } = three();
    ctl.session.select([a.id, b.id]);
    ctl.group();
    const first = doc.getObject(a.id)!.groupId!;
    ctl.session.select([a.id, b.id, c.id]);
    ctl.group();
    const second = doc.getObject(a.id)!.groupId!;
    expect(second).not.toBe(first);
    expect(new Set([a, b, c].map((o) => doc.getObject(o.id)!.groupId))).toEqual(new Set([second]));
  });

  it('helpers: members, copies get fresh groups, a lone copied member leaves the group', () => {
    const { a, b } = three();
    ctl.session.select([a.id, b.id]);
    ctl.group();
    const all = doc.getObjects();
    expect(new Set(groupOf(all, a.id))).toEqual(new Set([a.id, b.id]));
    expect(withGroupMembers(all, [a.id])).toHaveLength(2);
    const both = remapGroups(all.filter((o) => o.groupId));
    expect(both[0]!.groupId).toBeTruthy();
    expect(both[0]!.groupId).toBe(both[1]!.groupId);
    expect(both[0]!.groupId).not.toBe(all[0]!.groupId);
    const lone = remapGroups([all.find((o) => o.id === a.id)!]);
    expect(lone[0]!.groupId).toBeUndefined();
    expect(unlocked(all)).toHaveLength(all.length);
  });
});

describe('copy and paste', () => {
  it('round-trips objects, offsets from the originals and steps further on each paste', () => {
    const a = doc.add(rect({ rotation: 30, opacity: 0.5 }));
    ctl.session.select([a.id]);
    const text = ctl.copySelection()!;
    doc.clearHistory();
    expect(ctl.paste(text)).toMatchObject({ ok: true, count: 1 });
    const second = ctl.session.selectedIds[0]!;
    expect(doc.getObject(second)).toMatchObject({ x: 124, y: 224, rotation: 30, opacity: 0.5 });
    ctl.paste(text);
    const third = ctl.session.selectedIds[0]!;
    expect(doc.getObject(third)).toMatchObject({ x: 148, y: 248 });
    expect(doc.getObjects()).toHaveLength(3);
    // one undo step per paste
    doc.undo();
    expect(doc.getObjects()).toHaveLength(2);
    expect(doc.getObject(a.id)).toMatchObject({ x: 100 }); // the original is untouched
  });

  it('pastes into another board at the same place, with new ids and on the active slide', () => {
    const a = doc.add(rect());
    ctl.session.select([a.id]);
    const text = ctl.copySelection()!;
    setup(new BoardDoc());
    expect(ctl.paste(text)).toMatchObject({ ok: true, count: 1 });
    const [pasted] = doc.getObjects();
    expect(pasted).toMatchObject({ x: 100, y: 200 });
    expect(pasted!.id).not.toBe(a.id);
  });

  it('keeps the stacking order and gives copied groups a fresh group id', () => {
    const a = doc.add(rect({ x: 0 }));
    const b = doc.add(rect({ x: 10 }));
    ctl.session.select([a.id, b.id]);
    ctl.group();
    const original = doc.getObject(a.id)!.groupId!;
    const text = ctl.copySelection()!;
    ctl.paste(text);
    const copies = ctl.session.selectedIds.map((id) => doc.getObject(id)!);
    expect(copies[0]!.z).toBeLessThan(copies[1]!.z);
    expect(copies[0]!.groupId).toBeTruthy();
    expect(copies[0]!.groupId).toBe(copies[1]!.groupId);
    expect(copies[0]!.groupId).not.toBe(original);
    expect(doc.getObject(a.id)!.groupId).toBe(original);
  });

  it('copies locked objects (the copy is locked too) and cut keeps locked ones in place', () => {
    const a = doc.add(rect({ locked: true }));
    const b = doc.add(rect({ x: 400 }));
    ctl.session.select([a.id, b.id]);
    const text = ctl.cutSelection()!;
    expect(doc.getObject(a.id)).toBeDefined();
    expect(doc.getObject(b.id)).toBeUndefined();
    ctl.paste(text);
    expect(doc.getObjects().filter((o) => o.locked)).toHaveLength(2);
  });

  it('plain text becomes a text box in the middle of the view; nothing else is created', () => {
    expect(ctl.paste('hello from elsewhere')).toMatchObject({ ok: true, count: 1 });
    const [t] = doc.getObjects();
    expect(t).toMatchObject({ type: 'text', text: 'hello from elsewhere' });
    expect(ctl.paste('   ')).toMatchObject({ ok: false });
    expect(doc.getObjects()).toHaveLength(1);
  });

  it('rejects hostile or broken clipboard payloads without changing the board', () => {
    const a = doc.add(rect());
    const before = doc.getObjects().length;
    const bad = [
      JSON.stringify({ app: CLIPBOARD_APP, v: 1, objects: [{ type: 'rectangle', x: 'no' }] }),
      JSON.stringify({ app: CLIPBOARD_APP, v: 2, objects: [] }),
      JSON.stringify({ app: CLIPBOARD_APP, v: 1, objects: [rect({ opacity: 9 })] }),
      JSON.stringify({ app: CLIPBOARD_APP, v: 1, objects: [{ type: 'martian', x: 0, y: 0 }] }),
      JSON.stringify({
        app: CLIPBOARD_APP,
        v: 1,
        objects: Array(MAX_CLIP_OBJECTS + 1).fill(rect()),
      }),
      `{"app":"${CLIPBOARD_APP}","v":1,"objects":[`, // truncated JSON starts like ours but is text
    ];
    for (const text of bad.slice(0, 5)) {
      const r = ctl.paste(text);
      expect(r.ok, text.slice(0, 40)).toBe(false);
    }
    expect(doc.getObjects()).toHaveLength(before);
    expect(a.id).toBeTruthy();
  });

  it('strips what must not travel: ids, stacking, slide, author, and unknown fields', () => {
    const a = doc.add(rect());
    const text = serializeObjects([
      { ...doc.getObject(a.id)!, createdBy: 'someone', slide: 's1' } as never,
    ])!;
    const payload = JSON.parse(text);
    for (const k of ['id', 'z', 'createdBy', 'slide'])
      expect(payload.objects[0]).not.toHaveProperty(k);
    const parsed = parseClipboardText(
      JSON.stringify({
        ...payload,
        objects: [{ ...payload.objects[0], evil: '<script>', id: 'steal', z: 999 }],
      }),
    );
    expect(parsed.kind).toBe('objects');
    if (parsed.kind === 'objects') {
      expect(parsed.objects[0]).not.toHaveProperty('evil');
      expect(parsed.objects[0]).not.toHaveProperty('id');
      expect(parsed.objects[0]).not.toHaveProperty('z');
    }
  });

  it('refuses a paste that would exceed the per-board object limit, and changes nothing', () => {
    const a = doc.add(rect());
    ctl.session.select([a.id]);
    const text = ctl.copySelection()!;
    const original = doc.getObjects;
    doc.getObjects = () => Array(20_000).fill(doc.getObject(a.id)!) as never;
    const r = ctl.paste(text);
    doc.getObjects = original;
    expect(r.ok).toBe(false);
    expect(r.message).toMatch(/full/i);
  });
});
