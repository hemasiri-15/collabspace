import { EVT, type JoinResult, type Participant, type UpdateResult } from '@collabspace/shared';
import { REMOTE_ORIGIN, REPAIR_ORIGIN, type BoardDoc } from './boardDoc';

/** The subset of a socket.io-client `Socket` this client needs (so tests can substitute fakes). */
export interface RealtimeSocket {
  readonly connected: boolean;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  on(event: string, listener: (...args: any[]) => void): unknown;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  emit(event: string, ...args: any[]): unknown;
  connect(): unknown;
  disconnect(): unknown;
}

export type Connection =
  | 'connecting'
  | 'connected'
  | 'reconnecting'
  | 'offline'
  | 'denied'
  | 'not-found'
  | 'deleted'
  | 'error';

/**
 * What the user can rely on for *their own edits*:
 * - saved:   confirmed committed to PostgreSQL
 * - saving:  sent (or being sent); not yet confirmed durable
 * - pending: made while disconnected; will be sent on reconnect (lost if the tab closes first)
 * - delayed: the server has them but cannot write to the database right now
 */
export type SyncState = 'saved' | 'saving' | 'pending' | 'delayed';

export interface CollabSnapshot {
  readonly connection: Connection;
  readonly sync: SyncState;
  readonly you: Participant | null;
  /** Everyone connected, including you. */
  readonly participants: readonly Participant[];
  /** Latest title pushed by the server (rename from another session). */
  readonly title: string | null;
  readonly message: string | null;
}

export interface PresenceSnapshot {
  readonly cursors: ReadonlyMap<string, { x: number; y: number }>;
  readonly selections: ReadonlyMap<string, readonly string[]>;
}

export interface CollabOptions {
  doc: BoardDoc;
  boardId: string;
  accessToken: string;
  socket: RealtimeSocket;
  displayName?: string;
  /** How long to wait for the server to acknowledge before treating the connection as broken. */
  ackTimeoutMs?: number;
  cursorIntervalMs?: number;
}

/**
 * Keeps a BoardDoc in sync with the server's live copy of the board.
 *
 * Lifecycle (identical for first connect and every reconnect, which is what makes it robust):
 *  1. connect  -> send our Yjs state vector
 *  2. server replies with everything we are missing (we apply it) and its own state vector
 *  3. we send everything the server is missing (edits made offline, or never acknowledged)
 *  4. from then on every local change is sent immediately and acknowledged
 *
 * Yjs merges are commutative and idempotent, so duplicate, reordered or replayed updates are
 * harmless. Nothing here is "retry this exact message": the state vector exchange recomputes
 * exactly what is missing.
 *
 * "Saved" is derived from the server's `persisted` notices, not from acknowledgements: an
 * acknowledgement only means the server applied the update in memory.
 */
type BrowserEventTarget = {
  addEventListener(type: 'offline' | 'online', listener: () => void): void;
  removeEventListener(type: 'offline' | 'online', listener: () => void): void;
};

export class CollabClient {
  private bound = false;
  private readonly o: Required<Omit<CollabOptions, 'displayName'>> & { displayName?: string };
  private snapshot: CollabSnapshot = {
    connection: 'connecting',
    sync: 'saved',
    you: null,
    participants: [],
    title: null,
    message: null,
  };
  private presence: PresenceSnapshot = { cursors: new Map(), selections: new Map() };
  private readonly listeners = new Set<() => void>();
  private readonly presenceListeners = new Set<() => void>();

  private started = false;
  private joined = false;
  private everConnected = false;
  private browserOffline = false;
  private browserEventTarget: BrowserEventTarget | null = null;
  private stopRetry = false;
  private connectionGen = 0;
  private inflight = 0;
  private offlineDirty = false;
  private epoch: string | null = null;
  private myMaxSeq = 0;
  private persistedSeq = 0;
  private persistFailed = false;
  private others = new Map<string, Participant>();

  private unsubscribeDoc: (() => void) | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private cursorTimer: ReturnType<typeof setTimeout> | null = null;
  private selectionTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingCursor: { x: number; y: number } | null | undefined;
  private lastCursorSent = 0;
  private lastSelection: string[] = [];

  constructor(options: CollabOptions) {
    this.o = { ackTimeoutMs: 10_000, cursorIntervalMs: 50, ...options };
  }

  // ------------------------------------------------------------- observation

  getSnapshot = (): CollabSnapshot => this.snapshot;
  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getPresence = (): PresenceSnapshot => this.presence;
  subscribePresence = (l: () => void): (() => void) => {
    this.presenceListeners.add(l);
    return () => this.presenceListeners.delete(l);
  };

  /** True while edits exist that the server has not confirmed as durable. */
  get hasUnsavedChanges(): boolean {
    return this.snapshot.sync !== 'saved';
  }

