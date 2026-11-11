import { useEffect, useRef } from 'react';

const SHORTCUTS: Array<[string, string]> = [
  ['V  H  R  O  L  A  P  T  S', 'Select, hand, rectangle, ellipse, line, arrow, pen, text, sticky'],
  ['Click · Shift+click · drag', 'Select · add to selection · marquee select'],
  ['Double-click · Enter', 'Edit text or sticky note'],
  ['Ctrl/⌘ + Enter · Esc', 'Finish editing · cancel editing'],
  ['Shift while drawing', 'Square / circle, 15° lines; Alt draws from centre'],
  ['Del · Backspace', 'Delete selection'],
  ['Ctrl/⌘ + Z · Shift+Z · Y', 'Undo · redo (your own edits only)'],
  ['Ctrl/⌘ + A · D', 'Select all · duplicate'],
  ['Ctrl/⌘ + C · X · V', 'Copy · cut · paste (also between boards and tabs)'],
  ['Ctrl/⌘ + G · Shift+G', 'Group · ungroup (double-click reaches inside a group)'],
  ['Ctrl/⌘ + L', 'Lock · unlock'],
  ['Drag the round handle · Shift', 'Rotate the selected object · snap to 15°'],
  ['Arrow keys (Shift ×10)', 'Nudge selection'],
  ['[  ]', 'Send to back · bring to front'],
  ['Space + drag · scroll', 'Pan'],
  ['Ctrl/⌘ + scroll, pinch · + −', 'Zoom'],
  ['0 · 1', 'Zoom to 100% · fit board'],
  ['Esc', 'Cancel gesture, clear selection, back to Select'],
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
      </div>
    </dialog>
  );
}
