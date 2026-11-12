import { randomBytes, randomInt, randomUUID } from 'node:crypto';
import { PLAY_LIMITS, type PlaySettings } from '@collabspace/shared';
import { GameRoom, PlayFault, type RoomDeps } from './room';

/** No 0/O/1/I/L: codes are read aloud and typed by hand. */
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const MANAGER_LIMITS = {
  maxRooms: 200,
  /** A room nobody is connected to is dropped after this long. */
  emptyRoomMs: 5 * 60_000,
  /** Any room is dropped after this long without a connected player's activity. */
  idleRoomMs: 60 * 60_000,
  tickMs: 500,
} as const;

export const systemDeps = (): RoomDeps => ({
  now: () => Date.now(),
  random: () => randomInt(0, 2 ** 30) / 2 ** 30,
  token: () => randomBytes(24).toString('base64url'),
  id: () => randomUUID(),
});

export interface ManagerHooks {
  /** Called when a room's visible state changed during a tick. */
  changed(room: GameRoom): void;
  /** Called when a room is removed (so sockets can be told). */
  removed(code: string): void;
}

/**
 * Registry of live rooms. Everything is in memory on purpose: a restart ends every game.
 * Bounded by a room cap and by cleanup of empty and idle rooms.
 */
export class PlayManager {
  private rooms = new Map<string, GameRoom>();
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly hooks: ManagerHooks,
    private readonly deps: RoomDeps = systemDeps(),
    private readonly limits: { [K in keyof typeof MANAGER_LIMITS]: number } = MANAGER_LIMITS,
  ) {}

  start(): void {
    if (this.timer) return;
    this.timer = setInterval(() => this.tick(), this.limits.tickMs);
    this.timer.unref();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    for (const code of [...this.rooms.keys()]) this.remove(code);
  }

  size(): number {
    return this.rooms.size;
  }

  get(code: string): GameRoom | undefined {
    return this.rooms.get(code.toUpperCase());
  }

  create(settings: Partial<PlaySettings> | undefined): GameRoom {
    if (this.rooms.size >= this.limits.maxRooms) {
      this.sweep();
      if (this.rooms.size >= this.limits.maxRooms) {
        throw new PlayFault('too_many_rooms', 'The server is busy. Try again in a few minutes.');
      }
    }
    let code = '';
    for (let tries = 0; tries < 50; tries++) {
      code = Array.from(
        { length: PLAY_LIMITS.codeLength },
        () => ALPHABET[randomInt(ALPHABET.length)],
      ).join('');
      if (!this.rooms.has(code)) break;
      code = '';
    }
    if (!code) throw new PlayFault('too_many_rooms', 'Could not allocate a room code.');
    const room = new GameRoom(code, settings, this.deps);
    this.rooms.set(code, room);
    return room;
  }

  remove(code: string): void {
    if (this.rooms.delete(code)) this.hooks.removed(code);
  }

  /** Drop rooms that are empty or abandoned. Exposed for tests. */
  sweep(): void {
    const now = this.deps.now();
    for (const [code, room] of this.rooms) {
      const idle = now - room.lastActivity();
      if (room.playerCount() === 0 && idle > 30_000) this.remove(code);
      else if (!room.anyConnected() && idle > this.limits.emptyRoomMs) this.remove(code);
      else if (
        idle > this.limits.idleRoomMs &&
        room.phase !== 'drawing' &&
        room.phase !== 'choosing'
      ) {
        this.remove(code);
      }
    }
  }

  tick(): void {
    for (const room of this.rooms.values()) {
      try {
        if (room.tick()) this.hooks.changed(room);
      } catch {
        // A bug in one room must not stop the others.
      }
    }
    this.sweep();
  }
}
