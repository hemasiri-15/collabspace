import { useEffect, useState, useSyncExternalStore } from 'react';
import type { AutosaveController } from '../persistence/autosave';

/** Compact save indicator for the top bar. Only reports what the server has confirmed. */
export function SaveStatus({ controller }: { controller: AutosaveController }) {
  const snap = useSyncExternalStore(controller.subscribe, controller.getSnapshot);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (snap.status !== 'retrying') return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [snap.status]);

  let label: string;
  let tone: 'ok' | 'pending' | 'bad' = 'pending';
  switch (snap.status) {
    case 'saved':
      label = snap.lastSavedAt ? 'Saved' : 'All changes saved';
      tone = 'ok';
      break;
    case 'unsaved':
      label = 'Unsaved changes';
      break;
    case 'saving':
      label = 'Saving…';
      break;
    case 'retrying': {
      const seconds = Math.max(0, Math.ceil(((snap.retryAt ?? now) - now) / 1000));
      label = `Not saved · retrying in ${seconds}s`;
      tone = 'bad';
      break;
    }
    case 'conflict':
      label = 'Not saved · conflict';
      tone = 'bad';
      break;
    case 'deleted':
      label = 'Board deleted';
      tone = 'bad';
      break;
    case 'failed':
      label = 'Save failed';
      tone = 'bad';
      break;
  }

  return (
    <span className={`save-status save-${tone}`} role="status" aria-live="polite">
      <span className="status-dot" aria-hidden="true" />
      {label}
      {(snap.status === 'retrying' || snap.status === 'failed') && (
        <button type="button" className="link-btn" onClick={() => void controller.retryNow()}>
          Retry now
        </button>
      )}
    </span>
  );
}
