import type { ArtName } from '../art';
import { linearGradient } from '../paint';
import { Sheet } from './draw';
import { art, centred, leftLines, longest, scrim, spaced, type FlagshipOut } from './flagshipKit';
import { fit, fitCaps, rgba } from './rich';
import type { Scheme } from './schemes';

const hex = (c: string) => c.slice(1);
const artFor = (name: ArtName, seed: number, c: Scheme) =>
  art(name, seed, hex(c.bg), hex(c.accent), hex(c.accent2));

// ------------------------------------------------------------------------------------------
// Story: picture over two thirds, type and a call to action below.

export interface StoryTopic {
  slug: string;
  badge: string;
  title: string[];
  sub: string;
  cta: string;
  handle: string;
  art: ArtName;
  seed: number;
}

export function storyPost(t: StoryTopic, c: Scheme): FlagshipOut {
  const W = 1080;
  const M = 72;
  const s = new Sheet();
  s.image({ x: 0, y: 0, w: W, h: 1240 }, artFor(t.art, t.seed, c), {
    alt: `${t.title.join(' ')} picture`,
  });
  scrim(s, { x: 0, y: 0, w: W, h: 300 }, c.bg, 0.7, 0);
  scrim(s, { x: 0, y: 760, w: W, h: 481 }, c.bg, 0, 1);
  s.rect(
    { x: M, y: 92, w: 300, h: 62 },
    { fill: rgba(c.ink, 0.16), stroke: rgba(c.ink, 0.4), sw: 2, r: 31 },
  );
  s.label({ x: M, y: 92, w: 300, h: 62 }, spaced(t.badge), 20, c.ink);
  const size = fitCaps(longest(t.title), 168, W - M * 2);
  const y = leftLines(
    s,
    M,
    1010 - (t.title.length - 2) * size * 0.95,
    t.title,
    size,
    [c.ink, c.accent2],
    1.0,
  );
  s.text(M, y + 28, t.sub, fit(t.sub, 40, W - M * 2), c.muted);
  s.gradient({ x: M, y: 1536, w: 520, h: 124 }, linearGradient(90, c.accent, c.accent2), { r: 62 });
  s.label({ x: M, y: 1536, w: 520, h: 124 }, t.cta, 40, c.bg);
  s.text(W - M - 190, 1566, '→', 64, c.ink);
  s.rect(
    { x: M, y: 1766, w: W - M * 2, h: 2 },
    { fill: rgba(c.ink, 0.2), stroke: 'transparent', sw: 0 },
  );
  s.text(M, 1796, t.handle, 30, c.muted);
  s.textRight(W - M, 1796, spaced('swipe up'), 22, c.muted);
  return {
    objects: s.objects,
    shape: 'story with a tall picture fading into headline and call to action',
  };
}

// ------------------------------------------------------------------------------------------
// Square post: three compositions.

export interface PostTopic {
  slug: string;
  kicker: string;
  title: string[];
  body: string;
  badge?: string[];
  art: ArtName;
  seed: number;
}

