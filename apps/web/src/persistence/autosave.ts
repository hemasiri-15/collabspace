import { REMOTE_ORIGIN, type BoardDoc } from '@collabspace/collaboration';
import { DOCUMENT_FORMAT, type BoardSummary } from '@collabspace/shared';
import { ApiError, type BoardsApi } from '../api/boardsApi';
import { bytesToBase64 } from '../api/base64';

export type SaveStatus =
  /** Everything the user did is confirmed by the server. */
  | 'saved'
  /** Changes exist that have not been sent yet (debouncing, or queued behind a save). */
  | 'unsaved'
  | 'saving'
  /** A transient failure; another attempt is scheduled automatically. */
  | 'retrying'
  /** Another session saved a newer version. Needs a user decision. */
  | 'conflict'
  /** The board no longer exists on the server. */
  | 'deleted'
  /** A permanent failure (e.g. the document is rejected). Retry is manual. */
  | 'failed';

export interface SaveSnapshot {
  readonly status: SaveStatus;
  readonly lastSavedAt: number | null;
  readonly message: string | null;
  /** When the next automatic retry fires (epoch ms), while `retrying`. */
  readonly retryAt: number | null;
}

export interface AutosaveOptions {
  doc: BoardDoc;
  boardId: string;
  accessToken: string;
  /** The revision the document was loaded at. */
  revision: number;
  api: Pick<BoardsApi, 'saveDocument'>;
  /** Quiet period after the last edit before saving. */
  debounceMs?: number;
  /** Upper bound on how long continuous editing can postpone a save. */
  maxWaitMs?: number;
  retryBaseMs?: number;
  retryMaxMs?: number;
  now?: () => number;
}

/**
 * Persists a BoardDoc to the server without ever claiming more than the server confirmed.
 *
 * How stale saves are prevented from clobbering newer state:
 * - Every document change bumps `generation`. A save captures the generation and the encoded state
 *   at the moment it starts.
 * - Saves are serialised: at most one request is in flight, so two saves can never race each other
 *   on the server, and each carries the revision returned by the previous one.
 * - When a save finishes, `saved` is claimed only if `generation` is unchanged. If the user kept
 *   editing, the status stays `unsaved` and another save follows. A slow earlier response can
 *   therefore never mark newer edits as saved.
 * - The server additionally compares `baseRevision` and answers 409 if someone else saved first.
 *
 * Edits are committed to the document once per gesture (the editor previews drags locally), so the
 * document changes per edit, not per pointer move; the debounce coalesces bursts of edits.
 */
export class AutosaveController {
  private readonly o: Required<Omit<AutosaveOptions, 'doc' | 'api' | 'boardId' | 'revision' | 'accessToken'>> &
    Pick<AutosaveOptions, 'doc' | 'api' | 'boardId' | 'accessToken'>;
  private revision: number;
  private generation = 0;
  private savedGeneration = 0;
  private failures = 0;
  private inFlight: Promise<void> | null = null;
  private running = false;
  private unsubscribe: (() => void) | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private maxWaitTimer: ReturnType<typeof setTimeout> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private conflictRevision: number | null = null;

  private snapshot: SaveSnapshot = {
    status: 'saved',
    lastSavedAt: null,
    message: null,
    retryAt: null,
  };
  private readonly listeners = new Set<() => void>();

  constructor(options: AutosaveOptions) {
    this.o = {
      debounceMs: 800,
      maxWaitMs: 5_000,
      retryBaseMs: 1_000,
      retryMaxMs: 30_000,
      now: () => Date.now(),
      ...options,
    };
    this.revision = options.revision;
  }

  // ----------------------------------------------------------------- observation

  getSnapshot = (): SaveSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get hasUnsavedChanges(): boolean {
    return this.generation > this.savedGeneration;
  }

  getRevision(): number {
    return this.revision;
  }

  // ----------------------------------------------------------------- lifecycle

  /** Begin watching the document. Safe to call again after `stop` (React StrictMode). */
  start(): void {
    if (this.running) return;
    this.running = true;
    this.unsubscribe = this.o.doc.onUpdate((_update, origin) => {
      // Updates arriving from storage or (later) the network are already durable elsewhere.
      if (origin === REMOTE_ORIGIN || origin === 'storage') return;
      this.markDirty();
    });
    if (this.hasUnsavedChanges && this.isAutomatic()) this.schedule();
  }

  /**
   * Stop watching and cancel timers. Unsaved work gets one last best-effort save so leaving the
   * board (or unmounting) does not drop recent edits; it is not retried.
   */
  stop(): void {
    if (!this.running) return;
    this.running = false;
    this.unsubscribe?.();
    this.unsubscribe = null;
    this.clearTimers();
    if (this.hasUnsavedChanges && this.isAutomatic()) void this.saveNow();
  }

  // ----------------------------------------------------------------- user actions

