import * as Y from 'yjs';
import {
  normalizeRotation,
  createId,
  foreignObjectBytes,
  LIMITS,
  MAX_SLIDES,
  parseBoardObject,
  parsePageSpec,
  parseAnimationSpec,
  DEFAULT_ANIMATION,
  type AnimationSpec,
  type BoardObject,
  type BoardObjectPatch,
  type NewBoardObject,
  type PageSpec,
} from '@collabspace/shared';

/** Transaction origin for edits made by this client. Only these are undoable. */
export const LOCAL_ORIGIN = 'local-edit';
/** Transaction origin for updates received from the network or storage. */
export const REMOTE_ORIGIN = 'remote';
/** Transaction origin for server-side clean-up of invalid content. */
export const REPAIR_ORIGIN = 'repair';

type ObjectMap = Y.Map<unknown>;

/** A document-wide limit: total object count, or preserved unknown-type data. */
export type LimitBreach = 'objects' | 'foreign';

/**
 * The shared board document.
 *
 * Ownership rule: this class is the ONLY writer of board objects. The canvas, inspector and
 * keyboard handlers call its methods; the transport layer only moves opaque Yjs updates in and
 * out through `applyUpdate` / the Y.Doc `update` event. No second protocol mutates objects.
 *
 * Layout: `objects` is a Y.Map<id, Y.Map<field, value>>. Each field is its own CRDT register,
 * so concurrent edits to different fields of one object both survive. Concurrent edits to the
 * same field converge deterministically (Yjs picks the same winner on every replica).
 *
 * Besides objects the document may carry two small structures used by the other project kinds:
 * `meta.page` (a design's or deck's page size and background) and `slides` (a deck's ordered slide
 * ids). Whiteboards have neither, and documents written before they existed open unchanged. Both
 * are part of the same CRDT and undo history as objects, so they sync and undo like any edit.
 *
 * Reads go through a plain-object cache that is rebuilt incrementally from Yjs change events and
 * validated with the shared zod schema, so malformed remote data never reaches the renderer.
 */
/**
 * Every local write goes through `add` or `updateMany`, so this is where rotation is brought to its
 * canonical form, (-180, 180]. Equivalent angles are then stored identically (370 and 10 are both
 * 10), so concurrent edits and exports never disagree about them. Values that are not finite
 * numbers are left alone for validation to reject; `undefined` (reset) is kept.
 */
function canonicalRotation<T extends object>(value: T): T {
  const r = (value as { rotation?: unknown }).rotation;
  if (typeof r !== 'number' || !Number.isFinite(r)) return value;
  const n = normalizeRotation(r);
  return n === r ? value : { ...value, rotation: n };
}

export class BoardDoc {
  readonly doc: Y.Doc;
  private readonly ownsDoc: boolean;
  private readonly objects: Y.Map<ObjectMap>;
  private readonly meta: Y.Map<unknown>;
  private readonly slides: Y.Array<string>;
  private readonly undoManager: Y.UndoManager;
  /** Local view filter (never synced): when set, reads and new objects are scoped to this slide. */
  private activeSlide: string | null = null;
  private pageCache: PageSpec | null | undefined;
  private animationCache: AnimationSpec | undefined;
  private slideIdsCache: readonly string[] | null = null;

  private readonly cache = new Map<string, BoardObject>();
  private sortedCache: readonly BoardObject[] | null = null;
  private version = 0;
  private gestureDepth = 0;

  private readonly listeners = new Set<() => void>();
  private readonly historyListeners = new Set<() => void>();

  /** Ids whose stored data failed validation (kept for diagnostics). */
  readonly invalidIds = new Set<string>();
  /**
   * Ids of objects whose `type` this build does not know (written by a newer build). They are
   * preserved untouched in the document but are not in `getObjects()`, so nothing here draws,
   * selects or edits them. Unlike `invalidIds` they are never purged. Their total number and size
   * are bounded instead: `foreignLimitsExceeded()` tells the caller to REFUSE the document.
   */
  readonly foreignIds = new Set<string>();
  private readonly foreignSizes = new Map<string, number>();
  private foreignTotal = 0;

