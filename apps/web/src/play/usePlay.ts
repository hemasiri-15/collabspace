import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import {
  PLAY_EVT,
  type JoinedAck,
  type PlayAck,
  type PlayState,
  type PlayStroke,
} from '@collabspace/shared';
import { clearSeat, loadSeat, saveSeat, usePlaySocketFactory } from './playSession';

export type PlayLink = 'connecting' | 'online' | 'offline';

type CanvasMessage =
  | { type: 'full'; strokes: PlayStroke[] }
  | { type: 'stroke'; stroke: PlayStroke }
  | { type: 'undo'; id: string }
  | { type: 'clear' };

export interface PlayApi {
  state: PlayState | null;
  link: PlayLink;
  /** Why the room is not available (ended, not found...). */
  gone: string | null;
  error: string | null;
  strokes: readonly PlayStroke[];
  /** Counter that changes whenever `strokes` changes. */
  strokeVersion: number;
  createRoom(name: string, settings?: Record<string, unknown>): Promise<string | null>;
  joinRoom(code: string, name: string): Promise<boolean>;
  send(event: keyof typeof PLAY_EVT, payload?: unknown): Promise<PlayAck & { result?: string }>;
  drawStroke(stroke: PlayStroke): void;
  undo(): void;
  clear(): void;
  leave(): void;
}

/**
 * One player's connection to a Draw and Guess room. The server owns the game: this only sends
 * intentions and renders the personalised state it is given. A refresh or a dropped connection
 * rejoins with the per-tab seat token.
 */
export function usePlay(initialCode?: string): PlayApi {
  const factory = usePlaySocketFactory();
  const socketRef = useRef<Socket | null>(null);
  const [state, setState] = useState<PlayState | null>(null);
  const [link, setLink] = useState<PlayLink>('connecting');
  const [gone, setGone] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const strokesRef = useRef<PlayStroke[]>([]);
  const [strokeVersion, setStrokeVersion] = useState(0);
  const turnKey = useRef('');
  const codeRef = useRef(initialCode?.toUpperCase());
  const joinedRef = useRef(false);

  const touch = () => setStrokeVersion((n) => n + 1);

  const applyState = useCallback((s: PlayState) => {
    // A new turn (or a new game) starts with an empty canvas.
    const key = `${s.turn?.index ?? 0}:${s.phase}`;
    if (key !== turnKey.current && (s.phase === 'choosing' || s.phase === 'lobby')) {
      strokesRef.current = [];
      touch();
    }
    turnKey.current = key;
    setState(s);
  }, []);

  const adopt = useCallback(
    (ack: JoinedAck) => {
      if (!ack.ok) return false;
      codeRef.current = ack.code;
      joinedRef.current = true;
      saveSeat({ code: ack.code, playerId: ack.playerId, token: ack.token });
      setGone(null);
      applyState(ack.state);
      return true;
    },
    [applyState],
  );

  useEffect(() => {
    const socket = factory();
    socketRef.current = socket;
    const tryRejoin = () => {
      const seat = loadSeat(codeRef.current);
      if (!seat) return;
      socket.emit(PLAY_EVT.rejoin, seat, (ack: JoinedAck) => {
        if (ack.ok) adopt(ack);
        else {
          clearSeat();
          joinedRef.current = false;
          setState(null);
          setGone(ack.message);
        }
      });
    };
    socket.on('connect', () => {
      setLink('online');
      tryRejoin();
    });
    socket.on('disconnect', () => setLink('offline'));
    socket.on('connect_error', () => setLink('offline'));
    socket.on(PLAY_EVT.state, (s: PlayState) => applyState(s));
    socket.on(PLAY_EVT.closed, () => {
      clearSeat();
      joinedRef.current = false;
      setState(null);
      setGone(
        'This room has ended. Rooms are temporary and disappear when empty or when the server restarts.',
      );
    });
    socket.on(PLAY_EVT.canvas, (m: CanvasMessage) => {
      if (m.type === 'full') strokesRef.current = [...m.strokes];
      else if (m.type === 'stroke') strokesRef.current = [...strokesRef.current, m.stroke];
      else if (m.type === 'undo')
        strokesRef.current = strokesRef.current.filter((s) => s.id !== m.id);
      else if (m.type === 'clear') strokesRef.current = [];
      touch();
    });
    socket.connect();
    return () => {
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
    };
  }, [factory, adopt, applyState]);

  const emit = useCallback(
    (event: string, payload?: unknown) =>
      new Promise<PlayAck & { result?: string }>((resolve) => {
        const socket = socketRef.current;
        if (!socket || !socket.connected) {
          resolve({ ok: false, error: 'invalid', message: 'You are offline. Reconnecting…' });
          return;
        }
        const timer = setTimeout(
          () => resolve({ ok: false, error: 'invalid', message: 'The server did not answer.' }),
          8000,
        );
        socket.emit(event, payload, (r: PlayAck & { result?: string }) => {
          clearTimeout(timer);
          resolve(r);
        });
      }),
    [],
  );

  const createRoom = useCallback(
    async (name: string, settings?: Record<string, unknown>) => {
      setError(null);
      const ack = (await emit(PLAY_EVT.create, {
        name,
        ...(settings && { settings }),
      })) as JoinedAck;
      if (ack.ok && adopt(ack)) return ack.code;
      if (!ack.ok) setError(ack.message);
      return null;
    },
    [emit, adopt],
  );

  const joinRoom = useCallback(
    async (code: string, name: string) => {
      setError(null);
      const ack = (await emit(PLAY_EVT.join, { code, name })) as JoinedAck;
      if (ack.ok) return adopt(ack);
      setError(ack.message);
      return false;
    },
    [emit, adopt],
  );

  const send = useCallback<PlayApi['send']>(
    async (event, payload) => {
      const r = await emit(PLAY_EVT[event], payload);
      if (!r.ok) setError(r.message);
      else setError(null);
      return r;
    },
    [emit],
  );

  const drawStroke = useCallback(
    (stroke: PlayStroke) => {
      strokesRef.current = [...strokesRef.current, stroke];
      touch();
      void emit(PLAY_EVT.stroke, { stroke }).then((r) => {
        if (!r.ok) {
          strokesRef.current = strokesRef.current.filter((s) => s.id !== stroke.id);
          touch();
          setError(r.message);
        }
      });
    },
    [emit],
  );

  const undo = useCallback(() => {
    const last = strokesRef.current[strokesRef.current.length - 1];
    if (!last) return;
    strokesRef.current = strokesRef.current.slice(0, -1);
    touch();
    void emit(PLAY_EVT.undo);
  }, [emit]);

  const clear = useCallback(() => {
    strokesRef.current = [];
    touch();
    void emit(PLAY_EVT.clear);
  }, [emit]);

  const leave = useCallback(() => {
    void emit(PLAY_EVT.leave);
    clearSeat();
    joinedRef.current = false;
    strokesRef.current = [];
    setState(null);
  }, [emit]);

  return {
    state,
    link,
    gone,
    error,
    strokes: strokesRef.current,
    strokeVersion,
    createRoom,
    joinRoom,
    send,
    drawStroke,
    undo,
    clear,
    leave,
  };
}
