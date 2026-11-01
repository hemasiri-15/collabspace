import { linearGradient } from '../paint';
import { Sheet } from './draw';
import { fit, fitCaps, rgba } from './rich';
import type { Scheme } from './schemes';
import { art, centred, leftLines, longest, scrim, spaced, type FlagshipOut } from './flagshipKit';
import type { ArtName } from '../art';

// ------------------------------------------------------------------------------------------
// 1. Cinematic poster: full-bleed artwork, light and shadow built from gradients.

export interface CineTopic {
  slug: string;
  title: string[];
  tagline: string;
  genre: string;
  credits: string;
  release: string;
  art: ArtName;
  seed: number;
}

export function cinePoster(t: CineTopic, variant: 0 | 1 | 2, c: Scheme): FlagshipOut {
  const W = 1123;
  const H = 1587;
  const M = 84;
  const s = new Sheet();
  s.image(
    { x: 0, y: 0, w: W, h: H },
    art(t.art, t.seed, c.bg.slice(1), c.accent.slice(1), c.accent2.slice(1)),
    {
      alt: `${t.title.join(' ')} key art`,
    },
  );
  scrim(s, { x: 0, y: 0, w: W, h: H * 0.3 }, c.bg, 0.9, 0);
  scrim(s, { x: 0, y: H * 0.4, w: W, h: H * 0.6 }, c.bg, 0, 0.97);
  const size = fitCaps(longest(t.title), variant === 1 ? 230 : 200, W - M * 2);
  const colors = [c.ink, c.accent2];

  if (variant === 0) {
    s.text(M, M - 8, spaced(t.genre), 21, c.muted);
    s.textRight(W - M, M - 8, t.release.toUpperCase(), 21, c.accent2);
    s.rect(
      { x: M, y: M + 40, w: W - M * 2, h: 2 },
      { fill: rgba(c.ink, 0.35), stroke: 'transparent', sw: 0 },
    );
    const y = centred(s, W / 2, H * 0.6, t.title, size, colors);
    s.gradient(
      { x: W / 2 - 110, y: y + 26, w: 220, h: 4 },
      linearGradient(90, c.accent, c.accent2),
      { r: 2 },
    );
    centred(s, W / 2, y + 62, [t.tagline], 34, [c.ink]);
    centred(s, W / 2, H - 118, [t.credits.toUpperCase()], fitCaps(t.credits, 20, W - M * 2), [
      c.muted,
    ]);
  } else if (variant === 1) {
    s.text(M, H - 150 - t.title.length * size * 1.02 - 120, spaced(t.genre), 22, c.accent2);
    const y = leftLines(s, M, H - 150 - t.title.length * size * 1.02, t.title, size, colors, 1.02);
    s.gradient({ x: M, y: y + 22, w: 140, h: 6 }, linearGradient(90, c.accent, c.accent2), {
      r: 3,
    });
    s.text(M + 170, y + 10, t.tagline, 30, c.ink);
    s.text(M, M - 8, t.release.toUpperCase(), 21, c.ink);
    s.textRight(W - M, M - 8, spaced('IN CINEMAS'), 21, c.muted);
  } else {
    // Title high, art breathes underneath, tagline pinned to the foot.
    const y0 = M + 20;
    s.text(M, y0 - 4, spaced(t.genre), 21, c.accent2);
    const y = leftLines(s, M, y0 + 48, t.title, size * 0.9, colors, 1.02);
    s.rect({ x: M, y: y + 18, w: 90, h: 3 }, { fill: c.accent2, stroke: 'transparent', sw: 0 });
    centred(s, W / 2, H - 214, [t.tagline], 40, [c.ink]);
    s.rect(
      { x: M, y: H - 128, w: W - M * 2, h: 1 },
      { fill: rgba(c.ink, 0.35), stroke: 'transparent', sw: 0 },
    );
    s.text(M, H - 100, t.credits.toUpperCase(), fitCaps(t.credits, 19, W - M * 2 - 260), c.muted);
    s.textRight(W - M, H - 100, t.release.toUpperCase(), 19, c.accent2);
  }
  return {
    objects: s.objects,
    shape: [
      'centred title over full-bleed key art',
      'bottom-left stacked title with tagline rule',
      'title-first poster with a closing credit bar',
    ][variant]!,
  };
}

// ------------------------------------------------------------------------------------------
// 2. Editorial arch poster: capsule-cropped artwork, oversized numerals, quiet type.

export interface ArchTopic {
  slug: string;
  day: string;
  month: string;
  title: string[];
  kicker: string;
  details: string[];
  cta: string;
  art: ArtName;
  seed: number;
}

