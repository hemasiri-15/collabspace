import { BoardDoc, type RealtimeSocket } from '@collabspace/collaboration';
import {
  createId,
  EVT,
  PRESENCE_COLORS,
  type JoinResult,
  type Participant,
} from '@collabspace/shared';
import type { FakeBoardsApi } from './fakeBoardsApi';

type Listener = (...args: unknown[]) => void;

interface Room {
  doc: BoardDoc;
  epoch: string;
  seq: number;
  persistedSeq: number;
  members: Set<FakeSocket>;
}

/** Defer like a network hop, without needing fake timers. */
const later = (fn: () => void) => setTimeout(fn, 0);

class FakeSocket implements RealtimeSocket {
  connected = false;
  wantsConnection = false;
  participant: Participant | null = null;
  boardId: string | null = null;
  private handlers = new Map<string, Listener[]>();

  constructor(private readonly hub: FakeRealtimeHub) {}

  on(event: string, listener: Listener) {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), listener]);
    return this;
  }
  fire(event: string, ...args: unknown[]) {
    for (const l of this.handlers.get(event) ?? []) l(...args);
  }
  emit(event: string, ...args: unknown[]) {
    if (!this.connected) return this;
    later(() => this.connected && this.hub.handle(this, event, args));
    return this;
  }
  connect() {
    this.wantsConnection = true;
    this.hub.tryConnect(this);
    return this;
  }
  disconnect() {
    this.wantsConnection = false;
    if (this.connected) this.hub.drop(this, 'io client disconnect');
    return this;
  }
}

/** A scripted peer standing in for another browser. Everything it does goes through the room. */
export class FakePeer {
  constructor(
    private readonly hub: FakeRealtimeHub,
    private readonly room: Room,
    readonly participant: Participant,
  ) {}
  cursor(x: number, y: number) {
    this.hub.broadcast(this.room, null, EVT.cursor, { id: this.participant.id, cursor: { x, y } });
  }
  selection(ids: string[]) {
    this.hub.broadcast(this.room, null, EVT.selection, { id: this.participant.id, ids });
  }
  /** Edit the shared document as this peer; the change is broadcast and persisted. */
  edit(change: (doc: BoardDoc) => void) {
    const mirror = new BoardDoc();
    mirror.applyUpdate(this.room.doc.encodeState());
    let captured: Uint8Array | null = null;
    mirror.onUpdate((u) => (captured = u));
    change(mirror);
    if (captured) this.hub.applyToRoom(this.room, null, captured);
  }
  leave() {
    this.room.members.forEach((m) => m.fire(EVT.left, { id: this.participant.id }));
  }
}

/**
 * An in-memory stand-in for the realtime server, backed by FakeBoardsApi rows. It mimics the
 * protocol contract (join diff, acknowledged updates, `persisted` notices, presence) so UI tests
 * exercise the real CollabClient against a controllable "network".
 */
export class FakeRealtimeHub {
  offline = false;
  /** When true, updates are applied but not persisted (the UI must not say "Saved"). */
  holdPersist = false;
  denyJoin = false;
  role: Participant['role'] = 'editor';
  private rooms = new Map<string, Room>();
  private sockets = new Set<FakeSocket>();
  private colorIndex = 0;

  constructor(private readonly api: FakeBoardsApi) {}

  createSocket = (): RealtimeSocket => {
    const s = new FakeSocket(this);
    this.sockets.add(s);
    return s;
  };

  setOffline(value: boolean) {
    this.offline = value;
    for (const s of this.sockets) {
      if (value && s.connected) this.drop(s, 'transport close');
      if (!value && s.wantsConnection && !s.connected) this.tryConnect(s);
    }
  }

  tryConnect(s: FakeSocket) {
    later(() => {
      if (!s.wantsConnection || s.connected) return;
      if (this.offline) {
        s.fire('connect_error', new Error('offline'));
        setTimeout(() => this.tryConnect(s), 50); // socket.io keeps retrying by itself
        return;
      }
      s.connected = true;
      s.fire('connect');
    });
  }

  drop(s: FakeSocket, reason: string) {
    s.connected = false;
    if (s.boardId) {
      const room = this.rooms.get(s.boardId);
      if (room?.members.delete(s)) {
        this.broadcast(room, s, EVT.left, { id: s.participant?.id });
      }
    }
    s.boardId = null;
    s.fire('disconnect', reason);
  }

