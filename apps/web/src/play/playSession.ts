import { io, type Socket } from 'socket.io-client';
import { createContext, useContext } from 'react';
import { PLAY_NAMESPACE } from '@collabspace/shared';

/** Creates the (not yet connected) Draw and Guess socket. Swappable in tests. */
export type PlaySocketFactory = () => Socket;

/** Same origin as the page: in development Vite proxies /socket.io to the API server. */
export const defaultPlaySocket: PlaySocketFactory = () =>
  io(PLAY_NAMESPACE, {
    autoConnect: false,
    transports: ['websocket', 'polling'],
    reconnectionDelay: 500,
    reconnectionDelayMax: 4000,
  });

export const PlaySocketContext = createContext<PlaySocketFactory>(defaultPlaySocket);
export const usePlaySocketFactory = () => useContext(PlaySocketContext);

export interface SavedSeat {
  code: string;
  playerId: string;
  token: string;
}

const SEAT_KEY = 'collabspace.play.seat';
const NAME_KEY = 'collabspace.play.name';

/** Per-tab (sessionStorage) so a refresh can rejoin, but two tabs are two players. */
export function loadSeat(code?: string): SavedSeat | null {
  try {
    const raw = sessionStorage.getItem(SEAT_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<SavedSeat>;
    if (
      typeof v.code !== 'string' ||
      typeof v.playerId !== 'string' ||
      typeof v.token !== 'string'
    ) {
      return null;
    }
    if (code && v.code !== code.toUpperCase()) return null;
    return { code: v.code, playerId: v.playerId, token: v.token };
  } catch {
    return null;
  }
}
export function saveSeat(seat: SavedSeat): void {
  try {
    sessionStorage.setItem(SEAT_KEY, JSON.stringify(seat));
  } catch {
    /* private mode: rejoin after refresh is simply unavailable */
  }
}
export function clearSeat(): void {
  try {
    sessionStorage.removeItem(SEAT_KEY);
  } catch {
    /* ignore */
  }
}
export function loadPlayName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}
export function savePlayName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name.slice(0, 40));
  } catch {
    /* ignore */
  }
}
