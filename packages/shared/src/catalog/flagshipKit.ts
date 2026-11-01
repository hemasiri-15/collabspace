import { artSrc, type ArtName } from '../art';
import { linearGradient } from '../paint';
import type { NewBoardObject } from '../objects';
import type { CollectionId } from './collections';
import { textSize, type Box, type Sheet } from './draw';
import { rgba } from './rich';
import type { Scheme } from './schemes';

/**
 * Flagship templates: a small, hand-composed showcase set. Unlike the parametric catalogue, each
 * layout here is a distinct composition, built from the full object model: built-in artwork
 * (`image` objects), gradient fills and layered type. Everything is original; there is no third
 * party imagery and no remote URL.
 *
 * Each layout is a pure function from content + palette to board objects, so a thumbnail, the
 * preview and the project a user opens are always the same design.
 */

export interface FlagshipOut {
  objects: NewBoardObject[];
  shape: string;
}

/** A palette authored for one design (page background, inks, accents). */
export function palette(
  id: string,
  label: string,
  mode: 'dark' | 'light',
  c: { bg: string; ink: string; muted: string; accent: string; accent2: string; surface: string },
): Scheme {
  return { id, label, mode, ...c, notes: ['#fde68a', '#a7f3d0', '#fbcfe8', '#bfdbfe'] };
}

export const art = (name: ArtName, seed: number, a: string, b: string, c: string): string =>
  artSrc(name, { s: seed, a, b, c });

/** Spaced capitals ("S U M M E R"), the editorial way to track out small labels. */
export const spaced = (text: string): string =>
  text
    .toUpperCase()
    .split(/\s+/)
    .map((w) => w.split('').join(' '))
    .join('   ');

export const scrim = (
  s: Sheet,
  b: Box,
  bg: string,
  from: number,
  to: number,
  angle = 180,
): void => {
  s.gradient(b, linearGradient(angle, rgba(bg, from), rgba(bg, to)));
};

/** Stack of single-line texts, each centred on `cx`. Returns the y below the last line. */
export function centred(
  s: Sheet,
  cx: number,
  y: number,
  lines: readonly string[],
  size: number,
  colors: readonly string[],
  lead = 1.04,
): number {
  lines.forEach((line, i) => {
    const w = textSize(line, size).width;
    s.text(cx - w / 2, y + i * size * lead, line, size, colors[i % colors.length]!);
  });
  return y + lines.length * size * lead;
}

export function leftLines(
  s: Sheet,
  x: number,
  y: number,
  lines: readonly string[],
  size: number,
  colors: readonly string[],
  lead = 1.04,
): number {
  lines.forEach((line, i) =>
    s.text(x, y + i * size * lead, line, size, colors[i % colors.length]!),
  );
  return y + lines.length * size * lead;
}

export const longest = (lines: readonly string[]): string =>
  lines.reduce((a, b) => (b.length > a.length ? b : a), '');

// ------------------------------------------------------------------------------------------
// Palettes

