import type { Server, Socket } from 'socket.io';
import type { ZodType } from 'zod';
import {
  PLAY_EVT,
  PLAY_NAMESPACE,
  playChoosePayloadSchema,
  playCreatePayloadSchema,
  playGuessPayloadSchema,
  playJoinPayloadSchema,
  playRejoinPayloadSchema,
  playSettingsPayloadSchema,
  playStrokePayloadSchema,
  type JoinedAck,
  type PlayAck,
  type PlayError,
} from '@collabspace/shared';
import { RateLimiter } from '../realtime/rateLimit';
import { PlayManager, systemDeps } from './manager';
import { PlayFault, type GameRoom, type RoomDeps } from './room';

interface Logger {
  warn(obj: object, msg?: string): void;
  error(obj: object, msg?: string): void;
}

export interface PlayServer {
  manager: PlayManager;
  close(): void;
}

interface Binding {
  room: GameRoom;
  playerId: string;
}

const channel = (code: string) => `play:${code}`;

/**
 * The Draw and Guess namespace. Rooms live in memory only. Every payload is schema-validated,
 * every action is rate-limited, and a socket can only act on the one room and player it is bound
 * to by the server (never by a later message).
 */
export function attachPlay(io: Server, opts: { logger: Logger; deps?: RoomDeps }): PlayServer {
  const { logger } = opts;
  const nsp = io.of(PLAY_NAMESPACE);

  const sendState = (room: GameRoom, playerId: string) => {
    const sid = room.socketOf(playerId);
    if (sid) nsp.to(sid).emit(PLAY_EVT.state, room.snapshotFor(playerId));
  };
  const broadcast = (room: GameRoom) => {
    for (const id of room.connectedIds()) sendState(room, id);
  };

  const manager = new PlayManager(
    {
      changed: broadcast,
      removed(code) {
        nsp.to(channel(code)).emit(PLAY_EVT.closed, {});
        nsp.in(channel(code)).socketsLeave(channel(code));
      },
    },
    opts.deps ?? systemDeps(),
  );
  manager.start();

  nsp.on('connection', (socket: Socket) => {
    let bound: Binding | null = null;
    let strikes = 0;
    const joinLimit = new RateLimiter(1, 5);
    const actLimit = new RateLimiter(10, 30);
    const strokeLimit = new RateLimiter(60, 150);
    const guessLimit = new RateLimiter(3, 6);

    const strike = (why: string) => {
      strikes++;
      logger.warn({ socketId: socket.id, why, strikes }, 'play protocol violation');
      if (strikes >= 8) socket.disconnect(true);
    };

    const fail = (error: PlayError, message: string): PlayAck => ({ ok: false, error, message });

    const run = <T>(
      event: string,
      schema: ZodType<T>,
      limiter: RateLimiter,
      handler: (data: T) => PlayAck | JoinedAck | void,
      needsBinding = true,
    ) => {
      socket.on(event, (raw: unknown, ack?: (r: PlayAck) => void) => {
        const reply = (r: PlayAck) => typeof ack === 'function' && ack(r);
        try {
          if (!limiter.take()) return reply(fail('rate_limited', 'Slow down a little.'));
          if (needsBinding && !bound) return reply(fail('forbidden', 'Join a room first.'));
          const parsed = schema.safeParse(raw ?? {});
          if (!parsed.success) {
            strike(`bad ${event} payload`);
            return reply(fail('invalid', 'That request was not valid.'));
          }
          reply((handler(parsed.data) ?? { ok: true }) as PlayAck);
        } catch (err) {
          if (err instanceof PlayFault) return reply(fail(err.code, err.message));
          logger.error({ err, event }, 'play handler failed');
          reply(fail('invalid', 'Something went wrong.'));
        }
      });
    };

    const bind = (room: GameRoom, playerId: string) => {
      bound = { room, playerId };
      void socket.join(channel(room.code));
    };

    const joined = (room: GameRoom, playerId: string, token: string): JoinedAck => ({
      ok: true,
      code: room.code,
      playerId,
      token,
      state: room.snapshotFor(playerId),
    });

    const sendCanvas = (room: GameRoom) => {
      socket.emit(PLAY_EVT.canvas, { type: 'full', strokes: room.canvas() });
    };

    const guard = <T>(fn: () => T): T => {
      if (bound) throw new PlayFault('invalid', 'You are already in a room.');
      return fn();
    };

    run(
      PLAY_EVT.create,
      playCreatePayloadSchema,
      joinLimit,
      (d) =>
        guard(() => {
          const room = manager.create(d.settings);
          try {
            const p = room.addPlayer(d.name, socket.id);
            bind(room, p.id);
            return joined(room, p.id, p.token);
          } catch (err) {
            manager.remove(room.code);
            throw err;
          }
        }),
      false,
    );

    run(
      PLAY_EVT.join,
      playJoinPayloadSchema,
      joinLimit,
      (d) =>
        guard(() => {
          const room = manager.get(d.code);
          if (!room)
            throw new PlayFault('not_found', 'No room has that code. Rooms are temporary.');
          const p = room.addPlayer(d.name, socket.id);
          bind(room, p.id);
          broadcast(room);
          return joined(room, p.id, p.token);
        }),
      false,
    );

    run(
      PLAY_EVT.rejoin,
      playRejoinPayloadSchema,
      joinLimit,
      (d) =>
        guard(() => {
          const room = manager.get(d.code);
          if (!room) throw new PlayFault('not_found', 'That room has ended. Rooms are temporary.');
          const old = room.socketOf(d.playerId);
          const p = room.rejoin(d.playerId, d.token, socket.id);
          if (old && old !== socket.id) nsp.sockets.get(old)?.disconnect(true);
          bind(room, p.id);
          sendCanvas(room);
          broadcast(room);
          return joined(room, p.id, p.token);
        }),
      false,
    );

    const act = (fn: (b: Binding) => void) => () => {
      const result = fn(bound!);
      broadcast(bound!.room);
      return result;
    };
    const none = {
      safeParse: (x: unknown) => ({ success: true as const, data: x }),
    } as unknown as ZodType<unknown>;

    run(PLAY_EVT.settings, playSettingsPayloadSchema, actLimit, (d) =>
      act((b) => b.room.setSettings(b.playerId, d.settings))(),
    );
    run(PLAY_EVT.start, none, actLimit, () => act((b) => b.room.start(b.playerId))());
    run(PLAY_EVT.rematch, none, actLimit, () => act((b) => b.room.rematch(b.playerId))());
    run(PLAY_EVT.choose, playChoosePayloadSchema, actLimit, (d) =>
      act((b) => b.room.choose(b.playerId, d.word))(),
    );

    run(PLAY_EVT.guess, playGuessPayloadSchema, guessLimit, (d) => {
      const b = bound!;
      const result = b.room.guess(b.playerId, d.text);
      broadcast(b.room);
      return { ok: true, result } as PlayAck;
    });

    run(PLAY_EVT.stroke, playStrokePayloadSchema, strokeLimit, (d) => {
      const b = bound!;
      if (b.room.addStroke(b.playerId, d.stroke)) {
        socket.to(channel(b.room.code)).emit(PLAY_EVT.canvas, { type: 'stroke', stroke: d.stroke });
      }
    });
    run(PLAY_EVT.undo, none, actLimit, () => {
      const b = bound!;
      const id = b.room.undoStroke(b.playerId);
      if (id) socket.to(channel(b.room.code)).emit(PLAY_EVT.canvas, { type: 'undo', id });
    });
    run(PLAY_EVT.clear, none, actLimit, () => {
      const b = bound!;
      b.room.clearCanvas(b.playerId);
      socket.to(channel(b.room.code)).emit(PLAY_EVT.canvas, { type: 'clear' });
    });

    run(PLAY_EVT.leave, none, actLimit, () => {
      const b = bound!;
      bound = null;
      void socket.leave(channel(b.room.code));
      b.room.leave(b.playerId);
      if (b.room.playerCount() === 0) manager.remove(b.room.code);
      else broadcast(b.room);
    });

    socket.on('disconnect', () => {
      if (!bound) return;
      const { room } = bound;
      bound = null;
      try {
        room.detach(socket.id);
        broadcast(room);
      } catch (err) {
        logger.error({ err }, 'play disconnect failed');
      }
    });
  });

  return {
    manager,
    close() {
      manager.stop();
    },
  };
}
