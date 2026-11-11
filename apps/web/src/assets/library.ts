import { ART_NAMES, artSrc, type ArtName, type NewBoardObject } from '@collabspace/shared';

/**
 * The built-in asset library. Everything here is original to this project and generated in code:
 * backgrounds come from the procedural `art:` generators (recoloured with a palette), and elements
 * are small groups of ordinary board objects. Nothing is fetched, so there is no third-party
 * licence to carry; `LICENSE_NOTE` says so for the panel.
 */
export const LICENSE_NOTE =
  'All assets are original, generated in code for CollabSpace. No third-party artwork is included.';

export type AssetCategory = 'backgrounds' | 'badges' | 'labels' | 'frames' | 'dividers' | 'arrows';

export const CATEGORIES: ReadonlyArray<{ id: AssetCategory; label: string }> = [
  { id: 'backgrounds', label: 'Backgrounds' },
  { id: 'badges', label: 'Badges' },
  { id: 'labels', label: 'Labels' },
  { id: 'frames', label: 'Frames' },
  { id: 'dividers', label: 'Dividers' },
  { id: 'arrows', label: 'Arrows' },
];

export interface Palette {
  id: string;
  label: string;
  /** Three hex colours, dark to accent. */
  colors: [string, string, string];
}

export const PALETTES: readonly Palette[] = [
  { id: 'original', label: 'Original', colors: ['', '', ''] },
  { id: 'sunset', label: 'Sunset', colors: ['2b1055', 'ff5e62', 'ffd27a'] },
  { id: 'ocean', label: 'Ocean', colors: ['06213f', '1ca7c4', 'b9f3e4'] },
  { id: 'forest', label: 'Forest', colors: ['10261c', '3fa66b', 'e9f5c8'] },
  { id: 'candy', label: 'Candy', colors: ['3a1c71', 'f472b6', 'a5f3fc'] },
  { id: 'mono', label: 'Mono', colors: ['111111', '777777', 'eeeeee'] },
];

export interface Asset {
  id: string;
  name: string;
  category: AssetCategory;
  tags: readonly string[];
  /** Builds the objects centred on (0, 0). `accent` is a hex colour the person picked. */
  build: (opts: BuildOptions) => NewBoardObject[];
  /** Size used for the preview and as the default on the board. */
  width: number;
  height: number;
}

export interface BuildOptions {
  palette: Palette;
  accent: string;
}

const INK = '#1f2937';
const PAPER = '#ffffff';
const textWidth = (s: string, size: number) => Math.round(s.length * size * 0.6);

function label(text: string, cx: number, cy: number, size: number, color: string): NewBoardObject {
  const width = textWidth(text, size);
  const height = Math.round(size * 1.3);
  return {
    type: 'text',
    x: Math.round(cx - width / 2),
    y: Math.round(cy - height / 2),
    width,
    height,
    text,
    fontSize: size,
    color,
  };
}

const ART_LABELS: Record<ArtName, string> = {
  aurora: 'Aurora',
  dunes: 'Dunes',
  peaks: 'Peaks',
  city: 'City lights',
  contour: 'Contours',
  bokeh: 'Bokeh',
  synth: 'Synthwave',
  blobs: 'Blobs',
  rays: 'Rays',
  halftone: 'Halftone',
  forest: 'Forest',
  geo: 'Geometric',
};

const backgrounds: Asset[] = ART_NAMES.map((name) => ({
  id: `bg-${name}`,
  name: ART_LABELS[name],
  category: 'backgrounds',
  tags: ['background', 'texture', 'art', name],
  width: 640,
  height: 400,
  build: ({ palette }) => {
    const [a, b, c] = palette.colors;
    const src = palette.id === 'original' ? artSrc(name) : artSrc(name, { a, b, c });
    return [
      {
        type: 'image',
        x: -320,
        y: -200,
        width: 640,
        height: 400,
        src,
        alt: `${ART_LABELS[name]} background`,
      },
    ];
  },
}));

const badge = (id: string, name: string, text: string, tags: string[]): Asset => ({
  id,
  name,
  category: 'badges',
  tags: ['badge', 'sticker', ...tags],
  width: 120,
  height: 120,
  build: ({ accent }) => [
    {
      type: 'ellipse',
      x: -60,
      y: -60,
      width: 120,
      height: 120,
      fill: accent,
      stroke: INK,
      strokeWidth: 4,
    },
    {
      type: 'ellipse',
      x: -50,
      y: -50,
      width: 100,
      height: 100,
      fill: 'transparent',
      stroke: PAPER,
      strokeWidth: 2,
    },
    label(text, 0, 0, 22, PAPER),
  ],
});

