import { DEFAULT_STYLE } from '../canvas/drawing';
import { FILL_SWATCHES, STICKY_SWATCHES, STROKE_SWATCHES, type Swatch } from '../board/styleModel';

/**
 * Canvas colour palettes. A palette is independent of the light/dark UI theme.
 *
 * Rule (documented in docs/architecture.md and enforced by tests):
 *  - The active palette decides the colours of objects created AFTER it is chosen
 *    (shapes, lines, pen strokes, sticky notes) and which swatches the inspector offers.
 *  - It never rewrites an existing object. Objects keep the colours stored in the document, which
 *    is also why collaborators with different palettes see identical boards.
 *  - Text stays `auto` (readable ink for the current theme) in every palette.
 *
 * Every tone pairs a light `pastel` (fills, sticky notes; always read with the dark note ink) with
 * a mid-tone `deep` used for outlines. `deep` is checked in tests to keep at least 3:1 contrast
 * against both canvas backgrounds, so outlines stay visible in dark and light themes.
 */
export type PaletteId =
  | 'default'
  | 'lavender'
  | 'powder-blue'
  | 'blush'
  | 'mint'
  | 'peach'
  | 'warm-neutral'
  | 'midnight-studio'
  | 'violet-aurora'
  | 'oceanic'
  | 'warm-editorial'
  | 'minimal-monochrome'
  | 'soft-pastel'
  | 'sunset'
  | 'botanical';

export interface Tone {
  label: string;
  pastel: string;
  deep: string;
}

export interface ObjectPalette {
  id: PaletteId;
  label: string;
  /** Empty for the default palette, which keeps the original swatches and defaults. */
  tones: readonly Tone[];
}

/** What new objects get. */
export interface StyleDefaults {
  stroke: string;
  fill: string;
  stickyColor: string;
  textColor: string;
}

export const DEFAULT_PALETTE_ID: PaletteId = 'default';