  // ------------------------------------------------------------- lifecycle

  start(): void {
    if (this.started) return;
    this.started = true;
    this.stopRetry = false;
    const browser = globalThis as typeof globalThis & {
      navigator?: { onLine?: boolean };
      window?: BrowserEventTarget;
    };
    this.browserOffline = browser.navigator?.onLine === false;
    if (browser.window) {
      this.browserEventTarget = browser.window;
      browser.window.addEventListener('offline', this.onBrowserOffline);
      browser.window.addEventListener('online', this.onBrowserOnline);
    }
    const s = this.o.socket;
    // Bind once: start() may run again after stop() (React StrictMode, remounts) and the socket
    // has no `off`. The handlers ignore events while not started.
    if (!this.bound) {
      this.bound = true;
      s.on('connect', this.onConnect);
      s.on('disconnect', this.onDisconnect);
      s.on('connect_error', this.onConnectError);
      s.on(EVT.update, this.onRemoteUpdate);
      s.on(EVT.persisted, this.onPersisted);
      s.on(EVT.persistFailed, this.onPersistFailed);
      s.on(EVT.deleted, this.onDeleted);
      s.on(EVT.meta, this.onMeta);
      s.on(EVT.joined, this.onPeerJoined);
      s.on(EVT.left, this.onPeerLeft);
      s.on(EVT.cursor, this.onPeerCursor);
      s.on(EVT.selection, this.onPeerSelection);
    }
    this.unsubscribeDoc = this.o.doc.onUpdate(this.onLocalUpdate);
    if (this.browserOffline) {
      s.disconnect();
      this.set({ connection: 'offline', message: 'You are offline. Changes will sync when you reconnect.' }, true);
    } else if (s.connected) this.onConnect();
    else s.connect();
  }

  /** Disconnect and stop listening. Handlers stay registered on the socket but become inert. */
  stop(): void {
    if (!this.started) return;
    this.started = false;
    this.connectionGen++;
    this.browserEventTarget?.removeEventListener('offline', this.onBrowserOffline);
    this.browserEventTarget?.removeEventListener('online', this.onBrowserOnline);
    this.browserEventTarget = null;
    this.unsubscribeDoc?.();
    this.unsubscribeDoc = null;
    for (const t of [this.retryTimer, this.cursorTimer, this.selectionTimer])
      if (t) clearTimeout(t);
    this.retryTimer = this.cursorTimer = this.selectionTimer = null;
    this.joined = false;
    this.o.socket.disconnect();
  }

  // ------------------------------------------------------------- local presence

  /** Report the pointer in board coordinates (throttled). `null` = pointer left the canvas. */
  setCursor(point: { x: number; y: number } | null): void {
    if (!this.started) return;
    this.pendingCursor = point;
    if (this.cursorTimer) return;
    const wait = Math.max(0, this.lastCursorSent + this.o.cursorIntervalMs - Date.now());
    this.cursorTimer = setTimeout(() => {
      this.cursorTimer = null;
      const p = this.pendingCursor;
      this.pendingCursor = undefined;
      if (p === undefined || !this.joined) return;
      this.lastCursorSent = Date.now();
      this.o.socket.emit(EVT.cursor, p);
    }, wait);
  }

  setSelection(ids: readonly string[]): void {
    this.lastSelection = [...ids];
    if (!this.started) return;
    if (this.selectionTimer) clearTimeout(this.selectionTimer);
    this.selectionTimer = setTimeout(() => {
      this.selectionTimer = null;
      if (this.joined) this.o.socket.emit(EVT.selection, { ids: this.lastSelection });
    }, 80);
  }

  // ------------------------------------------------------------- connection

  private readonly onConnect = (): void => {
    if (!this.started || this.browserOffline) return;
    const gen = ++this.connectionGen;
    this.joined = false;
    this.inflight = 0;
    this.set({ connection: this.everConnected ? 'reconnecting' : 'connecting', message: null });
    this.o.socket.emit(
      EVT.join,
      {
        boardId: this.o.boardId,
        accessToken: this.o.accessToken,
        stateVector: this.o.doc.encodeStateVector(),
        ...(this.o.displayName ? { displayName: this.o.displayName } : {}),
      },
      this.guard(
        gen,
        (res: JoinResult) => this.onJoined(gen, res),
        () => this.reconnectSoon(1000),
      ),
    );
  };

