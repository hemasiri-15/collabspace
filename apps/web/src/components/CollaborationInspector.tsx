import { useEffect, useRef, useState } from 'react';
import type { CollabClient } from '@collabspace/collaboration';
import { useCollabSnapshot, usePresence } from '../collab/useCollab';

export function CollaborationInspector({ collab }: { collab: CollabClient }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const { participants, you } = useCollabSnapshot(collab);
  const presence = usePresence(collab);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="menu-root collaboration-root" ref={root}>
      <button
        type="button"
        className="btn btn-sm"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        People ({participants.length})
      </button>
      {open && (
        <section className="menu collaboration-menu" role="dialog" aria-label="Collaboration">
          <h2>People in this board</h2>
          {participants.length === 0 ? (
            <p className="muted small">No participants are connected.</p>
          ) : (
            <ul className="collaboration-list">
              {participants.map((participant) => {
                const isYou = participant.id === you?.id;
                const selectedCount = presence.selections.get(participant.id)?.length ?? 0;
                const cursorActive = presence.cursors.has(participant.id);
                return (
                  <li className="collaboration-person" key={participant.id}>
                    <span
                      className="collaboration-avatar"
                      style={{ background: participant.color }}
                      aria-hidden="true"
                     >
                      {participant.name.trim().charAt(0).toUpperCase() || '?'}
                      <span className="collaboration-online-dot" />
                    </span>
                    <span className="collaboration-details">
                      <strong>{participant.name}{isYou ? ' (you)' : ''}</strong>
                      <span className={`collaboration-role collaboration-role-${participant.role}`}>
                        {participant.role === 'viewer' ? 'Viewer' : 'Editor'}
                      </span>
                      <span className="muted small">
                        {isYou
                          ? 'Your session'
                          : `${cursorActive ? 'Cursor active' : 'Cursor not visible'} · ${selectedCount} selected`}
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
