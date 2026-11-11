import { useId } from 'react';
import { useCollapsed } from './useCollapsed';
import { gradientCss, type BoardObject, type BoardObjectPatch } from '@collabspace/shared';
import {
  capabilities,
  commonValue,
  fillOf,
  fillPatch,
  FILL_SWATCHES,
  FONT_SIZES,
  fontSizeOf,
  fontSizePatch,
  GRADIENT_PRESETS,
  gradientOf,
  gradientPatch,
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
import { isLocked } from '../canvas/objectState';
import {
  opacityPatch,
  opacityPercent,
  rotationDegrees,
  rotationPatch,
  supportsVisual,
} from '../board/visualModel';
import {
  placementOf,
  placementPatch,
  radiusOf,
  radiusPatch,
  type PlacementField,
} from '../board/placement';
import type { PaletteSwatches } from '../theme/palettes';
import { icons } from './icons';
import { useEffect, useRef, useState } from 'react';

type Entries = Array<[string, BoardObjectPatch]>;

const CLASSIC_SWATCHES: PaletteSwatches = {
  stroke: STROKE_SWATCHES,
  fill: FILL_SWATCHES,
  note: STICKY_SWATCHES,
};

interface Props {
  objects: readonly BoardObject[];
  onPatch: (entries: Entries) => void;
  onArrange: (where: 'front' | 'back') => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onLock?: () => void;
  /** Called around a slider drag so the whole drag is one undo step. */
  onSliderStart?: () => void;
  onSliderEnd?: () => void;
  /** Offered only when more than one object is selected, or the selection is a group. */
  onGroup?: () => void;
  onUngroup?: () => void;
  /** Offered only when provided and more than one object is selected. */
  onAlign?: (edge: AlignEdge) => void;
  onDistribute?: (axis: DistributeAxis) => void;
  /** Colour rows of the active palette. Defaults to the classic rows. */
  swatches?: PaletteSwatches;
  /** Workspaces: actions for a selected project card. */
  onOpenProject?: (boardId: string) => void;
  onRefreshPreview?: (boardId: string) => void;
}

function describe(objects: readonly BoardObject[]): string {
  if (objects.length > 1) return `${objects.length} objects`;
  const t = objects[0]!.type;
  return t === 'sticky'
    ? 'Sticky note'
    : t === 'freehand'
      ? 'Drawing'
      : t === 'projectRef'
        ? 'Project'
        : t[0]!.toUpperCase() + t.slice(1);
}

/** Contextual properties for the selection. Emits typed patch entries; it never mutates anything itself. */
export function Inspector({
  objects,
  onPatch,
  onArrange,
  onDuplicate,
  onDelete,
  onLock,
  onSliderStart,
  onSliderEnd,
  onGroup,
  onUngroup,
  onAlign,
  onDistribute,
  swatches = CLASSIC_SWATCHES,
  onOpenProject,
  onRefreshPreview,
}: Props) {
  const [collapsed, toggle] = useCollapsed('collabspace.inspector.collapsed');
  const bodyId = useId();
  if (objects.length === 0) return null;
  const cap = capabilities(objects);
  const allLocked = objects.every(isLocked);
  const anyGrouped = objects.some((o) => o.groupId);
  const visual = supportsVisual(objects);
  const rotations = commonValue(
    objects.filter((o) => supportsVisual([o])),
    rotationDegrees,
  );
  const opacities = commonValue(
    objects.filter((o) => supportsVisual([o])),
    opacityPercent,
  );

  return (
    <aside className={`inspector${collapsed ? ' is-collapsed' : ''}`} aria-label="Properties">
      <header className="inspector-head">
        <strong>{describe(objects)}</strong>
        <button
          type="button"
          className="icon-btn inspector-toggle"
          aria-expanded={!collapsed}
          aria-controls={bodyId}
          aria-label={collapsed ? 'Expand properties' : 'Collapse properties'}
          title={collapsed ? 'Expand properties' : 'Collapse properties'}
          onClick={toggle}
        >
          {collapsed ? icons.chevronDown : icons.chevronUp}
        </button>
      </header>
      <div id={bodyId} className="inspector-body" hidden={collapsed}>
        {allLocked && (
          <p className="inspector-note inspector-locked" role="status">
            {icons.lock}
            <span>Locked. Unlock to move, edit or delete.</span>
          </p>
        )}
        <div className="inspector-groups" inert={allLocked}>
          {objects.length === 1 && objects[0]!.type === 'projectRef' && (
            <Group label="Linked project">
              <p className="inspector-note">
                A read-only preview of the project's last saved state. Open it to edit.
              </p>
              <div className="inspector-actions">
                {onOpenProject && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onOpenProject((objects[0] as { boardId: string }).boardId)}
                  >
                    Open project
                  </button>
                )}
                {onRefreshPreview && (
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={() => onRefreshPreview((objects[0] as { boardId: string }).boardId)}
                  >
                    Refresh preview
                  </button>
                )}
              </div>
            </Group>
          )}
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
                  .filter(([f]) => placementOf(objects[0]!, f) !== undefined)
                  .map(([field, label]) => (
                    <NumberField
                      key={field}
                      label={label}
                      name={
                        { x: 'X position', y: 'Y position', width: 'Width', height: 'Height' }[
                          field
                        ]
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
          {visual && (
            <Group label="Rotate & opacity">
              <div className="num-grid">
                <NumberField
                  label="°"
                  name="Rotation in degrees"
                  value={rotations === undefined ? 0 : rotations}
                  onCommit={(raw) => {
                    const entries = rotationPatch(objects, raw);
                    if (entries.length) onPatch(entries);
                  }}
                />
                <NumberField
                  label="%"
                  name="Opacity in percent"
                  value={opacities === undefined ? 100 : opacities}
                  onCommit={(raw) => {
                    const entries = opacityPatch(objects, raw);
                    if (entries.length) onPatch(entries);
                  }}
                />
              </div>
              <input
                type="range"
                className="opacity-slider"
                min={0}
                max={100}
                step={1}
                aria-label="Opacity"
                disabled={allLocked}
                onPointerDown={() => onSliderStart?.()}
                onPointerUp={() => onSliderEnd?.()}
                onPointerCancel={() => onSliderEnd?.()}
                onBlur={() => onSliderEnd?.()}
                value={opacities === 'mixed' || opacities === undefined ? 100 : opacities}
                onChange={(e) => {
                  const entries = opacityPatch(objects, e.target.value);
                  if (entries.length) onPatch(entries);
                }}
              />
              <div className="choices">
                {[0, 45, 90, -90].map((d) => (
                  <button
                    key={d}
                    type="button"
                    className="choice"
                    disabled={allLocked}
                    aria-label={`Rotation: ${d} degrees`}
                    onClick={() => {
                      const entries = rotationPatch(objects, String(d));
                      if (entries.length) onPatch(entries);
                    }}
                  >
                    {d}°
                  </button>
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
                options={swatches.stroke}
                value={commonValue(objects, strokeOf)}
                onPick={(v) => onPatch(strokePatch(objects, v))}
              />
            </Group>
          )}
          {cap.fill && (
            <Group label="Fill">
              <Swatches
                name="Fill colour"
                options={swatches.fill}
                value={commonValue(objects, fillOf)}
                onPick={(v) => onPatch(fillPatch(objects, v))}
              />
            </Group>
          )}
          {cap.gradient && (
            <Group label="Gradient">
              <div className="swatches">
                <button
                  type="button"
                  className="swatch swatch-none"
                  aria-label="Gradient: none"
                  title="No gradient"
                  aria-pressed={commonValue(objects, gradientOf) === 'none'}
                  onClick={() => onPatch(gradientPatch(objects, null))}
                />
                {GRADIENT_PRESETS.map((g) => (
                  <button
                    key={g.value}
                    type="button"
                    className="swatch"
                    style={{ background: gradientCss(g.value) }}
                    aria-label={`Gradient: ${g.label}`}
                    title={g.label}
                    aria-pressed={commonValue(objects, gradientOf) === g.value}
                    onClick={() => onPatch(gradientPatch(objects, g.value))}
                  />
                ))}
              </div>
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
                options={swatches.note}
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
        </div>
        <div className="inspector-actions" role="group" aria-label="Arrange">
          <button
            type="button"
            className="icon-btn"
            disabled={allLocked}
            onClick={() => onArrange('front')}
            aria-label="Bring to front"
            title="Bring to front (])"
          >
            {icons.bringToFront}
          </button>
          <button
            type="button"
            className="icon-btn"
            disabled={allLocked}
            onClick={() => onArrange('back')}
            aria-label="Send to back"
            title="Send to back ([)"
          >
            {icons.sendToBack}
          </button>
          {onLock && (
            <button
              type="button"
              className="icon-btn"
              onClick={onLock}
              aria-label={allLocked ? 'Unlock' : 'Lock'}
              aria-pressed={allLocked}
              title={allLocked ? 'Unlock (Ctrl/⌘+L)' : 'Lock (Ctrl/⌘+L)'}
            >
              {allLocked ? icons.unlock : icons.lock}
            </button>
          )}
          {onGroup && objects.length > 1 && (
            <button
              type="button"
              className="icon-btn"
              onClick={onGroup}
              aria-label="Group"
              title="Group (Ctrl/⌘+G)"
            >
              {icons.group}
            </button>
          )}
          {onUngroup && anyGrouped && (
            <button
              type="button"
              className="icon-btn"
              onClick={onUngroup}
              aria-label="Ungroup"
              title="Ungroup (Ctrl/⌘+Shift+G)"
            >
              {icons.ungroup}
            </button>
          )}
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
            disabled={allLocked}
            onClick={onDelete}
            aria-label="Delete"
            title="Delete (Del)"
          >
            {icons.trash}
          </button>
        </div>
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

/**
 * A numeric field that edits a draft and commits on Enter or blur; Escape reverts. The shown value
 * always comes from the document, so a remote change or an undo replaces the draft.
 */
export function NumberField({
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
          e.stopPropagation(); // typing must never trigger editor shortcuts (Delete, letters)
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
