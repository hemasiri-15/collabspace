import type { BoardDoc } from '@collabspace/collaboration';
import {
  createId,
  LIMITS,
  contrastInk,
  normalizeRotation,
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
import {
  DEFAULT_BRUSH,
  normalizeBrush,
  smoothPoints,
  symmetryCopies,
  symmetryGuides,
  withAlpha,
  type BrushSettings,
} from './brush';
import { alignEntries, distributeEntries, type AlignEdge, type DistributeAxis } from './align';
import { EditorSession } from './editorSession';
import { selectionBounds } from './geometry';
import { hitTestAt, objectsInRect } from './hitTest';
import { handleOffset, rotateHandleScreen, HANDLE_SIZE } from './overlay';
import { frameCentre, frameOf, isTransformable, rotationOf } from './rotation';
import {
  isLocked,
  unlocked,
  withGroupMembers,
  groupPatches,
  ungroupPatches,
  remapGroups,
} from './objectState';
import { parseClipboardText, serializeObjects } from './clipboard';
import { measureText } from './text';
import {
  handlePosition,
  anchoredFrame,
  handlesFor,
  mustScaleUniformly,
  resizeRotatedPatch,
  resizeStartBounds,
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
  /** Colours for newly created objects (the active palette). Read at creation time. */
  getStyle?: () => NewObjectStyle;
  /** Workspaces: open the project a card refers to (double-click). */
  onOpenProject?: (boardId: string) => void;
}

export interface NewObjectStyle {
  stroke: string;
  fill: string;
  stickyColor: string;
}

export interface RenderState {
  overrides: ReadonlyMap<string, BoardObject>;
  hiddenIds: ReadonlySet<string>;
  extra: readonly BoardObject[];
  marquee: Rect | null;
  selection: readonly BoardObject[];
  selectionBounds: Rect | null;
  handles: readonly HandleId[];
  /** Symmetry guide lines while the pen is active and symmetry is on. */
  guides: ReadonlyArray<readonly [Point, Point]>;
}

type Entries = Array<[string, BoardObjectPatch]>;

export interface PasteResult {
  ok: boolean;
  count: number;
  message?: string;
}

type Gesture =
  | {
      kind: 'move';
      startScreen: Point;
      startWorld: Point;
      origin: BoardObject[];
      moved: boolean;
      collapseTo: string[] | null;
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
  | {
      kind: 'rotate';
      origin: BoardObject;
      centre: Point;
      startAngle: number;
      startRotation: number;
      patches: Entries;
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
  | { kind: 'pen'; points: Point[]; center: Point; erased: Set<string> }
  | { kind: 'click-create'; tool: 'text' | 'sticky'; at: Point };

const NO_IDS: ReadonlySet<string> = new Set();
const NO_GUIDES: ReadonlyArray<readonly [Point, Point]> = [];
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
  private readonly getStyle: () => NewObjectStyle;

  private gesture: Gesture | null = null;
  private preview: Map<string, BoardObject> = new Map();
  private draft: BoardObject | null = null;
  /** Mirrored / rotated copies of the pen stroke being drawn (symmetry), shown while drawing. */
  private draftExtra: BoardObject[] = [];
  private brush: BrushSettings = DEFAULT_BRUSH;
  private marquee: Rect | null = null;
  private pending: BoardObject | null = null;
  private editText = '';
  private readonly listeners = new Set<() => void>();
  private readonly cleanups: Array<() => void> = [];

  private readonly onOpenProject: ControllerDeps['onOpenProject'];

  constructor(deps: ControllerDeps) {
    this.doc = deps.doc;
    this.viewport = deps.viewport;
    this.getTool = deps.getTool;
    this.requestTool = deps.requestTool;
    this.getStyle = deps.getStyle ?? (() => DEFAULT_STYLE);
    this.onOpenProject = deps.onOpenProject;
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
        this.gesture = {
          kind: 'pen',
          points: [world],
          center: this.symmetryCenter(),
          erased: new Set(),
        };
        if (this.brush.eraser) this.eraseAt(this.gesture, world);
        else this.updatePenDraft(this.gesture);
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
      case 'rotate':
        this.rotateSelection(g, world, !!p.shiftKey);
        break;
      case 'marquee': {
        const rect = rectFromDrag(g.startWorld, world);
        this.marquee = rect;
        const all = this.doc.getObjects();
        const inside = objectsInRect(all, rect).map((o) => o.id);
        // Touching any member selects the whole group.
        this.session.select(withGroupMembers(all, [...g.base, ...inside]));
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
          if (this.brush.eraser) this.eraseAt(g, world);
          else this.updatePenDraft(g);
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
    this.draftExtra = [];
    this.marquee = null;
    this.notify();
  }

  /** Abort the current gesture without touching the document (Escape, lost pointer, pinch start). */
  cancelGesture(): void {
    if (!this.gesture && !this.draft && this.preview.size === 0) return;
    this.gesture = null;
    this.preview = new Map();
    this.draft = null;
    this.draftExtra = [];
    this.marquee = null;
    this.notify();
  }

  get isGesturing(): boolean {
    return this.gesture !== null;
  }

  doubleClick(p: Point): void {
    const tool = this.getTool();
    if (tool !== 'select' && tool !== 'text' && tool !== 'sticky') return;
    const hit = hitTestAt(this.doc.getObjects(), this.toWorld(p), this.tolerance());
    if (hit && hit.type === 'projectRef') {
      this.onOpenProject?.(hit.boardId);
      return;
    }
    if (hit && (hit.type === 'text' || hit.type === 'sticky')) this.startEdit(hit.id);
    else if (hit && hit.groupId && tool === 'select') {
      // Inside a group: a double-click reaches the member under the pointer.
      this.session.select([hit.id]);
    }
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
        if (this.hitRotateHandle(p)) return 'grab';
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
        case 'g':
          return (e.shiftKey ? this.ungroup() : this.group()) || true;
        case 'l':
          this.toggleLock();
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
    this.cancelGesture();
    return this.doc.undo();
  }

  redo(): boolean {
    this.cancelGesture();
    return this.doc.redo();
  }

  selectAll(): void {
    this.session.select(this.doc.getObjects().map((o) => o.id));
  }

  /** Deletes the unlocked part of the selection. Locked objects stay, and stay selected. */
  deleteSelection(): void {
    const ids = unlocked(this.selectedObjects()).map((o) => o.id);
    if (!ids.length) return;
    this.doc.remove(ids);
    this.session.select(this.session.selectedIds.filter((id) => !ids.includes(id)));
  }

  duplicateSelection(offset = 24): void {
    const ids = new Set(this.session.selectedIds);
    const source = this.doc.getObjects().filter((o) => ids.has(o.id));
    if (!source.length) return;
    const copies = remapGroups(
      source.map((o) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id, z, ...rest } = o;
        return { ...rest, x: rest.x + offset, y: rest.y + offset } as NewBoardObject;
      }),
    );
    this.session.select(this.addAll(copies));
  }

  /** Adds objects as one undo step and returns the new ids. The caller has checked the limits. */
  private addAll(objects: readonly NewBoardObject[]): string[] {
    const created: string[] = [];
    this.doc.beginGesture();
    try {
      for (const o of objects) created.push(this.doc.add(o).id);
    } finally {
      this.doc.endGesture();
    }
    return created;
  }

  // ---------------------------------------------------- clipboard, lock, group

  private lastCopy: { sourceIds: Set<string>; pastes: number } | null = null;

  /** The text to put on the clipboard for the selection, or null when nothing can be copied. */
  copySelection(): string | null {
    const sel = this.selectedObjects();
    const text = serializeObjects(sel);
    if (text) this.lastCopy = { sourceIds: new Set(sel.map((o) => o.id)), pastes: 0 };
    return text;
  }

  /** Copy, then delete the unlocked part of the selection. Locked objects are copied but kept. */
  cutSelection(): string | null {
    const text = this.copySelection();
    if (text) this.deleteSelection();
    return text;
  }

  /**
   * Paste clipboard text. Our own payload becomes objects (validated again here), offset from the
   * originals when they are still on this board; any other text becomes a text box in the middle of
   * the view. Pasting never changes what is already on the board, and is one undo step.
   */
  paste(raw: string): PasteResult {
    const parsed = parseClipboardText(raw);
    if (parsed.kind === 'empty') return { ok: false, count: 0, message: 'Nothing to paste.' };
    if (parsed.kind === 'invalid') return { ok: false, count: 0, message: parsed.reason };
    const room = LIMITS.maxObjectsPerBoard - this.doc.getObjects().length;
    const incoming = parsed.kind === 'objects' ? parsed.objects.length : 1;
    if (incoming > room) {
      return {
        ok: false,
        count: 0,
        message: 'This board is full: no room for the pasted objects.',
      };
    }
    try {
      if (parsed.kind === 'text') {
        const size = this.viewport.getSize();
        const centre = screenToWorld(this.viewport.get(), {
          x: size.width / 2,
          y: size.height / 2,
        });
        const box = newTextObject(centre, parsed.text) as Extract<NewBoardObject, { type: 'text' }>;
        const created = this.addAll([
          { ...box, x: centre.x - box.width / 2, y: centre.y - box.height / 2 },
        ]);
        this.session.select(created);
        return { ok: true, count: 1 };
      }
      const onThisBoard = parsed.sourceIds.some((id) => !!this.doc.getObject(id));
      const last = this.lastCopy;
      const again = onThisBoard && last && parsed.sourceIds.every((id) => last.sourceIds.has(id));
      const n = onThisBoard ? (again ? ++last!.pastes : 1) : 0;
      const offset = 24 * (onThisBoard ? Math.max(1, n) : 0);
      const placed = remapGroups(
        parsed.objects.map((o) => ({ ...o, x: o.x + offset, y: o.y + offset }) as NewBoardObject),
      );
      const created = this.addAll(placed);
      this.session.select(created);
      return { ok: true, count: created.length };
    } catch (err) {
      return {
        ok: false,
        count: 0,
        message: err instanceof Error ? err.message : 'Could not paste.',
      };
    }
  }

  /**
   * Place library objects (built around the origin) at the centre of the view as one undo step and
   * select them. Several objects share a new group id so they move together. Refuses when the
   * board has no room, like paste does.
   */
  insertAssets(objects: readonly NewBoardObject[]): PasteResult {
    if (objects.length === 0) return { ok: false, count: 0, message: 'Nothing to add.' };
    const room = LIMITS.maxObjectsPerBoard - this.doc.getObjects().length;
    if (objects.length > room) {
      return { ok: false, count: 0, message: 'This board is full: no room for that asset.' };
    }
    try {
      const size = this.viewport.getSize();
      const c = screenToWorld(this.viewport.get(), { x: size.width / 2, y: size.height / 2 });
      const groupId = objects.length > 1 ? createId() : undefined;
      const placed = objects.map(
        (o) =>
          ({
            ...o,
            x: Math.round(c.x + o.x),
            y: Math.round(c.y + o.y),
            ...(groupId && { groupId }),
          }) as NewBoardObject,
      );
      const created = this.addAll(placed);
      this.session.select(created);
      return { ok: true, count: created.length };
    } catch (err) {
      return {
        ok: false,
        count: 0,
        message: err instanceof Error ? err.message : 'Could not add that asset.',
      };
    }
  }

  /**
   * Apply edits from the property panel. Locked objects are left alone (apart from their lock and
   * group fields), so a stale or crafted patch cannot change something the person locked.
   */
  patch(entries: Entries): void {
    const allowed = entries.filter(([id, change]) => {
      const o = this.doc.getObject(id);
      if (!o) return false;
      return !isLocked(o) || Object.keys(change).every((k) => k === 'locked' || k === 'groupId');
    });
    if (allowed.length) this.doc.updateMany(allowed);
  }

  /** Lock the selection, or unlock it when everything selected is already locked. */
  toggleLock(): boolean {
    const sel = this.selectedObjects();
    if (!sel.length) return false;
    return this.setLocked(!sel.every(isLocked));
  }

  setLocked(locked: boolean): boolean {
    const entries: Entries = this.selectedObjects()
      .filter((o) => isLocked(o) !== locked)
      .map((o) => [o.id, { locked: locked ? true : undefined }]);
    if (!entries.length) return false;
    this.doc.updateMany(entries);
    return true;
  }

  /** Make the selected objects one group (two or more needed). Locked objects can be grouped. */
  group(): boolean {
    const entries = groupPatches(this.selectedObjects());
    if (!entries.length) return false;
    this.doc.updateMany(entries);
    return true;
  }

  /** Dissolve the group(s) of the selection. The objects stay selected. */
  ungroup(): boolean {
    const entries = ungroupPatches(this.doc.getObjects(), this.selectedObjects());
    if (!entries.length) return false;
    this.doc.updateMany(entries);
    return true;
  }

  nudge(dx: number, dy: number): void {
    const entries: Entries = unlocked(this.selectedObjects()).map((o) => [
      o.id,
      translatePatch(o, dx, dy),
    ]);
    this.doc.updateMany(entries);
  }

  /** One undo step; a no-op (returns false) when nothing would move. */
  align(edge: AlignEdge): boolean {
    const sel = this.selectedObjects();
    // The locked ones still define the edge to align to; only the unlocked ones move.
    const movable = new Set(unlocked(sel).map((o) => o.id));
    const entries = alignEntries(sel, edge).filter(([id]) => movable.has(id));
    if (!entries.length) return false;
    this.doc.updateMany(entries);
    return true;
  }

  distribute(axis: DistributeAxis): boolean {
    const sel = this.selectedObjects();
    const movable = new Set(unlocked(sel).map((o) => o.id));
    const entries = distributeEntries(sel, axis).filter(([id]) => movable.has(id));
    if (!entries.length) return false;
    this.doc.updateMany(entries);
    return true;
  }

  arrange(where: 'front' | 'back'): boolean {
    const ids = unlocked(this.selectedObjects()).map((o) => o.id);
    if (!ids.length) return false;
    if (where === 'front') this.doc.bringToFront(ids);
    else this.doc.sendToBack(ids);
    return true;
  }

  // ------------------------------------------------------------ text editing

  startEdit(id: string): void {
    const obj = this.doc.getObject(id);
    if (!obj || (obj.type !== 'text' && obj.type !== 'sticky') || isLocked(obj)) return;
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
    this.editText = text;
  }

  commitEdit(): void {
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
        const deg = rotationOf(obj);
        // A rotated text box grows from its top-left corner as it appears on screen, so that
        // corner stays put when the new size is committed.
        const at = deg === 0 ? null : anchoredFrame(frameOf(obj)!, deg, m.width, m.height, 0, 0);
        this.doc.update(obj.id, {
          text,
          width: m.width,
          height: m.height,
          ...(at ? { x: at.x, y: at.y } : {}),
        });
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
      hiddenIds: editing
        ? new Set([editing.id])
        : this.gesture?.kind === 'pen' && this.gesture.erased.size
          ? this.gesture.erased
          : NO_IDS,
      extra: this.draft ? [this.draft, ...this.draftExtra] : [],
      marquee: this.marquee,
      selection: showChrome ? selection : [],
      selectionBounds: showChrome ? selectionBounds(selection) : null,
      handles: showChrome && !this.gesture?.kind.startsWith('marquee') ? handlesFor(selection) : [],
      guides: this.getTool() === 'pen' ? this.getSymmetryGuides() : NO_GUIDES,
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
      const off = isEndpointHandle(handle)
        ? { x: 0, y: 0 }
        : handleOffset(handle, single ? rotationOf(single) : 0);
      if (Math.hypot(p.x - (s.x + off.x), p.y - (s.y + off.y)) <= HANDLE_HIT_PX) {
        return { handle, world: handlePosition(handle, bounds, single) };
      }
    }
    return null;
  }

  /** The single selected object whose rotate handle is under the pointer, if any. */
  private hitRotateHandle(p: Point): BoardObject | null {
    if (this.session.getSnapshot().editing) return null;
    const sel = this.selectedObjects();
    const only = sel.length === 1 ? sel[0]! : null;
    if (!only || isLocked(only) || !isTransformable(only)) return null;
    const at = rotateHandleScreen(this.viewport.get(), only);
    if (!at) return null;
    return Math.hypot(p.x - at.x, p.y - at.y) <= HANDLE_SIZE / 2 + 5 ? only : null;
  }

  private rotateSelection(
    g: Extract<Gesture, { kind: 'rotate' }>,
    world: Point,
    snap: boolean,
  ): void {
    const angle = Math.atan2(world.y - g.centre.y, world.x - g.centre.x);
    let deg = g.startRotation + ((angle - g.startAngle) * 180) / Math.PI;
    if (snap) deg = Math.round(deg / 15) * 15;
    const next = normalizeRotation(deg);
    // Back to exactly upright means no field at all, the same shape as a legacy object.
    g.patches = [[g.origin.id, { rotation: next === 0 ? undefined : next }]];
    this.setPreview([g.origin], g.patches);
  }

  private downSelect(p: PointerInput, world: Point): void {
    const turning = this.hitRotateHandle(p);
    if (turning) {
      const centre = frameCentre(frameOf(turning)!);
      this.gesture = {
        kind: 'rotate',
        origin: turning,
        centre,
        startAngle: Math.atan2(world.y - centre.y, world.x - centre.x),
        startRotation: rotationOf(turning),
        patches: [],
      };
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
        startBounds: resizeStartBounds(origin)!,
        origin,
        patches: [],
        grab,
      };
      return;
    }
    const hit = hitTestAt(this.doc.getObjects(), world, this.tolerance());
    if (hit) {
      const all = this.doc.getObjects();
      const members = withGroupMembers(all, [hit.id]);
      if (p.shiftKey) {
        // Shift adds or removes a whole group at once.
        const on = this.session.isSelected(hit.id);
        this.session.select(
          on
            ? this.session.selectedIds.filter((id) => !members.includes(id))
            : [...this.session.selectedIds, ...members],
        );
        return;
      }
      const wasSelected = this.session.isSelected(hit.id);
      if (!wasSelected) this.session.select(members);
      this.gesture = {
        kind: 'move',
        startScreen: p,
        startWorld: world,
        // Locked objects stay put even when they are part of what is being dragged.
        origin: unlocked(this.selectedObjects()),
        moved: false,
        // Clicking (not dragging) one member of a multi-selection narrows to it (or to its group).
        collapseTo:
          wasSelected && this.session.selectedIds.length > members.length ? members : null,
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
    if (p.shiftKey) {
      if (Math.abs(dx) >= Math.abs(dy)) dy = 0;
      else dx = 0;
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
      const options = { keepAspect: shift || onlyText || mustScaleUniformly(g.origin) };
      const only = g.origin[0]!;
      if (g.origin.length === 1 && rotationOf(only) !== 0) {
        // One rotated object: resize in its own axes, keeping the opposite anchor fixed.
        g.patches = [[only.id, resizeRotatedPatch(only, g.handle, world, options)]];
      } else {
        const next = resizeRect(g.startBounds, g.handle, world, options);
        g.patches = g.origin.map((o) => [o.id, scaleObjectPatch(o, g.startBounds, next)]);
      }
    }
    this.setPreview(g.origin, g.patches);
  }

  private setPreview(origin: BoardObject[], patches: Entries): void {
    const byId = new Map(patches);
    this.preview = new Map(origin.map((o) => [o.id, { ...o, ...byId.get(o.id) } as BoardObject]));
  }

  private commit(g: Gesture): void {
    switch (g.kind) {
      case 'move':
        if (g.moved) this.doc.updateMany(g.patches);
        else if (g.collapseTo) this.session.select(g.collapseTo);
        break;
      case 'resize':
      case 'rotate':
        if (g.patches.length) this.doc.updateMany(g.patches);
        break;
      case 'marquee':
        break;
      case 'create':
        this.commitShape(g);
        break;
      case 'pen':
        this.commitPen(g);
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

  private commitPen(g: Extract<Gesture, { kind: 'pen' }>): void {
    if (this.brush.eraser) {
      if (g.erased.size) this.doc.remove([...g.erased]);
      return;
    }
    const strokes = this.penStrokes(g, true);
    if (strokes.length === 0) return;
    const room = LIMITS.maxObjectsPerBoard - this.doc.getObjects().length;
    if (strokes.length > room) {
      throw new Error('This board is full: no room for that stroke.');
    }
    const groupId = strokes.length > 1 ? createId() : undefined;
    const ids = this.addAll(
      strokes.map((s) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id, z, ...rest } = s;
        return { ...rest, ...(groupId && { groupId }) } as NewBoardObject;
      }),
    );
    this.session.select(ids);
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
        : newStickyObject(
            {
              x: g.at.x - DEFAULT_STYLE.stickySize.width / 2,
              y: g.at.y - DEFAULT_STYLE.stickySize.height / 2,
            },
            '',
            this.getStyle().stickyColor,
          );
    this.pending = { ...base, id: createId(), z: 0 } as BoardObject;
    this.editText = '';
    this.session.select([]);
    this.session.setEditing({ id: this.pending.id, isNew: true });
  }

  private boxObject(tool: 'rectangle' | 'ellipse', r: Rect): BoardObject {
    const style = this.getStyle();
    const common = {
      id: DRAFT_ID,
      z: 0,
      ...r,
      fill: style.fill,
      stroke: style.stroke,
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
      stroke: this.getStyle().stroke,
      strokeWidth: DEFAULT_STYLE.strokeWidth,
    };
  }

  /** The pen stroke(s) for a gesture: the drawn one plus its symmetry copies. */
  private penStrokes(g: Extract<Gesture, { kind: 'pen' }>, final: boolean): BoardObject[] {
    const b = this.brush;
    const zoom = this.viewport.get().zoom;
    let pts = g.points;
    if (final && pts.length > 1) {
      pts = smoothPoints(pts, b.smoothing);
      pts = simplifyPath(pts, (0.6 + b.smoothing * 1.2) / zoom);
    }
    const all = [pts, ...symmetryCopies(pts, b.symmetry, g.center, b.radialCount)];
    return all.map((p) => ({
      id: DRAFT_ID,
      z: 0,
      type: 'freehand' as const,
      ...toFreehandGeometry(p),
      stroke: withAlpha(this.penInk(), b.opacity),
      strokeWidth: b.width,
    })) as BoardObject[];
  }

  /**
   * The colour to draw with. The default stroke is the theme-adaptive 'auto' ink, which cannot
   * carry alpha; a translucent brush therefore uses the page's contrast ink, or indigo on an open board.
   */
  private penInk(): string {
    const stroke = this.getStyle().stroke;
    if (this.brush.opacity >= 1 || stroke !== 'auto') return stroke;
    const page = this.doc.getPage();
    return page ? contrastInk(page.background) : '#6366f1';
  }

  private updatePenDraft(g: Extract<Gesture, { kind: 'pen' }>): void {
    const [first, ...rest] = this.penStrokes(g, false);
    this.draft = first ?? null;
    this.draftExtra = rest;
  }

  /** Eraser: mark the unlocked freehand strokes under the pointer; they are removed on release. */
  private eraseAt(g: Extract<Gesture, { kind: 'pen' }>, world: Point): void {
    const tol = this.brush.width / 2 + this.tolerance();
    for (const o of this.doc.getObjects()) {
      if (o.type !== 'freehand' || isLocked(o) || g.erased.has(o.id)) continue;
      if (hitTestAt([o], world, tol)) g.erased.add(o.id);
    }
  }

  // ---------------------------------------------------------------- brush

  getBrush(): BrushSettings {
    return this.brush;
  }

  setBrush(next: Partial<BrushSettings>): void {
    this.brush = normalizeBrush({ ...this.brush, ...next });
    this.notify();
  }

  /** Where symmetry mirrors about: the page centre, or the middle of the view on an open board. */
  private symmetryCenter(): Point {
    const page = this.doc.getPage();
    if (page) return { x: page.width / 2, y: page.height / 2 };
    const size = this.viewport.getSize();
    const c = screenToWorld(this.viewport.get(), { x: size.width / 2, y: size.height / 2 });
    return { x: Math.round(c.x), y: Math.round(c.y) };
  }

  /** Guide lines for the current symmetry mode, in world units (empty when off). */
  getSymmetryGuides(): Array<[Point, Point]> {
    if (this.brush.symmetry === 'off') return [];
    const page = this.doc.getPage();
    const extent = page ? Math.max(page.width, page.height) : 4000;
    return symmetryGuides(
      this.brush.symmetry,
      this.symmetryCenter(),
      extent,
      this.brush.radialCount,
    );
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
