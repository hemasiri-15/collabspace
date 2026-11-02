import { randomBytes } from 'node:crypto';
import { BoardDoc } from '@collabspace/collaboration';
import { CURRENT_SCHEMA_VERSION, type BoardSummary } from '@collabspace/shared';
import type { Logger } from 'pino';
import type { BoardRepository } from '../boards/repository';
import { limitBreachError, readStoredDocument } from '../boards/documentCodec';
import { HttpError } from '../errors';

export interface RoomOptions {
  /** Quiet period after the last change before writing to PostgreSQL. */
  saveDebounceMs?: number;
  /** Upper bound on how long continuous changes can postpone a write. */
  saveMaxWaitMs?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
}

export interface RoomHooks {
  /** Every change to a live document: client updates, server repairs, rebases, REST merges. */
  onUpdate(room: Room, update: Uint8Array, origin: unknown): void;
  /** PostgreSQL now contains everything up to `seq`. */
  onPersisted(room: Room, info: { epoch: string; seq: number; revision: number }): void;
  onPersistFailed(room: Room): void;
  onMeta(room: Room): void;
  onDeleted(room: Room): void;
}

/** The live document cannot be saved or merged without exceeding a document limit. Nothing is deleted. */
class LimitError extends Error {
  readonly code = 'limit_exceeded';
}

export class RoomError extends Error {
  constructor(readonly code: 'not_found' | 'unsupported' | 'error') {
    super(code);
  }
}

/**
 * The live, authoritative in-memory copy of one board while someone is connected to it.
 *
 * `seq` counts every change applied to the document. `persistedSeq` is the highest `seq` that is
 * known to be committed to PostgreSQL. Clients treat their edits as durable only once
 * `persistedSeq` reaches the `seq` the server acknowledged for them.
 */
export class Room {
  readonly doc = new BoardDoc();
  /** Changes with every load of the room, so clients can tell a restarted counter from a stale one. */
  readonly epoch = randomBytes(6).toString('hex');
  seq = 0;
  persistedSeq = 0;
  revision = 0;
  title = '';
  refs = 0;
  deleted = false;
  closed = false;
  failures = 0;
  saving: Promise<void> | null = null;
  debounceTimer: ReturnType<typeof setTimeout> | null = null;
  maxWaitTimer: ReturnType<typeof setTimeout> | null = null;
  retryTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(readonly boardId: string) {}

  get dirty(): boolean {
    return this.seq > this.persistedSeq;
  }
}

/** Owns every live room: loading from PostgreSQL, applying updates, and persisting them. */
export class RoomManager {
  private readonly rooms = new Map<string, Room>();
  private readonly loading = new Map<string, Promise<Room>>();
  private readonly o: Required<RoomOptions>;
  private hooks: RoomHooks;

  constructor(
    private readonly repo: BoardRepository,
    private readonly logger: Logger,
    hooks: RoomHooks,
    options: RoomOptions = {},
  ) {
    this.hooks = hooks;
    this.o = {
      saveDebounceMs: 1_000,
      saveMaxWaitMs: 4_000,
      retryBaseMs: 2_000,
      retryMaxMs: 30_000,
      ...options,
    };
  }

  setHooks(hooks: RoomHooks): void {
    this.hooks = hooks;
  }

  get size(): number {
    return this.rooms.size;
  }

  getLive(boardId: string): Room | undefined {
    return this.rooms.get(boardId);
  }

  // ------------------------------------------------------------------ lifecycle

  /** Get (loading if necessary) the room and take a reference. Pair with `release`. */
  async acquire(boardId: string): Promise<Room> {
    let room = this.rooms.get(boardId);
    if (!room) {
      let pending = this.loading.get(boardId);
      if (!pending) {
        pending = this.load(boardId).finally(() => this.loading.delete(boardId));
        this.loading.set(boardId, pending);
      }
      room = await pending;
    }
    room.refs++;
    return room;
  }

  /** Drop a reference. The room is saved, then discarded once nobody is connected and it is clean. */
  async release(room: Room): Promise<void> {
    room.refs = Math.max(0, room.refs - 1);
    if (room.refs === 0) await this.settle(room);
  }

