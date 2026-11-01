import { useEffect, useState } from 'react';
import { DESIGN_PRESETS, PAGE_LIMITS, type PageSpec } from '@collabspace/shared';
import { NumberField } from './Inspector';

interface Props {
  page: PageSpec;
  /** Slides share one fixed size, so only the colour is editable in a deck. */
  sizeLocked: boolean;
  onChange: (page: PageSpec) => void;
}

const CUSTOM = 'custom';

const clamp = (n: number) => Math.max(PAGE_LIMITS.min, Math.min(PAGE_LIMITS.max, Math.round(n)));

/** Shown when nothing is selected in a design or deck: the page itself is what you are editing. */
export function PageInspector({ page, sizeLocked, onChange }: Props) {
  // The colour picker fires continuously while dragging: commit once it settles, as one edit.
  const [bg, setBg] = useState(page.background);
  useEffect(() => setBg(page.background), [page.background]);
  useEffect(() => {
    if (bg === page.background) return;
    const t = setTimeout(() => onChange({ ...page, background: bg }), 250);
    return () => clearTimeout(t);
  }, [bg, page, onChange]);
  const preset = DESIGN_PRESETS.find((p) => p.width === page.width && p.height === page.height);

  return (
    <aside className="inspector" aria-label="Page properties">
      <header className="inspector-head">
        <strong>{sizeLocked ? 'Slide' : 'Page'}</strong>
        <span className="muted small">
          {page.width} × {page.height} px
        </span>
      </header>

      {!sizeLocked && (
        <>
          <div className="inspector-group">
            <label className="inspector-label" htmlFor="page-preset">
              Size preset
            </label>
            <select
              id="page-preset"
              value={preset?.id ?? CUSTOM}
              onChange={(e) => {
                const next = DESIGN_PRESETS.find((p) => p.id === e.target.value);
                if (next)
                  onChange({ ...page, width: next.width, height: next.height, label: next.label });
              }}
            >
              {!preset && <option value={CUSTOM}>Custom</option>}
              {DESIGN_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label} · {p.width} × {p.height}
                </option>
              ))}
            </select>
          </div>
          <div className="inspector-group" role="group" aria-label="Page size">
            <span className="inspector-label">Custom size (px)</span>
            <div className="num-grid">
              <NumberField
                label="W"
                name="Page width"
                value={page.width}
                onCommit={(raw) => {
                  const n = Number(raw);
                  if (Number.isFinite(n))
                    onChange({ ...page, width: clamp(n), label: 'Custom size' });
                }}
              />
              <NumberField
                label="H"
                name="Page height"
                value={page.height}
                onCommit={(raw) => {
                  const n = Number(raw);
                  if (Number.isFinite(n))
                    onChange({ ...page, height: clamp(n), label: 'Custom size' });
                }}
              />
            </div>
            <p className="muted small">
              Resizing the page never moves or scales what is on it. Pages are {PAGE_LIMITS.min}–
              {PAGE_LIMITS.max} px.
            </p>
          </div>
        </>
      )}

      <div className="inspector-group">
        <label className="inspector-label" htmlFor="page-background">
          {sizeLocked ? 'Background (all slides)' : 'Background'}
        </label>
        <input
          id="page-background"
          type="color"
          className="color-input"
          value={bg}
          aria-label="Page background colour"
          onChange={(e) => setBg(e.target.value)}
        />
      </div>
      {sizeLocked && (
        <p className="muted small inspector-note">
          Every slide is {page.width} × {page.height} (16:9). Select an object to edit it.
        </p>
      )}
    </aside>
  );
}