  constructor(doc?: Y.Doc) {
    this.ownsDoc = !doc;
    this.doc = doc ?? new Y.Doc();
    this.objects = this.doc.getMap<ObjectMap>('objects');
    this.meta = this.doc.getMap<unknown>('meta');
    this.slides = this.doc.getArray<string>('slides');

    for (const id of this.objects.keys()) this.refresh(id);

    this.objects.observeDeep(this.onObjectsChanged);
    this.meta.observe(this.onStructureChanged);
    this.slides.observe(this.onStructureChanged);

    this.undoManager = new Y.UndoManager([this.objects, this.meta, this.slides], {
      trackedOrigins: new Set([LOCAL_ORIGIN]),
      // Grouping is explicit: every discrete mutation (or gesture) is one undo step.
      captureTimeout: Number.MAX_SAFE_INTEGER,
    });
    const notifyHistory = () => this.historyListeners.forEach((l) => l());
    this.undoManager.on('stack-item-added', notifyHistory);
    this.undoManager.on('stack-item-popped', notifyHistory);
    this.undoManager.on('stack-cleared', notifyHistory);
  }

  // ---------------------------------------------------------------- reading

  /**
   * Objects in paint order (z ascending, id as tie-breaker). The array is stable until a change.
   * With an active slide this is only that slide's objects; otherwise everything.
   */
  getObjects(): readonly BoardObject[] {
    if (!this.sortedCache) {
      const active = this.activeSlide;
      this.sortedCache = [...this.cache.values()]
        .filter((o) => active === null || o.slide === active)
        .sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    }
    return this.sortedCache;
  }

  getObject(id: string): BoardObject | undefined {
    return this.cache.get(id);
  }

  has(id: string): boolean {
    return this.cache.has(id);
  }

  get size(): number {
    return this.cache.size;
  }

