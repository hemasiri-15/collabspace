import type { Server as HttpServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { Server, type Socket } from 'socket.io';
import {
  cursorPayloadSchema,
  EVT,
  joinPayloadSchema,
  PRESENCE_COLORS,
  REALTIME_LIMITS,
  selectionPayloadSchema,
  updatePayloadSchema,
  type JoinFailure,
  type JoinResult,
  type Participant,
  type UpdateResult,
} from '@collabspace/shared';
import type { Logger } from 'pino';
import type { Authorizer } from './authz';
import { RateLimiter } from './rateLimit';
import { RoomError, type Room, type RoomManager } from './rooms';

export interface RealtimeOptions {
  manager: RoomManager;
  authorizer: Authorizer;
  logger: Logger;
  /** Browser origins allowed to open a socket. Requests without an Origin (non-browser) pass. */
  allowedOrigins: readonly string[];
}

export interface RealtimeServer {
  io: Server;
  /** Number of sockets currently joined to a board, for tests and diagnostics. */
  connections(): number;
  close(): Promise<void>;
}

interface Member {
  participant: Participant;
  room: Room;
  socket: Socket;
}

const roomName = (boardId: string) => `board:${boardId}`;

/**
 * Socket.IO front end for the room manager. Everything arriving here is untrusted: payloads are
 * schema-validated, sizes and rates are limited, and a socket can only ever touch the single board
 * it joined (the room is chosen by the server from the validated join, never by later messages).
 */
export function attachRealtime(http: HttpServer, opts: RealtimeOptions): RealtimeServer {
  const { manager, authorizer, logger } = opts;
  const allowed = new Set(opts.allowedOrigins);

  const io = new Server(http, {
    serveClient: false,
    maxHttpBufferSize: REALTIME_LIMITS.maxUpdateBytes + 64 * 1024,
    pingInterval: 10_000,
    pingTimeout: 10_000,
    allowRequest: (req, cb) => {
      const origin = req.headers.origin;
      cb(null, !origin || allowed.has(origin));
    },
  });

  const members = new Map<string, Member>(); // socket.id -> member

  manager.setHooks({
    onUpdate(room, update, origin) {
      const target = io.to(roomName(room.boardId));
      // Updates that came from a client are not echoed back to it (it already has them).
      (typeof origin === 'string' && members.has(origin) ? target.except(origin) : target).emit(
        EVT.update,
        { update },
      );
    },
    onPersisted(room, info) {
      io.to(roomName(room.boardId)).emit(EVT.persisted, info);
    },
    onPersistFailed(room) {
      io.to(roomName(room.boardId)).emit(EVT.persistFailed, {});
    },
    onMeta(room) {
      io.to(roomName(room.boardId)).emit(EVT.meta, { title: room.title });
    },
    onDeleted(room) {
      io.to(roomName(room.boardId)).emit(EVT.deleted, {});
    },
  });

  io.on('connection', (socket) => {
    const updateLimit = new RateLimiter(30, 120);
    const joinLimit = new RateLimiter(1, 5);
    const presenceLimit = new RateLimiter(40, 60);
    let member: Member | null = null;
    let joining = false;
    let strikes = 0;

    const strike = (why: string) => {
      strikes++;
      logger.warn({ socketId: socket.id, why, strikes }, 'realtime protocol violation');
      if (strikes >= 5) socket.disconnect(true);
    };

    socket.on(EVT.join, async (raw: unknown, ack?: (r: JoinResult) => void) => {
      const reply = (r: JoinResult) => typeof ack === 'function' && ack(r);
      const fail = (code: JoinFailure) => reply({ ok: false, code });
      if (member || joining) return fail('invalid');
      if (!joinLimit.take()) return fail('rate_limited');
      const parsed = joinPayloadSchema.safeParse(raw);
      if (!parsed.success) {
        strike('bad join payload');
        return fail('invalid');
      }
      joining = true;
      let room: Room | null = null;
      try {
        const decision = await authorizer.authorize({
          headers: socket.handshake.headers,
          address: socket.handshake.address,
          boardId: parsed.data.boardId,
          accessToken: parsed.data.accessToken,
          requestedName: parsed.data.displayName,
        });
        if (!decision.ok) return fail('forbidden');
        room = await manager.acquire(parsed.data.boardId);
        if (socket.disconnected) {
          await manager.release(room);
          room = null;
          return;
        }

        const taken = new Set(
          [...members.values()].filter((m) => m.room === room).map((m) => m.participant.color),
        );
        const color =
          PRESENCE_COLORS.find((c) => !taken.has(c)) ??
          PRESENCE_COLORS[members.size % PRESENCE_COLORS.length]!;
        const participant: Participant = {
          id: decision.principal.id + randomBytes(2).toString('hex'),
          name: decision.principal.displayName,
          color,
          role: decision.principal.role,
        };

        // Everything from here to the ack is synchronous: no update can fall between the diff we
        // compute and the moment this socket starts receiving broadcasts.
        const update = room.doc.encodeUpdateSince(parsed.data.stateVector);
        const stateVector = room.doc.encodeStateVector();
        const others = [...members.values()]
          .filter((m) => m.room === room)
          .map((m) => m.participant);
        member = { participant, room, socket };
        members.set(socket.id, member);
        logger.info(
          { socketId: socket.id, boardId: room.boardId, participantId: participant.id, memberCount: members.size },
          'realtime participant joined',
        );
        void socket.join(roomName(room.boardId));
        socket.to(roomName(room.boardId)).emit(EVT.joined, participant);
        reply({
          ok: true,
          update,
          stateVector,
          you: participant,
          participants: others,
          title: room.title,
          epoch: room.epoch,
          seq: room.seq,
          persistedSeq: room.persistedSeq,
        });
        room = null; // ownership of the reference moves to the member
      } catch (err) {
        if (err instanceof RoomError) fail(err.code);
        else {
          // A state vector Yjs cannot decode lands here too.
          logger.warn({ err: { message: (err as Error).message } }, 'join failed');
          fail(
            err instanceof Error && /Unexpected|Integer|Invalid/i.test(err.message)
              ? 'invalid'
              : 'error',
          );
        }
      } finally {
        joining = false;
        if (room) void manager.release(room); // join failed after acquire
      }
    });

    socket.on(EVT.update, (raw: unknown, ack?: (r: UpdateResult) => void) => {
      const reply = (r: UpdateResult) => typeof ack === 'function' && ack(r);
      if (!member) return reply({ ok: false, code: 'forbidden' });
      if (member.participant.role !== 'editor') return reply({ ok: false, code: 'forbidden' });
      if (!updateLimit.take()) return reply({ ok: false, code: 'rate_limited' });
      const parsed = updatePayloadSchema.safeParse(raw);
      if (!parsed.success) {
        strike('bad update payload');
        return reply({ ok: false, code: 'invalid' });
      }
      try {
        const { purged } = manager.applyUntrusted(member.room, parsed.data.update, socket.id);
        if (purged > 0) strike(`update contained ${purged} invalid object(s)`);
        reply({ ok: true, seq: member.room.seq });
      } catch {
        strike('undecodable update');
        reply({ ok: false, code: 'invalid' });
      }
    });

    // Presence is fire-and-forget and volatile: dropping a frame is fine, queueing is not.
    socket.on(EVT.cursor, (raw: unknown) => {
      if (!member || !presenceLimit.take()) return;
      const parsed = cursorPayloadSchema.safeParse(raw);
      if (!parsed.success) return strike('bad cursor payload');
      socket.volatile
        .to(roomName(member.room.boardId))
        .emit(EVT.cursor, { id: member.participant.id, cursor: parsed.data });
    });

    socket.on(EVT.selection, (raw: unknown) => {
      if (!member || !presenceLimit.take()) return;
      const parsed = selectionPayloadSchema.safeParse(raw);
      if (!parsed.success) return strike('bad selection payload');
      socket.volatile
        .to(roomName(member.room.boardId))
        .emit(EVT.selection, { id: member.participant.id, ids: parsed.data.ids });
    });

    socket.on('disconnect', () => {
      const m = member;
      member = null;
      if (!m) return;
      members.delete(socket.id);
      logger.info(
        { socketId: socket.id, boardId: m.room.boardId, participantId: m.participant.id, memberCount: members.size },
        'realtime participant left',
      );
      io.to(roomName(m.room.boardId)).emit(EVT.left, { id: m.participant.id });
      void manager.release(m.room);
    });
  });

  return {
    io,
    connections: () => members.size,
    close: () =>
      new Promise<void>((resolve) => {
        void io.close(() => resolve());
      }),
  };
}
