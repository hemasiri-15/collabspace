import { useEffect, useRef } from 'react';

const SHORTCUTS: Array<[string, string]> = [
  ['H', 'Hand tool (pan)'],
  ['Space + drag', 'Pan temporarily'],
  ['Scroll / two-finger drag', 'Pan'],
  ['Ctrl/⌘ + scroll, pinch', 'Zoom at cursor'],
  ['+  /  −', 'Zoom in / out'],
  ['0', 'Reset zoom to 100%'],
  ['1', 'Fit board to screen'],
  ['?', 'Show this help'],
];

export function ShortcutsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal?.();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      className="dialog"
      onClose={onClose}
      onClick={(e) => e.target === ref.current && onClose()}
      aria-labelledby="shortcuts-title"
    >
      <div className="dialog-body">
        <div className="dialog-head">
          <h2 id="shortcuts-title">Keyboard shortcuts</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose} autoFocus>
            Close
          </button>
        </div>
        <dl className="shortcut-list">
          {SHORTCUTS.map(([keys, what]) => (
            <div key={keys} className="shortcut-row">
              <dt>
                <kbd>{keys}</kbd>
              </dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
        <p className="muted small">More shortcuts arrive with the editing tools.</p>
      </div>
    </dialog>
  );
}
