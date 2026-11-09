import type { BoardDoc } from '@collabspace/collaboration';
import {
  createId,
  LIMITS,
  type BoardObject,
  type BoardObjectPatch,
  type NewBoardObject,
} from '@collabspace/shared';
import type { ToolId } from '../state/uiSlice';
import {
  DEFAULT_STYLE,
  lineFromDrag,
  newStickyObject,
  newTextObject,
  rectFromDrag,
  simplifyPath,
  toFreehandGeometry,
} from './drawing';
import { alignEntries, distributeEntries, type AlignEdge, type DistributeAxis } from './align';
import { EditorSession } from './editorSession';
import { geometryBounds, selectionBounds } from './geometry';
import { findAlignmentSnap, type AlignmentGuide } from './snap';
import { hitTestAt, objectsInRect } from './hitTest';
import { handleOffset } from './overlay';
import { measureText } from './text';
import {
  handlePosition,
  handlesFor,
  isEndpointHandle,
  moveEndpointPatch,
  resizeRect,
  scaleObjectPatch,
  translatePatch,
  type HandleId,
} from './transform';
import { screenToWorld, worldToScreen, type Point, type Rect } from './viewport';
import type { ViewportStore } from './viewportStore';

export const HIT_SLOP_PX = 6;
export const HANDLE_HIT_PX = 10;
export const DRAG_THRESHOLD_PX = 3;
export const CLICK_CREATE_THRESHOLD_PX = 4;
const DRAFT_ID = 'draft';
const MAX_PEN_POINTS = LIMITS.maxFreehandCoords / 2 - 1;

export interface PointerInput extends Point {
  shiftKey?: boolean;
  altKey?: boolean;
}

export interface KeyInput {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  shiftKey?: boolean;
  altKey?: boolean;
}

export interface ControllerDeps {
  doc: BoardDoc;
  viewport: ViewportStore;
  getTool: () => ToolId;
  requestTool: (tool: ToolId) => void;
  session?: EditorSession;
}

export interface RenderState {
  overrides: ReadonlyMap<string, BoardObject>;
  hiddenIds: ReadonlySet<string>;
  extra: readonly BoardObject[];
  marquee: Rect | null;
  selection: readonly BoardObject[];
  selectionBounds: Rect | null;
  handles: readonly HandleId[];
  guides: readonly AlignmentGuide[];
}

type Entries = Array<[string, BoardObjectPatch]>;

type Gesture =
  | {
      kind: 'move';
      startScreen: Point;
      startWorld: Point;
      origin: BoardObject[];
      moved: boolean;
      collapseTo: string | null;
      patches: Entries;
    }
  | {
      kind: 'resize';
      handle: HandleId;
      startBounds: Rect;
      origin: BoardObject[];
      patches: Entries;
      grab: Point;
    }
  | { kind: 'marquee'; startWorld: Point; base: string[] }
  | {
      kind: 'create';
      tool: 'rectangle' | 'ellipse' | 'line' | 'arrow';
      startScreen: Point;
      start: Point;
      current: Point;
      shift: boolean;
      alt: boolean;
      screenDist: number;
    }
  | { kind: 'pen'; points: Point[] }
  | { kind: 'click-create'; tool: 'text' | 'sticky'; at: Point };

const NO_IDS: ReadonlySet<string> = new Set();
const NO_PREVIEW: ReadonlyMap<string, BoardObject> = new Map();

/**
 * All pointer and keyboard editing behaviour, free of DOM and React so it can be unit tested
 * against a real BoardDoc.
 *
 * Model: while a gesture is in progress nothing is written to the document. Moves, resizes and
 * new shapes live in a transient preview that the renderer draws. Pointer-up commits ONE
 * transaction, so a gesture is exactly one undo step, Escape cancels cleanly, and (in later
 * stages) collaborators never see half-finished drags.
 */
export class EditorController {
  readonly session: EditorSession;
  private readonly doc: BoardDoc;
  private readonly viewport: ViewportStore;
  private readonly getTool: () => ToolId;
  private readonly requestTool: (tool: ToolId) => void;