  /** Monotonic counter, bumped on every change. Suitable as a useSyncExternalStore snapshot. */
  getVersion(): number {
    return this.version;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // ---------------------------------------------------------------- writing

  /** Create an object on top of the stack. Throws if the object fails validation. */
  add(input: NewBoardObject, options: { id?: string } = {}): BoardObject {
    const id = options.id ?? createId();
    const slide = input.slide ?? this.activeSlide ?? undefined;
    const candidate = canonicalRotation({
      ...input,
      ...(slide ? { slide } : {}),
      id,
      z: this.maxZ() + 1,
    });
    const parsed = parseBoardObject(candidate);
    if (!parsed) throw new Error(`Invalid ${input.type} object`);

    this.localChange(() => {
      const map = new Y.Map<unknown>();
      this.objects.set(id, map);
      writeFields(map, parsed);
    });
    return parsed;
  }

  /** Apply a partial update to one object. Throws if the result would be invalid. */
  update(id: string, patch: BoardObjectPatch): void {
    this.updateMany([[id, patch]]);
  }

  /** Apply several updates as a single transaction (one network update, one undo step). */
  updateMany(entries: ReadonlyArray<readonly [string, BoardObjectPatch]>): void {
    const prepared: Array<{ map: ObjectMap; changes: Array<[string, unknown]> }> = [];

    for (const [id, patch] of entries) {
      const current = this.cache.get(id);
      const map = this.objects.get(id);
      if (!current || !map) continue;

      const changes: Array<[string, unknown]> = [];
      for (const [key, value] of Object.entries(canonicalRotation(patch))) {
        if (key === 'id' || key === 'type') continue;
        if (isEqual((current as Record<string, unknown>)[key], value)) continue;
        changes.push([key, value]);
      }
      if (changes.length === 0) continue;

      const next = { ...current, ...Object.fromEntries(changes) };
      for (const [key, value] of changes)
        if (value === undefined) delete (next as Record<string, unknown>)[key];
      if (!parseBoardObject(next)) throw new Error(`Invalid update for ${current.type} ${id}`);

      prepared.push({ map, changes });
    }
    if (prepared.length === 0) return;

    this.localChange(() => {
      for (const { map, changes } of prepared) {
        for (const [key, value] of changes) {
          if (value === undefined) map.delete(key);
          else map.set(key, value);
        }
      }
    });
  }

  remove(ids: readonly string[]): void {
    const existing = ids.filter((id) => this.objects.has(id));
    if (existing.length === 0) return;
    this.localChange(() => {
      for (const id of existing) this.objects.delete(id);
    });
  }

  /**
   * Remove objects whose stored data fails validation and return their ids. Used by the server
   * so malformed content from an untrusted client is deleted for everyone (as a normal CRDT
   * delete) instead of lingering. Not undoable: it uses the `repair` origin.
   *
   * Objects of an unknown type (`foreignIds`) are never removed here, however many there are: a
   * valid object is not deleted to satisfy a limit. See `foreignLimitsExceeded`.
   */
  purgeInvalid(): string[] {
    const bad = [...this.invalidIds];
    if (bad.length === 0) return bad;
    this.doc.transact(() => {
      for (const id of bad) this.objects.delete(id);
    }, REPAIR_ORIGIN);
    return bad;
  }

  /** Total size in bytes of the preserved unknown-type objects (UTF-8 JSON). */
  get foreignBytes(): number {
    return this.foreignTotal;
  }

  /**
   * Objects in the whole document: recognised objects on every slide plus preserved unknown-type
   * ones. Not the active-slide view of `getObjects()`. Objects that fail validation are not counted
   * (they are purged).
   */
  get totalObjects(): number {
    return this.cache.size + this.foreignIds.size;
  }

  /** True when the preserved unknown-type objects are more numerous or larger than the limits allow. */
  foreignLimitsExceeded(): boolean {
    return (
      this.foreignIds.size > LIMITS.maxForeignObjects || this.foreignTotal > LIMITS.maxForeignBytes
    );
  }

  /** Which document-wide limit this document is over, if any. Nothing is ever trimmed to fix it. */
  limitBreach(): LimitBreach | null {
    if (this.totalObjects > LIMITS.maxObjectsPerBoard) return 'objects';
    if (this.foreignLimitsExceeded()) return 'foreign';
    return null;
  }

  /**
   * Would applying `update` push this document over a limit, and make it bigger than it is now?
   * Answered on a scratch copy (this document and the update are merged there), so nothing here
   * changes: the caller can refuse the update before it touches, broadcasts or persists anything.
   * A document that is already over a limit (after a merge) may still shrink: only growth is refused.
   */
  wouldBreakLimits(update: Uint8Array): LimitBreach | null {
    const scratch = new BoardDoc();
    try {
      scratch.applyUpdate(this.encodeState(), 'scratch');
      scratch.applyUpdate(update, 'scratch');
      const breach = scratch.limitBreach();
      if (breach === 'objects') return scratch.totalObjects > this.totalObjects ? breach : null;
      if (breach === 'foreign') {
        const grew =
          scratch.foreignTotal > this.foreignTotal ||
          scratch.foreignIds.size > this.foreignIds.size;
        return grew ? breach : null;
      }
      return null;
    } finally {
      scratch.destroy();
    }
  }

  /**
   * A cheap, conservative test for "could this update take the document over a limit?", used to
   * decide whether the exact (and expensive) `wouldBreakLimits` is needed. It reads the update's own
   * structure and never builds a copy of the document, so ordinary edits cost almost nothing even on
   * a 20,000-object board. `false` means the update provably cannot breach a limit; `true` only means
   * it might. It throws for bytes Yjs cannot decode, like `applyUpdate`.
   *
   * What can grow a limit: a new (or replaced) object at the top level of `objects`; a change of an
   * object's `type` (a recognised object becoming an unknown-type one); an edit inside a preserved
   * unknown-type object; and updates that wait on, or complete, other updates (pending structs).
   */
  mayBreakLimits(update: Uint8Array): boolean {
    if (this.hasPendingUpdates()) return true;
    const store = this.doc.store;
    const known = (id: Y.ID) => Y.getState(store, id.client) > id.clock;
    let topLevel = 0;
    for (const struct of Y.decodeUpdate(update).structs) {
      if (!(struct instanceof Y.Item)) return true; // gaps and the like: cannot reason about them
      // Where this item lands. A decoded item names its parent only when it has no neighbours (the
      // root key, or the id of the item that owns it); an edit of an existing field or object has
      // neighbours instead, so look at the item it follows.
      let atTopLevel = false; // directly in `objects`: a new or replacement object
      let objectKey: string | null = null; // set when it is a field of the object stored under it
      let field: string | null = null;
      const parent = struct.parent as unknown;
      if (parent === 'objects') {
        atTopLevel = true;
      } else if (typeof parent === 'object' && parent !== null && 'client' in parent) {
        const id = parent as Y.ID;
        if (!known(id)) continue; // fields of an object created by this same update (counted there)
        const owner = Y.getItem(store, id) as Y.Item;
        if (owner.parent === this.objects) objectKey = owner.parentSub;
        field = struct.parentSub;
      } else if (parent === null) {
        const next = struct.origin ?? struct.rightOrigin;
        if (!next || !known(next)) return true;
        const sibling = Y.getItem(store, next) as Y.Item;
        if (sibling.parent === this.objects) {
          atTopLevel = true;
        } else {
          const holder = (sibling.parent as { _item?: Y.Item | null })._item;
          if (holder && holder.parent === this.objects) objectKey = holder.parentSub;
          field = sibling.parentSub;
        }
      } else {
        return true;
      }
      if (atTopLevel) {
        if (struct.content instanceof Y.ContentType) topLevel++;
      } else if (objectKey !== null) {
        // A field of an existing object. `type` decides whether it is recognised; a preserved
        // object's size is itself a limit.
        if (field === 'type' || this.foreignIds.has(objectKey)) return true;
      }
    }
    return (
      this.totalObjects + topLevel > LIMITS.maxObjectsPerBoard ||
      this.foreignIds.size + topLevel > LIMITS.maxForeignObjects ||
      this.foreignTotal + topLevel * LIMITS.maxForeignObjectBytes > LIMITS.maxForeignBytes
    );
  }

  /** True while updates that depend on something not yet received are waiting inside the document. */
  hasPendingUpdates(): boolean {
    return this.doc.store.pendingStructs !== null || this.doc.store.pendingDs !== null;
  }

  bringToFront(ids: readonly string[]): void {
    this.restack(ids, 'front');
  }

  sendToBack(ids: readonly string[]): void {
    this.restack(ids, 'back');
  }

  // ------------------------------------------------------------ page and slides

  /** The page of a design or deck, or null for a whiteboard (or if the stored value is invalid). */
  getPage(): PageSpec | null {
    if (this.pageCache === undefined) this.pageCache = parsePageSpec(this.meta.get('page'));
    return this.pageCache;
  }

  /** Set the page size/background. Throws if the spec is invalid. One undo step. */
  setPage(page: PageSpec): void {
    const parsed = parsePageSpec(page);
    if (!parsed) throw new Error('Invalid page specification');
    this.localChange(() => this.meta.set('page', parsed));
  }

  /** Animation timing (frame rate, loop, per-frame durations). Defaults when never set or invalid. */
  getAnimation(): AnimationSpec {
    if (!this.animationCache) {
      this.animationCache = parseAnimationSpec(this.meta.get('animation')) ?? DEFAULT_ANIMATION;
    }
    return this.animationCache;
  }

  /**
   * Set the animation timing. Timings for slides that no longer exist are dropped so the stored
   * value stays bounded. Throws if the spec is invalid. One undo step.
   */
  setAnimation(spec: AnimationSpec): void {
    const live = new Set(this.getSlideIds());
    const frameMs = Object.fromEntries(Object.entries(spec.frameMs).filter(([id]) => live.has(id)));
    const parsed = parseAnimationSpec({ ...spec, frameMs });
    if (!parsed) throw new Error('Invalid animation specification');
    this.localChange(() => this.meta.set('animation', parsed));
  }

  /** Slide ids in presentation order. Duplicates (from concurrent moves) keep their first place. */
  getSlideIds(): readonly string[] {
    if (!this.slideIdsCache) this.slideIdsCache = [...new Set(this.slides.toArray())];
    return this.slideIdsCache;
  }

  getObjectsForSlide(slideId: string): readonly BoardObject[] {
    return [...this.cache.values()]
      .filter((o) => o.slide === slideId)
      .sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  getActiveSlide(): string | null {
    return this.activeSlide;
  }

  /** Scope reads and new objects to one slide (or null for everything). Local only: never synced. */
  setActiveSlide(id: string | null): void {
    if (id === this.activeSlide) return;
    this.activeSlide = id;
    this.sortedCache = null;
    this.version++;
    this.listeners.forEach((l) => l());
  }

  /** Add an empty slide after `after` (or at the end). Returns its id. One undo step. */
  addSlide(options: { after?: string; id?: string } = {}): string {
    if (this.getSlideIds().length >= MAX_SLIDES)
      throw new Error(`A deck can have at most ${MAX_SLIDES} slides.`);
    const id = options.id ?? createId();
    this.localChange(() => this.slides.insert(this.insertIndex(options.after), [id]));
    return id;
  }

  /** Copy a slide and everything on it, directly after the original. Returns the new slide's id. */
  duplicateSlide(slideId: string): string {
    if (!this.getSlideIds().includes(slideId)) throw new Error('Unknown slide');
    if (this.getSlideIds().length >= MAX_SLIDES)
      throw new Error(`A deck can have at most ${MAX_SLIDES} slides.`);
    const id = createId();
    const copies = this.getObjectsForSlide(slideId).map((o, i) => {
      const { id: _id, z: _z, ...rest } = structuredClone(o);
      return parseBoardObject({ ...rest, slide: id, id: createId(), z: this.maxZ() + 1 + i });
    });
    if (copies.some((c) => !c)) throw new Error('Could not copy the slide');
    this.localChange(() => {
      this.slides.insert(this.insertIndex(slideId), [id]);
      for (const copy of copies) {
        const map = new Y.Map<unknown>();
        this.objects.set(copy!.id, map);
        writeFields(map, copy!);
      }
    });
    return id;
  }

  /** Delete a slide and its objects. The last remaining slide cannot be deleted. */
  deleteSlide(slideId: string): boolean {
    const ids = this.getSlideIds();
    if (ids.length <= 1 || !ids.includes(slideId)) return false;
    const doomed = this.getObjectsForSlide(slideId).map((o) => o.id);
    this.localChange(() => {
      for (let i = this.slides.length - 1; i >= 0; i--)
        if (this.slides.get(i) === slideId) this.slides.delete(i, 1);
      for (const oid of doomed) this.objects.delete(oid);
    });
    return true;
  }

  /** Move a slide to `toIndex` (clamped) in the order. */
  moveSlide(slideId: string, toIndex: number): void {
    const ids = this.getSlideIds();
    const from = ids.indexOf(slideId);
    if (from < 0) return;
    const to = Math.max(0, Math.min(ids.length - 1, Math.trunc(toIndex)));
    if (to === from) return;
    const next = ids.filter((x) => x !== slideId);
    next.splice(to, 0, slideId);
    this.localChange(() => {
      this.slides.delete(0, this.slides.length);
      this.slides.insert(0, next);
    });
  }

  private insertIndex(after: string | undefined): number {
    if (!after) return this.slides.length;
    const at = this.slides.toArray().lastIndexOf(after);
    return at < 0 ? this.slides.length : at + 1;
  }

  // ---------------------------------------------------------------- history

  /**
   * Group every change made until `endGesture` into one undo step, e.g. a drag that writes a new
   * position on every frame. Gestures nest.
   */
  beginGesture(): void {
    if (this.gestureDepth === 0) this.undoManager.stopCapturing();
    this.gestureDepth++;
  }

  endGesture(): void {
    this.gestureDepth = Math.max(0, this.gestureDepth - 1);
    if (this.gestureDepth === 0) this.undoManager.stopCapturing();
  }

  /** Undo this client's last step. Remote edits are never reverted. */
  undo(): boolean {
    this.undoManager.stopCapturing();
    return this.undoManager.undo() !== null;
  }

  redo(): boolean {
    this.undoManager.stopCapturing();
    return this.undoManager.redo() !== null;
  }

  canUndo(): boolean {
    return this.undoManager.canUndo();
  }

  canRedo(): boolean {
    return this.undoManager.canRedo();
  }

  subscribeHistory(listener: () => void): () => void {
    this.historyListeners.add(listener);
    return () => this.historyListeners.delete(listener);
  }

  clearHistory(): void {
    this.undoManager.clear();
  }

  // ------------------------------------------------------- sync primitives

  /** Apply an update from the network or storage. Idempotent: re-applying is harmless. */
  applyUpdate(update: Uint8Array, origin: unknown = REMOTE_ORIGIN): void {
    Y.applyUpdate(this.doc, update, origin);
  }

  /** The full document state as a single update. */
  encodeState(): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc);
  }

