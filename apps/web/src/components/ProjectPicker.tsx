import { useEffect, useRef, useState } from 'react';
import type { BoardSummary } from '@collabspace/shared';
import { useBoardsApi } from '../api/BoardsApiContext';
import { describeError } from '../persistence/useBoards';
import { EDITORS } from '../editors/registry';

/**
 * Choose a project to place on a workspace. Reads the same server-side, searchable list as the
 * dashboard, so it can reach any saved project, not just recent ones. A workspace cannot add itself.
 */
export function ProjectPicker({
  open,
  excludeId,
  onPick,
  onClose,
}: {
  open: boolean;
  excludeId: string;
  onPick: (project: BoardSummary) => void;
  onClose: () => void;
}) {
  const api = useBoardsApi();
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [items, setItems] = useState<BoardSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  useEffect(() => {
    const t = setTimeout(() => setQ(text.trim()), 250);
    return () => clearTimeout(t);
  }, [text]);

  useEffect(() => {
    if (!open) return;
    const controller = new AbortController();
    setError(null);
    api
      .list({ limit: 50, signal: controller.signal, ...(q && { q }) })
      .then((page) => !controller.signal.aborted && setItems(page.items))
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(describeError(err));
      });
    return () => controller.abort();
  }, [api, open, q]);

  const choices = (items ?? []).filter((b) => b.id !== excludeId);

  return (
    <dialog
      ref={ref}
      className="dialog"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="picker-title"
    >
      <div className="dialog-body">
        <div className="dialog-head">
          <h2 id="picker-title">Add a project to this workspace</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>
            Close
          </button>
        </div>
        <input
          type="search"
          className="picker-search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Search your projects"
          aria-label="Search your projects"
          maxLength={80}
          autoFocus
        />
        {error && <p role="alert">{error}</p>}
        {items === null && !error && <p role="status">Loading projects…</p>}
        {items !== null && choices.length === 0 && (
          <p className="muted">
            {q ? `No projects match “${q}”.` : 'You have no other projects yet. Create one first.'}
          </p>
        )}
        <ul className="picker-list">
          {choices.map((b) => (
            <li key={b.id}>
              <button type="button" className="picker-item" onClick={() => onPick(b)}>
                <span className="picker-title">{b.title}</span>
                <span className="muted small">
                  {EDITORS[b.kind]?.label ?? b.kind} · {b.objectCount}{' '}
                  {b.objectCount === 1 ? 'object' : 'objects'}
                </span>
              </button>
            </li>
          ))}
        </ul>
        <p className="muted small">
          Projects appear as linked previews of their last saved state. Open one from its card to
          edit it.
        </p>
      </div>
    </dialog>
  );
}
