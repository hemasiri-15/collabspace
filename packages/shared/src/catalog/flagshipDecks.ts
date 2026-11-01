import type { ArtName } from '../art';
import { linearGradient } from '../paint';
import type { NewBoardObject } from '../objects';
import { Sheet, wrap } from './draw';
import { art, leftLines, longest, scrim, spaced } from './flagshipKit';
import { fit, fitCaps, rgba } from './rich';
import type { Scheme } from './schemes';

const W = 1920;
const H = 1080;
const M = 120;
const hex = (c: string) => c.slice(1);
const artFor = (name: ArtName, seed: number, c: Scheme) =>
  art(name, seed, hex(c.bg), hex(c.accent), hex(c.accent2));

export interface DeckPlan {
  slug: string;
  title: string;
  blurb: string;
  scheme: Scheme;
  art: ArtName;
  seed: number;
  cover: { kicker: string; title: string[]; sub: string; meta: string };
  statement: { kicker: string; title: string[]; body: string };
  split: { kicker: string; title: string; points: string[]; art: ArtName };
  stats: { kicker: string; title: string; items: Array<[string, string]>; bars: number[] };
  timeline: { kicker: string; title: string; steps: Array<[string, string]> };
  close: { title: string[]; sub: string; contact: string };
}

function footer(s: Sheet, c: Scheme, label: string, n: number, total: number): void {
  s.rect(
    { x: M, y: H - 92, w: W - M * 2, h: 1 },
    { fill: rgba(c.ink, 0.18), stroke: 'transparent', sw: 0 },
  );
  s.text(M, H - 70, label, 22, c.muted);
  s.textRight(
    W - M,
    H - 70,
    `${String(n).padStart(2, '0')} / ${String(total).padStart(2, '0')}`,
    22,
    c.muted,
  );
}

function head(s: Sheet, c: Scheme, kicker: string, title: string, maxW = W - M * 2): void {
  s.text(M, 96, spaced(kicker), 22, c.accent2);
  s.rect({ x: M, y: 140, w: 90, h: 4 }, { fill: c.accent, stroke: 'transparent', sw: 0 });
  s.text(M, 172, title, fit(title, 84, maxW), c.ink);
}

