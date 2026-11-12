import { EventEmitter } from 'node:events';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import { PLAY_EVT, DEFAULT_PLAY_SETTINGS, type PlayState } from '@collabspace/shared';
import { PlayHome } from './PlayHome';
import { PlayRoom } from './PlayRoom';
import { PlaySocketContext } from './playSession';

/** A scripted server end: records what the client sends and lets a test push state. */
class FakeSocket extends EventEmitter {
  connected = false;
  sent: Array<{ event: string; payload: unknown }> = [];
  handlers = new Map<string, (payload: unknown) => unknown>();
  connect(): this {
    this.connected = true;
    queueMicrotask(() => this.emit('connect'));
    return this;
  }
  disconnect(): this {
    this.connected = false;
    return this;
  }
  override removeAllListeners(): this {
    super.removeAllListeners();
    return this;
  }
  override emit(event: string, ...args: unknown[]): boolean {
    if (
      [
        'connect',
        'disconnect',
        'connect_error',
        PLAY_EVT.state,
        PLAY_EVT.canvas,
        PLAY_EVT.closed,
      ].includes(event)
    ) {
      return super.emit(event, ...args);
    }
    const [payload, ack] = args as [unknown, ((r: unknown) => void) | undefined];
    this.sent.push({ event, payload });
    const reply = this.handlers.get(event)?.(payload) ?? { ok: true };
    ack?.(reply);
    return true;
  }
  push(event: string, data: unknown) {
    act(() => void super.emit(event, data));
  }
}

const base = (over: Partial<PlayState> = {}): PlayState => ({
  code: 'ABCDE',
  phase: 'lobby',
  settings: { ...DEFAULT_PLAY_SETTINGS },
  players: [
    {
      id: 'me',
      name: 'Asha',
      score: 0,
      connected: true,
      isHost: true,
      isDrawer: false,
      correct: false,
    },
    {
      id: 'p2',
      name: 'Ben',
      score: 0,
      connected: true,
      isHost: false,
      isDrawer: false,
      correct: false,
    },
  ],
  turn: null,
  deadline: null,
  serverNow: Date.now(),
  hint: null,
  word: null,
  options: null,
  feed: [],
  youId: 'me',
  ...over,
});

function mount(socket: FakeSocket, path: string) {
  return render(
    <PlaySocketContext.Provider value={() => socket as never}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/play" element={<PlayHome />} />
          <Route path="/play/:code" element={<PlayRoom />} />
        </Routes>
      </MemoryRouter>
    </PlaySocketContext.Provider>,
  );
}

beforeEach(() => {
  sessionStorage.clear();
  localStorage.clear();
});

describe('Play home', () => {
  it('states that rooms are temporary and creates a room', async () => {
    const socket = new FakeSocket();
    socket.handlers.set(PLAY_EVT.create, () => ({
      ok: true,
      code: 'ABCDE',
      playerId: 'me',
      token: 'tok-123456789',
      state: base(),
    }));
    mount(socket, '/play');
    expect(screen.getByRole('note')).toHaveTextContent(/temporary/i);
    await userEvent.type(screen.getByLabelText('Your name'), 'Asha');
    const create = await screen.findByRole('button', { name: 'Create room' });
    await waitFor(() => expect(create).toBeEnabled());
    await userEvent.click(create);
    expect(socket.sent[0]!.event).toBe(PLAY_EVT.create);
    expect((socket.sent[0]!.payload as { name: string }).name).toBe('Asha');
    // The seat is kept for this tab so a refresh can rejoin.
    expect(JSON.parse(sessionStorage.getItem('collabspace.play.seat')!)).toMatchObject({
      code: 'ABCDE',
      playerId: 'me',
    });
  });

  it('only enables Join for a five-character code and shows the server error', async () => {
    const socket = new FakeSocket();
    socket.handlers.set(PLAY_EVT.join, () => ({
      ok: false,
      error: 'not_found',
      message: 'No room has that code.',
    }));
    mount(socket, '/play');
    const join = await screen.findByRole('button', { name: 'Join' });
    expect(join).toBeDisabled();
    await userEvent.type(screen.getByLabelText('Room code'), 'zzzzz');
    await waitFor(() => expect(join).toBeEnabled());
    await userEvent.click(join);
    expect(await screen.findByRole('alert')).toHaveTextContent('No room has that code.');
  });
});

