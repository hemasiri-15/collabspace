import { useSyncExternalStore } from 'react';
import { BRUSH_LIMITS, BRUSH_PRESETS, type BrushSettings, type Symmetry } from '../canvas/brush';
import type { EditorController } from '../canvas/editorController';

const SYMMETRIES: ReadonlyArray<{ id: Symmetry; label: string }> = [
  { id: 'off', label: 'Off' },
  { id: 'vertical', label: 'Mirror left/right' },
  { id: 'horizontal', label: 'Mirror top/bottom' },
  { id: 'both', label: 'Four-way mirror' },
  { id: 'radial', label: 'Radial' },
];

/**
 * Brush controls for the pen tool: presets, size, opacity, smoothing, symmetry and an eraser.
 * Strokes stay vector shapes; there is no pressure sensitivity, no blend modes and no raster layers.
 */
export function BrushPanel({ controller }: { controller: EditorController }) {
  const brush = useSyncExternalStore(
    (l) => controller.subscribe(l),
    () => controller.getBrush(),
  );
  const set = (patch: Partial<BrushSettings>) =>
    controller.setBrush({ preset: 'custom', ...patch });

  return (
    <section className="brush-panel" aria-label="Brush">
      <div className="brush-presets" role="group" aria-label="Brush presets">
        {BRUSH_PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            className={`btn btn-sm${brush.preset === p.id && !brush.eraser ? ' btn-primary' : ' btn-ghost'}`}
            aria-pressed={brush.preset === p.id && !brush.eraser}
            onClick={() =>
              controller.setBrush({
                preset: p.id,
                width: p.width,
                opacity: p.opacity,
                smoothing: p.smoothing,
                eraser: false,
              })
            }
          >
            {p.label}
          </button>
        ))}
        <button
          type="button"
          className={`btn btn-sm${brush.eraser ? ' btn-primary' : ' btn-ghost'}`}
          aria-pressed={brush.eraser}
          title="Drag across strokes to remove them"
          onClick={() => controller.setBrush({ eraser: !brush.eraser })}
        >
          Eraser
        </button>
      </div>

      <label className="brush-row">
        <span>Size {brush.width}</span>
        <input
          type="range"
          min={BRUSH_LIMITS.minWidth}
          max={BRUSH_LIMITS.maxWidth}
          value={brush.width}
          aria-label="Brush size"
          onChange={(e) => set({ width: Number(e.target.value) })}
        />
      </label>
      <label className="brush-row">
        <span>Opacity {Math.round(brush.opacity * 100)}%</span>
        <input
          type="range"
          min={BRUSH_LIMITS.minOpacity * 100}
          max={100}
          value={Math.round(brush.opacity * 100)}
          aria-label="Brush opacity"
          disabled={brush.eraser}
          onChange={(e) => set({ opacity: Number(e.target.value) / 100 })}
        />
      </label>
      <label className="brush-row">
        <span>Smoothing {Math.round(brush.smoothing * 100)}%</span>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(brush.smoothing * 100)}
          aria-label="Smoothing"
          disabled={brush.eraser}
          onChange={(e) => set({ smoothing: Number(e.target.value) / 100 })}
        />
      </label>
      <label className="brush-row">
        <span>Symmetry</span>
        <select
          value={brush.symmetry}
          aria-label="Symmetry"
          disabled={brush.eraser}
          onChange={(e) => set({ symmetry: e.target.value as Symmetry })}
        >
          {SYMMETRIES.map((s) => (
            <option key={s.id} value={s.id}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      {brush.symmetry === 'radial' && !brush.eraser && (
        <label className="brush-row">
          <span>Copies {brush.radialCount}</span>
          <input
            type="range"
            min={BRUSH_LIMITS.minRadial}
            max={BRUSH_LIMITS.maxRadial}
            value={brush.radialCount}
            aria-label="Radial copies"
            onChange={(e) => set({ radialCount: Number(e.target.value) })}
          />
        </label>
      )}
      <p className="muted small">
        Symmetry mirrors about the page centre. Strokes are vector shapes; pressure, blend modes and
        raster layers are not available.
      </p>
    </section>
  );
}
