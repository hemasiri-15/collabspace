import { createContext, useContext, type ReactNode } from 'react';
import { io } from 'socket.io-client';
import type { RealtimeSocket } from '@collabspace/collaboration';

/** Creates the (not yet connected) socket for a board session. Swappable in tests. */
export type SocketFactory = () => RealtimeSocket;

/** Same origin as the page: in development Vite proxies /socket.io to the API server. */
const defaultFactory: SocketFactory = () =>
  io({
    autoConnect: false,
    transports: ['websocket', 'polling'],
    reconnectionDelay: 500,
    reconnectionDelayMax: 5000,
  });

const RealtimeContext = createContext<SocketFactory>(defaultFactory);

export function RealtimeProvider({
  createSocket,
  children,
}: {
  createSocket: SocketFactory;
  children: ReactNode;
}) {
  return <RealtimeContext.Provider value={createSocket}>{children}</RealtimeContext.Provider>;
}

export function useSocketFactory(): SocketFactory {
  return useContext(RealtimeContext);
}

const NAME_KEY = 'collabspace.displayName';

/** A display label only. It identifies nobody to the server (see docs/architecture.md). */
export function loadDisplayName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveDisplayName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // storage unavailable: the name simply is not remembered
  }
}
