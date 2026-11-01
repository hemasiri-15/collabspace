import { Sheet, textSize, wrap } from './draw';
import { onColor, type Scheme } from './schemes';
import type { DesignResult } from './designs';

/**
 * Richer, composition-led designs. Atmosphere comes from stacked translucent shapes (rgba fills):
 * the object model has no gradients or images, so soft light is built from concentric ellipses.
 * Everything here is original copy and original geometry.
 */

/** "#rrggbb" + alpha -> "rgba(r,g,b,a)". Falls back to the input for non-hex colours. */
export function rgba(hex: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) return hex;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${Math.max(0, Math.min(1, Math.round(a * 100) / 100))})`;
}

/** Soft radial light: concentric translucent ellipses, largest first. */
export function glow(
  s: Sheet,
  W: number,
  H: number,
  cx: number,
  cy: number,
  r0: number,
  color: string,
  peak = 0.5,
  steps = 7,
): void {
  // Keep the light inside the page: it would otherwise spill onto the workspace around it.
  const r = Math.max(10, Math.min(r0, cx, cy, W - cx, H - cy));
  for (let i = 0; i < steps; i++) {
    const k = 1 - i / steps;
    const rr = r * k;
    s.ellipse(
      { x: cx - rr, y: cy - rr, w: rr * 2, h: rr * 2 },
      { fill: rgba(color, (peak / steps) * (1 + i * 0.9)), stroke: 'transparent', sw: 0 },
    );
  }
}

/** Largest font size (<= size) at which the widest line of `text` fits in `maxW`. */
export const fit = (text: string, size: number, maxW: number): number => {
  const w = textSize(text, size).width;
  return w <= maxW ? size : Math.max(12, Math.floor((size * maxW) / w));
};

/** Fit an all-caps line: capitals run about a quarter wider than the estimate. */
export const fitCaps = (text: string, size: number, maxW: number): number =>
  fit(text, size, maxW / 1.25);

export const centerX = (W: number, text: string, size: number) =>
  (W - textSize(text, size).width) / 2;

// ------------------------------------------------------------------ cinematic posters

export interface FilmTopic {
  slug: string;
  title: string;
  tagline: string;
  genre: string;
}
export const FILM_TOPICS: readonly FilmTopic[] = [
  {
    slug: 'last-lighthouse',
    title: 'THE LAST\nLIGHTHOUSE',
    tagline: 'Some lights are meant to go out.',
    genre: 'A coastal mystery',
  },
  {
    slug: 'midnight-transit',
    title: 'MIDNIGHT\nTRANSIT',
    tagline: 'The last train leaves at 12:01.',
    genre: 'A city thriller',
  },
  {
    slug: 'saltmarsh',
    title: 'ECHOES OF\nSALTMARSH',
    tagline: 'Every tide returns something.',
    genre: 'A quiet drama',
  },
  {
    slug: 'parallel-summer',
    title: 'PARALLEL\nSUMMER',
    tagline: 'Two lives. One August.',
    genre: 'A time-bending romance',
  },
  {
    slug: 'ashfall',
    title: 'ASHFALL',
    tagline: 'The sky forgot how to be blue.',
    genre: 'An survival story',
  },
  {
    slug: 'neon-harbor',
    title: 'NEON\nHARBOR',
    tagline: 'The city never sleeps. It waits.',
    genre: 'A neon-noir',
  },
  {
    slug: 'paper-moons',
    title: 'PAPER\nMOONS',
    tagline: 'Fold the night. Make it yours.',
    genre: 'A family adventure',
  },
  {
    slug: 'glass-orchard',
    title: 'THE GLASS\nORCHARD',
    tagline: 'Nothing grows without breaking.',
    genre: 'A gothic fable',
  },
];

export function cinematicPoster(t: FilmTopic, layout: 0 | 1 | 2 | 3, c: Scheme): DesignResult {
  const W = 1123;
  const H = 1587;
  const s = new Sheet();
  const credit = 'A FILM BY YOUR NAME  ·  STARRING YOUR CAST  ·  MUSIC BY YOUR COMPOSER';
  switch (layout) {
    case 0: {
      glow(s, W, H, W / 2, 560, 520, c.accent, 0.55);
      glow(s, W, H, W / 2 + 120, 640, 280, c.accent2, 0.5);
      s.ellipse(
        { x: W / 2 - 150, y: 410, w: 300, h: 300 },
        { fill: c.bg, stroke: 'transparent', sw: 0 },
      );
      s.text(
        W / 2 - textSize(t.genre.toUpperCase(), 26).width / 2,
        90,
        t.genre.toUpperCase(),
        26,
        c.muted,
      );
      t.title.split('\n').forEach((l, i, a) => {
        const fs = fitCaps(l, 150, W - 160);
        s.text(centerX(W, l, fs), 1000 + i * 175 - (a.length - 1) * 60, l, fs, c.ink);
      });
      s.text(centerX(W, t.tagline, 36), 1340, t.tagline, 36, c.muted);
      s.text(centerX(W, credit, 17), 1480, credit, 17, c.muted);
      break;
    }
    case 1: {
      s.rect(
        { x: 0, y: 0, w: W, h: 820 },
        { fill: rgba(c.accent, 0.18), stroke: 'transparent', sw: 0 },
      );
      glow(s, W, H, W / 2, 800, 380, c.accent2, 0.7);
      s.rect({ x: 0, y: 800, w: W, h: 787 }, { fill: c.bg, stroke: 'transparent', sw: 0 });
      s.line(120, 800, W - 240, 0, c.accent2, 3);
      for (let i = 0; i < 5; i++)
        s.line(W / 2 - 360 + i * 180, 830, (i - 2) * 60, 300, rgba(c.accent2, 0.5), 2);
      t.title
        .split('\n')
        .forEach((l, i) => s.text(110, 140 + i * 190, l, fitCaps(l, 170, W - 220), c.ink));
      s.text(110, 960, t.tagline, 40, c.ink);
      s.text(110, 1030, t.genre.toUpperCase(), 24, c.accent2);
      s.text(110, 1480, credit, 17, c.muted);
      break;
    }
    case 2: {
      for (let i = 0; i < 9; i++)
        s.line(-80 + i * 150, H, 360, -H, rgba(i % 2 ? c.accent : c.accent2, 0.35), 34);
      glow(s, W, H, 260, 400, 380, c.accent, 0.45);
      s.rect(
        { x: 0, y: 1020, w: W, h: 567 },
        { fill: rgba(c.bg, 0.92), stroke: 'transparent', sw: 0 },
      );
      t.title
        .split('\n')
        .forEach((l, i) => s.text(100, 1060 + i * 150, l, fitCaps(l, 128, W - 200), c.ink));
      s.text(100, 1420, t.tagline, 34, c.muted);
      s.text(100, 90, t.genre.toUpperCase(), 24, c.ink);
      s.text(100, 1510, credit, 16, c.muted);
      break;
    }
    default: {
      s.rect({ x: 60, y: 60, w: W - 120, h: H - 120 }, { stroke: c.accent, sw: 3 });
      s.rect({ x: 84, y: 84, w: W - 168, h: H - 168 }, { stroke: rgba(c.accent, 0.4), sw: 1.5 });
      glow(s, W, H, W / 2, 700, 300, c.accent, 0.4);
      glow(s, W, H, W / 2 - 160, 760, 170, c.accent2, 0.5);
      glow(s, W, H, W / 2 + 180, 640, 140, c.accent2, 0.4);
      s.text(centerX(W, t.genre.toUpperCase(), 24), 150, t.genre.toUpperCase(), 24, c.accent);
      t.title.split('\n').forEach((l, i) => {
        const fs = fitCaps(l, 112, W - 240);
        s.text(centerX(W, l, fs), 1090 + i * 140, l, fs, c.ink);
      });
      s.line(W / 2 - 60, 1380, 120, 0, c.accent, 4);
      s.text(centerX(W, t.tagline, 32), 1410, t.tagline, 32, c.muted);
      break;
    }
  }
  return {
    objects: s.objects,
    shape: `film poster, ${['light orb', 'horizon', 'light rays', 'framed glow'][layout]} composition`,
  };
}

// ------------------------------------------------------------------ birthday posters

export interface BirthdayTopic {
  slug: string;
  headline: string;
  age: number;
  line: string;
}
export const BIRTHDAY_TOPICS: readonly BirthdayTopic[] = [
  { slug: 'age-5', headline: 'Happy Birthday', age: 5, line: 'Cake, games and a very big day' },
  { slug: 'age-10', headline: 'Double Digits!', age: 10, line: 'Ten years of being brilliant' },
  { slug: 'age-16', headline: 'Sweet Sixteen', age: 16, line: 'A night to remember' },
  { slug: 'age-18', headline: 'Eighteen & Ready', age: 18, line: 'The next chapter starts here' },
  { slug: 'age-21', headline: 'Cheers to 21', age: 21, line: 'Good company. Great memories.' },
  { slug: 'age-30', headline: 'Thirty & Thriving', age: 30, line: 'Dinner, dancing and dessert' },
  { slug: 'age-50', headline: 'Fifty & Fabulous', age: 50, line: 'Half a century of stories' },
  {
    slug: 'age-70',
    headline: 'Seventy Years Bright',
    age: 70,
    line: 'Celebrating a life well lived',
  },
];

export function birthdayPoster(t: BirthdayTopic, layout: 0 | 1 | 2, c: Scheme): DesignResult {
  const W = 1080;
  const H = 1350;
  const s = new Sheet();
  const num = String(t.age);
  const pal = [c.accent, c.accent2, '#fbbf24', '#f472b6', '#38bdf8'];
  switch (layout) {
    case 0: {
      for (let i = 0; i < 26; i++) {
        const r = 14 + ((i * 37) % 30);
        s.ellipse(
          { x: (i * 211) % (W - 40), y: (i * 389) % (H - 40), w: r, h: r },
          { fill: rgba(pal[i % pal.length]!, 0.75), stroke: 'transparent', sw: 0 },
        );
      }
      glow(s, W, H, W / 2, 560, 380, c.accent, 0.45);
      s.text(centerX(W, num, 500), 340, num, 500, c.ink);
      s.text(centerX(W, t.headline, 84), 140, t.headline, 84, c.ink);
      s.text(centerX(W, t.line, 36), 1060, t.line, 36, c.muted);
      s.rect(
        { x: W / 2 - 200, y: 1150, w: 400, h: 84 },
        { fill: c.accent, stroke: c.accent, sw: 0, r: 42 },
      );
      s.label({ x: W / 2 - 200, y: 1150, w: 400, h: 84 }, 'Saturday · 4 pm', 30, onColor(c.accent));
      break;
    }
    case 1: {
      s.rect({ x: 0, y: 0, w: W, h: 520 }, { fill: c.accent, stroke: c.accent, sw: 0 });
      for (let i = 0; i < 9; i++)
        s.rect(
          { x: i * 120, y: 0, w: 60, h: 520 },
          { fill: rgba('#ffffff', 0.12), stroke: 'transparent', sw: 0 },
        );
      const fg = onColor(c.accent);
      s.text(70, 120, wrap(t.headline, 11), 120, fg);
      s.text(centerX(W, num, 340), 560, num, 340, c.ink);
      s.text(centerX(W, t.line, 34), 980, t.line, 34, c.muted);
      s.line(W / 2 - 120, 1070, 240, 0, c.accent2, 5);
      s.text(centerX(W, 'RSVP to Your Name', 28), 1130, 'RSVP to Your Name', 28, c.ink);
      break;
    }
    default: {
      for (let i = 0; i < 6; i++) {
        const x = 90 + i * 160;
        const y = 140 + (i % 2) * 90;
        s.line(x + 55, y + 130, i % 2 ? 24 : -24, 420, rgba(c.muted, 0.6), 2);
        s.ellipse(
          { x, y, w: 110, h: 140 },
          { fill: rgba(pal[i % pal.length]!, 0.88), stroke: 'transparent', sw: 0 },
        );
        s.ellipse(
          { x: x + 22, y: y + 22, w: 26, h: 38 },
          { fill: 'rgba(255,255,255,0.35)', stroke: 'transparent', sw: 0 },
        );
      }
      const hs = fit(t.headline, 100, W - 100);
      s.text(centerX(W, t.headline, hs), 620, t.headline, hs, c.ink);
      s.text(centerX(W, `${num} years`, 56), 760, `${num} years`, 56, c.accent2);
      s.text(centerX(W, t.line, 34), 880, t.line, 34, c.muted);
      s.rect(
        { x: 120, y: 1020, w: W - 240, h: 200 },
        { fill: c.surface, stroke: c.accent, sw: 2, r: 28 },
      );
      s.label({ x: 120, y: 1020, w: W - 240, h: 100 }, 'Saturday at 4 pm', 40, c.ink);
      s.label({ x: 120, y: 1110, w: W - 240, h: 80 }, 'Your address goes here', 28, c.muted);
      break;
    }
  }
  return {
    objects: s.objects,
    shape: `birthday poster, ${['big number with confetti', 'banner band', 'balloons'][layout]}`,
  };
}

// ------------------------------------------------------------------ magazine covers

export interface MagTopic {
  slug: string;
  masthead: string;
  headline: string;
  lines: readonly [string, string, string];
}
export const MAG_TOPICS: readonly MagTopic[] = [
  {
    slug: 'atlas',
    masthead: 'ATLAS',
    headline: 'The Quiet\nCities',
    lines: ['Slow travel, redrawn', 'Maps that tell the truth', 'Where to eat at 6 am'],
  },
  {
    slug: 'studio',
    masthead: 'STUDIO',
    headline: 'Make It\nYours',
    lines: ['Rooms that feel lived in', 'Colour without fear', 'A weekend in clay'],
  },
  {
    slug: 'field',
    masthead: 'FIELD',
    headline: 'Wild\nEdges',
    lines: ['The last wetlands', 'Birds before breakfast', 'Notes from the ridge'],
  },
  {
    slug: 'signal',
    masthead: 'SIGNAL',
    headline: 'Future of\nWork',
    lines: ['Small teams, big output', 'The four-day experiment', 'Tools worth keeping'],
  },
  {
    slug: 'table',
    masthead: 'TABLE',
    headline: 'Seasonal\nSimple',
    lines: ['Ten-minute suppers', 'Bread, honestly', 'The case for leftovers'],
  },
  {
    slug: 'orbit',
    masthead: 'ORBIT',
    headline: 'Look\nUp',
    lines: ["A beginner's night sky", 'Why the Moon matters', 'Citizen astronomers'],
  },
  {
    slug: 'pulse',
    masthead: 'PULSE',
    headline: 'Move\nBetter',
    lines: ['Strength after forty', 'Sleep, decoded', 'Run slow, run far'],
  },
  {
    slug: 'ledger',
    masthead: 'LEDGER',
    headline: 'Money,\nPlainly',
    lines: ['Budgets that survive Mondays', 'Understanding interest', 'Small bets, steady gains'],
  },
];

export function magazineCover(t: MagTopic, layout: 0 | 1 | 2, c: Scheme): DesignResult {
  const W = 794;
  const H = 1123;
  const s = new Sheet();
  switch (layout) {
    case 0: {
      s.text(centerX(W, t.masthead, 150), 50, t.masthead, 150, c.ink);
      s.line(50, 235, W - 100, 0, c.ink, 3);
      s.text(52, 250, 'ISSUE 24  ·  AUTUMN  ·  YOUR PRICE', 15, c.muted);
      glow(s, W, H, 520, 560, 330, c.accent, 0.5);
      s.rect(
        { x: 300, y: 330, w: 400, h: 520 },
        { fill: rgba(c.accent2, 0.35), stroke: c.accent2, sw: 2 },
      );
      t.headline.split('\n').forEach((l, i) => s.text(50, 620 + i * 120, l, 112, c.ink));
      t.lines.forEach((l, i) => {
        s.rect(
          { x: 50, y: 900 + i * 62, w: 8, h: 34 },
          { fill: c.accent, stroke: c.accent, sw: 0 },
        );
        s.text(72, 902 + i * 62, l, 26, c.ink);
      });
      break;
    }
    case 1: {
      s.rect({ x: 0, y: 0, w: W, h: H }, { fill: c.surface, stroke: 'transparent', sw: 0 });
      s.rect({ x: 40, y: 40, w: W - 80, h: 420 }, { fill: c.accent, stroke: c.accent, sw: 0 });
      s.text(60, 60, t.masthead, 118, onColor(c.accent));
      s.ellipse(
        { x: 380, y: 200, w: 340, h: 340 },
        { fill: c.accent2, stroke: 'transparent', sw: 0 },
      );
      s.ellipse({ x: 440, y: 260, w: 220, h: 220 }, { fill: c.bg, stroke: 'transparent', sw: 0 });
      t.headline.split('\n').forEach((l, i) => s.text(60, 520 + i * 130, l, 122, c.ink));
      s.line(60, 800, W - 120, 0, c.muted, 2);
      t.lines.forEach((l, i) => {
        s.text(60, 830 + i * 76, `0${i + 1}`, 24, c.accent);
        s.text(120, 826 + i * 76, l, 28, c.ink);
      });
      break;
    }
    default: {
      s.rect({ x: 0, y: 0, w: W, h: H }, { fill: c.bg, stroke: 'transparent', sw: 0 });
      t.headline.split('\n').forEach((l, i) => {
        const fs = fit(l, 180, W - 108);
        s.text(54, 100 + i * 190, l, fs, c.ink);
      });
      s.rect({ x: 54, y: 560, w: W - 108, h: 6 }, { fill: c.accent, stroke: c.accent, sw: 0 });
      glow(s, W, H, 560, 820, 240, c.accent2, 0.55);
      s.text(54, 610, t.masthead, 54, c.accent);
      t.lines.forEach((l, i) => s.text(54, 700 + i * 54, `— ${l}`, 26, c.muted));
      s.text(54, 1050, 'ISSUE 24  ·  AUTUMN', 16, c.muted);
      break;
    }
  }
  return {
    objects: s.objects,
    shape: `magazine cover, ${['masthead and cover lines', 'colour block', 'oversized headline'][layout]}`,
  };
}

// ------------------------------------------------------------------ brand moodboards

export interface MoodTopic {
  slug: string;
  name: string;
  words: readonly [string, string, string];
  colours: readonly [string, string, string, string, string];
}
export const MOOD_TOPICS: readonly MoodTopic[] = [
  {
    slug: 'coastal',
    name: 'Coastal Studio',
    words: ['Calm', 'Salt', 'Open'],
    colours: ['#0e3a4f', '#2a7f9e', '#9ad1d4', '#f2e8cf', '#e07a5f'],
  },
  {
    slug: 'midnight-jazz',
    name: 'Midnight Jazz',
    words: ['Velvet', 'Late', 'Warm'],
    colours: ['#14111f', '#3c2a5e', '#8e5ea2', '#e8b04a', '#f4ede4'],
  },
  {
    slug: 'botanical',
    name: 'Botanical Press',
    words: ['Green', 'Grow', 'Honest'],
    colours: ['#1f3d2b', '#4f7f52', '#a9c9a4', '#f1ead7', '#c8553d'],
  },
  {
    slug: 'sunday-market',
    name: 'Sunday Market',
    words: ['Fresh', 'Bold', 'Local'],
    colours: ['#c8553d', '#f2a65a', '#f4d58d', '#4a7c59', '#2b2d42'],
  },
  {
    slug: 'quiet-office',
    name: 'Quiet Office',
    words: ['Clear', 'Focused', 'Light'],
    colours: ['#1d2433', '#5a6b8c', '#b9c4d9', '#eef1f6', '#3b82f6'],
  },
  {
    slug: 'neon-arcade',
    name: 'Neon Arcade',
    words: ['Loud', 'Playful', 'Fast'],
    colours: ['#0b0630', '#5b21b6', '#ec4899', '#22d3ee', '#fde047'],
  },
  {
    slug: 'desert-modern',
    name: 'Desert Modern',
    words: ['Warm', 'Sparse', 'Earthy'],
    colours: ['#3b2a20', '#a65e3d', '#d9a066', '#efe0c8', '#6b7a5a'],
  },
  {
    slug: 'paper-ink',
    name: 'Paper & Ink',
    words: ['Crisp', 'Classic', 'Quiet'],
    colours: ['#111111', '#444444', '#9a9a9a', '#e8e4da', '#b3261e'],
  },
];

export function moodboard(t: MoodTopic, layout: 0 | 1 | 2, c: Scheme): DesignResult {
  const s = new Sheet();
  const swatch = (x: number, y: number, w: number, h: number, hex: string, label = true) => {
    s.rect({ x, y, w, h }, { fill: hex, stroke: 'transparent', sw: 0, r: 14 });
    if (label) s.text(x + 14, y + h - 34, hex.toUpperCase(), 17, onColor(hex));
  };
  s.text(60, 50, t.name, 64, c.ink);
  s.text(60, 128, t.words.join('  ·  ').toUpperCase(), 20, c.muted);
  switch (layout) {
    case 0: {
      t.colours.forEach((hex, i) => swatch(60 + i * 200, 190, 184, i % 2 ? 380 : 440, hex));
      s.text(60, 660, 'Aa  Headline', 56, c.ink);
      s.text(560, 676, 'Body copy, set quietly.', 24, c.muted);
      break;
    }
    case 1: {
      swatch(60, 190, 520, 540, t.colours[0], true);
      swatch(600, 190, 240, 260, t.colours[1]);
      swatch(860, 190, 200, 260, t.colours[2]);
      swatch(600, 470, 150, 260, t.colours[3]);
      swatch(770, 470, 290, 260, t.colours[4]);
      s.text(90, 560, 'Aa', 150, onColor(t.colours[0]));
      break;
    }
    default: {
      t.colours.forEach((hex, i) => {
        s.ellipse(
          { x: 70 + i * 205, y: 210, w: 170, h: 170 },
          { fill: hex, stroke: 'transparent', sw: 0 },
        );
        s.text(70 + i * 205, 396, hex.toUpperCase(), 18, c.muted);
      });
      s.rect(
        { x: 60, y: 470, w: 640, h: 270 },
        { fill: t.colours[3], stroke: 'transparent', sw: 0, r: 20 },
      );
      s.text(90, 500, wrap(`${t.words[0]}. ${t.words[1]}. ${t.words[2]}.`, 14), 64, t.colours[0]);
      s.rect(
        { x: 730, y: 470, w: 333, h: 270 },
        { fill: t.colours[0], stroke: 'transparent', sw: 0, r: 20 },
      );
      s.label({ x: 730, y: 470, w: 333, h: 270 }, 'Logo here', 40, onColor(t.colours[0]));
      break;
    }
  }
  return {
    objects: s.objects,
    shape: `brand moodboard, ${['five swatch columns', 'mosaic', 'dots and panels'][layout]}`,
  };
}

// ------------------------------------------------------------------ certificates

export interface AwardTopic {
  slug: string;
  title: string;
  reason: string;
}
export const AWARD_TOPICS: readonly AwardTopic[] = [
  {
    slug: 'achievement',
    title: 'Certificate of Achievement',
    reason: 'in recognition of outstanding effort',
  },
  {
    slug: 'completion',
    title: 'Certificate of Completion',
    reason: 'for successfully completing the course',
  },
  {
    slug: 'volunteer',
    title: 'Volunteer Recognition',
    reason: 'with gratitude for generous service',
  },
  { slug: 'excellence', title: 'Award of Excellence', reason: 'for exceptional work this year' },
  { slug: 'attendance', title: 'Perfect Attendance', reason: 'for showing up, every single day' },
  { slug: 'leadership', title: 'Leadership Award', reason: 'for guiding the team with care' },
  { slug: 'innovation', title: 'Innovation Prize', reason: 'for an idea that changed the work' },
  { slug: 'mentor', title: 'Mentor of the Year', reason: 'for helping others grow' },
];

export function certificate(t: AwardTopic, layout: 0 | 1 | 2, c: Scheme): DesignResult {
  const W = 1123;
  const H = 794;
  const s = new Sheet();
  const name = 'Recipient Name';
  const sealX = W / 2 - 60;
  switch (layout) {
    case 0: {
      s.rect({ x: 36, y: 36, w: W - 72, h: H - 72 }, { stroke: c.accent, sw: 6 });
      s.rect({ x: 58, y: 58, w: W - 116, h: H - 116 }, { stroke: rgba(c.accent, 0.45), sw: 1.5 });
      s.text(centerX(W, t.title.toUpperCase(), 40), 150, t.title.toUpperCase(), 40, c.accent);
      s.text(
        centerX(W, 'This is proudly presented to', 24),
        240,
        'This is proudly presented to',
        24,
        c.muted,
      );
      s.text(centerX(W, name, 84), 300, name, 84, c.ink);
      s.line(300, 410, W - 600, 0, c.muted, 2);
      s.text(centerX(W, t.reason, 28), 440, t.reason, 28, c.ink);
      s.line(150, 650, 260, 0, c.muted, 2);
      s.text(150, 662, 'Signature', 18, c.muted);
      s.line(W - 410, 650, 260, 0, c.muted, 2);
      s.text(W - 410, 662, 'Date', 18, c.muted);
      s.ellipse({ x: sealX, y: 560, w: 120, h: 120 }, { fill: c.accent, stroke: c.accent2, sw: 6 });
      s.label({ x: sealX, y: 560, w: 120, h: 120 }, '★', 56, onColor(c.accent));
      break;
    }
    case 1: {
      s.rect({ x: 0, y: 0, w: 300, h: H }, { fill: c.accent, stroke: c.accent, sw: 0 });
      glow(s, W, H, 150, 220, 150, '#ffffff', 0.3);
      s.ellipse(
        { x: 90, y: 560, w: 120, h: 120 },
        { fill: c.accent2, stroke: 'transparent', sw: 0 },
      );
      s.label({ x: 90, y: 560, w: 120, h: 120 }, '★', 56, onColor(c.accent2));
      s.text(360, 120, wrap(t.title, 22), 54, c.ink);
      s.text(360, 290, 'Presented to', 22, c.muted);
      s.text(360, 330, name, 78, c.accent);
      s.text(360, 450, wrap(t.reason, 40), 28, c.ink);
      s.line(360, 650, 260, 0, c.muted, 2);
      s.text(360, 662, 'Signature', 18, c.muted);
      break;
    }
    default: {
      s.rect({ x: 0, y: 0, w: W, h: 12 }, { fill: c.accent, stroke: c.accent, sw: 0 });
      s.rect({ x: 0, y: H - 12, w: W, h: 12 }, { fill: c.accent2, stroke: c.accent2, sw: 0 });
      for (let i = 0; i < 4; i++)
        s.rect(
          { x: 60 + i * 30, y: 80 + i * 30, w: 120, h: 120 },
          { stroke: rgba(c.accent, 0.5 - i * 0.1), sw: 2 },
        );
      s.text(centerX(W, t.title, 62), 190, t.title, 62, c.ink);
      s.rect({ x: W / 2 - 40, y: 290, w: 80, h: 6 }, { fill: c.accent, stroke: c.accent, sw: 0 });
      s.text(centerX(W, name, 70), 350, name, 70, c.accent);
      s.text(centerX(W, t.reason, 26), 460, t.reason, 26, c.muted);
      s.text(
        centerX(W, 'Awarded on Month Day, Year', 22),
        640,
        'Awarded on Month Day, Year',
        22,
        c.ink,
      );
      break;
    }
  }
  return {
    objects: s.objects,
    shape: `certificate, ${['double border with seal', 'side band', 'minimal'][layout]}`,
  };
}

// ------------------------------------------------------------------ infographics

export interface InfoTopic {
  slug: string;
  title: string;
  stats: readonly [string, string, string];
  statLabels: readonly [string, string, string];
  bars: readonly [number, number, number, number, number];
  barLabels: readonly [string, string, string, string, string];
}
export const INFO_TOPICS: readonly InfoTopic[] = [
  {
    slug: 'remote-work',
    title: 'The State of Remote Work',
    stats: ['62%', '3.4 days', '1 in 4'],
    statLabels: ['prefer hybrid', 'average home days', 'want fully remote'],
    bars: [72, 58, 49, 41, 33],
    barLabels: ['Focus', 'Flexibility', 'Cost', 'Culture', 'Career'],
  },
  {
    slug: 'water',
    title: 'Water at Home',
    stats: ['150 L', '35%', '9 min'],
    statLabels: ['used per person daily', 'goes to showers', 'average shower'],
    bars: [60, 40, 30, 22, 12],
    barLabels: ['Shower', 'Toilet', 'Laundry', 'Kitchen', 'Garden'],
  },
  {
    slug: 'sleep',
    title: 'Sleep, Measured',
    stats: ['7.2 h', '45%', '23:40'],
    statLabels: ['average night', 'wake at least once', 'typical bedtime'],
    bars: [80, 66, 52, 38, 20],
    barLabels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
  },
  {
    slug: 'reading',
    title: 'A Year of Reading',
    stats: ['24', '312', '4.1'],
    statLabels: ['books finished', 'pages a week', 'average rating'],
    bars: [30, 55, 42, 68, 80],
    barLabels: ['Q1', 'Q2', 'Q3', 'Q4', 'Next'],
  },
  {
    slug: 'commute',
    title: 'How We Get to Work',
    stats: ['38%', '27 min', '12%'],
    statLabels: ['drive alone', 'average commute', 'cycle or walk'],
    bars: [38, 29, 21, 12, 10],
    barLabels: ['Car', 'Transit', 'Carpool', 'Bike', 'Walk'],
  },
  {
    slug: 'energy',
    title: 'Where Energy Goes',
    stats: ['44%', '18%', '2.1x'],
    statLabels: ['heating and cooling', 'lighting and devices', 'savings with insulation'],
    bars: [44, 22, 18, 10, 6],
    barLabels: ['Heat', 'Water', 'Light', 'Cook', 'Other'],
  },
  {
    slug: 'budget',
    title: 'The Monthly Budget',
    stats: ['50%', '30%', '20%'],
    statLabels: ['needs', 'wants', 'savings'],
    bars: [50, 30, 20, 8, 4],
    barLabels: ['Home', 'Food', 'Fun', 'Move', 'Save'],
  },
  {
    slug: 'launch',
    title: 'Launch Week Results',
    stats: ['12.4k', '8.7%', '312'],
    statLabels: ['visitors', 'signup rate', 'new customers'],
    bars: [20, 45, 80, 62, 50],
    barLabels: ['Day 1', 'Day 2', 'Day 3', 'Day 4', 'Day 5'],
  },
];

export function infographic(t: InfoTopic, layout: 0 | 1 | 2, c: Scheme): DesignResult {
  const W = 794;
  const H = 1123;
  const s = new Sheet();
  const pal = [c.accent, c.accent2, c.accent];
  switch (layout) {
    case 0: {
      s.rect({ x: 0, y: 0, w: W, h: 250 }, { fill: c.accent, stroke: c.accent, sw: 0 });
      s.text(50, 70, wrap(t.title, 22), 60, onColor(c.accent));
      t.stats.forEach((v, i) => {
        const x = 50 + i * 235;
        s.rect({ x, y: 300, w: 215, h: 220 }, { fill: c.surface, stroke: c.muted, sw: 1, r: 20 });
        s.text(x + 22, 340, v, fit(v, 54, 170), pal[i]!);
        s.text(x + 22, 440, wrap(t.statLabels[i]!, 14), 20, c.ink);
      });
      s.text(50, 580, 'BREAKDOWN', 20, c.muted);
      t.bars.forEach((v, i) => {
        s.text(50, 640 + i * 80, t.barLabels[i]!, 22, c.ink);
        s.rect(
          { x: 190, y: 636 + i * 80, w: 540, h: 36 },
          { fill: c.surface, stroke: 'transparent', sw: 0, r: 18 },
        );
        s.rect(
          { x: 190, y: 636 + i * 80, w: Math.max(40, (540 * v) / 100), h: 36 },
          { fill: pal[i % 3]!, stroke: 'transparent', sw: 0, r: 18 },
        );
      });
      break;
    }
    case 1: {
      s.text(50, 60, wrap(t.title, 18), 72, c.ink);
      t.stats.forEach((v, i) => {
        const y = 290 + i * 170;
        s.ellipse({ x: 50, y, w: 130, h: 130 }, { fill: pal[i]!, stroke: 'transparent', sw: 0 });
        s.label({ x: 50, y, w: 130, h: 130 }, v, v.length > 5 ? 24 : 32, onColor(pal[i]!));
        s.text(220, y + 40, t.statLabels[i]!, 30, c.ink);
      });
      t.bars.forEach((v, i) => {
        const x = 70 + i * 140;
        const h = (v / 100) * 260;
        s.rect(
          { x, y: 1000 - h, w: 90, h },
          { fill: rgba(pal[i % 3]!, 0.9), stroke: 'transparent', sw: 0, r: 10 },
        );
        s.text(x, 1010, t.barLabels[i]!, 18, c.muted);
      });
      s.line(50, 1000, W - 100, 0, c.muted, 2);
      break;
    }
    default: {
      glow(s, W, H, 600, 220, 260, c.accent, 0.4);
      s.text(50, 70, t.title.toUpperCase(), 26, c.accent);
      s.text(50, 130, t.stats[0], 190, c.ink);
      s.text(54, 340, t.statLabels[0], 32, c.muted);
      s.line(50, 430, W - 100, 0, c.muted, 2);
      [1, 2].forEach((k, i) => {
        const x = 50 + i * 360;
        s.text(x, 470, t.stats[k]!, fit(t.stats[k]!, 90, 320), pal[k]!);
        s.text(x, 590, wrap(t.statLabels[k]!, 22), 24, c.ink);
      });
      t.bars.forEach((v, i) => {
        s.text(50, 720 + i * 66, t.barLabels[i]!, 20, c.muted);
        s.rect(
          { x: 180, y: 722 + i * 66, w: Math.max(30, (500 * v) / 100), h: 24 },
          { fill: pal[i % 3]!, stroke: 'transparent', sw: 0, r: 12 },
        );
        s.text(190 + (500 * v) / 100, 720 + i * 66, `${v}%`, 20, c.ink);
      });
      break;
    }
  }
  return {
    objects: s.objects,
    shape: `infographic, ${['stat cards and bars', 'icons and column chart', 'hero number'][layout]}`,
  };
}