  private gesture: Gesture | null = null;
  private preview: Map<string, BoardObject> = new Map();
  private draft: BoardObject | null = null;
  private marquee: Rect | null = null;
  private guides: AlignmentGuide[] = [];
  private pending: BoardObject | null = null;
  private editText = '';
  private readOnly = false;
  private readonly listeners = new Set<() => void>();
  private readonly cleanups: Array<() => void> = [];

  constructor(deps: ControllerDeps) {
    this.doc = deps.doc;
    this.viewport = deps.viewport;
    this.getTool = deps.getTool;
    this.requestTool = deps.requestTool;
    this.session = deps.session ?? new EditorSession();
    this.cleanups.push(
      this.session.subscribe(() => this.notify()),
      // Undo, redo, deletes and (later) remote edits can remove selected objects.
      this.doc.subscribe(() => this.session.prune((id) => this.doc.has(id))),
    );
  }

  dispose(): void {
    this.cleanups.forEach((c) => c());
    this.listeners.clear();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  // ------------------------------------------------------------ pointer input

  pointerDown(p: PointerInput): void {
    if (this.readOnly && this.getTool() !== 'select') return;
    if (this.session.getSnapshot().editing) {
      this.commitEdit();
      // The click that ends an edit only ends the edit. (Committing may also request a tool
      // change that React has not applied yet, so acting on the stale tool here would, for
      // example, start a second sticky note.) Selecting something else still works in one click.
      if (this.getTool() !== 'select') return;
    }
    const world = this.toWorld(p);
    switch (this.getTool()) {
      case 'select':
        this.downSelect(p, world);
        break;
      case 'rectangle':
      case 'ellipse':
      case 'line':
      case 'arrow': {
        const tool = this.getTool() as 'rectangle' | 'ellipse' | 'line' | 'arrow';
        this.gesture = {
          kind: 'create',
          tool,
          startScreen: p,
          start: world,
          current: world,
          shift: !!p.shiftKey,
          alt: !!p.altKey,
          screenDist: 0,
        };
        break;
      }
      case 'pen':
        this.gesture = { kind: 'pen', points: [world] };
        this.draft = this.penDraft([world]);
        break;
      case 'text':
      case 'sticky':
        // Created on pointer-up so the new text box is not blurred by this same click.
        this.gesture = {
          kind: 'click-create',
          tool: this.getTool() as 'text' | 'sticky',
          at: world,
        };
        break;
      case 'hand':
        break;
    }
    this.notify();
  }

  pointerMove(p: PointerInput): void {
    const g = this.gesture;
    if (!g) return;
    const world = this.toWorld(p);
    switch (g.kind) {
      case 'move':
        this.moveSelection(g, p, world);
        break;
      case 'resize':
        this.resizeSelection(g, { x: world.x - g.grab.x, y: world.y - g.grab.y }, !!p.shiftKey);
        break;
      case 'marquee': {
        const rect = rectFromDrag(g.startWorld, world);
        this.marquee = rect;
        const inside = objectsInRect(this.doc.getObjects(), rect).map((o) => o.id);
        this.session.select([...g.base, ...inside]);
        break;
      }
      case 'create':
        g.current = world;
        g.shift = !!p.shiftKey;
        g.alt = !!p.altKey;
        g.screenDist = Math.hypot(p.x - g.startScreen.x, p.y - g.startScreen.y);
        this.draft = this.shapeDraft(g);
        break;
      case 'pen': {
        const last = g.points[g.points.length - 1]!;
        const minStep = 1.5 / this.viewport.get().zoom;
        if (
          Math.hypot(world.x - last.x, world.y - last.y) >= minStep &&
          g.points.length < MAX_PEN_POINTS
        ) {
          g.points.push(world);
          this.draft = this.penDraft(g.points);
        }
        break;
      }
      case 'click-create':
        break;
    }
    this.notify();
  }

  pointerUp(p: PointerInput): void {
    const g = this.gesture;
    if (!g) return;
    if (g.kind !== 'click-create') this.pointerMove(p);
    this.gesture = null;
    try {
      this.commit(g);
    } catch (err) {
      // An invalid result (e.g. a limit was exceeded) must never break the editor: drop the gesture.
      console.warn('Gesture discarded:', err);
    }
    this.preview = new Map();
    this.draft = null;
    this.marquee = null;
    this.guides = [];
    this.notify();
  }

  /** Abort the current gesture without touching the document (Escape, lost pointer, pinch start). */
  cancelGesture(): void {
    if (!this.gesture && !this.draft && this.preview.size === 0) return;
    this.gesture = null;
    this.preview = new Map();
    this.draft = null;
    this.marquee = null;
    this.guides = [];
    this.notify();
  }

  get isGesturing(): boolean {
    return this.gesture !== null;
  }

  get isReadOnly(): boolean {
    return this.readOnly;
  }

  setReadOnly(readOnly: boolean): void {
    if (this.readOnly === readOnly) return;
    this.readOnly = readOnly;
    if (readOnly) {
      this.cancelGesture();
      this.cancelEdit();
    }
    this.notify();
  }

  doubleClick(p: Point): void {
    if (this.readOnly) return;
    const tool = this.getTool();
    if (tool !== 'select' && tool !== 'text' && tool !== 'sticky') return;
    const hit = hitTestAt(this.doc.getObjects(), this.toWorld(p), this.tolerance());
    if (hit && (hit.type === 'text' || hit.type === 'sticky')) this.startEdit(hit.id);
  }

  /** Cursor for the pointer position (only the select tool depends on what is underneath). */
  cursorAt(p: Point): string {
    switch (this.getTool()) {
      case 'hand':
        return 'grab';
      case 'text':
        return 'text';
      case 'rectangle':
      case 'ellipse':
      case 'line':
      case 'arrow':
      case 'pen':
      case 'sticky':
        return 'crosshair';
      case 'select': {
        const handle = this.hitHandle(p);
        if (handle) return handleCursor(handle);
        const hit = hitTestAt(this.doc.getObjects(), this.toWorld(p), this.tolerance());
        return hit ? (this.session.isSelected(hit.id) ? 'move' : 'pointer') : 'default';
      }
    }
  }

  // ----------------------------------------------------------------- keyboard

  /** Returns true when the key was handled (the caller should preventDefault). */
  handleKey(e: KeyInput): boolean {
    if (this.session.getSnapshot().editing) return false; // the text box owns the keyboard
    const mod = !!(e.ctrlKey || e.metaKey);
    const key = e.key.length === 1 ? e.key.toLowerCase() : e.key;

    if (mod) {
      switch (key) {
        case 'z':
          return e.shiftKey ? this.redo() || true : this.undo() || true;
        case 'y':
          return this.redo() || true;
        case 'a':
          this.selectAll();
          return true;
        case 'd':
          this.duplicateSelection();
          return true;
        default:
          return false;
      }
    }

    switch (key) {
      case 'Escape':
        if (this.gesture) this.cancelGesture();
        else if (this.session.selectedIds.length) this.session.clear();
        else if (this.getTool() !== 'select') this.requestTool('select');
        else return false;
        return true;
      case 'Delete':
      case 'Backspace':
        if (!this.session.selectedIds.length) return false;
        this.deleteSelection();
        return true;
      case 'Enter': {
        const sel = this.selectedObjects();
        if (sel.length === 1 && (sel[0]!.type === 'text' || sel[0]!.type === 'sticky')) {
          this.startEdit(sel[0]!.id);
          return true;
        }
        return false;
      }
      case 'ArrowLeft':
      case 'ArrowRight':
      case 'ArrowUp':
      case 'ArrowDown': {
        if (!this.session.selectedIds.length) return false;
        const step = e.shiftKey ? 10 : 1;
        this.nudge(
          key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0,
          key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0,
        );
        return true;
      }
      case ']':
        return this.arrange('front');
      case '[':
        return this.arrange('back');
      default:
        return false;
    }
  }

  // ----------------------------------------------------------------- commands

  undo(): boolean {
    if (this.readOnly) return false;
    this.cancelGesture();
    return this.doc.undo();
  }

  redo(): boolean {
    if (this.readOnly) return false;
    this.cancelGesture();
    return this.doc.redo();
  }

  selectAll(): void {
    this.session.select(this.doc.getObjects().map((o) => o.id));
  }

  deleteSelection(): void {
    if (this.readOnly) return;
    const ids = [...this.session.selectedIds];
    if (!ids.length) return;
    this.doc.remove(ids);
    this.session.clear();
  }

  duplicateSelection(offset = 24): void {
    if (this.readOnly) return;
    const ids = new Set(this.session.selectedIds);
    const source = this.doc.getObjects().filter((o) => ids.has(o.id));
    if (!source.length) return;
    const created: string[] = [];
    this.doc.beginGesture(); // one undo step for the whole duplicate
    try {
      for (const o of source) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id, z, ...rest } = o;
        const copy = this.doc.add({
          ...rest,
          x: rest.x + offset,
          y: rest.y + offset,
        } as NewBoardObject);
        created.push(copy.id);
      }
    } finally {
      this.doc.endGesture();
    }
    this.session.select(created);
  }

  nudge(dx: number, dy: number): void {
    if (this.readOnly) return;
    const entries: Entries = this.selectedObjects().map((o) => [o.id, translatePatch(o, dx, dy)]);
    this.doc.updateMany(entries);
  }

  /** One undo step; a no-op (returns false) when nothing would move. */
  align(edge: AlignEdge): boolean {
    if (this.readOnly) return false;
    const entries = alignEntries(this.selectedObjects(), edge);
    if (!entries.length) return false;
    this.doc.updateMany(entries);
    return true;
  }

  distribute(axis: DistributeAxis): boolean {
    if (this.readOnly) return false;
    const entries = distributeEntries(this.selectedObjects(), axis);
    if (!entries.length) return false;
    this.doc.updateMany(entries);
    return true;
  }

  arrange(where: 'front' | 'back'): boolean {
    if (this.readOnly) return false;
    const ids = [...this.session.selectedIds];
    if (!ids.length) return false;
    if (where === 'front') this.doc.bringToFront(ids);
    else this.doc.sendToBack(ids);
    return true;
  }

  // ------------------------------------------------------------ text editing

  startEdit(id: string): void {
    if (this.readOnly) return;
    const obj = this.doc.getObject(id);
    if (!obj || (obj.type !== 'text' && obj.type !== 'sticky')) return;
    this.cancelGesture();
    this.pending = null;
    this.editText = obj.text;
    this.session.select([id]);
    this.session.setEditing({ id, isNew: false });
  }

  /** The object shown in the text overlay: the pending draft for new objects, else the stored one. */
  getEditingObject(): BoardObject | null {
    const editing = this.session.getSnapshot().editing;
    if (!editing) return null;
    return editing.isNew ? this.pending : (this.doc.getObject(editing.id) ?? null);
  }

  getEditText(): string {
    return this.editText;
  }

  setEditText(text: string): void {
    if (this.readOnly) return;
    this.editText = text;
  }

  commitEdit(): void {
    if (this.readOnly) {
      this.cancelEdit();
      return;
    }
    const editing = this.session.getSnapshot().editing;
    if (!editing) return;
    const text = this.editText.slice(0, LIMITS.maxTextLength);
    const pending = this.pending;
    this.pending = null;
    this.session.setEditing(null);

    if (editing.isNew) {
      if (pending && !(pending.type === 'text' && text.trim() === '')) {
        const { id: _id, z: _z, ...rest } = pending;
        const size = pending.type === 'text' ? measureText(text, pending.fontSize) : {};
        const created = this.doc.add({ ...rest, ...size, text } as NewBoardObject, {
          id: pending.id,
        });
        this.session.select([created.id]);
      }
      this.requestTool('select');
      return;
    }

    const obj = this.doc.getObject(editing.id);
    if (!obj) return;
    if (obj.type === 'text') {
      if (text.trim() === '') this.doc.remove([obj.id]);
      else {
        const m = measureText(text, obj.fontSize);
        this.doc.update(obj.id, { text, width: m.width, height: m.height });
      }
    } else if (obj.type === 'sticky') {
      this.doc.update(obj.id, { text });
    }
  }

  cancelEdit(): void {
    const editing = this.session.getSnapshot().editing;
    if (!editing) return;
    const wasNew = editing.isNew;
    this.pending = null;
    this.session.setEditing(null);
    if (wasNew) this.requestTool('select');
  }

  // ---------------------------------------------------------------- rendering

  selectedObjects(): BoardObject[] {
    const out: BoardObject[] = [];
    for (const id of this.session.selectedIds) {
      const o = this.preview.get(id) ?? this.doc.getObject(id);
      if (o) out.push(o);
    }
    return out;
  }

  getRenderState(): RenderState {
    const editing = this.session.getSnapshot().editing;
    const selection = this.selectedObjects();
    const showChrome = !editing && !(this.gesture && this.gesture.kind === 'create');
    return {
      overrides: this.preview.size ? this.preview : NO_PREVIEW,
      hiddenIds: editing ? new Set([editing.id]) : NO_IDS,
      extra: this.draft ? [this.draft] : [],
      marquee: this.marquee,
      selection: showChrome ? selection : [],
      selectionBounds: showChrome ? selectionBounds(selection) : null,
      handles: showChrome && !this.gesture?.kind.startsWith('marquee') ? handlesFor(selection) : [],
      guides: this.guides,
    };
  }

  // ---------------------------------------------------------------- internals

  private notify(): void {
    this.listeners.forEach((l) => l());
  }

  private toWorld(p: Point): Point {
    return screenToWorld(this.viewport.get(), p);
  }

  private tolerance(): number {
    return HIT_SLOP_PX / this.viewport.get().zoom;
  }

  private hitHandle(p: Point): HandleId | null {
    return this.findHandle(p)?.handle ?? null;
  }

  private findHandle(p: Point): { handle: HandleId; world: Point } | null {
    const sel = this.selectedObjects();
    const bounds = selectionBounds(sel);
    if (!bounds || this.session.getSnapshot().editing) return null;
    const single = sel.length === 1 ? sel[0] : undefined;
    const vp = this.viewport.get();
    for (const handle of handlesFor(sel)) {
      const s = worldToScreen(vp, handlePosition(handle, bounds, single));
      const off = isEndpointHandle(handle) ? { x: 0, y: 0 } : handleOffset(handle);
      if (Math.hypot(p.x - (s.x + off.x), p.y - (s.y + off.y)) <= HANDLE_HIT_PX) {
        return { handle, world: handlePosition(handle, bounds, single) };
      }
    }
    return null;
  }

  private downSelect(p: PointerInput, world: Point): void {
    if (this.readOnly) {
      const hit = hitTestAt(this.doc.getObjects(), world, this.tolerance());
      if (hit) {
        if (p.shiftKey) this.session.toggle(hit.id);
        else this.session.select([hit.id]);
      } else if (!p.shiftKey) {
        this.session.clear();
      }
      this.notify();
      return;
    }
    const grabbed = this.findHandle(p);
    if (grabbed) {
      const origin = this.selectedObjects();
      // Remember where on the handle the pointer landed so the edge does not jump by that offset.
      const grab = { x: world.x - grabbed.world.x, y: world.y - grabbed.world.y };
      this.gesture = {
        kind: 'resize',
        handle: grabbed.handle,
        startBounds: selectionBounds(origin)!,
        origin,
        patches: [],
        grab,
      };
      return;
    }
    const hit = hitTestAt(this.doc.getObjects(), world, this.tolerance());
    if (hit) {
      if (p.shiftKey) {
        this.session.toggle(hit.id);
        return;
      }
      const wasSelected = this.session.isSelected(hit.id);
      if (!wasSelected) this.session.select([hit.id]);
      this.gesture = {
        kind: 'move',
        startScreen: p,
        startWorld: world,
        origin: this.selectedObjects(),
        moved: false,
        // Clicking (not dragging) one member of a multi-selection narrows to it.
        collapseTo: wasSelected && this.session.selectedIds.length > 1 ? hit.id : null,
        patches: [],
      };
      return;
    }
    const base = p.shiftKey ? [...this.session.selectedIds] : [];
    if (!p.shiftKey) this.session.clear();
    this.gesture = { kind: 'marquee', startWorld: world, base };
  }

  private moveSelection(
    g: Extract<Gesture, { kind: 'move' }>,
    p: PointerInput,
    world: Point,
  ): void {
    if (!g.moved && Math.hypot(p.x - g.startScreen.x, p.y - g.startScreen.y) < DRAG_THRESHOLD_PX)
      return;
    g.moved = true;
    let dx = world.x - g.startWorld.x;
    let dy = world.y - g.startWorld.y;
    let snapX = true;
    let snapY = true;
    if (p.shiftKey) {
      if (Math.abs(dx) >= Math.abs(dy)) {
        dy = 0;
        snapY = false;
      } else {
        dx = 0;
        snapX = false;
      }
    }
    const bounds = selectionBounds(g.origin);
    this.guides = [];
    if (bounds) {
      const selectedIds = new Set(g.origin.map((o) => o.id));
      const targets = this.doc
        .getObjects()
        .filter((o) => !selectedIds.has(o.id))
        .map(geometryBounds);
      const destination = { ...bounds, x: bounds.x + dx, y: bounds.y + dy };
      const snap = findAlignmentSnap(destination, targets, 8 / this.viewport.get().zoom, {
        x: snapX,
        y: snapY,
      });
      dx += snap.dx;
      dy += snap.dy;
      this.guides = snap.guides;
    }
    g.patches = g.origin.map((o) => [o.id, translatePatch(o, dx, dy)]);
    this.setPreview(g.origin, g.patches);
  }

  private resizeSelection(
    g: Extract<Gesture, { kind: 'resize' }>,
    world: Point,
    shift: boolean,
  ): void {
    if (isEndpointHandle(g.handle)) {
      const o = g.origin[0];
      if (!o || (o.type !== 'line' && o.type !== 'arrow')) return;
      g.patches = [[o.id, moveEndpointPatch(o, g.handle, world, shift)]];
    } else {
      const onlyText = g.origin.length === 1 && g.origin[0]!.type === 'text';
      const next = resizeRect(g.startBounds, g.handle, world, { keepAspect: shift || onlyText });
      g.patches = g.origin.map((o) => [o.id, scaleObjectPatch(o, g.startBounds, next)]);
    }
    this.setPreview(g.origin, g.patches);
  }

  private setPreview(origin: BoardObject[], patches: Entries): void {
    const byId = new Map(patches);
    this.preview = new Map(origin.map((o) => [o.id, { ...o, ...byId.get(o.id) } as BoardObject]));
  }

  private commit(g: Gesture): void {
    if (this.readOnly && g.kind !== 'marquee') return;
    switch (g.kind) {
      case 'move':
        if (g.moved) this.doc.updateMany(g.patches);
        else if (g.collapseTo) this.session.select([g.collapseTo]);
        break;
      case 'resize':
        if (g.patches.length) this.doc.updateMany(g.patches);
        break;
      case 'marquee':
        break;
      case 'create':
        this.commitShape(g);
        break;
      case 'pen':
        this.commitPen(g.points);
        break;
      case 'click-create':
        this.beginNew(g);
        break;
    }
  }

  private commitShape(g: Extract<Gesture, { kind: 'create' }>): void {
    const isBox = g.tool === 'rectangle' || g.tool === 'ellipse';
    let obj: BoardObject | null;
    if (g.screenDist < CLICK_CREATE_THRESHOLD_PX) {
      if (!isBox) return; // a click is not a line
      const { width, height } = DEFAULT_STYLE.clickShapeSize;
      obj = this.boxObject(g.tool as 'rectangle' | 'ellipse', {
        x: g.start.x - width / 2,
        y: g.start.y - height / 2,
        width,
        height,
      });
    } else {
      obj = this.draft;
      const minWorld = 2 / this.viewport.get().zoom;
      if (
        obj &&
        isBox &&
        ((obj as { width: number }).width < minWorld ||
          (obj as { height: number }).height < minWorld)
      )
        obj = null;
    }
    if (!obj) return;
    this.addAndSelect(obj);
    this.requestTool('select');
  }

  private commitPen(points: Point[]): void {
    const eps = 0.6 / this.viewport.get().zoom;
    const geometry = toFreehandGeometry(points.length > 1 ? simplifyPath(points, eps) : points);
    this.addAndSelect({
      id: DRAFT_ID,
      z: 0,
      type: 'freehand',
      ...geometry,
      stroke: DEFAULT_STYLE.stroke,
      strokeWidth: DEFAULT_STYLE.strokeWidth,
    });
    // The pen stays active so several strokes can be drawn in a row.
  }

  private addAndSelect(obj: BoardObject): void {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, z, ...rest } = obj;
    const created = this.doc.add(rest as NewBoardObject);
    this.session.select([created.id]);
  }

  private beginNew(g: Extract<Gesture, { kind: 'click-create' }>): void {
    const existing = hitTestAt(this.doc.getObjects(), g.at, this.tolerance());
    if (existing && (existing.type === 'text' || existing.type === 'sticky')) {
      this.startEdit(existing.id);
      return;
    }
    const base =
      g.tool === 'text'
        ? newTextObject(g.at)
        : newStickyObject({
            x: g.at.x - DEFAULT_STYLE.stickySize.width / 2,
            y: g.at.y - DEFAULT_STYLE.stickySize.height / 2,
          });
    this.pending = { ...base, id: createId(), z: 0 } as BoardObject;
    this.editText = '';
    this.session.select([]);
    this.session.setEditing({ id: this.pending.id, isNew: true });
  }

  private boxObject(tool: 'rectangle' | 'ellipse', r: Rect): BoardObject {
    const common = {
      id: DRAFT_ID,
      z: 0,
      ...r,
      fill: DEFAULT_STYLE.fill,
      stroke: DEFAULT_STYLE.stroke,
      strokeWidth: DEFAULT_STYLE.strokeWidth,
    };
    return tool === 'rectangle'
      ? { ...common, type: 'rectangle', radius: DEFAULT_STYLE.radius }
      : { ...common, type: 'ellipse' };
  }

  private shapeDraft(g: Extract<Gesture, { kind: 'create' }>): BoardObject | null {
    const mods = { shift: g.shift, alt: g.alt };
    if (g.tool === 'rectangle' || g.tool === 'ellipse') {
      const r = rectFromDrag(g.start, g.current, mods);
      return r.width < 1 && r.height < 1 ? null : this.boxObject(g.tool, r);
    }
    const { dx, dy } = lineFromDrag(g.start, g.current, mods);
    if (dx === 0 && dy === 0) return null;
    return {
      id: DRAFT_ID,
      z: 0,
      type: g.tool,
      x: g.start.x,
      y: g.start.y,
      dx,
      dy,
      stroke: DEFAULT_STYLE.stroke,
      strokeWidth: DEFAULT_STYLE.strokeWidth,
    };
  }

  private penDraft(points: Point[]): BoardObject {
    return {
      id: DRAFT_ID,
      z: 0,
      type: 'freehand',
      ...toFreehandGeometry(points),
      stroke: DEFAULT_STYLE.stroke,
      strokeWidth: DEFAULT_STYLE.strokeWidth,
    };
  }
}

export function handleCursor(handle: HandleId): string {
  switch (handle) {
    case 'nw':
    case 'se':
      return 'nwse-resize';
    case 'ne':
    case 'sw':
      return 'nesw-resize';
    case 'n':
    case 's':
      return 'ns-resize';
    case 'e':
    case 'w':
      return 'ew-resize';
    default:
      return 'crosshair';
  }
}