const pill = (id: string, name: string, text: string, tags: string[]): Asset => ({
  id,
  name,
  category: 'labels',
  tags: ['label', 'tag', 'sticker', ...tags],
  width: 180,
  height: 48,
  build: ({ accent }) => [
    {
      type: 'rectangle',
      x: -90,
      y: -24,
      width: 180,
      height: 48,
      fill: accent,
      stroke: INK,
      strokeWidth: 3,
      radius: 24,
    },
    label(text, 0, 0, 20, PAPER),
  ],
});

const badges: Asset[] = [
  badge('badge-new', 'New', 'NEW', ['new', 'launch']),
  badge('badge-hot', 'Hot', 'HOT', ['hot', 'sale']),
  badge('badge-best', 'Best', 'BEST', ['best', 'top', 'winner']),
  badge('badge-done', 'Done', 'DONE', ['done', 'complete', 'check']),
  badge('badge-idea', 'Idea', 'IDEA', ['idea', 'brainstorm']),
  badge('badge-no1', 'Number one', '#1', ['first', 'rank']),
];

const labels: Asset[] = [
  pill('label-todo', 'To do', 'TO DO', ['todo', 'task']),
  pill('label-progress', 'In progress', 'IN PROGRESS', ['progress', 'status']),
  pill('label-review', 'Needs review', 'REVIEW', ['review', 'status']),
  pill('label-approved', 'Approved', 'APPROVED', ['approved', 'status']),
  pill('label-draft', 'Draft', 'DRAFT', ['draft', 'status']),
  {
    id: 'label-ribbon',
    name: 'Ribbon',
    category: 'labels',
    tags: ['label', 'ribbon', 'banner', 'title'],
    width: 260,
    height: 60,
    build: ({ accent }) => [
      {
        type: 'rectangle',
        x: -130,
        y: -30,
        width: 260,
        height: 60,
        fill: accent,
        stroke: INK,
        strokeWidth: 3,
        radius: 6,
      },
      label('YOUR TITLE', 0, 0, 24, PAPER),
    ],
  },
];

const frames: Asset[] = [
  {
    id: 'frame-polaroid',
    name: 'Photo frame',
    category: 'frames',
    tags: ['frame', 'photo', 'polaroid', 'picture'],
    width: 220,
    height: 260,
    build: () => [
      {
        type: 'rectangle',
        x: -110,
        y: -130,
        width: 220,
        height: 260,
        fill: PAPER,
        stroke: INK,
        strokeWidth: 3,
        radius: 4,
      },
      {
        type: 'rectangle',
        x: -94,
        y: -114,
        width: 188,
        height: 188,
        fill: '#e5e7eb',
        stroke: '#9ca3af',
        strokeWidth: 2,
      },
    ],
  },
  {
    id: 'frame-card',
    name: 'Card',
    category: 'frames',
    tags: ['frame', 'card', 'panel', 'box'],
    width: 300,
    height: 180,
    build: ({ accent }) => [
      {
        type: 'rectangle',
        x: -150,
        y: -90,
        width: 300,
        height: 180,
        fill: PAPER,
        stroke: accent,
        strokeWidth: 4,
        radius: 16,
      },
      {
        type: 'rectangle',
        x: -150,
        y: -90,
        width: 300,
        height: 28,
        fill: accent,
        stroke: accent,
        strokeWidth: 4,
        radius: 16,
      },
    ],
  },
  {
    id: 'frame-outline',
    name: 'Outline box',
    category: 'frames',
    tags: ['frame', 'border', 'outline', 'group'],
    width: 320,
    height: 200,
    build: ({ accent }) => [
      {
        type: 'rectangle',
        x: -160,
        y: -100,
        width: 320,
        height: 200,
        fill: 'transparent',
        stroke: accent,
        strokeWidth: 3,
        radius: 12,
      },
    ],
  },
  {
    id: 'frame-circle',
    name: 'Circle frame',
    category: 'frames',
    tags: ['frame', 'circle', 'avatar', 'round'],
    width: 180,
    height: 180,
    build: ({ accent }) => [
      {
        type: 'ellipse',
        x: -90,
        y: -90,
        width: 180,
        height: 180,
        fill: '#e5e7eb',
        stroke: accent,
        strokeWidth: 6,
      },
    ],
  },
];