  private onJoined(gen: number, res: JoinResult): void {
    if (gen !== this.connectionGen || this.browserOffline) return;
    if (!res.ok) {
      this.onJoinFailed(res.code);
      return;
    }
    // 2. apply what we were missing (origin REMOTE: not an edit, not undoable, never re-sent)
    this.o.doc.applyUpdate(toBytes(res.update), REMOTE_ORIGIN);
    this.everConnected = true;
    this.joined = true;
    this.others = new Map(res.participants.map((p) => [p.id, p]));
    if (this.epoch !== res.epoch) this.myMaxSeq = 0; // the server's counter restarted
    this.epoch = res.epoch;
    this.persistedSeq = res.persistedSeq;
    this.persistFailed = false;

    // 3. send what the server is missing
    const missing = this.o.doc.encodeUpdateSince(toBytes(res.stateVector));
    this.offlineDirty = false;
    if (!isEmptyUpdate(missing)) this.send(missing);

    this.set({ connection: 'connected', you: res.you, title: res.title, message: null }, true);
    if (this.lastSelection.length > 0)
      this.o.socket.emit(EVT.selection, { ids: this.lastSelection });
  }

  private onJoinFailed(code: string): void {
    switch (code) {
      case 'forbidden':
        this.fatal('denied', 'You do not have access to this board.');
        break;
      case 'not_found':
        this.fatal('not-found', 'This board no longer exists.');
        break;
      case 'unsupported':
        this.fatal('error', 'This board uses a format this version cannot edit.');
        break;
      default:
        this.set({ connection: 'error', message: 'Could not join the board. Retrying…' });
        this.reconnectSoon(code === 'rate_limited' ? 3000 : 2000);
    }
  }

  private fatal(connection: Connection, message: string): void {
    this.stopRetry = true;
    this.joined = false;
    this.set({ connection, message, participants: [] }, true);
    this.o.socket.disconnect();
  }

  private readonly onDisconnect = (reason: string): void => {
    if (!this.started) return;
    this.connectionGen++;
    this.joined = false;
    if (this.inflight > 0) this.offlineDirty = true; // unacknowledged: recomputed on rejoin
    this.inflight = 0;
    this.others.clear();
    this.clearPresence();
    if (this.stopRetry) return;
    if (this.browserOffline) {
      this.set({ connection: 'offline', participants: [], message: 'You are offline. Changes will sync when you reconnect.' }, true);
      return;
    }
    this.set({ connection: 'reconnecting', participants: [], message: null }, true);
    // The server kicked us (e.g. repeated protocol violations): socket.io will not retry by itself.
    if (reason === 'io server disconnect') this.reconnectSoon(2000);
  };

  private readonly onConnectError = (): void => {
    if (!this.started || this.stopRetry) return;
    if (this.browserOffline) {
      this.set({ connection: 'offline', message: 'You are offline. Changes will sync when you reconnect.' }, true);
      return;
    }
    this.set({
      connection: this.everConnected ? 'reconnecting' : 'offline',
      message: 'Cannot reach the server. Retrying…',
    });
  };

  private readonly onBrowserOffline = (): void => {
    if (!this.started || this.browserOffline) return;
    this.browserOffline = true;
    this.connectionGen++;
    this.joined = false;
    if (this.inflight > 0) this.offlineDirty = true;
    this.inflight = 0;
    this.others.clear();
    this.clearPresence();
    this.o.socket.disconnect();
    this.set({ connection: 'offline', participants: [], message: 'You are offline. Changes will sync when you reconnect.' }, true);
  };

  private readonly onBrowserOnline = (): void => {
    if (!this.started || !this.browserOffline) return;
    this.browserOffline = false;
    this.set({ connection: 'reconnecting', message: null }, true);
    this.o.socket.connect();
  };