export const PAL = {
  violetNoir: palette('violet-noir', 'Violet noir', 'dark', {
    bg: '#0d0a1a',
    ink: '#f6f1ff',
    muted: '#a99cc9',
    accent: '#8b5cf6',
    accent2: '#f472b6',
    surface: '#1a1430',
  }),
  tealNight: palette('teal-night', 'Teal night', 'dark', {
    bg: '#06161a',
    ink: '#effcfb',
    muted: '#8fb8b8',
    accent: '#14b8a6',
    accent2: '#fbbf24',
    surface: '#0e2a30',
  }),
  ember: palette('ember', 'Ember', 'dark', {
    bg: '#160b0a',
    ink: '#fff3ea',
    muted: '#c9a493',
    accent: '#f97316',
    accent2: '#fde047',
    surface: '#2a1511',
  }),
  midnight: palette('midnight', 'Midnight blue', 'dark', {
    bg: '#070b1c',
    ink: '#eef2ff',
    muted: '#9aa6d6',
    accent: '#60a5fa',
    accent2: '#a78bfa',
    surface: '#111a3a',
  }),
  crimson: palette('crimson', 'Crimson', 'dark', {
    bg: '#14060b',
    ink: '#fff1f4',
    muted: '#d19aa8',
    accent: '#e11d48',
    accent2: '#fb923c',
    surface: '#2a0d17',
  }),
  pine: palette('pine', 'Pine', 'dark', {
    bg: '#07140f',
    ink: '#effff6',
    muted: '#8fc4a8',
    accent: '#34d399',
    accent2: '#fef08a',
    surface: '#0f2a20',
  }),
  plum: palette('plum', 'Plum', 'dark', {
    bg: '#1a0f2e',
    ink: '#fff5fc',
    muted: '#c9b3dc',
    accent: '#ff6bd6',
    accent2: '#ffd166',
    surface: '#2b1a47',
  }),
  ocean: palette('ocean', 'Ocean', 'dark', {
    bg: '#06202b',
    ink: '#ecfeff',
    muted: '#8fc3cf',
    accent: '#22d3ee',
    accent2: '#fb7185',
    surface: '#0d3342',
  }),
  graphite: palette('graphite', 'Graphite', 'dark', {
    bg: '#0f1115',
    ink: '#f4f4f5',
    muted: '#a1a1aa',
    accent: '#a3e635',
    accent2: '#38bdf8',
    surface: '#1b1e25',
  }),
  candy: palette('candy', 'Candy', 'light', {
    bg: '#fff1f7',
    ink: '#3b1a2e',
    muted: '#8d5f78',
    accent: '#ec4899',
    accent2: '#f59e0b',
    surface: '#ffe0ee',
  }),
  mint: palette('mint', 'Mint', 'light', {
    bg: '#e9f7f0',
    ink: '#0f2d22',
    muted: '#547a68',
    accent: '#059669',
    accent2: '#f59e0b',
    surface: '#d5efe3',
  }),
  paper: palette('paper', 'Paper', 'light', {
    bg: '#f2f2ee',
    ink: '#111214',
    muted: '#6b6b66',
    accent: '#e11d48',
    accent2: '#1d4ed8',
    surface: '#e6e6e0',
  }),
  terracotta: palette('terracotta', 'Terracotta', 'light', {
    bg: '#f3ead8',
    ink: '#2b1d16',
    muted: '#7a6657',
    accent: '#c2410c',
    accent2: '#e9a23b',
    surface: '#f7efe0',
  }),
  sage: palette('sage', 'Sage', 'light', {
    bg: '#e8efe4',
    ink: '#14261c',
    muted: '#5b7466',
    accent: '#2f7d5b',
    accent2: '#d9a441',
    surface: '#dfe9da',
  }),
  blush: palette('blush', 'Blush', 'light', {
    bg: '#f9e9e6',
    ink: '#3a1d27',
    muted: '#8a6470',
    accent: '#be3a64',
    accent2: '#f2a65a',
    surface: '#f4dcd8',
  }),
  sky: palette('sky', 'Sky', 'light', {
    bg: '#e6eefb',
    ink: '#10224a',
    muted: '#5a6d96',
    accent: '#2563eb',
    accent2: '#f59e0b',
    surface: '#d9e5f7',
  }),
  sand: palette('sand', 'Sand', 'light', {
    bg: '#efe6d6',
    ink: '#17181c',
    muted: '#6c6a60',
    accent: '#0f766e',
    accent2: '#f97316',
    surface: '#e6dcc8',
  }),
} as const;

export const FLAGSHIP_PAGES = {
  poster: { width: 1123, height: 1587, label: 'Poster' },
  mag: { width: 794, height: 1123, label: 'Cover page' },
  portrait: { width: 1080, height: 1350, label: 'Portrait post' },
  post: { width: 1080, height: 1080, label: 'Instagram post' },
  story: { width: 1080, height: 1920, label: 'Story' },
  yt: { width: 1280, height: 720, label: 'Video thumbnail' },
  invite: { width: 480, height: 672, label: 'Invitation' },
  mood: { width: 1123, height: 794, label: 'Moodboard' },
  a4: { width: 794, height: 1123, label: 'A4 page' },
  slide: { width: 1920, height: 1080, label: 'Slide 16:9' },
} as const;

export interface FlagshipEntry {
  collection: CollectionId;
  key: string;
  title: string;
  blurb: string;
  shape: string;
  tags: string[];
  scheme?: Scheme;
  page?: { width: number; height: number; label: string };
  objects?: NewBoardObject[];
  slides?: NewBoardObject[][];
}
