import { contrastInk } from '../pages';

/** Colour schemes for generated templates. Original palettes; nothing is taken from third parties. */
export interface Scheme {
  id: string;
  label: string;
  mode: 'dark' | 'light';
  /** Page background (designs and decks). */
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  accent2: string;
  /** Raised panel on the page. */
  surface: string;
  /** Sticky-note colours (pastels read on dark and light). */
  notes: readonly string[];
}

const PASTELS = ['#fde68a', '#a7f3d0', '#fbcfe8', '#bfdbfe', '#ddd6fe', '#fed7aa'] as const;

export const SCHEMES: readonly Scheme[] = [
  {
    id: 'aurora',
    label: 'Aurora',
    mode: 'dark',
    bg: '#0b0f19',
    ink: '#f8fafc',
    muted: '#a8b4c7',
    accent: '#818cf8',
    accent2: '#22d3ee',
    surface: '#131b2e',
    notes: PASTELS,
  },
  {
    id: 'orchid-night',
    label: 'Orchid night',
    mode: 'dark',
    bg: '#150b1f',
    ink: '#fbf5ff',
    muted: '#c4aedb',
    accent: '#d946ef',
    accent2: '#f472b6',
    surface: '#22132f',
    notes: PASTELS,
  },
  {
    id: 'deep-forest',
    label: 'Deep forest',
    mode: 'dark',
    bg: '#07140f',
    ink: '#effcf5',
    muted: '#9fc7b3',
    accent: '#34d399',
    accent2: '#a3e635',
    surface: '#0f2219',
    notes: PASTELS,
  },
  {
    id: 'ember',
    label: 'Ember',
    mode: 'dark',
    bg: '#170d08',
    ink: '#fff7ed',
    muted: '#d6b9a4',
    accent: '#fb923c',
    accent2: '#fbbf24',
    surface: '#26160d',
    notes: PASTELS,
  },
  {
    id: 'paper',
    label: 'Paper',
    mode: 'light',
    bg: '#fbfbfc',
    ink: '#1b2230',
    muted: '#566074',
    accent: '#4f46e5',
    accent2: '#be185d',
    surface: '#eef0f6',
    notes: PASTELS,
  },
  {
    id: 'lavender-mist',
    label: 'Lavender mist',
    mode: 'light',
    bg: '#f3efff',
    ink: '#241b3d',
    muted: '#5e5480',
    accent: '#6d4fd8',
    accent2: '#a21caf',
    surface: '#e6defb',
    notes: PASTELS,
  },
  {
    id: 'powder',
    label: 'Powder',
    mode: 'light',
    bg: '#eef6fc',
    ink: '#14283a',
    muted: '#4a6178',
    accent: '#1d6fa8',
    accent2: '#0e7490',
    surface: '#dcecf8',
    notes: PASTELS,
  },
  {
    id: 'blush',
    label: 'Blush',
    mode: 'light',
    bg: '#fdf0f4',
    ink: '#3a1626',
    muted: '#7a4a5e',
    accent: '#be185d',
    accent2: '#be123c',
    surface: '#f9dde7',
    notes: PASTELS,
  },
  {
    id: 'mint',
    label: 'Mint',
    mode: 'light',
    bg: '#eefaf4',
    ink: '#10291e',
    muted: '#43665a',
    accent: '#0f766e',
    accent2: '#15803d',
    surface: '#d6f1e3',
    notes: PASTELS,
  },
  {
    id: 'sand',
    label: 'Sand',
    mode: 'light',
    bg: '#f6f1e8',
    ink: '#2b2418',
    muted: '#6b5f4a',
    accent: '#92400e',
    accent2: '#9a3412',
    surface: '#ebe2d1',
    notes: PASTELS,
  },
] as const;

export const DARK_SCHEMES = SCHEMES.filter((s) => s.mode === 'dark');
export const LIGHT_SCHEMES = SCHEMES.filter((s) => s.mode === 'light');

/** Readable text colour for `fill`: black-ish or white-ish, whichever contrasts better. */
export const onColor = (fill: string): string => contrastInk(fill);