export function squarePost(t: PostTopic, variant: 0 | 1 | 2, c: Scheme): FlagshipOut {
  const W = 1080;
  const H = 1080;
  const M = 72;
  const s = new Sheet();
  if (variant === 0) {
    // Picture left, text right, a badge straddling the seam.
    s.image({ x: 0, y: 0, w: 520, h: H }, artFor(t.art, t.seed, c), {
      alt: `${t.title.join(' ')} picture`,
    });
    s.text(560, 96, spaced(t.kicker), 20, c.accent2);
    s.rect({ x: 560, y: 138, w: 80, h: 4 }, { fill: c.accent, stroke: 'transparent', sw: 0 });
    const size = fitCaps(longest(t.title), 118, W - 560 - 56);
    const y = leftLines(s, 560, 210, t.title, size, [c.ink, c.accent2], 1.04);
    s.text(560, y + 36, t.body.split('\n').join('\n'), 30, c.muted);
    if (t.badge) {
      s.gradient(
        { x: 520 - 110, y: 700, w: 220, h: 220 },
        linearGradient(135, c.accent, c.accent2),
        { ellipse: true },
      );
      centred(s, 520, 748, t.badge, 52, [c.bg], 1.0);
    }
  } else if (variant === 1) {
    // Full-bleed picture with a floating text card.
    s.image({ x: 0, y: 0, w: W, h: H }, artFor(t.art, t.seed, c), {
      alt: `${t.title.join(' ')} picture`,
    });
    scrim(s, { x: 0, y: 380, w: W, h: 700 }, c.bg, 0, 0.82);
    s.text(M, 560, spaced(t.kicker), 20, c.accent2);
    const size = fitCaps(longest(t.title), 150, W - M * 2);
    const y = leftLines(s, M, 610, t.title, size, [c.ink], 1.02);
    s.rect(
      { x: M, y: y + 22, w: W - M * 2, h: 2 },
      { fill: rgba(c.ink, 0.35), stroke: 'transparent', sw: 0 },
    );
    s.text(M, y + 50, t.body, 28, c.ink);
    if (t.badge) {
      s.gradient(
        { x: W - M - 190, y: M, w: 190, h: 190 },
        linearGradient(135, c.accent, c.accent2),
        { ellipse: true },
      );
      centred(s, W - M - 95, M + 44, t.badge, 46, [c.bg], 1.0);
    }
  } else {
    // Picture window above, big type below on a gradient field.
    s.gradient({ x: 0, y: 0, w: W, h: H }, linearGradient(160, c.surface, c.bg));
    s.image({ x: M, y: M, w: W - M * 2, h: 560 }, artFor(t.art, t.seed, c), {
      r: 36,
      alt: `${t.title.join(' ')} picture`,
    });
    s.text(M, 660, spaced(t.kicker), 20, c.accent);
    const size = fitCaps(longest(t.title), 112, W - M * 2);
    const y = leftLines(s, M, 706, t.title, size, [c.ink, c.accent2], 1.02);
    s.text(M, y + 18, t.body, 28, c.muted);
    if (t.badge) {
      s.gradient(
        { x: W - M - 180, y: 548, w: 180, h: 180 },
        linearGradient(135, c.accent, c.accent2),
        { ellipse: true },
      );
      centred(s, W - M - 90, 594, t.badge, 42, [c.bg], 1.0);
    }
  }
  return {
    objects: s.objects,
    shape: [
      'split post with a straddling badge',
      'full-bleed post with a floating headline',
      'framed picture over a gradient field',
    ][variant]!,
  };
}

// ------------------------------------------------------------------------------------------
// Video thumbnail: big words, high contrast, one highlighted.

export interface ThumbTopic {
  slug: string;
  tag: string;
  lines: [string, string, string?];
  stamp: string;
  art: ArtName;
  seed: number;
}

export function videoThumbnail(t: ThumbTopic, variant: 0 | 1, c: Scheme): FlagshipOut {
  const W = 1280;
  const H = 720;
  const M = 56;
  const s = new Sheet();
  s.image({ x: 0, y: 0, w: W, h: H }, artFor(t.art, t.seed, c), {
    alt: `${t.lines.join(' ')} thumbnail art`,
  });
  const lines = t.lines.filter((l): l is string => Boolean(l));
  if (variant === 0) {
    scrim(s, { x: 0, y: 0, w: W * 0.8, h: H }, c.bg, 0.94, 0, 90);
    s.gradient({ x: M, y: M, w: 250, h: 56 }, linearGradient(90, c.accent, c.accent2), { r: 28 });
    s.label({ x: M, y: M, w: 250, h: 56 }, spaced(t.tag), 18, c.bg);
    const size = fitCaps(longest(lines), 170, 780);
    const top = 170;
    lines.forEach((line, i) => {
      const y = top + i * size * 1.02;
      if (i === 1) {
        const w = Math.min(820, line.length * size * 0.72 + 40);
        s.gradient(
          { x: M - 14, y: y + size * 0.06, w, h: size * 0.98 },
          linearGradient(90, c.accent, c.accent2),
          { r: 14 },
        );
        s.text(M, y, line, size, c.bg);
      } else s.text(M, y, line, size, i === 0 ? c.ink : c.accent2);
    });
    s.gradient(
      { x: W - M - 150, y: H - M - 150, w: 150, h: 150 },
      linearGradient(135, c.accent2, c.accent),
      { ellipse: true },
    );
    s.label({ x: W - M - 150, y: H - M - 150, w: 150, h: 150 }, t.stamp, 34, c.bg);
  } else {
    scrim(s, { x: 0, y: 250, w: W, h: 470 }, c.bg, 0, 0.95);
    s.text(M, M, spaced(t.tag), 22, c.accent2);
    const size = fitCaps(longest(lines), 150, W - M * 2);
    const base = H - M - lines.length * size * 1.0;
    leftLines(s, M, base, lines, size, [c.ink, c.accent2, c.accent], 1.0);
    s.gradient(
      { x: W - M - 200, y: M - 6, w: 200, h: 64 },
      linearGradient(90, c.accent, c.accent2),
      { r: 32 },
    );
    s.label({ x: W - M - 200, y: M - 6, w: 200, h: 64 }, t.stamp, 26, c.bg);
  }
  return {
    objects: s.objects,
    shape:
      variant === 0
        ? 'thumbnail with a highlighted word and a corner stamp'
        : 'thumbnail with a bottom-anchored headline',
  };
}