  encodeStateVector(): Uint8Array {
    return Y.encodeStateVector(this.doc);
  }

  /** Everything the peer with `stateVector` is missing. */
  encodeUpdateSince(stateVector: Uint8Array): Uint8Array {
    return Y.encodeStateAsUpdate(this.doc, stateVector);
  }

  /** Listen to local and remote document updates (what the transport forwards). */
  onUpdate(listener: (update: Uint8Array, origin: unknown) => void): () => void {
    this.doc.on('update', listener);
    return () => this.doc.off('update', listener);
  }

  destroy(): void {
    this.objects.unobserveDeep(this.onObjectsChanged);
    this.meta.unobserve(this.onStructureChanged);
    this.slides.unobserve(this.onStructureChanged);
    this.undoManager.destroy();
    this.listeners.clear();
    this.historyListeners.clear();
    if (this.ownsDoc) this.doc.destroy();
  }

  // ---------------------------------------------------------------- internals

  private maxZ(): number {
    let max = 0;
    for (const obj of this.cache.values()) if (obj.z > max) max = obj.z;
    return max;
  }

  private minZ(): number {
    let min = 0;
    for (const obj of this.cache.values()) if (obj.z < min) min = obj.z;
    return min;
  }

  private restack(ids: readonly string[], where: 'front' | 'back'): void {
    const targets = this.getObjects().filter((o) => ids.includes(o.id));
    if (targets.length === 0) return;
    let z = where === 'front' ? this.maxZ() : this.minZ() - targets.length;
    this.updateMany(targets.map((o) => [o.id, { z: ++z }] as const));
  }