  private reconnectSoon(ms: number): void {
    if (this.retryTimer || !this.started || this.stopRetry) return;
    this.o.socket.disconnect();
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (this.started && !this.stopRetry) this.o.socket.connect();
    }, ms);
  }

  /** Wrap an ack callback: ignore it if the connection changed, and give up if it never comes. */
  private guard<T>(gen: number, ok: (r: T) => void, timedOut: () => void): (r: T) => void {
    let done = false;
    const timer = setTimeout(() => {
      if (done) return;
      done = true;
      if (gen === this.connectionGen) timedOut();
    }, this.o.ackTimeoutMs);
    return (r) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      ok(r);
    };
  }

  // ------------------------------------------------------------- document updates

  private readonly onLocalUpdate = (update: Uint8Array, origin: unknown): void => {
    // Remote, storage and server-repair updates are already known to the server.
    if (origin === REMOTE_ORIGIN || origin === 'storage' || origin === REPAIR_ORIGIN) return;
    if (!this.browserOffline && this.joined && this.o.socket.connected) this.send(update);
    else {
      this.offlineDirty = true;
      this.set({}, true);
    }
  };

  private send(update: Uint8Array): void {
    const gen = this.connectionGen;
    this.inflight++;
    this.set({}, true);
    this.o.socket.emit(
      EVT.update,
      { update },
      this.guard(
        gen,
        (res: UpdateResult) => {
          if (gen !== this.connectionGen) return;
          this.inflight = Math.max(0, this.inflight - 1);
          if (res.ok) {
            this.myMaxSeq = Math.max(this.myMaxSeq, res.seq);
            this.set({}, true);
          } else if (res.code === 'forbidden') {
            this.offlineDirty = true;
            this.set({ message: 'This board is read-only for you; changes are not saved.' }, true);
          } else {
            // Rejected or throttled: rejoin, which recomputes and resends exactly what is missing.
            this.offlineDirty = true;
            this.set({ message: 'The server asked us to resync.' }, true);
            this.reconnectSoon(res.code === 'rate_limited' ? 1500 : 500);
          }
        },
        () => {
          // No acknowledgement: assume the connection is dead; rejoin will resend what is missing.
          this.offlineDirty = true;
          this.inflight = Math.max(0, this.inflight - 1);
          this.set({}, true);
          this.reconnectSoon(500);
        },
      ),
    );
  }

  private readonly onRemoteUpdate = (msg: { update: Uint8Array }): void => {
    if (!this.started || !this.joined) return;
    try {
      this.o.doc.applyUpdate(toBytes(msg.update), REMOTE_ORIGIN);
    } catch {
      // A malformed broadcast must not break the editor; the next rejoin resynchronises.
      this.reconnectSoon(500);
    }
  };

  private readonly onPersisted = (msg: { epoch: string; seq: number }): void => {
    if (msg.epoch !== this.epoch) return;
    this.persistedSeq = Math.max(this.persistedSeq, msg.seq);
    this.persistFailed = false;
    this.set({}, true);
  };

  private readonly onPersistFailed = (): void => {
    this.persistFailed = true;
    this.set({}, true);
  };

  private readonly onDeleted = (): void => {
    this.fatal('deleted', 'This board was deleted.');
  };

  private readonly onMeta = (msg: { title: string }): void => {
    this.set({ title: msg.title });
  };

  // ------------------------------------------------------------- presence

  private readonly onPeerJoined = (p: Participant): void => {
    if (!this.joined || p.id === this.snapshot.you?.id) return;
    this.others.set(p.id, p);
    this.set({}, true);
    // Let the newcomer see our selection straight away.
    if (this.lastSelection.length > 0)
      this.o.socket.emit(EVT.selection, { ids: this.lastSelection });
  };

  private readonly onPeerLeft = (msg: { id: string }): void => {
    this.others.delete(msg.id);
    const cursors = new Map(this.presence.cursors);
    const selections = new Map(this.presence.selections);
    cursors.delete(msg.id);
    selections.delete(msg.id);
    this.setPresence({ cursors, selections });
    this.set({}, true);
  };

  private readonly onPeerCursor = (msg: {
    id: string;
    cursor: { x: number; y: number } | null;
  }): void => {
    if (!this.others.has(msg.id)) return;
    const cursors = new Map(this.presence.cursors);
    if (msg.cursor) cursors.set(msg.id, msg.cursor);
    else cursors.delete(msg.id);
    this.setPresence({ cursors, selections: this.presence.selections });
  };

  private readonly onPeerSelection = (msg: { id: string; ids: string[] }): void => {
    if (!this.others.has(msg.id)) return;
    const selections = new Map(this.presence.selections);
    if (msg.ids.length) selections.set(msg.id, msg.ids);
    else selections.delete(msg.id);
    this.setPresence({ cursors: this.presence.cursors, selections });
  };

  private clearPresence(): void {
    this.setPresence({ cursors: new Map(), selections: new Map() });
  }

  private setPresence(next: PresenceSnapshot): void {
    this.presence = next;
    this.presenceListeners.forEach((l) => l());
  }

  // ------------------------------------------------------------- snapshot

  private computeSync(): SyncState {
    const connected = !this.browserOffline && this.joined && this.o.socket.connected;
    if (!connected) return this.offlineDirty || this.inflight > 0 ? 'pending' : this.durable();
    if (this.offlineDirty || this.inflight > 0) return 'saving';
    return this.durable();
  }

  private durable(): SyncState {
    if (this.persistedSeq >= this.myMaxSeq) return 'saved';
    return this.persistFailed ? 'delayed' : 'saving';
  }

  private set(patch: Partial<CollabSnapshot>, recompute = false): void {
    const next = { ...this.snapshot, ...patch };
    const participants = recompute
      ? next.you && this.joined
        ? [next.you, ...this.others.values()]
        : []
      : next.participants;
    this.snapshot = {
      ...next,
      participants,
      sync: this.computeSync(),
    };
    this.listeners.forEach((l) => l());
  }
}

/** Yjs encodes "no changes" as a 2-byte update. */
function isEmptyUpdate(update: Uint8Array): boolean {
  return update.length <= 2;
}

function toBytes(data: unknown): Uint8Array {
  if (data instanceof Uint8Array) return data;
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  throw new Error('not binary');
}