// ------------------------------------------------------------------------------------------
// Birthday collage: polaroid-style frames at different sizes, no grid.

export interface BirthdayTopic {
  slug: string;
  headline: string[];
  name: string;
  age: string;
  captions: [string, string, string, string, string];
  arts: [ArtName, ArtName, ArtName, ArtName, ArtName];
  seed: number;
}

export function birthdayCollage(t: BirthdayTopic, c: Scheme): FlagshipOut {
  const W = 1080;
  const H = 1350;
  const s = new Sheet();
  s.gradient({ x: 0, y: 0, w: W, h: H }, linearGradient(165, c.surface, c.bg));
  // Confetti: deterministic, kept to the margins so it never covers the photos.
  const spots: Array<[number, number, number, 0 | 1]> = [
    [60, 70, 20, 0],
    [140, 150, 12, 1],
    [980, 90, 18, 1],
    [900, 40, 10, 0],
    [1010, 220, 14, 0],
    [40, 330, 14, 1],
    [1030, 420, 12, 1],
    [30, 1180, 18, 0],
    [1040, 1230, 20, 1],
    [980, 1310, 12, 0],
    [60, 1300, 14, 1],
    [520, 1318, 12, 0],
  ];
  const cols = [c.accent, c.accent2, c.ink, c.muted];
  spots.forEach(([x, y, r, k], i) =>
    s.ellipse(
      { x, y, w: k ? r * 1.6 : r, h: r },
      { fill: cols[i % cols.length]!, stroke: 'transparent', sw: 0 },
    ),
  );
  const size = fitCaps(longest(t.headline), 120, 700);
  const y = leftLines(s, 64, 70, t.headline, size, [c.ink, c.accent2], 1.0);
  s.text(68, y + 6, t.name, 52, c.muted);
  const frames: Array<[number, number, number, number]> = [
    [64, 430, 430, 520],
    [540, 400, 476, 340],
    [540, 800, 230, 280],
    [800, 800, 216, 280],
    [64, 1030, 430, 220],
  ];
  frames.forEach(([x, yy, w, h], i) => {
    const pad = 14;
    const cap = i === 0 || i === 1 ? 52 : 40;
    s.rect(
      { x: x - pad, y: yy - pad, w: w + pad * 2, h: h + pad + cap },
      { fill: '#fbf8f2', stroke: 'transparent', sw: 0, r: 14 },
    );
    s.image(
      { x, y: yy, w, h },
      art(t.arts[i]!, t.seed + i, hex(c.bg), hex(c.accent), hex(c.accent2)),
      { r: 6, alt: t.captions[i]! },
    );
    s.text(x, yy + h + 12, t.captions[i]!, i < 2 ? 24 : 20, '#3a3340');
  });
  s.gradient({ x: 800, y: 40, w: 230, h: 230 }, linearGradient(135, c.accent, c.accent2), {
    ellipse: true,
  });
  s.label({ x: 800, y: 40, w: 230, h: 230 }, t.age, fit(t.age, 130, 170), c.bg);
  return {
    objects: s.objects,
    shape: 'collage of five framed photos at different sizes with an age badge',
  };
}

// ------------------------------------------------------------------------------------------
// Invitation: capsule picture, centred type.

