import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  DIFFICULTIES,
  PLAY_LIMITS,
  WORD_CATEGORIES,
  type PlayPlayer,
  type PlayState,
} from '@collabspace/shared';
import { BrandMark } from '../components/BrandMark';
import { DrawCanvas } from './DrawCanvas';
import { loadPlayName, loadSeat, savePlayName } from './playSession';
import { usePlay, type PlayApi } from './usePlay';

const COLORS = [
  '#111827',
  '#ef4444',
  '#f97316',
  '#eab308',
  '#22c55e',
  '#06b6d4',
  '#6366f1',
  '#ec4899',
  '#92400e',
];
const WIDTHS = [4, 8, 16, 28];

/** Seconds left, corrected for the difference between this clock and the server's. */
function useSecondsLeft(state: PlayState | null): number | null {
  const received = useMemo(() => Date.now(), [state?.serverNow]); // eslint-disable-line react-hooks/exhaustive-deps
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!state?.deadline) return;
    const t = setInterval(() => setTick((n) => n + 1), 250);
    return () => clearInterval(t);
  }, [state?.deadline]);
  if (!state?.deadline) return null;
  const serverNow = state.serverNow + (Date.now() - received);
  return Math.max(0, Math.ceil((state.deadline - serverNow) / 1000));
}

export function PlayRoom() {
  const { code = '' } = useParams();
  const nav = useNavigate();
  const play = usePlay(code);
  const { state } = play;
  const [asking, setAsking] = useState(false);
  const hadSeat = useRef(!!loadSeat(code));

  useEffect(() => {
    document.title = `Room ${code.toUpperCase()} · Draw & Guess`;
  }, [code]);

  // No saved seat for this room: ask for a name instead of silently joining.
  useEffect(() => {
    if (!hadSeat.current && !state) setAsking(true);
  }, [state]);

  const leave = () => {
    play.leave();
    nav('/play');
  };

  const shell = (children: React.ReactNode) => (
    <div className="play-shell">
      <header className="play-top">
        <Link to="/" className="play-brand" aria-label="Back to the dashboard">
          <BrandMark size={26} /> <span>CollabSpace</span>
        </Link>
        <span className="play-code" aria-label={`Room code ${code.toUpperCase()}`}>
          Room <strong>{code.toUpperCase()}</strong>
        </span>
        {state && (
          <button type="button" className="btn btn-sm btn-ghost" onClick={leave}>
            Leave
          </button>
        )}
      </header>
      {play.link === 'offline' && (
        <p className="play-banner" role="status">
          Connection lost. Reconnecting; you keep your seat for a short while.
        </p>
      )}
      <main className="play-main">{children}</main>
    </div>
  );

  if (play.gone) {
    return shell(
      <div className="play-card play-center">
        <h1>This room is not available</h1>
        <p className="muted">{play.gone}</p>
        <Link to="/play" className="btn btn-primary">
          Back to Draw &amp; Guess
        </Link>
      </div>,
    );
  }
  if (!state) {
    if (asking) return shell(<JoinPrompt code={code} play={play} />);
    return shell(
      <p className="muted" role="status">
        Joining room…
      </p>,
    );
  }

  return shell(<Game state={state} play={play} onLeave={leave} />);
}

function JoinPrompt({ code, play }: { code: string; play: PlayApi }) {
  const [name, setName] = useState(loadPlayName);
  const [busy, setBusy] = useState(false);
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    savePlayName(name);
    await play.joinRoom(code, name || 'Player');
    setBusy(false);
  };
  return (
    <form onSubmit={submit} className="play-card play-center">
      <h1>Join room {code.toUpperCase()}</h1>
      <label className="play-field">
        <span>Your name</span>
        <input value={name} maxLength={24} onChange={(e) => setName(e.target.value)} autoFocus />
      </label>
      <button className="btn btn-primary" disabled={busy || play.link !== 'online'}>
        Join
      </button>
      {play.error && (
        <p className="inline-error" role="alert">
          {play.error}
        </p>
      )}
      <p className="muted small">Rooms are temporary and live only in the server&rsquo;s memory.</p>
    </form>
  );
}

function Scoreboard({ players, me }: { players: PlayPlayer[]; me: string }) {
  const sorted = [...players].sort((a, b) => b.score - a.score);
  return (
    <ol className="play-scores" aria-label="Scoreboard">
      {sorted.map((p) => (
        <li key={p.id} className={p.id === me ? 'me' : ''}>
          <span className="play-name">
            {p.name}
            {p.id === me && ' (you)'}
            {p.isHost && <em> host</em>}
            {p.isDrawer && <em> drawing</em>}
            {p.correct && <em> guessed</em>}
            {!p.connected && <em> away</em>}
          </span>
          <strong>{p.score}</strong>
        </li>
      ))}
    </ol>
  );
}