  private async load(boardId: string): Promise<Room> {
    const stored = await this.repo.get(boardId);
    if (!stored) throw new RoomError('not_found');
    if (stored.schemaVersion !== CURRENT_SCHEMA_VERSION) {
      throw new RoomError('unsupported');
    }
    let state: Uint8Array;
    try {
      state = readStoredDocument(stored.format, stored.state, stored.board.kind).state;
    } catch (err) {
      if (err instanceof HttpError) throw new RoomError('unsupported');
      throw err;
    }
    const room = new Room(boardId);
    room.doc.applyUpdate(state, 'storage');
    room.revision = stored.board.revision;
    room.title = stored.board.title;
    // Changes from here on are what needs persisting; the loaded state is already durable.
    room.seq = 0;
    room.persistedSeq = 0;
    room.doc.onUpdate((update, origin) => this.onDocUpdate(room, update, origin));
    this.rooms.set(boardId, room);
    return room;
  }

  /**
   * Apply an update from an untrusted source. Throws on bytes Yjs cannot decode.
   *
   * Nothing is ever deleted to make room. When the update could take the document over a limit (total
   * objects, recognised plus unknown-type, or the unknown-type data) it is checked on a scratch copy
   * first and refused whole (`rejected: true`): it is not applied, so it is neither broadcast nor
   * persisted and the room is unchanged. Small updates to a room with plenty of headroom skip the
   * copy, which is what keeps ordinary edits cheap. Objects that fail the schema are still removed.
   */
  applyUntrusted(
    room: Room,
    update: Uint8Array,
    origin: string,
  ): { purged: number; rejected: boolean } {
    if (room.doc.mayBreakLimits(update) && room.doc.wouldBreakLimits(update))
      return { purged: 0, rejected: true };
    room.doc.applyUpdate(update, origin);
    // Objects that fail the shared schema are deleted for everyone, as a normal CRDT delete.
    return { purged: room.doc.purgeInvalid().length, rejected: false };
  }

  private onDocUpdate(room: Room, update: Uint8Array, origin: unknown): void {
    room.seq++;
    this.hooks.onUpdate(room, update, origin);
    this.schedule(room);
  }

  // ------------------------------------------------------------------ persistence

  private schedule(room: Room): void {
    if (room.closed) return;
    if (room.debounceTimer) clearTimeout(room.debounceTimer);
    room.debounceTimer = setTimeout(() => {
      room.debounceTimer = null;
      void this.persist(room);
    }, this.o.saveDebounceMs);
    room.maxWaitTimer ??= setTimeout(() => {
      room.maxWaitTimer = null;
      void this.persist(room);
    }, this.o.saveMaxWaitMs);
  }

  private clearTimers(room: Room): void {
    for (const t of [room.debounceTimer, room.maxWaitTimer, room.retryTimer])
      if (t) clearTimeout(t);
    room.debounceTimer = room.maxWaitTimer = room.retryTimer = null;
  }

  /** Write the room to PostgreSQL now. Resolves when clean, or after a failure (retry is scheduled). */
  persist(room: Room): Promise<void> {
    if (room.saving) return room.saving;
    this.clearTimers(room);
    room.saving = (async () => {
      try {
        while (room.dirty && !room.deleted) {
          if (!(await this.persistOnce(room))) break;
        }
        room.failures = 0;
      } catch (err) {
        room.failures++;
        this.logger.warn(
          { boardId: room.boardId, failures: room.failures, code: (err as { code?: string }).code },
          'persisting board failed; will retry',
        );
        this.hooks.onPersistFailed(room);
        const delay = Math.min(this.o.retryMaxMs, this.o.retryBaseMs * 2 ** (room.failures - 1));
        room.retryTimer = setTimeout(() => {
          room.retryTimer = null;
          void this.persist(room);
        }, delay);
        room.retryTimer.unref?.();
      } finally {
        room.saving = null;
        void this.maybeDiscard(room);
      }
    })();
    return room.saving;
  }