export interface InviteTopic {
  slug: string;
  lead: string;
  names: string[];
  line: string;
  date: string[];
  place: string[];
  rsvp: string;
  art: ArtName;
  seed: number;
}

export function invitation(t: InviteTopic, c: Scheme): FlagshipOut {
  const W = 480;
  const H = 672;
  const s = new Sheet();
  s.gradient({ x: 0, y: 0, w: W, h: H }, linearGradient(180, c.surface, c.bg));
  s.rect(
    { x: 14, y: 14, w: W - 28, h: H - 28 },
    { fill: 'transparent', stroke: rgba(c.accent, 0.55), sw: 1.5, r: 18 },
  );
  s.image(
    { x: 100, y: 40, w: 280, h: 290 },
    art(t.art, t.seed, hex(c.surface), hex(c.accent), hex(c.accent2)),
    { r: 140, alt: t.names.join(' ') },
  );
  s.label({ x: 0, y: 348, w: W, h: 20 }, spaced(t.lead), 11, c.accent);
  let y = 378;
  y = centred(s, W / 2, y, t.names, fit(longest(t.names), 40, 380), [c.ink], 1.08);
  centred(s, W / 2, y + 2, [t.line], 15, [c.muted]);
  s.rect(
    { x: W / 2 - 24, y: y + 32, w: 48, h: 2 },
    { fill: c.accent, stroke: 'transparent', sw: 0 },
  );
  centred(s, W / 2, y + 46, t.date, 16, [c.ink, c.muted], 1.4);
  centred(s, W / 2, y + 46 + t.date.length * 16 * 1.4 + 8, t.place, 14, [c.muted], 1.35);
  s.gradient({ x: W / 2 - 90, y: H - 64, w: 180, h: 38 }, linearGradient(90, c.accent, c.accent2), {
    r: 19,
  });
  s.label({ x: W / 2 - 90, y: H - 64, w: 180, h: 38 }, t.rsvp, 15, c.bg);
  return {
    objects: s.objects,
    shape: 'invitation with a capsule-cropped picture and centred details',
  };
}

// ------------------------------------------------------------------------------------------
// Moodboard: an irregular mosaic of pictures, colour chips and a quote.

export interface MoodTopicRich {
  slug: string;
  title: string;
  words: string;
  quote: string[];
  chips: [string, string, string, string];
  arts: [ArtName, ArtName, ArtName, ArtName];
  seed: number;
}

export function moodboardMosaic(t: MoodTopicRich, c: Scheme): FlagshipOut {
  const W = 1123;
  const H = 794;
  const M = 36;
  const G = 12;
  const s = new Sheet();
  const pa = (i: number) =>
    art(t.arts[i]!, t.seed + i * 3, hex(c.bg), hex(c.accent), hex(c.accent2));
  s.image({ x: M, y: M, w: 380, h: H - M * 2 }, pa(0), { r: 22, alt: t.title });
  scrim(s, { x: M, y: 480, w: 380, h: 278 }, c.bg, 0, 0.9);
  s.text(M + 26, 616, t.title, fit(t.title, 54, 330), '#ffffff');
  s.text(M + 26, 690, spaced(t.words), 15, c.accent2);
  s.image({ x: M + 380 + G, y: M, w: 340, h: 300 }, pa(1), { r: 22, alt: 'Texture' });
  s.image({ x: M + 380 + G + 340 + G, y: M, w: W - (M + 380 + G + 340 + G) - M, h: 440 }, pa(2), {
    r: 22,
    alt: 'Detail',
  });
  t.chips.forEach((chip, i) => {
    const w = (340 - G * 3) / 4;
    const x = M + 380 + G + i * (w + G);
    s.rect({ x, y: M + 300 + G, w, h: 130 }, { fill: chip, stroke: 'transparent', sw: 0, r: 14 });
    s.text(
      x + 8,
      M + 300 + G + 130 - 28,
      chip.toUpperCase(),
      11,
      c.ink.toLowerCase() === '#ffffff' ? '#ffffff' : c.ink,
    );
  });
  s.gradient(
    { x: M + 380 + G, y: M + 300 + G + 130 + G, w: 340, h: H - M * 2 - 300 - 130 - G * 2 },
    linearGradient(150, c.accent, c.accent2),
    { r: 22 },
  );
  leftLines(s, M + 380 + G + 26, M + 300 + G + 130 + G + 34, t.quote, 30, [c.bg], 1.25);
  s.image(
    {
      x: M + 380 + G + 340 + G,
      y: M + 440 + G,
      w: W - (M + 380 + G + 340 + G) - M,
      h: H - M * 2 - 440 - G,
    },
    pa(3),
    { r: 22, alt: 'Detail' },
  );
  return {
    objects: s.objects,
    shape: 'irregular mosaic of pictures, colour chips and a pull quote',
  };
}

