import { useEffect, useRef, useState } from 'react';
import type { BoardObject, BoardObjectPatch } from '@collabspace/shared';
import {
  capabilities,
  commonValue,
  fillOf,
  fillPatch,
  FILL_SWATCHES,
  FONT_SIZES,
  fontSizeOf,
  fontSizePatch,
  noteColorPatch,
  STICKY_SWATCHES,
  STROKE_SWATCHES,
  STROKE_WIDTHS,
  strokeOf,
  strokePatch,
  strokeWidthOf,
  strokeWidthPatch,
  textColorPatch,
  type Swatch,
} from '../board/styleModel';
import type { AlignEdge, DistributeAxis } from '../canvas/align';
import {
  placementOf,
  placementPatch,
  radiusOf,
  radiusPatch,
  type PlacementField,
} from '../board/placement';
import { icons } from './icons';

type Entries = Array<[string, BoardObjectPatch]>;

interface Props {
  objects: readonly BoardObject[];
  onPatch: (entries: Entries) => void;
  onArrange: (where: 'front' | 'back') => void;
  onDuplicate: () => void;
  onDelete: () => void;
  /** Offered only when provided and more than one object is selected. */
  onAlign?: (edge: AlignEdge) => void;
  onDistribute?: (axis: DistributeAxis) => void;
}

function describe(objects: readonly BoardObject[]): string {
  if (objects.length > 1) return `${objects.length} objects`;
  const t = objects[0]!.type;
  return t === 'sticky'
    ? 'Sticky note'
    : t === 'freehand'
      ? 'Drawing'
      : t[0]!.toUpperCase() + t.slice(1);
}

/** Contextual properties for the selection. Emits typed patch entries; it never mutates anything itself. */
export function Inspector({
  objects,
  onPatch,
  onArrange,
  onDuplicate,
  onDelete,
  onAlign,
  onDistribute,
}: Props) {
  if (objects.length === 0) return null;
  const cap = capabilities(objects);

  return (
    <aside className="inspector" aria-label="Properties">
      <header className="inspector-head">
        <strong>{describe(objects)}</strong>
      </header>

      {objects.length === 1 && (
        <Group label="Position & size">
          <div className="num-grid">
            {(
              [
                ['x', 'X'],
                ['y', 'Y'],
                ['width', 'W'],
                ['height', 'H'],
              ] as const
            )
              .filter(([field]) => placementOf(objects[0]!, field) !== undefined)
              .map(([field, label]) => (
                <NumberField
                  key={field}
                  label={label}
                  name={
                    { x: 'X position', y: 'Y position', width: 'Width', height: 'Height' }[field]
                  }
                  value={placementOf(objects[0]!, field)!}
                  onCommit={(raw) => {
                    const patch = placementPatch(objects[0]!, field as PlacementField, raw);
                    if (patch) onPatch([[objects[0]!.id, patch]]);
                  }}
                />
              ))}
          </div>
        </Group>
      )}
      {objects.some((o) => o.type === 'rectangle') && (
        <Group label="Corners">
          <NumberField
            label="R"
            name="Corner radius"
            value={
              commonValue(objects, radiusOf) === 'mixed'
                ? 'mixed'
                : (commonValue(objects, radiusOf) ?? 0)
            }
            onCommit={(raw) => {
              const entries = radiusPatch(objects, raw);
              if (entries.length) onPatch(entries);
            }}
          />
        </Group>
      )}

      {cap.stroke && (
        <Group label="Stroke">
          <Swatches
            name="Stroke colour"
            options={STROKE_SWATCHES}
            value={commonValue(objects, strokeOf)}
            onPick={(v) => onPatch(strokePatch(objects, v))}
          />
        </Group>
      )}
      {cap.fill && (
        <Group label="Fill">
          <Swatches
            name="Fill colour"
            options={FILL_SWATCHES}
            value={commonValue(objects, fillOf)}
            onPick={(v) => onPatch(fillPatch(objects, v))}
          />
        </Group>
      )}
      {cap.strokeWidth && (
        <Group label="Width">
          <Choices
            name="Stroke width"
            options={STROKE_WIDTHS.map((w) => ({ value: w, label: String(w) }))}
            value={commonValue(objects, strokeWidthOf)}
            onPick={(v) => onPatch(strokeWidthPatch(objects, v))}
          />
        </Group>
      )}
      {cap.textColor && (
        <Group label="Text colour">
          <Swatches
            name="Text colour"
            options={STROKE_SWATCHES}
            value={commonValue(objects, (o) => (o.type === 'text' ? o.color : undefined))}
            onPick={(v) => onPatch(textColorPatch(objects, v))}
          />
        </Group>
      )}
      {cap.noteColor && (
        <Group label="Note colour">
          <Swatches
            name="Note colour"
            options={STICKY_SWATCHES}
            value={commonValue(objects, (o) => (o.type === 'sticky' ? o.color : undefined))}
            onPick={(v) => onPatch(noteColorPatch(objects, v))}
          />
        </Group>
      )}
      {cap.fontSize && (
        <Group label="Size">
          <Choices
            name="Font size"
            options={FONT_SIZES.map((f) => ({ value: f.size, label: f.label }))}
            value={commonValue(objects, fontSizeOf)}
            onPick={(v) => onPatch(fontSizePatch(objects, v))}
          />
        </Group>
      )}

      {objects.length > 1 && onAlign && (
        <div className="inspector-actions" role="group" aria-label="Align">
          {(
            [
              ['left', 'Align left', icons.alignLeft],
              ['hcenter', 'Align horizontal centres', icons.alignHCenter],
              ['right', 'Align right', icons.alignRight],
              ['top', 'Align top', icons.alignTop],
              ['vmiddle', 'Align vertical middles', icons.alignVMiddle],
              ['bottom', 'Align bottom', icons.alignBottom],
            ] as const
          ).map(([edge, label, icon]) => (
            <button
              key={edge}
              type="button"
              className="icon-btn"
              aria-label={label}
              title={label}
              onClick={() => onAlign(edge)}
            >
              {icon}
            </button>
          ))}
          {onDistribute &&
            (
              [
                ['horizontal', 'Distribute horizontally', icons.distributeH],
                ['vertical', 'Distribute vertically', icons.distributeV],
              ] as const
            ).map(([axis, label, icon]) => (
              <button
                key={axis}
                type="button"
                className="icon-btn"
                aria-label={label}
                title={objects.length < 3 ? `${label} (select 3 or more)` : label}
                disabled={objects.length < 3}
                onClick={() => onDistribute(axis)}
              >
                {icon}
              </button>
            ))}
        </div>
      )}

      <div className="inspector-actions" role="group" aria-label="Arrange">
        <button
          type="button"
          className="icon-btn"
          onClick={() => onArrange('front')}
          aria-label="Bring to front"
          title="Bring to front (])"
        >
          {icons.bringToFront}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => onArrange('back')}
          aria-label="Send to back"
          title="Send to back ([)"
        >
          {icons.sendToBack}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onDuplicate}
          aria-label="Duplicate"
          title="Duplicate (Ctrl/⌘+D)"
        >
          {icons.duplicate}
        </button>
        <button
          type="button"
          className="icon-btn icon-btn-danger"
          onClick={onDelete}
          aria-label="Delete"
          title="Delete (Del)"
        >
          {icons.trash}
        </button>
      </div>
    </aside>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="inspector-group" role="group" aria-label={label}>
      <span className="inspector-label">{label}</span>
      {children}
    </div>
  );
}

