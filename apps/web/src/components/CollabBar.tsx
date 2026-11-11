import { useEffect, useRef, useState } from 'react';
import type { CollabClient, CollabSnapshot } from '@collabspace/collaboration';
import type { Participant } from '@collabspace/shared';
import { loadDisplayName, saveDisplayName } from '../collab/RealtimeContext';
import { useCollabSnapshot } from '../collab/useCollab';
import { icons } from './icons';
import { useBoardsApi } from '../api/BoardsApiContext';

type Tone = 'ok' | 'pending' | 'bad';

/** What the pill says. Derived only from what the server has confirmed. */
export function describeStatus(s: CollabSnapshot): { label: string; tone: Tone } {
  switch (s.connection) {
    case 'connecting':
      return { label: 'Connecting…', tone: 'pending' };
    case 'reconnecting':
      return {
        label: s.sync === 'pending' ? 'Reconnecting · edits waiting' : 'Reconnecting…',
        tone: 'bad',
      };
    case 'offline':
      return {
        label: s.sync === 'pending' ? 'Offline · edits waiting' : 'Offline · retrying',
        tone: 'bad',
      };
    case 'denied':
      return { label: 'No access', tone: 'bad' };
    case 'not-found':
    case 'deleted':
      return { label: 'Board deleted', tone: 'bad' };
    case 'error':
      return { label: 'Sync problem', tone: 'bad' };
    case 'connected':
      switch (s.sync) {
        case 'saved':
          return { label: 'Saved', tone: 'ok' };
        case 'delayed':
          return { label: "Server can't save yet · retrying", tone: 'bad' };
        default:
          return { label: 'Saving…', tone: 'pending' };
      }
  }
}

export function SyncStatus({ collab }: { collab: CollabClient }) {
  const snap = useCollabSnapshot(collab);
  const { label, tone } = describeStatus(snap);
  return (
    <span className={`save-status save-${tone}`} role="status" aria-live="polite">
      <span className="status-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

export function Participants({ collab }: { collab: CollabClient }) {
  const { participants, you } = useCollabSnapshot(collab);
  if (participants.length === 0) return null;
  const shown = participants.slice(0, 4);
  const extra = participants.length - shown.length;
  const names = participants.map((p) => (p.id === you?.id ? `${p.name} (you)` : p.name));
  return (
    <div
      className="participants"
      role="group"
      aria-label={`${participants.length} ${participants.length === 1 ? 'person' : 'people'} here: ${names.join(', ')}`}
      title={names.join('\n')}
    >
      <ul className="avatars">
        {shown.map((p: Participant) => (
          <li
            key={p.id}
            className={`avatar${p.id === you?.id ? ' avatar-you' : ''}`}
            style={{ background: p.color }}
            aria-hidden="true"
          >
            {initials(p.name)}
          </li>
        ))}
        {extra > 0 && (
          <li className="avatar avatar-more" aria-hidden="true">
            +{extra}
          </li>
        )}
      </ul>
      <span className="participant-count" data-testid="participant-count">
        {participants.length}
      </span>
    </div>
  );
}

/** Share popover: the real board URL, copy button, and the display name used in presence. */
export function ShareMenu({ boardId, accessToken, isViewer }: { boardId: string; accessToken: string; isViewer: boolean }) {
  const api = useBoardsApi();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState<'created' | 'yes' | 'failed' | 'error' | 'revoked' | null>(null);
  const [sharing, setSharing] = useState(false);
  const [url, setUrl] = useState('');
  const [viewerToken, setViewerToken] = useState('');
  const [name, setName] = useState(loadDisplayName);
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);


  useEffect(() => {
    if (open) setUrl(`${window.location.origin}/board/${boardId}${isViewer ? `#access=${accessToken}` : ''}`);
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, boardId, accessToken, isViewer]);

  const createViewerLink = async () => {
    setSharing(true);
    setCopied(null);
    try {
      const token = await api.createViewerShare(boardId, accessToken);
      setViewerToken(token);
      setUrl(`${window.location.origin}/board/${boardId}#access=${token}`);
      setCopied('created');
    } catch {
      setCopied('error');
    } finally {
      setSharing(false);
    }
  };

const revokeViewerLink = async () => {
  if (!viewerToken) return;

  setSharing(true);
  setCopied(null);

  try {
    await api.revokeViewerShare(boardId, accessToken, viewerToken);
    setViewerToken('');
    setUrl(`${window.location.origin}/board/${boardId}`);
    setCopied('revoked');
  } catch {
    setCopied('error');
  } finally {
    setSharing(false);
  }
};
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied('yes');
    } catch {
      // Clipboard API unavailable (insecure context, permissions): select the text instead.
      field.current?.focus();
      field.current?.select();
      setCopied('failed');
    }
  };

  return (
    <div className="menu-root" ref={root}>
      <button
        type="button"
        className="btn btn-primary btn-sm"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => {
          setCopied(null);
          setOpen((o) => !o);
        }}
      >
        <span className="btn-label">Share</span>
      </button>
      {open && (
        <div className="menu share-menu" role="dialog" aria-label="Share board">
          {!isViewer && <button type="button" className="btn btn-sm" disabled={sharing} onClick={() => void createViewerLink()}>
            {sharing ? 'Creating link…' : 'Create Viewer link'}
          </button>}
          {!isViewer && viewerToken && (
           <button
             type="button"
    className="btn btn-sm"
    disabled={sharing}
    onClick={() => void revokeViewerLink()}
  >
    {sharing ? 'Please wait…' : 'Revoke Viewer link'}
  </button>
)}
          {!isViewer && url.includes('#access=') && (
            <button type="button" className="btn btn-sm" onClick={() => {
              setUrl(`${window.location.origin}/board/${boardId}`);
              setCopied(null);
            }}>
              Use normal board link
            </button>
          )}
          <label className="field-label" htmlFor="share-url">
            Board link
          </label>
          <div className="share-row">
            <input
              id="share-url"
              ref={field}
              readOnly
              value={url}
              onFocus={(e) => e.target.select()}
            />
            <button type="button" className="btn btn-sm" onClick={() => void copy()}>
              {icons.duplicate} Copy link
            </button>
          </div>
          <p className="small share-feedback" role="status">
            {copied === 'created' && 'Viewer link created.'}
            {copied === 'yes' && 'Link copied.'}
            {copied === 'error' && 'Could not create Viewer link.'}
            {copied === 'failed' && 'Press Ctrl/⌘+C to copy the selected link.'}
            {copied === 'revoked' && 'Viewer link revoked successfully.'}
           </p>
          <label className="field-label" htmlFor="display-name">
            Your name in this board
          </label>
          <input
            id="display-name"
            value={name}
            maxLength={24}
            placeholder="Guest"
            onChange={(e) => {
              setName(e.target.value);
              saveDisplayName(e.target.value);
            }}
          />
          <p className="muted small">
            Shown to others on your cursor. Applies the next time you open a board.
          </p>
          <p className="muted small">
There are no accounts yet. Board links grant access according to their assigned role.
Keep editor links private and share viewer links when read-only access is sufficient.
          </p>
        </div>
      )}
    </div>
  );
}
