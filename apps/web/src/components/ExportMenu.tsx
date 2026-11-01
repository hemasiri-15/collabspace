import { useEffect, useRef, useState } from 'react';
import { icons } from './icons';

export interface ExportItem {
  id: string;
  label: string;
  onSelect: () => void;
}

interface Props {
  /** What this editor can export, in order. The first item takes focus when the menu opens. */
  items: readonly ExportItem[];
  label?: string;
}

export function ExportMenu({ items, label = 'Export board' }: Props) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const firstItem = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    firstItem.current?.focus();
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
  }, [open]);

  const choose = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  return (
    <div className="menu-root" ref={root}>
      <button
        type="button"
        className="btn btn-ghost btn-sm"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
      >
        {icons.download}
        <span className="btn-label">Export</span>
      </button>
      {open && (
        <div className="menu" role="menu" aria-label={label}>
          {items.map((item, i) => (
            <button
              key={item.id}
              ref={i === 0 ? firstItem : undefined}
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={choose(item.onSelect)}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