// ------------------------------------------------------------------------------------------
// Résumé with a gradient sidebar.

export interface ResumeTopic {
  slug: string;
  name: string;
  role: string;
  profile: string;
  contact: string[];
  skills: Array<[string, number]>;
  jobs: Array<{ when: string; title: string; where: string; points: string[] }>;
  study: string[];
  art: ArtName;
  seed: number;
}

export function resumeSidebar(t: ResumeTopic, c: Scheme): FlagshipOut {
  const W = 794;
  const H = 1123;
  const SB = 262;
  const s = new Sheet();
  s.gradient({ x: 0, y: 0, w: SB, h: H }, linearGradient(180, c.accent, c.accent2));
  s.image(
    { x: 56, y: 56, w: 150, h: 150 },
    art(t.art, t.seed, hex(c.surface), hex(c.accent), hex(c.accent2)),
    { r: 75, alt: `${t.name} portrait placeholder` },
  );
  s.text(28, 244, spaced('Contact'), 12, c.bg);
  t.contact.forEach((line, i) => s.text(28, 274 + i * 28, line, fit(line, 14, SB - 52), c.bg));
  s.text(28, 274 + t.contact.length * 28 + 34, spaced('Skills'), 12, c.bg);
  t.skills.forEach(([name, level], i) => {
    const y = 274 + t.contact.length * 28 + 70 + i * 50;
    s.text(28, y, name, 14, c.bg);
    s.rect(
      { x: 28, y: y + 24, w: SB - 56, h: 6 },
      { fill: rgba(c.bg, 0.3), stroke: 'transparent', sw: 0, r: 3 },
    );
    s.rect(
      { x: 28, y: y + 24, w: Math.round((SB - 56) * level), h: 6 },
      { fill: c.bg, stroke: 'transparent', sw: 0, r: 3 },
    );
  });
  const X = SB + 44;
  s.text(X, 56, t.name, fit(t.name, 54, W - X - 40), c.ink);
  s.text(X, 124, spaced(t.role), 15, c.accent);
  s.rect({ x: X, y: 160, w: 60, h: 3 }, { fill: c.accent2, stroke: 'transparent', sw: 0 });
  s.text(X, 190, t.profile, 15, c.muted);
  s.text(X, 296, spaced('Experience'), 13, c.accent);
  let y = 330;
  t.jobs.forEach((j) => {
    s.text(X, y, j.title, 19, c.ink);
    s.textRight(W - 40, y + 3, j.when, 13, c.muted);
    s.text(X, y + 28, j.where, 14, c.accent);
    j.points.forEach((p, i) => s.text(X, y + 56 + i * 24, `–  ${p}`, 13.5, c.muted));
    y += 56 + j.points.length * 24 + 26;
  });
  s.text(X, y + 4, spaced('Education'), 13, c.accent);
  t.study.forEach((line, i) =>
    s.text(X, y + 38 + i * 26, line, i % 2 === 0 ? 17 : 14, i % 2 === 0 ? c.ink : c.muted),
  );
  return { objects: s.objects, shape: 'résumé with a gradient sidebar, portrait and skill bars' };
}

// ------------------------------------------------------------------------------------------
// Portfolio cover: heavy type on the left, staggered pictures on the right.

export interface PortfolioTopic {
  slug: string;
  title: string[];
  who: string;
  field: string;
  year: string;
  arts: [ArtName, ArtName, ArtName];
  seed: number;
}