function Swatches({
  name,
  options,
  value,
  onPick,
}: {
  name: string;
  options: readonly Swatch[];
  value: string | 'mixed' | undefined;
  onPick: (v: string) => void;
}) {
  return (
    <div className="swatches">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={`swatch${o.value === 'transparent' ? ' swatch-none' : ''}${o.value === 'auto' ? ' swatch-auto' : ''}`}
          style={
            o.value === 'transparent' || o.value === 'auto' ? undefined : { background: o.value }
          }
          aria-label={`${name}: ${o.label}`}
          title={o.label}
          aria-pressed={value === o.value}
          onClick={() => onPick(o.value)}
        />
      ))}
    </div>
  );
}

function Choices({
  name,
  options,
  value,
  onPick,
}: {
  name: string;
  options: Array<{ value: number; label: string }>;
  value: number | 'mixed' | undefined;
  onPick: (v: number) => void;
}) {
  return (
    <div className="choices">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className="choice"
          aria-label={`${name}: ${o.label}`}
          aria-pressed={value === o.value}
          onClick={() => onPick(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function NumberField({
  label,
  name,
  value,
  onCommit,
}: {
  label: string;
  name: string;
  value: number | 'mixed';
  onCommit: (raw: string) => void;
}) {
  const shown = value === 'mixed' ? '' : String(Math.round(value * 100) / 100);
  const [draft, setDraft] = useState(shown);
  const [editing, setEditing] = useState(false);
  const cancelled = useRef(false);

  useEffect(() => {
    if (!editing) setDraft(shown);
  }, [shown, editing]);

  const commit = () => {
    setEditing(false);
    if (!cancelled.current && draft !== shown) onCommit(draft);
    else setDraft(shown);
    cancelled.current = false;
  };

  return (
    <label className="num-field">
      <span aria-hidden="true">{label}</span>
      <input
        inputMode="decimal"
        aria-label={name}
        value={draft}
        placeholder={value === 'mixed' ? 'Mixed' : undefined}
        onFocus={(e) => {
          setEditing(true);
          e.target.select();
        }}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            cancelled.current = true;
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
    </label>
  );
}
