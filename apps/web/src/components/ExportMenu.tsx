import { useEffect, useRef, useState } from 'react';
import { icons } from './icons';

interface Props {
  onExportSvg: () => void;
  onExportJson: () => void;
  onExportPng: () => void;
}

export function ExportMenu({ onExportSvg, onExportJson, onExportPng }: Props) {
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
        <div className="menu" role="menu" aria-label="Export board">
          <button type="button" role="menuitem" className="menu-item" onClick={choose(onExportPng)}>
            Export as PNG
          </button>
          <button
            ref={firstItem}
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={choose(onExportSvg)}
          >
            Export as SVG
          </button>
          <button
            type="button"
            role="menuitem"
            className="menu-item"
            onClick={choose(onExportJson)}
          >
            Export as JSON
          </button>
        </div>
      )}
    </div>
  );
}