function Game({ state, play, onLeave }: { state: PlayState; play: PlayApi; onLeave: () => void }) {
  const me = state.players.find((p) => p.id === state.youId);
  const isHost = !!me?.isHost;
  const isDrawer = !!me?.isDrawer;
  const seconds = useSecondsLeft(state);

  if (state.phase === 'lobby') return <Lobby state={state} play={play} isHost={isHost} />;
  if (state.phase === 'finished') {
    return (
      <div className="play-card play-center">
        <h1>Game over</h1>
        <Scoreboard players={state.players} me={state.youId} />
        <div className="play-actions">
          {isHost ? (
            <button className="btn btn-primary" onClick={() => void play.send('rematch')}>
              Play again
            </button>
          ) : (
            <p className="muted">Waiting for the host to start a rematch.</p>
          )}
          <button className="btn btn-ghost" onClick={onLeave}>
            Leave room
          </button>
        </div>
        {play.error && (
          <p className="inline-error" role="alert">
            {play.error}
          </p>
        )}
      </div>
    );
  }

  const drawer = state.players.find((p) => p.id === state.turn?.drawerId);
  return (
    <div className="play-game">
      <section className="play-stage" aria-label="Game">
        <div className="play-status">
          <span>
            Round {state.turn?.round}/{state.settings.rounds} · Turn {state.turn?.index}/
            {state.turn?.total}
          </span>
          <span className="play-timer" role="timer" aria-label="Time left">
            {seconds ?? '–'}s
          </span>
        </div>

        <div className="play-word" aria-live="polite">
          {state.phase === 'choosing' &&
            (isDrawer
              ? 'Choose a word to draw'
              : `${drawer?.name ?? 'The drawer'} is choosing a word…`)}
          {state.phase === 'drawing' &&
            (isDrawer ? (
              <>
                Draw: <strong>{state.word}</strong>
              </>
            ) : (
              <span className="play-hint" aria-label="Word hint">
                {state.hint}
              </span>
            ))}
          {state.phase === 'reveal' && (
            <>
              The word was <strong>{state.word}</strong>
            </>
          )}
        </div>

        {state.phase === 'choosing' && isDrawer && state.options && (
          <div className="play-options" role="group" aria-label="Word choices">
            {state.options.map((w) => (
              <button
                key={w}
                className="btn btn-primary"
                onClick={() => void play.send('choose', { word: w })}
              >
                {w}
              </button>
            ))}
          </div>
        )}

        <DrawArea state={state} play={play} isDrawer={isDrawer} />
      </section>

      <aside className="play-side">
        <Scoreboard players={state.players} me={state.youId} />
        <Feed state={state} play={play} isDrawer={isDrawer} />
      </aside>
    </div>
  );
}

function DrawArea({
  state,
  play,
  isDrawer,
}: {
  state: PlayState;
  play: PlayApi;
  isDrawer: boolean;
}) {
  const [color, setColor] = useState(COLORS[0]!);
  const [width, setWidth] = useState(8);
  const [eraser, setEraser] = useState(false);
  const canDraw = isDrawer && state.phase === 'drawing';
  return (
    <>
      <DrawCanvas
        strokes={play.strokes}
        version={play.strokeVersion}
        canDraw={canDraw}
        color={eraser ? '#ffffff' : color}
        width={eraser ? Math.max(width, 12) : width}
        onStroke={play.drawStroke}
        label={canDraw ? 'Drawing canvas' : 'The drawing so far'}
      />
      {canDraw && (
        <div className="play-tools" role="toolbar" aria-label="Drawing tools">
          {COLORS.map((c) => (
            <button
              key={c}
              type="button"
              className={`play-swatch${!eraser && c === color ? ' on' : ''}`}
              style={{ background: c }}
              aria-label={`Colour ${c}`}
              aria-pressed={!eraser && c === color}
              onClick={() => {
                setColor(c);
                setEraser(false);
              }}
            />
          ))}
          {WIDTHS.map((w) => (
            <button
              key={w}
              type="button"
              className={`btn btn-sm${w === width ? ' btn-primary' : ' btn-ghost'}`}
              aria-label={`Brush size ${w}`}
              aria-pressed={w === width}
              onClick={() => setWidth(w)}
            >
              {w}
            </button>
          ))}
          <button
            type="button"
            className={`btn btn-sm${eraser ? ' btn-primary' : ' btn-ghost'}`}
            aria-pressed={eraser}
            onClick={() => setEraser((v) => !v)}
          >
            Eraser
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={play.undo}>
            Undo
          </button>
          <button type="button" className="btn btn-sm btn-ghost" onClick={play.clear}>
            Clear
          </button>
        </div>
      )}
    </>
  );
}