  /** Run a local mutation as one undoable transaction unless a gesture is already grouping. */
  private localChange(fn: () => void): void {
    if (this.gestureDepth === 0) this.undoManager.stopCapturing();
    this.doc.transact(fn, LOCAL_ORIGIN);
    if (this.gestureDepth === 0) this.undoManager.stopCapturing();
  }

  private readonly onObjectsChanged = (events: Array<Y.YEvent<Y.AbstractType<unknown>>>): void => {
    const touched = new Set<string>();
    for (const event of events) {
      if (event.target === this.objects) {
        for (const key of event.keys.keys()) touched.add(key);
      } else {
        const id = event.path[0];
        if (typeof id === 'string') touched.add(id);
      }
    }
    for (const id of touched) this.refresh(id);
    this.sortedCache = null;
    this.version++;
    this.listeners.forEach((l) => l());
  };

  private readonly onStructureChanged = (): void => {
    this.pageCache = undefined;
    this.animationCache = undefined;
    this.slideIdsCache = null;
    this.version++;
    this.listeners.forEach((l) => l());
  };

  /** Record (size) or forget (null) an unknown-type object, keeping the running total exact. */
  private setForeign(id: string, size: number | null): void {
    this.foreignTotal -= this.foreignSizes.get(id) ?? 0;
    if (size === null) {
      this.foreignSizes.delete(id);
      this.foreignIds.delete(id);
    } else {
      this.foreignSizes.set(id, size);
      this.foreignIds.add(id);
      this.foreignTotal += size;
    }
  }