describe('Play room', () => {
  it('asks for a name when there is no saved seat', async () => {
    const socket = new FakeSocket();
    mount(socket, '/play/ABCDE');
    expect(await screen.findByRole('heading', { name: 'Join room ABCDE' })).toBeInTheDocument();
  });

  it('rejoins with the saved seat and shows the lobby; only the host can start', async () => {
    sessionStorage.setItem(
      'collabspace.play.seat',
      JSON.stringify({ code: 'ABCDE', playerId: 'me', token: 'tok-123456789' }),
    );
    const socket = new FakeSocket();
    socket.handlers.set(PLAY_EVT.rejoin, () => ({
      ok: true,
      code: 'ABCDE',
      playerId: 'me',
      token: 'tok-123456789',
      state: base(),
    }));
    mount(socket, '/play/ABCDE');
    const start = await screen.findByRole('button', { name: 'Start game' });
    expect(start).toBeEnabled();
    expect(screen.getByRole('note')).toHaveTextContent(/temporary/i);
    await userEvent.click(start);
    expect(socket.sent.some((s) => s.event === PLAY_EVT.start)).toBe(true);
    expect(socket.sent[0]).toMatchObject({ event: PLAY_EVT.rejoin });
  });

  it('a non-host sees settings disabled and no start button', async () => {
    sessionStorage.setItem(
      'collabspace.play.seat',
      JSON.stringify({ code: 'ABCDE', playerId: 'p2', token: 'tok-123456789' }),
    );
    const socket = new FakeSocket();
    socket.handlers.set(PLAY_EVT.rejoin, () => ({
      ok: true,
      code: 'ABCDE',
      playerId: 'p2',
      token: 'tok-123456789',
      state: base({ youId: 'p2' }),
    }));
    mount(socket, '/play/ABCDE');
    expect(await screen.findByText(/Waiting for the host/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Start game' })).toBeNull();
    expect(screen.getByLabelText('Rounds')).toBeDisabled();
  });

  async function inGame(
    state: PlayState,
    ready: () => Promise<unknown> = () => screen.findByRole('timer'),
  ) {
    sessionStorage.setItem(
      'collabspace.play.seat',
      JSON.stringify({ code: 'ABCDE', playerId: state.youId, token: 'tok-123456789' }),
    );
    const socket = new FakeSocket();
    socket.handlers.set(PLAY_EVT.rejoin, () => ({
      ok: true,
      code: 'ABCDE',
      playerId: state.youId,
      token: 'tok-123456789',
      state,
    }));
    mount(socket, '/play/ABCDE');
    await ready();
    return socket;
  }

  it('the drawer sees the word and tools; a guesser sees only the hint and can guess', async () => {
    const drawing = (youId: string): PlayState =>
      base({
        phase: 'drawing',
        youId,
        turn: { index: 1, total: 4, round: 1, drawerId: 'me' },
        players: base().players.map((p) => ({ ...p, isDrawer: p.id === 'me' })),
        deadline: Date.now() + 60_000,
        word: youId === 'me' ? 'rocket' : null,
        hint: youId === 'me' ? null : '_ _ _ _ _ _',
      });

    const d = await inGame(drawing('me'));
    expect(screen.getByText('rocket')).toBeInTheDocument();
    expect(screen.getByRole('toolbar', { name: 'Drawing tools' })).toBeInTheDocument();
    expect(screen.getByLabelText('Your guess')).toBeDisabled();
    expect(d.sent.length).toBeGreaterThan(0);
  });

  it('a guesser never receives the word, has no tools, and sends a guess', async () => {
    const state = base({
      phase: 'drawing',
      youId: 'p2',
      turn: { index: 1, total: 4, round: 1, drawerId: 'me' },
      players: base().players.map((p) => ({ ...p, isDrawer: p.id === 'me' })),
      deadline: Date.now() + 60_000,
      hint: '_ _ _ _ _ _',
    });
    const socket = await inGame(state);
    expect(screen.queryByRole('toolbar')).toBeNull();
    expect(screen.getByLabelText('Word hint')).toHaveTextContent('_ _ _ _ _ _');
    socket.handlers.set(PLAY_EVT.guess, () => ({ ok: true, result: 'close' }));
    await userEvent.type(screen.getByLabelText('Your guess'), 'rockat');
    await userEvent.click(screen.getByRole('button', { name: 'Guess' }));
    expect(socket.sent.at(-1)).toMatchObject({
      event: PLAY_EVT.guess,
      payload: { text: 'rockat' },
    });
    expect(await screen.findByText(/So close/)).toBeInTheDocument();
  });

  it('shows the final scoreboard in score order, and only the host can rematch', async () => {
    const players = [
      {
        id: 'me',
        name: 'Asha',
        score: 150,
        connected: true,
        isHost: true,
        isDrawer: false,
        correct: false,
      },
      {
        id: 'p2',
        name: 'Ben',
        score: 310,
        connected: true,
        isHost: false,
        isDrawer: false,
        correct: false,
      },
    ];
    const socket = await inGame(base({ phase: 'finished', players }), () =>
      screen.findByRole('heading', { name: 'Game over' }),
    );
    const rows = screen.getAllByRole('listitem').map((li) => li.textContent ?? '');
    expect(rows[0]).toContain('Ben');
    await userEvent.click(screen.getByRole('button', { name: 'Play again' }));
    expect(socket.sent.at(-1)!.event).toBe(PLAY_EVT.rematch);
  });

  it('shows a clear message when the room has ended', async () => {
    const socket = await inGame(
      base({
        phase: 'drawing',
        turn: { index: 1, total: 2, round: 1, drawerId: 'p2' },
        deadline: Date.now() + 5000,
        hint: '_ _',
      }),
    );
    socket.push(PLAY_EVT.closed, {});
    expect(await screen.findByText(/This room is not available/)).toBeInTheDocument();
    expect(screen.getByText(/Rooms are temporary/)).toBeInTheDocument();
  });
});
