import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { DEFAULT_PLAY_SETTINGS } from '@collabspace/shared';
import { BrandMark } from '../components/BrandMark';
import { loadPlayName, savePlayName } from './playSession';
import { usePlay } from './usePlay';

/** Entry to Draw and Guess: make a room or join one by code. */
export function PlayHome() {
  const nav = useNavigate();
  const play = usePlay();
  const [name, setName] = useState(loadPlayName);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = 'Draw & Guess · CollabSpace';
  }, []);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    savePlayName(name);
    const made = await play.createRoom(name || 'Player', { ...DEFAULT_PLAY_SETTINGS });
    setBusy(false);
    // The room page re-joins with the saved seat, so close this connection's seat first.
    if (made) nav(`/play/${made}`, { state: { fresh: true } });
  };
  const join = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    savePlayName(name);
    const ok = await play.joinRoom(code.trim().toUpperCase(), name || 'Player');
    setBusy(false);
    if (ok) nav(`/play/${code.trim().toUpperCase()}`);
  };

  return (
    <div className="play-shell">
      <header className="play-top">
        <Link to="/" className="play-brand" aria-label="Back to the dashboard">
          <BrandMark size={26} /> <span>CollabSpace</span>
        </Link>
      </header>
      <main className="play-home">
        <h1>Draw &amp; Guess</h1>
        <p className="muted">
          One person draws a secret word, everyone else races to guess it. Two to eight players, a
          few minutes a round.
        </p>
        <p className="play-note" role="note">
          Rooms are temporary and kept only in the server&rsquo;s memory. They disappear when they
          empty out or the server restarts, and there are no accounts: your name is just a label.
        </p>
        <label className="play-field">
          <span>Your name</span>
          <input
            value={name}
            maxLength={24}
            placeholder="e.g. Asha"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="play-cols">
          <form onSubmit={create} className="play-card">
            <h2>Start a room</h2>
            <p className="muted small">You become the host and choose the settings in the lobby.</p>
            <button className="btn btn-primary" disabled={busy || play.link !== 'online'}>
              Create room
            </button>
          </form>
          <form onSubmit={join} className="play-card">
            <h2>Join a room</h2>
            <label className="play-field">
              <span>Room code</span>
              <input
                value={code}
                maxLength={5}
                autoCapitalize="characters"
                spellCheck={false}
                placeholder="ABCDE"
                onChange={(e) => setCode(e.target.value.toUpperCase())}
                className="play-code-input"
              />
            </label>
            <button
              className="btn btn-primary"
              disabled={busy || play.link !== 'online' || code.trim().length !== 5}
            >
              Join
            </button>
          </form>
        </div>
        {play.link === 'offline' && (
          <p className="inline-error" role="alert">
            Cannot reach the game server. Check that the API is running.
          </p>
        )}
        {play.error && (
          <p className="inline-error" role="alert">
            {play.error}
          </p>
        )}
      </main>
    </div>
  );
}
