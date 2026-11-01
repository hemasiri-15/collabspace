import { useEffect, useId, useRef, useState } from 'react';
import { getPalette, PALETTES, styleDefaults } from '../theme/palettes';
import { useTheme } from '../theme/ThemeContext';
import { icons } from './icons';

/** Preview chips: the palette's own pastel and outline tones (or the classic accents). */
function chips(id: (typeof PALETTES)[number]['id']): string[] {
  const p = getPalette(id);
  if (p.tones.length === 0) return ['#14b8a6', '#3b82f6', '#8b5cf6', '#f43f5e'];
  return p.tones.slice(0, 4).map((t) => t.pastel);
}

/**
 * Chooses the colours that NEW objects start with. It is a disclosure holding a native radio
 * group, so arrow keys, Space, Tab and Escape behave as users expect with no custom key handling
 * beyond closing. It is separate from the light/dark switch next to it.
 */
export function PaletteMenu() {
  const { palette, setPalette } = useTheme();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const current = getPalette(palette);

  useEffect(() => {
    if (!open) return;
    root.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus();
    const onPointer = (e: PointerEvent) => {
      if (root.current && !root.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      trigger.current?.focus();
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="menu-root" ref={root}>
      <button
        ref={trigger}
        type="button"
        className="icon-btn palette-trigger"
        aria-expanded={open}
        aria-controls={open ? panelId : undefined}
        aria-label={`Colour palette: ${current.label}`}
        title={`Colour palette: ${current.label}`}
        onClick={() => setOpen((o) => !o)}
      >
        {icons.palette}
        <span
          className="palette-dot"
          aria-hidden="true"
          style={{ background: dotColor(palette) }}
        />
      </button>
      {open && (
        <div className="menu palette-panel" id={panelId}>
          <fieldset className="palette-group">
            <legend>Colour palette</legend>
            {PALETTES.map((p) => (
              <label key={p.id} className="palette-option">
                <input
                  type="radio"
                  name="canvas-palette"
                  value={p.id}
                  checked={p.id === palette}
                  onChange={() => setPalette(p.id)}
                />
                <span className="palette-chips" aria-hidden="true">
                  {chips(p.id).map((c) => (
                    <i key={c} style={{ background: c }} />
                  ))}
                </span>
                <span className="palette-name">{p.label}</span>
              </label>
            ))}
          </fieldset>
          <p className="palette-note">
            Applies to new objects. Existing objects keep their colours.
          </p>
        </div>
      )}
    </div>
  );
}

function dotColor(id: Parameters<typeof getPalette>[0]): string {
  const d = styleDefaults(getPalette(id));
  return id === 'default' ? 'var(--accent)' : d.fill;
}