export const PALETTES: readonly ObjectPalette[] = [
  { id: 'default', label: 'Classic', tones: [] },
  {
    id: 'lavender',
    label: 'Lavender',
    tones: [
      { label: 'Lavender', pastel: '#e0d7ff', deep: '#8a74e0' },
      { label: 'Orchid', pastel: '#f0d4f7', deep: '#b565c9' },
      { label: 'Periwinkle', pastel: '#d4dbff', deep: '#6e82e0' },
      { label: 'Lilac', pastel: '#e9dcf5', deep: '#9d7bbd' },
      { label: 'Wisteria', pastel: '#d9cff0', deep: '#7f6ab0' },
    ],
  },
  {
    id: 'powder-blue',
    label: 'Powder blue',
    tones: [
      { label: 'Powder', pastel: '#d3e8f7', deep: '#4f8fc4' },
      { label: 'Sky', pastel: '#cfeaf5', deep: '#3f93b5' },
      { label: 'Mist', pastel: '#dbe6f1', deep: '#6b8fb0' },
      { label: 'Ice', pastel: '#e0f1fb', deep: '#4795c1' },
      { label: 'Cornflower', pastel: '#d0dcf5', deep: '#5b78c4' },
    ],
  },
  {
    id: 'blush',
    label: 'Blush pink',
    tones: [
      { label: 'Blush', pastel: '#f9d9e2', deep: '#d0587f' },
      { label: 'Rose', pastel: '#fadadd', deep: '#cc5a63' },
      { label: 'Petal', pastel: '#fbe0ea', deep: '#c95f8e' },
      { label: 'Coral', pastel: '#fcd9d2', deep: '#cf6a55' },
      { label: 'Mauve', pastel: '#ecd5df', deep: '#a8627f' },
    ],
  },
  {
    id: 'mint',
    label: 'Mint',
    tones: [
      { label: 'Mint', pastel: '#d2f2e3', deep: '#2f9d78' },
      { label: 'Sage', pastel: '#dbeadb', deep: '#5f9a5f' },
      { label: 'Seafoam', pastel: '#cdeee8', deep: '#2f9a8e' },
      { label: 'Pistachio', pastel: '#e2f1cf', deep: '#73962f' },
      { label: 'Jade', pastel: '#cfe9dc', deep: '#3c9a6e' },
    ],
  },
  {
    id: 'peach',
    label: 'Peach',
    tones: [
      { label: 'Peach', pastel: '#fde0cd', deep: '#cc783b' },
      { label: 'Apricot', pastel: '#fde6c8', deep: '#b97f22' },
      { label: 'Salmon', pastel: '#fbd5cb', deep: '#d0694f' },
      { label: 'Cream', pastel: '#fdecd2', deep: '#b1842d' },
      { label: 'Tangerine', pastel: '#fcd9bd', deep: '#ce7829' },
    ],
  },
  {
    id: 'warm-neutral',
    label: 'Warm neutral',
    tones: [
      { label: 'Sand', pastel: '#ece3d6', deep: '#8f7a5c' },
      { label: 'Stone', pastel: '#e4ded6', deep: '#7d756a' },
      { label: 'Clay', pastel: '#efdcd0', deep: '#a8745a' },
      { label: 'Oat', pastel: '#f0e8da', deep: '#8a7d62' },
      { label: 'Taupe', pastel: '#dfd5ca', deep: '#7a6a5c' },
    ],
  },
  {
    id: 'midnight-studio',
    label: 'Midnight Studio',
    tones: [
      { label: 'Indigo', pastel: '#c7d2fe', deep: '#6672e8' },
      { label: 'Cyan', pastel: '#a5f3fc', deep: '#1a97b6' },
      { label: 'Steel', pastel: '#cbd5e1', deep: '#64748b' },
      { label: 'Teal', pastel: '#99f6e4', deep: '#14a090' },
      { label: 'Slate violet', pastel: '#ddd6fe', deep: '#7d6ad8' },
    ],
  },
  {
    id: 'violet-aurora',
    label: 'Violet Aurora',
    tones: [
      { label: 'Violet', pastel: '#ddd0ff', deep: '#8b5cf6' },
      { label: 'Magenta', pastel: '#f5c6f0', deep: '#c340b8' },
      { label: 'Aurora green', pastel: '#b7f0d8', deep: '#1fa275' },
      { label: 'Ice blue', pastel: '#bfe0ff', deep: '#3b8fe0' },
      { label: 'Rose', pastel: '#fbcfe8', deep: '#d4478f' },
    ],
  },
  {
    id: 'oceanic',
    label: 'Oceanic',
    tones: [
      { label: 'Deep sea', pastel: '#a9d4f0', deep: '#2a7fb8' },
      { label: 'Lagoon', pastel: '#a6ece4', deep: '#16968f' },
      { label: 'Surf', pastel: '#c4e8f6', deep: '#3d98c8' },
      { label: 'Kelp', pastel: '#bfe3c9', deep: '#3f9a63' },
      { label: 'Foam', pastel: '#dff3f2', deep: '#559a9f' },
    ],
  },
  {
    id: 'warm-editorial',
    label: 'Warm Editorial',
    tones: [
      { label: 'Paper', pastel: '#f1e6d2', deep: '#9a7b3f' },
      { label: 'Ink red', pastel: '#f2c9bd', deep: '#c0503a' },
      { label: 'Ochre', pastel: '#f0d9a0', deep: '#b0831a' },
      { label: 'Olive', pastel: '#dcdfb2', deep: '#7c8a2e' },
      { label: 'Walnut', pastel: '#e4cdb7', deep: '#8c6445' },
    ],
  },
  {
    id: 'minimal-monochrome',
    label: 'Minimal Monochrome',
    tones: [
      { label: 'Graphite', pastel: '#d4d4d8', deep: '#6b7280' },
      { label: 'Ash', pastel: '#e4e4e7', deep: '#78787f' },
      { label: 'Smoke', pastel: '#d1d5db', deep: '#5f6673' },
      { label: 'Pewter', pastel: '#cfd3d8', deep: '#707782' },
      { label: 'Fog', pastel: '#ebebee', deep: '#868a93' },
    ],
  },
  {
    id: 'soft-pastel',
    label: 'Soft Pastel',
    tones: [
      { label: 'Pink', pastel: '#ffd6e5', deep: '#d6638f' },
      { label: 'Butter', pastel: '#fff0b8', deep: '#ad8a20' },
      { label: 'Mint', pastel: '#c9f2dd', deep: '#3aa27a' },
      { label: 'Sky', pastel: '#cbe6ff', deep: '#4a90cf' },
      { label: 'Lilac', pastel: '#e3d4fb', deep: '#8f72d0' },
    ],
  },
  {
    id: 'sunset',
    label: 'Sunset',
    tones: [
      { label: 'Amber', pastel: '#ffd9a0', deep: '#c27a10' },
      { label: 'Flame', pastel: '#ffc2a6', deep: '#dc5a2c' },
      { label: 'Crimson', pastel: '#ffb8c2', deep: '#d6405a' },
      { label: 'Plum', pastel: '#e9bfe0', deep: '#a8479a' },
      { label: 'Gold', pastel: '#fde68a', deep: '#ae880e' },
    ],
  },
  {
    id: 'botanical',
    label: 'Botanical',
    tones: [
      { label: 'Fern', pastel: '#c6e8b8', deep: '#4f9a35' },
      { label: 'Moss', pastel: '#d6e3a8', deep: '#76902a' },
      { label: 'Eucalyptus', pastel: '#bfe2d6', deep: '#3d9a85' },
      { label: 'Blossom', pastel: '#f6cfd9', deep: '#c75a7c' },
      { label: 'Bark', pastel: '#e1cdb4', deep: '#8a6a47' },
    ],
  },
];

export function isPaletteId(value: unknown): value is PaletteId {
  return PALETTES.some((p) => p.id === value);
}

export function getPalette(id: PaletteId): ObjectPalette {
  return PALETTES.find((p) => p.id === id) ?? PALETTES[0]!;
}

const CLASSIC_DEFAULTS: StyleDefaults = {
  stroke: DEFAULT_STYLE.stroke,
  fill: DEFAULT_STYLE.fill,
  stickyColor: DEFAULT_STYLE.stickyColor,
  textColor: DEFAULT_STYLE.textColor,
};

/** Colours given to NEW objects while this palette is active. */
export function styleDefaults(palette: ObjectPalette): StyleDefaults {
  const first = palette.tones[0];
  if (!first) return CLASSIC_DEFAULTS;
  return {
    stroke: first.deep,
    fill: first.pastel,
    stickyColor: first.pastel,
    textColor: DEFAULT_STYLE.textColor,
  };
}

export interface PaletteSwatches {
  stroke: readonly Swatch[];
  fill: readonly Swatch[];
  note: readonly Swatch[];
}

/** The inspector's colour rows for this palette (the classic rows for the default palette). */
export function paletteSwatches(palette: ObjectPalette): PaletteSwatches {
  if (palette.tones.length === 0)
    return { stroke: STROKE_SWATCHES, fill: FILL_SWATCHES, note: STICKY_SWATCHES };
  return {
    stroke: [
      STROKE_SWATCHES[0]!,
      ...palette.tones.map((t) => ({ value: t.deep, label: `${t.label} outline` })),
    ],
    fill: [
      FILL_SWATCHES[0]!,
      ...palette.tones.map((t) => ({ value: t.pastel, label: `${t.label} fill` })),
    ],
    note: palette.tones.map((t) => ({ value: t.pastel, label: t.label })),
  };
}