  private room(boardId: string): Room | null {
    let room = this.rooms.get(boardId);
    if (!room) {
      const row = this.api.rows.get(boardId);
      if (!row) return null;
      const doc = new BoardDoc();
      doc.applyUpdate(row.state);
      room = { doc, epoch: createId(), seq: 0, persistedSeq: 0, members: new Set() };
      this.rooms.set(boardId, room);
    }
    return room;
  }

  private makeParticipant(name: string, role: Participant['role'] = this.role): Participant {
    const color = PRESENCE_COLORS[this.colorIndex++ % PRESENCE_COLORS.length]!;
    return { id: createId(), name, color, role };
  }

  broadcast(room: Room, except: FakeSocket | null, event: string, payload: unknown) {
    for (const m of room.members)
      if (m !== except) later(() => m.connected && m.fire(event, payload));
  }

  applyToRoom(room: Room, from: FakeSocket | null, update: Uint8Array): number {
    room.doc.applyUpdate(update);
    room.seq++;
    const seq = room.seq;
    this.broadcast(room, from, EVT.update, { update });
    this.persist(room, seq);
    return seq;
  }

  /** Write through to the fake database and tell clients, unless persistence is being held. */
  private persist(room: Room, seq: number) {
    if (this.holdPersist) return;
    later(() => {
      if (this.holdPersist) return;
      for (const [id, r] of this.rooms) {
        if (r !== room) continue;
        const row = this.api.rows.get(id);
        if (!row) return;
        row.state = room.doc.encodeState();
        row.summary = {
          ...row.summary,
          revision: row.summary.revision + 1,
          objectCount: room.doc.size,
        };
      }
      room.persistedSeq = Math.max(room.persistedSeq, seq);
      this.broadcast(room, null, EVT.persisted, { epoch: room.epoch, seq: room.persistedSeq });
    });
  }

  /** Release held writes, as if the database came back. */
  releasePersist() {
    this.holdPersist = false;
    for (const room of this.rooms.values()) this.persist(room, room.seq);
  }

  /** Add a scripted peer to a board's room (the board must exist). */
  addPeer(boardId: string, name: string, role: Participant['role'] = this.role): FakePeer {
    const room = this.room(boardId)!;
    const participant = this.makeParticipant(name, role);
    room.members.forEach((m) => m.fire(EVT.joined, participant));
    return new FakePeer(this, room, participant);
  }

  deleteBoard(boardId: string) {
    this.api.rows.delete(boardId);
    const room = this.rooms.get(boardId);
    room?.members.forEach((m) => m.fire(EVT.deleted, { boardId }));
  }

  handle(s: FakeSocket, event: string, args: unknown[]) {
    const ack = args[args.length - 1] as ((r: unknown) => void) | undefined;
    const payload = args[0] as Record<string, unknown>;
    switch (event) {
      case EVT.join: {
        const boardId = String(payload.boardId);
        if (this.denyJoin) return ack?.({ ok: false, code: 'forbidden' });
        const room = this.room(boardId);
        if (!room) return ack?.({ ok: false, code: 'not_found' });
        const you = s.participant ?? this.makeParticipant(String(payload.displayName ?? 'Guest'));
        s.participant = you;
        s.boardId = boardId;
        const participants = [...room.members].map((m) => m.participant!);
        const result: JoinResult = {
          ok: true,
          update: room.doc.encodeUpdateSince(payload.stateVector as Uint8Array),
          stateVector: room.doc.encodeStateVector(),
          you,
          participants,
          title: this.api.rows.get(boardId)!.summary.title,
          epoch: room.epoch,
          seq: room.seq,
          persistedSeq: room.persistedSeq,
        };
        room.members.add(s);
        this.broadcast(room, s, EVT.joined, you);
        return ack?.(result);
      }
      case EVT.update: {
        const room = s.boardId ? this.rooms.get(s.boardId) : undefined;
        if (!room) return ack?.({ ok: false, code: 'forbidden' });
        const seq = this.applyToRoom(room, s, payload.update as Uint8Array);
        return ack?.({ ok: true, seq });
      }
      case EVT.cursor: {
        const room = s.boardId ? this.rooms.get(s.boardId) : undefined;
        if (room) this.broadcast(room, s, EVT.cursor, { id: s.participant!.id, cursor: payload });
        return;
      }
      case EVT.selection: {
        const room = s.boardId ? this.rooms.get(s.boardId) : undefined;
        if (room)
          this.broadcast(room, s, EVT.selection, { id: s.participant!.id, ids: payload.ids });
        return;
      }
    }
  }
}