const dividers: Asset[] = [
  {
    id: 'divider-line',
    name: 'Line',
    category: 'dividers',
    tags: ['divider', 'line', 'separator', 'rule'],
    width: 320,
    height: 4,
    build: ({ accent }) => [
      { type: 'line', x: -160, y: 0, dx: 320, dy: 0, stroke: accent, strokeWidth: 4 },
    ],
  },
  {
    id: 'divider-dots',
    name: 'Dots',
    category: 'dividers',
    tags: ['divider', 'dots', 'separator'],
    width: 160,
    height: 16,
    build: ({ accent }) =>
      [-60, -20, 20, 60].map((x): NewBoardObject => ({
        type: 'ellipse',
        x: x - 8,
        y: -8,
        width: 16,
        height: 16,
        fill: accent,
        stroke: accent,
        strokeWidth: 1,
      })),
  },
  {
    id: 'divider-titled',
    name: 'Section divider',
    category: 'dividers',
    tags: ['divider', 'section', 'heading', 'title'],
    width: 360,
    height: 32,
    build: ({ accent }) => [
      { type: 'line', x: -180, y: 0, dx: 110, dy: 0, stroke: accent, strokeWidth: 3 },
      label('SECTION', 0, 0, 18, INK),
      { type: 'line', x: 70, y: 0, dx: 110, dy: 0, stroke: accent, strokeWidth: 3 },
    ],
  },
];

const arrows: Asset[] = [
  {
    id: 'arrow-right',
    name: 'Arrow',
    category: 'arrows',
    tags: ['arrow', 'direction', 'flow'],
    width: 200,
    height: 4,
    build: ({ accent }) => [
      { type: 'arrow', x: -100, y: 0, dx: 200, dy: 0, stroke: accent, strokeWidth: 5 },
    ],
  },
  {
    id: 'arrow-down',
    name: 'Arrow down',
    category: 'arrows',
    tags: ['arrow', 'down', 'flow'],
    width: 4,
    height: 160,
    build: ({ accent }) => [
      { type: 'arrow', x: 0, y: -80, dx: 0, dy: 160, stroke: accent, strokeWidth: 5 },
    ],
  },
  {
    id: 'arrow-diagonal',
    name: 'Diagonal arrow',
    category: 'arrows',
    tags: ['arrow', 'diagonal', 'pointer'],
    width: 140,
    height: 140,
    build: ({ accent }) => [
      { type: 'arrow', x: -70, y: 70, dx: 140, dy: -140, stroke: accent, strokeWidth: 5 },
    ],
  },
  {
    id: 'arrow-pair',
    name: 'Two-way',
    category: 'arrows',
    tags: ['arrow', 'two-way', 'both', 'exchange'],
    width: 200,
    height: 24,
    build: ({ accent }) => [
      { type: 'arrow', x: 0, y: -10, dx: 100, dy: 0, stroke: accent, strokeWidth: 5 },
      { type: 'arrow', x: 0, y: 10, dx: -100, dy: 0, stroke: accent, strokeWidth: 5 },
    ],
  },
];

export const ASSETS: readonly Asset[] = [
  ...backgrounds,
  ...badges,
  ...labels,
  ...frames,
  ...dividers,
  ...arrows,
];

export function searchAssets(
  query: string,
  category: AssetCategory | 'all' | 'favourites' | 'recent',
  favourites: readonly string[],
  recents: readonly string[],
): Asset[] {
  const q = query.trim().toLowerCase();
  let pool: readonly Asset[] = ASSETS;
  if (category === 'favourites') pool = ASSETS.filter((a) => favourites.includes(a.id));
  else if (category === 'recent') {
    pool = recents.map((id) => ASSETS.find((a) => a.id === id)).filter((a): a is Asset => !!a);
  } else if (category !== 'all') pool = ASSETS.filter((a) => a.category === category);
  if (!q) return [...pool];
  const words = q.split(/\s+/);
  return pool.filter((a) => {
    const hay = `${a.name} ${a.category} ${a.tags.join(' ')}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

// ---- per-viewer persistence (favourites, recents). Never required: failures are swallowed.

const FAV_KEY = 'collabspace.assets.favourites';
const RECENT_KEY = 'collabspace.assets.recent';
export const MAX_RECENTS = 12;

function readIds(key: string): string[] {
  try {
    const raw = localStorage.getItem(key);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const known = new Set(ASSETS.map((a) => a.id));
    return parsed.filter((v): v is string => typeof v === 'string' && known.has(v));
  } catch {
    return [];
  }
}

function writeIds(key: string, ids: readonly string[]): void {
  try {
    localStorage.setItem(key, JSON.stringify(ids));
  } catch {
    /* storage unavailable: the choice just lasts for this visit */
  }
}

export const loadFavourites = () => readIds(FAV_KEY);
export const loadRecents = () => readIds(RECENT_KEY);

export function toggleFavourite(current: readonly string[], id: string): string[] {
  const next = current.includes(id) ? current.filter((x) => x !== id) : [...current, id];
  writeIds(FAV_KEY, next);
  return next;
}

export function pushRecent(current: readonly string[], id: string): string[] {
  const next = [id, ...current.filter((x) => x !== id)].slice(0, MAX_RECENTS);
  writeIds(RECENT_KEY, next);
  return next;
}