export function archPoster(t: ArchTopic, c: Scheme): FlagshipOut {
  const W = 1123;
  const H = 1587;
  const M = 90;
  const s = new Sheet();
  const pw = 520;
  const ph = 940;
  const px = W - M - pw;
  s.image(
    { x: px, y: 150, w: pw, h: ph },
    art(t.art, t.seed, c.surface.slice(1), c.accent.slice(1), c.accent2.slice(1)),
    {
      r: pw / 2,
      alt: `${t.title.join(' ')} artwork`,
    },
  );
  s.ellipse(
    { x: px - 150, y: 150 + ph - 250, w: 300, h: 300 },
    { fill: c.accent2, stroke: 'transparent', sw: 0 },
  );
  s.image(
    { x: px - 134, y: 150 + ph - 234, w: 268, h: 268 },
    art('blobs', t.seed + 5, c.bg.slice(1), c.accent.slice(1), c.accent2.slice(1)),
    { r: 134, alt: 'Detail' },
  );
  s.text(M, 120, t.kicker.toUpperCase(), 22, c.accent);
  s.rect({ x: M, y: 164, w: 120, h: 3 }, { fill: c.accent, stroke: 'transparent', sw: 0 });
  s.text(M - 8, 200, t.day, fit(t.day, 330, 340), c.ink);
  s.text(M, 520, spaced(t.month), 40, c.accent);
  const size = fit(longest(t.title), 118, px - M - 40);
  const y = leftLines(s, M, 640, t.title, size, [c.ink], 1.06);
  const bottom = Math.max(y + 36, 1160);
  t.details.forEach((d, i) => s.text(M, bottom + i * 44, d, 26, i === 0 ? c.ink : c.muted));
  s.gradient({ x: M, y: H - 190, w: 330, h: 74 }, linearGradient(90, c.accent, c.accent2), {
    r: 37,
  });
  s.label({ x: M, y: H - 190, w: 330, h: 74 }, t.cta, 26, c.bg);
  return {
    objects: s.objects,
    shape: 'editorial layout with a capsule-cropped picture and oversized date',
  };
}

// ------------------------------------------------------------------------------------------
// 3. Magazine cover: masthead, cover lines, a barcode.

export interface CoverTopic {
  slug: string;
  masthead: string;
  issue: string;
  feature: string[];
  lines: string[];
  art: ArtName;
  seed: number;
}

export function magazineCover(t: CoverTopic, c: Scheme): FlagshipOut {
  const W = 794;
  const H = 1123;
  const M = 48;
  const s = new Sheet();
  s.image(
    { x: 0, y: 0, w: W, h: H },
    art(t.art, t.seed, c.bg.slice(1), c.accent.slice(1), c.accent2.slice(1)),
    {
      alt: `${t.masthead} cover art`,
    },
  );
  scrim(s, { x: 0, y: 0, w: W, h: 260 }, c.bg, 0.78, 0);
  scrim(s, { x: 0, y: 520, w: W, h: 603 }, c.bg, 0, 0.94);
  const mast = t.masthead.toUpperCase();
  s.text(M, 46, mast, fitCaps(mast, 150, W - M * 2), c.ink);
  s.rect({ x: M, y: 214, w: W - M * 2, h: 2 }, { fill: c.ink, stroke: 'transparent', sw: 0 });
  s.text(M, 228, t.issue.toUpperCase(), 17, c.muted);
  s.textRight(W - M, 228, spaced('Special issue'), 17, c.accent2);
  const size = fitCaps(longest(t.feature), 96, W - M * 2);
  const y = leftLines(s, M, 640, t.feature, size, [c.ink, c.accent2], 1.02);
  s.gradient({ x: M, y: y + 14, w: 120, h: 5 }, linearGradient(90, c.accent, c.accent2), { r: 2 });
  t.lines.forEach((line, i) => {
    const yy = y + 52 + i * 52;
    s.text(M, yy, String(i + 1).padStart(2, '0'), 20, c.accent2);
    s.text(M + 50, yy, line, fit(line, 25, W - M * 2 - 220), c.ink);
  });
  // Decorative barcode (no data encoded).
  const bx = W - M - 130;
  const by = H - 118;
  s.rect({ x: bx, y: by, w: 130, h: 78 }, { fill: '#ffffff', stroke: 'transparent', sw: 0, r: 4 });
  let x = bx + 10;
  [3, 1, 2, 1, 4, 1, 2, 3, 1, 2, 1, 3, 2, 1, 4, 2, 1].forEach((w, i) => {
    if (i % 2 === 0)
      s.rect({ x, y: by + 10, w: w * 2, h: 50 }, { fill: '#111111', stroke: 'transparent', sw: 0 });
    x += w * 2.4;
  });
  return {
    objects: s.objects,
    shape: 'magazine cover with full-bleed art, masthead and numbered cover lines',
  };
}