function Feed({ state, play, isDrawer }: { state: PlayState; play: PlayApi; isDrawer: boolean }) {
  const [text, setText] = useState('');
  const [note, setNote] = useState<string | null>(null);
  const me = state.players.find((p) => p.id === state.youId);
  const canGuess = state.phase === 'drawing' && !isDrawer && !me?.correct;
  const names = new Map(state.players.map((p) => [p.id, p.name]));
  const list = useRef<HTMLOListElement>(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [state.feed.length]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    const r = await play.send('guess', { text: t });
    setNote(r.ok ? (r.result === 'close' ? 'So close! Check the spelling.' : null) : null);
  };

  return (
    <div className="play-feed">
      <ol ref={list} aria-label="Guesses" aria-live="polite">
        {state.feed.map((f) => (
          <li key={f.id} className={`feed-${f.kind}`}>
            {f.kind === 'guess' ? (
              <>
                <strong>{names.get(f.playerId ?? '') ?? 'Player'}:</strong> {f.text}
              </>
            ) : (
              f.text
            )}
          </li>
        ))}
      </ol>
      {note && (
        <p className="play-close" role="status">
          {note}
        </p>
      )}
      <form onSubmit={submit} className="play-guess">
        <input
          value={text}
          maxLength={PLAY_LIMITS.maxGuessLength}
          disabled={!canGuess}
          placeholder={
            isDrawer
              ? 'You are drawing'
              : me?.correct
                ? 'You got it!'
                : canGuess
                  ? 'Type your guess'
                  : 'Waiting…'
          }
          aria-label="Your guess"
          onChange={(e) => setText(e.target.value)}
        />
        <button className="btn btn-primary" disabled={!canGuess || !text.trim()}>
          Guess
        </button>
      </form>
      {play.error && (
        <p className="inline-error small" role="alert">
          {play.error}
        </p>
      )}
    </div>
  );
}

function Lobby({ state, play, isHost }: { state: PlayState; play: PlayApi; isHost: boolean }) {
  const s = state.settings;
  const set = (patch: Record<string, unknown>) => void play.send('settings', { settings: patch });
  const connected = state.players.filter((p) => p.connected).length;
  const link = typeof window !== 'undefined' ? `${window.location.origin}/play/${state.code}` : '';
  const [copied, setCopied] = useState(false);
  return (
    <div className="play-card play-lobby">
      <h1>Lobby</h1>
      <p className="play-share">
        Share this code: <strong className="play-code-big">{state.code}</strong>
        <button
          type="button"
          className="btn btn-sm btn-ghost"
          onClick={() => {
            void navigator.clipboard?.writeText(link).then(
              () => setCopied(true),
              () => setCopied(false),
            );
          }}
        >
          {copied ? 'Link copied' : 'Copy link'}
        </button>
      </p>
      <p className="play-note" role="note">
        Rooms are temporary: they live only in server memory and end when everyone leaves or the
        server restarts.
      </p>
      <Scoreboard players={state.players} me={state.youId} />
      <fieldset className="play-settings" disabled={!isHost}>
        <legend>Settings {isHost ? '' : '(host only)'}</legend>
        <label>
          Rounds
          <select value={s.rounds} onChange={(e) => set({ rounds: Number(e.target.value) })}>
            {[1, 2, 3, 4, 5].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Seconds to draw
          <select
            value={s.drawSeconds}
            onChange={(e) => set({ drawSeconds: Number(e.target.value) })}
          >
            {[30, 45, 60, 80, 100, 120].map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        </label>
        <label>
          Difficulty
          <select value={s.difficulty} onChange={(e) => set({ difficulty: e.target.value })}>
            <option value="any">Any</option>
            {DIFFICULTIES.map((d) => (
              <option key={d}>{d}</option>
            ))}
          </select>
        </label>
        <label>
          Category
          <select value={s.category} onChange={(e) => set({ category: e.target.value })}>
            <option value="any">Any</option>
            {WORD_CATEGORIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </fieldset>
      <div className="play-actions">
        {isHost ? (
          <button
            className="btn btn-primary"
            disabled={connected < PLAY_LIMITS.minPlayers}
            onClick={() => void play.send('start')}
          >
            Start game
          </button>
        ) : (
          <p className="muted">Waiting for the host to start…</p>
        )}
        {isHost && connected < PLAY_LIMITS.minPlayers && (
          <p className="muted small">You need at least two players to start.</p>
        )}
      </div>
      {play.error && (
        <p className="inline-error" role="alert">
          {play.error}
        </p>
      )}
    </div>
  );
}