  private refresh(id: string): void {
    const map = this.objects.get(id);
    if (!map) {
      this.cache.delete(id);
      this.invalidIds.delete(id);
      this.setForeign(id, null);
      return;
    }
    // The map key is authoritative for identity; ignore any id stored inside the value.
    const raw = map.toJSON();
    const parsed = parseBoardObject({ ...raw, id });
    if (parsed) {
      this.cache.set(id, parsed);
      this.invalidIds.delete(id);
      this.setForeign(id, null);
    } else {
      this.cache.delete(id);
      // `__proto__` is refused outright: `toJSON()` would turn it into the prototype of `raw`, which
      // JSON.stringify never counts, so the bytes it carries would escape the size limits.
      const foreignSize = map.has('__proto__') ? null : foreignObjectBytes(raw);
      if (foreignSize !== null) {
        // A newer build's object type: keep the data, never draw or edit it.
        this.setForeign(id, foreignSize);
        this.invalidIds.delete(id);
      } else {
        this.invalidIds.add(id);
        this.setForeign(id, null);
      }
    }
  }
}

function writeFields(map: ObjectMap, object: BoardObject): void {
  for (const [key, value] of Object.entries(object)) {
    if (value !== undefined) map.set(key, value);
  }
}

function isEqual(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((v, i) => v === b[i]);
  }
  return false;
}