  /** One compare-and-set write. Returns false when the board vanished. */
  private async persistOnce(room: Room): Promise<boolean> {
    for (let attempt = 0; attempt < 4; attempt++) {
      // Last line of defence: nothing over a document limit is ever written.
      const breach = room.doc.limitBreach();
      if (breach) throw new LimitError(`document over limit: ${breach}`);
      const seq = room.seq;
      const state = room.doc.encodeState();
      const result = await this.repo.saveDocument({
        id: room.boardId,
        baseRevision: room.revision,
        state,
        objectCount: room.doc.size,
      });
      if (result.status === 'saved') {
        room.revision = result.board.revision;
        room.persistedSeq = Math.max(room.persistedSeq, seq);
        this.hooks.onPersisted(room, {
          epoch: room.epoch,
          seq: room.persistedSeq,
          revision: room.revision,
        });
        return true;
      }
      if (result.status === 'not_found') {
        this.markDeleted(room);
        return false;
      }
      // Someone else (a REST save, another process) advanced the revision. Never overwrite it:
      // merge what is stored into the live document (Yjs union), then try again.
      const latest = await this.repo.get(room.boardId);
      if (!latest) {
        this.markDeleted(room);
        return false;
      }
      const stored = readStoredDocument(latest.format, latest.state).state;
      // The union of two valid documents can still be too big: refuse it (a failed save, retried)
      // instead of broadcasting it, writing it or deleting anything.
      const rebaseBreach = room.doc.wouldBreakLimits(stored);
      if (rebaseBreach)
        throw new LimitError(`rebase would exceed a document limit: ${rebaseBreach}`);
      room.doc.applyUpdate(stored, 'rebase');
      room.revision = latest.board.revision;
    }
    throw new Error('revision kept changing');
  }

  private markDeleted(room: Room): void {
    if (room.deleted) return;
    room.deleted = true;
    this.clearTimers(room);
    this.hooks.onDeleted(room);
  }

  private async maybeDiscard(room: Room): Promise<void> {
    if (room.refs === 0 && !room.dirty && !room.saving && !room.closed) this.destroy(room);
    else if (room.refs === 0 && room.deleted) this.destroy(room);
  }

  /** Save, and discard the room if nobody is using it and nothing is left to write. */
  private async settle(room: Room): Promise<void> {
    if (room.dirty && !room.deleted) await this.persist(room);
    await this.maybeDiscard(room);
  }

  private destroy(room: Room): void {
    if (room.closed) return;
    room.closed = true;
    this.clearTimers(room);
    if (this.rooms.get(room.boardId) === room) this.rooms.delete(room.boardId);
    room.doc.destroy();
  }

  /** Persist every live room (graceful shutdown). */
  async flushAll(): Promise<void> {
    await Promise.allSettled([...this.rooms.values()].map((r) => this.persist(r)));
    for (const room of this.rooms.values()) this.clearTimers(room);
  }

  // ------------------------------------------------------------------ REST integration

  isLive(boardId: string): boolean {
    return this.rooms.has(boardId);
  }

  /**
   * A REST save for a board that is being edited live: merge the client's state into the live
   * document (never replace it), persist, and return the stored summary.
   */
  async mergeFromRest(boardId: string, update: Uint8Array): Promise<BoardSummary | null> {
    const room = this.rooms.get(boardId);
    if (!room) return null;
    const breach = room.doc.wouldBreakLimits(update);
    if (breach) throw limitBreachError(breach);
    room.doc.applyUpdate(update, 'rest');
    room.doc.purgeInvalid();
    await this.persist(room);
    if (room.dirty) throw new HttpError(503, 'database_unavailable', 'Could not save right now.');
    return (await this.repo.get(boardId))?.board ?? null;
  }

  /** The board was renamed over REST. */
  titleChanged(boardId: string, title: string): void {
    const room = this.rooms.get(boardId);
    if (!room) return;
    room.title = title;
    this.hooks.onMeta(room);
  }

  /** The board row was deleted over REST. */
  boardDeleted(boardId: string): void {
    const room = this.rooms.get(boardId);
    if (room) this.markDeleted(room);
  }
}
