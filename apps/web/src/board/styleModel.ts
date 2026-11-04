import {
  linearGradient,
  radialGradient,
  type BoardObject,
  type BoardObjectPatch,
} from '@collabspace/shared';
import { measureText } from '../canvas/text';

export interface Swatch {
  value: string;
  label: string;
}

/** `auto` follows the theme; the rest are mid-tones that read on both dark and light canvases. */
export const STROKE_SWATCHES: readonly Swatch[] = [
  { value: 'auto', label: 'Auto (follows theme)' },
  { value: '#ef4444', label: 'Red' },
  { value: '#f97316', label: 'Orange' },
  { value: '#14b8a6', label: 'Teal' },
  { value: '#3b82f6', label: 'Blue' },
  { value: '#8b5cf6', label: 'Violet' },
  { value: '#f43f5e', label: 'Rose' },
  { value: '#f59e0b', label: 'Amber' },
  { value: '#84cc16', label: 'Lime' },
  { value: '#eab308', label: 'Yellow' },
  { value: '#22c55e', label: 'Green' },
  { value: '#06b6d4', label: 'Cyan' },
  { value: '#6366f1', label: 'Indigo' },
  { value: '#d946ef', label: 'Magenta' },
  { value: '#ec4899', label: 'Pink' },
  { value: '#ffffff', label: 'White' },
  { value: '#d1d5db', label: 'Light gray' },
  { value: '#6b7280', label: 'Gray' },
  { value: '#374151', label: 'Dark gray' },
  { value: '#111827', label: 'Black' },
];

export const FILL_SWATCHES: readonly Swatch[] = [
  { value: 'transparent', label: 'No fill' },
  ...STROKE_SWATCHES.slice(1),
];

export const STICKY_SWATCHES: readonly Swatch[] = [
  { value: '#fde68a', label: 'Yellow' },
  { value: '#a7f3d0', label: 'Mint' },
  { value: '#fbcfe8', label: 'Pink' },
  { value: '#bfdbfe', label: 'Blue' },
  { value: '#ddd6fe', label: 'Violet' },
  { value: '#fed7aa', label: 'Orange' },
];

export const STROKE_WIDTHS = [1, 2, 4, 6] as const;
export const FONT_SIZES = [
  { label: 'S', size: 16 },
  { label: 'M', size: 24 },
  { label: 'L', size: 36 },
  { label: 'XL', size: 56 },
] as const;

type Entries = Array<[string, BoardObjectPatch]>;

export interface Capabilities {
  stroke: boolean;
  fill: boolean;
  gradient: boolean;
  strokeWidth: boolean;
  textColor: boolean;
  noteColor: boolean;
  fontSize: boolean;
}

const hasStroke = (o: BoardObject) =>
  o.type !== 'text' && o.type !== 'sticky' && o.type !== 'image' && o.type !== 'projectRef';

/** Which property groups apply to at least one selected object. */
export function capabilities(objects: readonly BoardObject[]): Capabilities {
  const any = (pred: (o: BoardObject) => boolean) => objects.some(pred);
  return {
    stroke: any(hasStroke),
    fill: any((o) => o.type === 'rectangle' || o.type === 'ellipse'),
    gradient: any((o) => o.type === 'rectangle' || o.type === 'ellipse'),
    strokeWidth: any(hasStroke),
    textColor: any((o) => o.type === 'text'),
    noteColor: any((o) => o.type === 'sticky'),
    fontSize: any((o) => o.type === 'text' || o.type === 'sticky'),
  };
}

/** The shared value of a property across the selection, `'mixed'` if they differ, or undefined if none apply. */
export function commonValue<T>(
  objects: readonly BoardObject[],
  read: (o: BoardObject) => T | undefined,
): T | 'mixed' | undefined {
  let seen: T | undefined;
  let found = false;
  for (const o of objects) {
    const v = read(o);
    if (v === undefined) continue;
    if (!found) {
      seen = v;
      found = true;
    } else if (v !== seen) return 'mixed';
  }
  return found ? seen : undefined;
}

export const strokeOf = (o: BoardObject): string | undefined =>
  hasStroke(o) ? (o as { stroke: string }).stroke : undefined;
export const fillOf = (o: BoardObject): string | undefined =>
  o.type === 'rectangle' || o.type === 'ellipse' ? o.fill : undefined;
export const strokeWidthOf = (o: BoardObject): number | undefined =>
  hasStroke(o) ? (o as { strokeWidth: number }).strokeWidth : undefined;
export const fontSizeOf = (o: BoardObject): number | undefined =>
  o.type === 'text' || o.type === 'sticky' ? o.fontSize : undefined;

export const strokePatch = (objects: readonly BoardObject[], stroke: string): Entries =>
  objects.filter(hasStroke).map((o) => [o.id, { stroke }]);

export const fillPatch = (objects: readonly BoardObject[], fill: string): Entries =>
  objects
    .filter((o) => o.type === 'rectangle' || o.type === 'ellipse')
    .map((o) => [o.id, { fill }]);

/** Ready-made gradients. Every value is validated by the shared schema before it is stored. */
export const GRADIENT_PRESETS: ReadonlyArray<{ value: string; label: string }> = [
  { value: linearGradient(135, '#6366f1', '#d946ef'), label: 'Violet to magenta' },
  { value: linearGradient(160, '#0ea5e9', '#6366f1'), label: 'Sky to indigo' },
  { value: linearGradient(135, '#f97316', '#ec4899'), label: 'Sunset' },
  { value: linearGradient(160, '#10b981', '#0ea5e9'), label: 'Lagoon' },
  { value: linearGradient(180, '#1e1b4b', '#0b0f19'), label: 'Midnight' },
  { value: linearGradient(135, '#fde68a', '#fb7185'), label: 'Peach' },
  { value: linearGradient(90, '#111827', '#4b5563'), label: 'Graphite' },
  { value: radialGradient('#a78bfa', '#312e81', '#0b0f19'), label: 'Violet glow' },
];

export const gradientOf = (o: BoardObject): string | undefined =>
  o.type === 'rectangle' || o.type === 'ellipse' ? (o.fillGradient ?? 'none') : undefined;

/** Apply a gradient to every shape that supports one; `null` removes it (the key is deleted). */
export const gradientPatch = (objects: readonly BoardObject[], value: string | null): Entries =>
  objects
    .filter((o) => o.type === 'rectangle' || o.type === 'ellipse')
    .map((o) => [o.id, { fillGradient: value ?? undefined }]);

export const strokeWidthPatch = (objects: readonly BoardObject[], strokeWidth: number): Entries =>
  objects.filter(hasStroke).map((o) => [o.id, { strokeWidth }]);

export const textColorPatch = (objects: readonly BoardObject[], color: string): Entries =>
  objects.filter((o) => o.type === 'text').map((o) => [o.id, { color }]);

export const noteColorPatch = (objects: readonly BoardObject[], color: string): Entries =>
  objects.filter((o) => o.type === 'sticky').map((o) => [o.id, { color }]);

/** Changing a text object's font size also refreshes its cached measured size. */
export function fontSizePatch(objects: readonly BoardObject[], fontSize: number): Entries {
  const entries: Entries = [];
  for (const o of objects) {
    if (o.type === 'text') {
      const m = measureText(o.text, fontSize);
      entries.push([o.id, { fontSize, width: m.width, height: m.height }]);
    } else if (o.type === 'sticky') {
      entries.push([o.id, { fontSize }]);
    }
  }
  return entries;
}