  /** Save immediately and resolve when nothing is pending or the save cannot proceed. */
  async flush(): Promise<void> {
    for (let i = 0; i < 5; i++) {
      if (!this.hasUnsavedChanges && !this.inFlight) return;
      if (!this.isAutomatic() && this.snapshot.status !== 'failed') return;
      await this.saveNow();
      if (this.snapshot.status === 'retrying' || this.snapshot.status === 'failed') return;
    }
  }

  /** Try again now (from `retrying` or `failed`). */
  retryNow(): Promise<void> {
    this.clearTimers();
    return this.saveNow();
  }

  /** Conflict resolution: overwrite the newer server version with this session's document. */
  keepMine(): Promise<void> {
    if (this.snapshot.status !== 'conflict') return Promise.resolve();
    if (this.conflictRevision !== null) this.revision = this.conflictRevision;
    this.conflictRevision = null;
    return this.saveNow();
  }

  // ----------------------------------------------------------------- internals

  /** Automatic saving continues except when a human decision is required. */
  private isAutomatic(): boolean {
    const s = this.snapshot.status;
    return s !== 'conflict' && s !== 'deleted' && s !== 'failed';
  }

  private markDirty(): void {
    this.generation++;
    if (!this.isAutomatic()) return; // keep tracking; the status already asks for attention
    if (this.snapshot.status !== 'saving' && this.snapshot.status !== 'retrying') {
      this.set({ status: 'unsaved', message: null, retryAt: null });
    }
    if (this.snapshot.status !== 'retrying') this.schedule();
  }

  private schedule(): void {
    if (this.debounceTimer) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.saveNow();
    }, this.o.debounceMs);
    // Continuous editing must not postpone saving forever.
    this.maxWaitTimer ??= setTimeout(() => {
      this.maxWaitTimer = null;
      void this.saveNow();
    }, this.o.maxWaitMs);
  }

  private clearTimers(): void {
    for (const t of [this.debounceTimer, this.maxWaitTimer, this.retryTimer])
      if (t) clearTimeout(t);
    this.debounceTimer = this.maxWaitTimer = this.retryTimer = null;
  }

  private saveNow(): Promise<void> {
    if (this.inFlight) return this.inFlight;
    if (!this.hasUnsavedChanges && this.snapshot.status !== 'failed') return Promise.resolve();
    if (!this.hasUnsavedChanges) {
      this.set({ status: 'saved', message: null, retryAt: null });
      return Promise.resolve();
    }
    this.clearTimers();

    const generation = this.generation;
    const state = this.o.doc.encodeState();
    const baseRevision = this.revision;
    this.set({ status: 'saving', message: null, retryAt: null });

    this.inFlight = (async () => {
      let outcome: { board: BoardSummary } | { error: unknown };
      try {
        outcome = {
          board: await this.o.api.saveDocument(this.o.boardId, {
            baseRevision,
            document: { format: DOCUMENT_FORMAT, state: bytesToBase64(state) },
          }, this.o.accessToken),
        };
      } catch (error) {
        outcome = { error };
      }
      // Clear before reacting, so a follow-up save can start from inside the handlers.
      this.inFlight = null;
      if ('board' in outcome) this.onSaved(outcome.board, generation);
      else this.onFailed(outcome.error);
    })();
    return this.inFlight;
  }

  private onSaved(board: BoardSummary, generation: number): void {
    this.revision = board.revision;
    this.savedGeneration = Math.max(this.savedGeneration, generation);
    this.failures = 0;
    if (this.generation > generation) {
      // Edited while saving: that save did not cover the newest state.
      this.set({ status: 'unsaved', message: null, retryAt: null });
      if (this.running) this.schedule();
      else void this.saveNow();
    } else {
      this.set({ status: 'saved', lastSavedAt: this.o.now(), message: null, retryAt: null });
    }
  }

  private onFailed(error: unknown): void {
    if (error instanceof ApiError) {
      if (error.status === 409) {
        const current = error.details?.currentRevision;
        this.conflictRevision = typeof current === 'number' ? current : null;
        this.set({
          status: 'conflict',
          message: 'This board was changed somewhere else. Your edits are not saved yet.',
          retryAt: null,
        });
        return;
      }
      if (error.status === 404) {
        this.set({
          status: 'deleted',
          message: 'This board no longer exists on the server.',
          retryAt: null,
        });
        return;
      }
      if (error.status < 500 && error.status !== 429 && error.status !== 408) {
        this.set({ status: 'failed', message: error.message, retryAt: null });
        return;
      }
    }
    // Network failure or a server-side problem: try again with exponential backoff.
    this.failures++;
    const delay = Math.min(this.o.retryMaxMs, this.o.retryBaseMs * 2 ** (this.failures - 1));
    const message =
      error instanceof ApiError ? error.message : 'Cannot reach the server. Retrying…';
    this.set({ status: 'retrying', message, retryAt: this.o.now() + delay });
    if (this.running) {
      this.retryTimer = setTimeout(() => {
        this.retryTimer = null;
        void this.saveNow();
      }, delay);
    }
  }

  private set(patch: Partial<SaveSnapshot>): void {
    this.snapshot = { ...this.snapshot, ...patch };
    this.listeners.forEach((l) => l());
  }
}