export function buildDeck(p: DeckPlan): NewBoardObject[][] {
  const c = p.scheme;
  const total = 6;
  const slides: NewBoardObject[][] = [];

  // 1. Cover: picture on the right, title block on the left.
  {
    const s = new Sheet();
    s.image({ x: 1000, y: 0, w: 920, h: H }, artFor(p.art, p.seed, c), {
      alt: `${p.title} cover art`,
    });
    scrim(s, { x: 1000, y: 0, w: 320, h: H }, c.bg, 1, 0, 90);
    s.gradient({ x: M, y: 150, w: 330, h: 60 }, linearGradient(90, c.accent, c.accent2), { r: 30 });
    s.label({ x: M, y: 150, w: 330, h: 60 }, spaced(p.cover.kicker), 20, c.bg);
    const size = fitCaps(longest(p.cover.title), 150, 820);
    const y = leftLines(s, M, 300, p.cover.title, size, [c.ink, c.accent2], 1.02);
    s.text(M, y + 40, p.cover.sub, 40, c.muted);
    s.text(M, H - 110, p.cover.meta, 26, c.muted);
    slides.push(s.objects);
  }
  // 2. Statement.
  {
    const s = new Sheet();
    s.gradient(
      { x: W - 700, y: 120, w: 600, h: 600 },
      linearGradient(135, rgba(c.accent, 0.55), rgba(c.accent2, 0)),
      { ellipse: true },
    );
    head(s, c, p.statement.kicker, '');
    const size = fitCaps(longest(p.statement.title), 120, W - M * 2 - 200);
    const y = leftLines(s, M, 250, p.statement.title, size, [c.ink, c.accent2], 1.04);
    s.text(M, y + 50, wrap(p.statement.body, 70), 38, c.muted);
    footer(s, c, p.title, 2, total);
    slides.push(s.objects);
  }
  // 3. Split: picture left with rounded corners, points right.
  {
    const s = new Sheet();
    s.image({ x: M, y: 120, w: 780, h: 780 }, artFor(p.split.art, p.seed + 4, c), {
      r: 36,
      alt: p.split.title,
    });
    const X = M + 780 + 100;
    s.text(X, 150, spaced(p.split.kicker), 22, c.accent2);
    s.rect({ x: X, y: 194, w: 90, h: 4 }, { fill: c.accent, stroke: 'transparent', sw: 0 });
    s.text(X, 230, p.split.title, fit(p.split.title, 72, W - X - M), c.ink);
    p.split.points.forEach((pt, i) => {
      const y = 400 + i * 150;
      s.gradient({ x: X, y, w: 70, h: 70 }, linearGradient(135, c.accent, c.accent2), {
        ellipse: true,
      });
      s.label({ x: X, y, w: 70, h: 70 }, String(i + 1), 32, c.bg);
      s.text(X + 110, y + 4, wrap(pt, 36), 36, c.ink);
    });
    footer(s, c, p.title, 3, total);
    slides.push(s.objects);
  }
  // 4. Numbers and a bar chart.
  {
    const s = new Sheet();
    head(s, c, p.stats.kicker, p.stats.title);
    p.stats.items.forEach(([big, label], i) => {
      const x = M + i * 380;
      s.text(x, 330, big, fit(big, 110, 320), i % 2 ? c.accent2 : c.accent);
      s.text(x, 490, wrap(label, 18), 30, c.muted);
    });
    const bx = M;
    const by = 940;
    const bw = 110;
    const gap = 36;
    const maxH = 330;
    p.stats.bars.forEach((v, i) => {
      const h = Math.max(24, Math.round(maxH * v));
      s.gradient(
        { x: bx + i * (bw + gap), y: by - h, w: bw, h },
        linearGradient(180, c.accent2, c.accent),
        { r: 14 },
      );
    });
    s.rect(
      { x: bx, y: by + 6, w: p.stats.bars.length * (bw + gap) - gap, h: 2 },
      { fill: rgba(c.ink, 0.3), stroke: 'transparent', sw: 0 },
    );
    s.gradient({ x: 1240, y: 360, w: 560, h: 560 }, linearGradient(160, c.surface, c.bg), {
      r: 40,
    });
    s.image({ x: 1264, y: 384, w: 512, h: 512 }, artFor('contour', p.seed + 7, c), {
      r: 28,
      alt: 'Growth illustration',
    });
    footer(s, c, p.title, 4, total);
    slides.push(s.objects);
  }
  // 5. Timeline.
  {
    const s = new Sheet();
    head(s, c, p.timeline.kicker, p.timeline.title);
    const n = p.timeline.steps.length;
    const x0 = M + 40;
    const x1 = W - M - 40;
    s.gradient({ x: x0, y: 538, w: x1 - x0, h: 8 }, linearGradient(90, c.accent, c.accent2), {
      r: 4,
    });
    p.timeline.steps.forEach(([when, what], i) => {
      const cx = x0 + ((x1 - x0) * i) / (n - 1);
      s.gradient({ x: cx - 34, y: 508, w: 68, h: 68 }, linearGradient(135, c.accent, c.accent2), {
        ellipse: true,
      });
      s.ellipse({ x: cx - 16, y: 526, w: 32, h: 32 }, { fill: c.bg, stroke: 'transparent', sw: 0 });
      const up = i % 2 === 0;
      const ty = up ? 330 : 640;
      const tx = Math.max(M, Math.min(W - M - 280, cx - 110));
      s.text(tx, ty, when, 44, i % 2 ? c.accent2 : c.accent);
      s.text(tx, ty + 62, wrap(what, 20), 30, c.muted);
    });
    footer(s, c, p.title, 5, total);
    slides.push(s.objects);
  }
  // 6. Close: full-bleed picture.
  {
    const s = new Sheet();
    s.image({ x: 0, y: 0, w: W, h: H }, artFor(p.art, p.seed + 9, c), {
      alt: `${p.title} closing art`,
    });
    scrim(s, { x: 0, y: 0, w: W, h: H }, c.bg, 0.55, 0.9, 180);
    const size = fitCaps(longest(p.close.title), 190, W - M * 2);
    const y = leftLines(s, M, 330, p.close.title, size, [c.ink, c.accent2], 1.0);
    s.text(M, y + 40, p.close.sub, 44, c.ink);
    s.gradient({ x: M, y: y + 150, w: 640, h: 96 }, linearGradient(90, c.accent, c.accent2), {
      r: 48,
    });
    s.label({ x: M, y: y + 150, w: 640, h: 96 }, p.close.contact, 34, c.bg);
    slides.push(s.objects);
  }
  return slides;
}
