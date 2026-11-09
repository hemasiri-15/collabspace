import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import type { BoardSummary } from '@collabspace/shared';
import { formatRelative } from '../board/formatTime';
import { FallbackThumbnail } from './FallbackThumbnail';
import { icons } from './icons';

interface Props {
  board: BoardSummary;
  offline: boolean;
  onRename: (id: string, title: string) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
}

/** One saved board. Rename and delete are separate controls, never nested inside the link. */
export function BoardCard({ board, offline, onRename, onDelete }: Props) {
  const [mode, setMode] = useState<'view' | 'rename' | 'confirm-delete'>('view');
  const [draft, setDraft] = useState(board.title);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (offline && mode !== 'view') {
      setDraft(board.title);
      setMode('view');
    }
  }, [offline, mode, board.title]);

  useEffect(() => {
    if (mode === 'rename') {
      input.current?.focus();
      input.current?.select();
    }
  }, [mode]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setMode('view');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'That did not work.');
    } finally {
      setBusy(false);
    }
  };

  const submitRename = (e: FormEvent) => {
    e.preventDefault();
    if (offline) return;
    const title = draft.trim();
    if (!title || title === board.title) {
      setDraft(board.title);
      setMode('view');
      return;
    }
    void run(() => onRename(board.id, title));
  };

  return (
    <li className="card board-card">
      <Link to={`/board/${board.id}`} className="card-link" aria-label={`Open ${board.title}`}>
        <FallbackThumbnail id={board.id} objectCount={board.objectCount} />
      </Link>
      <div className="card-body">
        {mode === 'rename' ? (
          <form onSubmit={submitRename} className="card-rename">
            <input
              ref={input}
              value={draft}
              maxLength={120}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setDraft(board.title);
                  setMode('view');
                }
              }}
              aria-label="Board name"
              disabled={busy || offline}
            />
            <button type="submit" className="btn btn-sm btn-primary" disabled={busy || offline}>
              Save
            </button>
          </form>
        ) : (
          <Link to={`/board/${board.id}`} className="card-title">
            {board.title}
          </Link>
        )}
        <span className="badge">{board.kind === 'whiteboard' ? 'Whiteboard' : board.kind}</span>
        <span className="muted small">
          Edited {formatRelative(board.updatedAt) || 'recently'} · {board.objectCount}{' '}
          {board.objectCount === 1 ? 'object' : 'objects'}
        </span>
        {error && (
          <p className="inline-error small" role="alert">
            {error}
          </p>
        )}
        <div className="card-actions">
          {mode === 'confirm-delete' ? (
            <>
              <span className="small">Delete “{board.title}” permanently?</span>
              <button
                type="button"
                className="btn btn-sm btn-danger"
                disabled={busy || offline}
                onClick={() => void run(() => onDelete(board.id))}
              >
                Delete
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setMode('view')}
              >
                Cancel
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                disabled={offline}
                onClick={() => {
                  setDraft(board.title);
                  setMode('rename');
                }}
                aria-label={`Rename ${board.title}`}
              >
                Rename
              </button>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                disabled={offline}
                onClick={() => setMode('confirm-delete')}
                aria-label={`Delete ${board.title}`}
              >
                {icons.trash} Delete
              </button>
            </>
          )}
        </div>
      </div>
    </li>
  );
}