export function portfolioCover(t: PortfolioTopic, c: Scheme): FlagshipOut {
  const H = 794;
  const M = 64;
  const s = new Sheet();
  const pa = (i: number) =>
    art(t.arts[i]!, t.seed + i * 2, hex(c.surface), hex(c.accent), hex(c.accent2));
  s.image({ x: 640, y: 64, w: 190, h: 410 }, pa(0), { r: 14, alt: 'Selected work 01' });
  s.image({ x: 850, y: 190, w: 220, h: 220 }, pa(1), { r: 110, alt: 'Selected work 02' });
  s.image({ x: 640, y: 494, w: 430, h: 236 }, pa(2), { r: 14, alt: 'Selected work 03' });
  s.text(850, 64, '01', 20, c.accent);
  s.text(850, 430, '02', 20, c.accent);
  s.text(850, 494, '03', 20, c.accent);
  s.text(M, M, spaced(t.field), 17, c.accent);
  s.rect({ x: M, y: M + 40, w: 70, h: 3 }, { fill: c.accent2, stroke: 'transparent', sw: 0 });
  const size = fitCaps(longest(t.title), 130, 540);
  const ty = leftLines(s, M, 250, t.title, size, [c.ink, c.accent], 1.0);
  s.text(
    M,
    ty + 22,
    'A selection of recent projects,\nprocess notes and case studies.',
    18,
    c.muted,
  );
  s.rect({ x: 596, y: 64, w: 1, h: H - 128 }, { fill: c.muted, stroke: 'transparent', sw: 0 });
  s.text(M, H - M - 76, t.who, 30, c.ink);
  s.text(M, H - M - 36, `Portfolio ${t.year}`, 18, c.muted);
  return {
    objects: s.objects,
    shape: 'portfolio cover with heavy type and three staggered pictures',
  };
}

// ------------------------------------------------------------------------------------------
// Album poster: square sleeve with a record sliding out.

export interface AlbumTopic {
  slug: string;
  title: string[];
  artist: string;
  tracks: string[];
  date: string;
  art: ArtName;
  seed: number;
}

export function albumPoster(t: AlbumTopic, c: Scheme): FlagshipOut {
  const W = 1080;
  const H = 1350;
  const s = new Sheet();
  // Record first, so the sleeve overlaps it.
  s.ellipse(
    { x: 440, y: 150, w: 620, h: 620 },
    { fill: '#0b0b0e', stroke: rgba(c.ink, 0.25), sw: 2 },
  );
  [0.9, 0.78, 0.66, 0.54].forEach((k) => {
    const d = 620 * k;
    s.ellipse(
      { x: 440 + (620 - d) / 2, y: 150 + (620 - d) / 2, w: d, h: d },
      { fill: 'transparent', stroke: rgba(c.ink, 0.12), sw: 1.5 },
    );
  });
  s.gradient(
    { x: 440 + 220, y: 150 + 220, w: 180, h: 180 },
    linearGradient(135, c.accent, c.accent2),
    { ellipse: true },
  );
  s.ellipse(
    { x: 440 + 297, y: 150 + 297, w: 26, h: 26 },
    { fill: '#0b0b0e', stroke: 'transparent', sw: 0 },
  );
  s.image(
    { x: 64, y: 100, w: 640, h: 640 },
    art(t.art, t.seed, hex(c.bg), hex(c.accent), hex(c.accent2)),
    { r: 10, alt: `${t.title.join(' ')} sleeve` },
  );
  const size = fitCaps(longest(t.title), 150, W - 128);
  const y = leftLines(s, 64, 800, t.title, size, [c.ink, c.accent2], 1.0);
  s.text(64, y + 14, spaced(t.artist), 24, c.accent);
  t.tracks.forEach((tr, i) => {
    const col = i < 3 ? 0 : 1;
    const row = i % 3;
    s.text(
      64 + col * 470,
      y + 82 + row * 38,
      `${String(i + 1).padStart(2, '0')}  ${tr}`,
      22,
      c.muted,
    );
  });
  s.rect(
    { x: 64, y: H - 86, w: W - 128, h: 1 },
    { fill: rgba(c.ink, 0.25), stroke: 'transparent', sw: 0 },
  );
  s.text(64, H - 62, t.date.toUpperCase(), 18, c.ink);
  s.textRight(W - 64, H - 62, spaced('out now'), 18, c.accent2);
  return { objects: s.objects, shape: 'record-sleeve poster with a vinyl disc and a tracklist' };
}
