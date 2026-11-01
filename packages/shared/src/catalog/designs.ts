import { Sheet, textSize, wrap } from './draw';
import { onColor, type Scheme } from './schemes';
import type {
  EventTopic,
  FlashSubject,
  ProjectTopic,
  QuoteTopic,
  ResumeRole,
  TipTopic,
} from './topics';

export interface DesignResult {
  objects: Sheet['objects'];
  shape: string;
}

/** Centre a line of text horizontally on a page of width `w`. */
function centered(s: Sheet, w: number, y: number, text: string, size: number, color: string): void {
  s.text((w - textSize(text, size).width) / 2, y, text, size, color);
}

function centeredBlock(
  s: Sheet,
  w: number,
  y: number,
  text: string,
  size: number,
  color: string,
): number {
  const lines = text.split('\n');
  lines.forEach((l, i) => centered(s, w, y + i * size * 1.3, l, size, color));
  return y + lines.length * size * 1.3;
}

// ------------------------------------------------------------------ posters (1123 x 1587)

export type PosterLayout = 0 | 1 | 2 | 3 | 4 | 5;
const POSTER_NAMES = [
  'centred',
  'colour block',
  'framed',
  'stripes',
  'left aligned',
  'badge',
] as const;

export function poster(t: EventTopic, layout: PosterLayout, c: Scheme): DesignResult {
  const W = 1123;
  const H = 1587;
  const s = new Sheet();
  const title = wrap(t.name, 14);
  switch (layout) {
    case 0: {
      s.ellipse(
        { x: W / 2 - 230, y: 140, w: 460, h: 460 },
        { stroke: c.accent, fill: c.accent, sw: 2 },
      );
      s.ellipse(
        { x: W / 2 - 140, y: 230, w: 280, h: 280 },
        { stroke: c.accent2, fill: c.accent2, sw: 2 },
      );
      const end = centeredBlock(s, W, 700, title, 120, c.ink);
      centered(s, W, end + 30, t.tagline, 44, c.muted);
      s.rect(
        { x: W / 2 - 80, y: end + 120, w: 160, h: 8 },
        { fill: c.accent, stroke: c.accent, sw: 0 },
      );
      centered(s, W, 1230, t.detail, 40, c.ink);
      centered(s, W, 1300, t.where, 40, c.muted);
      break;
    }
    case 1: {
      s.rect({ x: 0, y: 0, w: W, h: 760 }, { fill: c.accent, stroke: c.accent, sw: 0 });
      const fg = onColor(c.accent);
      s.text(80, 150, wrap(t.name, 12), 140, fg);
      s.text(80, 640, t.tagline, 44, fg);
      s.text(80, 900, t.detail, 52, c.ink);
      s.text(80, 990, t.where, 44, c.muted);
      s.rect(
        { x: 80, y: 1100, w: 340, h: 90 },
        { fill: c.accent2, stroke: c.accent2, sw: 0, r: 45 },
      );
      s.label({ x: 80, y: 1100, w: 340, h: 90 }, 'Everyone welcome', 30, onColor(c.accent2));
      break;
    }
    case 2: {
      s.rect({ x: 50, y: 50, w: W - 100, h: H - 100 }, { stroke: c.accent, sw: 6, r: 24 });
      s.rect({ x: 80, y: 80, w: W - 160, h: H - 160 }, { stroke: c.accent2, sw: 2, r: 16 });
      centered(s, W, 190, 'You are invited', 40, c.muted);
      const end = centeredBlock(s, W, 330, title, 130, c.ink);
      centered(s, W, end + 40, t.tagline, 44, c.accent);
      s.ellipse({ x: W / 2 - 120, y: 930, w: 240, h: 240 }, { stroke: c.accent, sw: 5 });
      s.label({ x: W / 2 - 120, y: 930, w: 240, h: 240 }, '★', 120, c.accent);
      centered(s, W, 1290, t.detail, 40, c.ink);
      centered(s, W, 1350, t.where, 40, c.muted);
      break;
    }
    case 3: {
      [0, 1, 2].forEach((i) =>
        s.rect(
          { x: 0, y: 200 + i * 40, w: W, h: 26 },
          { fill: i === 1 ? c.accent2 : c.accent, stroke: 'transparent', sw: 0 },
        ),
      );
      const end = centeredBlock(s, W, 500, title, 130, c.ink);
      [0, 1, 2].forEach((i) =>
        s.rect(
          { x: 0, y: end + 80 + i * 40, w: W, h: 26 },
          { fill: i === 1 ? c.accent2 : c.accent, stroke: 'transparent', sw: 0 },
        ),
      );
      centered(s, W, end + 280, t.tagline, 46, c.muted);
      centered(s, W, 1320, t.detail, 42, c.ink);
      centered(s, W, 1385, t.where, 42, c.muted);
      break;
    }
    case 4: {
      s.rect({ x: 80, y: 140, w: 14, h: 520 }, { fill: c.accent, stroke: c.accent, sw: 0 });
      s.text(130, 130, wrap(t.name, 11), 150, c.ink);
      s.text(130, 700, t.tagline, 48, c.accent);
      s.line(130, 1180, 420, 0, c.muted, 3);
      s.text(130, 1210, t.detail, 42, c.ink);
      s.text(130, 1275, t.where, 42, c.muted);
      break;
    }
    case 5: {
      s.ellipse(
        { x: 140, y: 340, w: W - 280, h: W - 280 },
        { stroke: c.accent, fill: c.accent, sw: 2 },
      );
      centeredBlock(s, W, 560, wrap(t.name, 12), 108, onColor(c.accent));
      centered(s, W, 200, t.tagline, 48, c.ink);
      centered(s, W, 1290, t.detail, 42, c.ink);
      centered(s, W, 1350, t.where, 42, c.muted);
      break;
    }
  }
  return { objects: s.objects, shape: `poster, ${POSTER_NAMES[layout]} layout` };
}

// ------------------------------------------------------------------ social posts (1080 x 1080)

export type SocialLayout = 0 | 1 | 2 | 3 | 4;
const SOCIAL_NAMES = [
  'numbered list',
  'card stack',
  'big number',
  'split panel',
  'checklist',
] as const;

export function socialPost(t: TipTopic, layout: SocialLayout, c: Scheme): DesignResult {
  const s = new Sheet();
  const tips = t.tips;
  switch (layout) {
    case 0:
      s.text(80, 90, t.name, 72, c.ink);
      s.rect({ x: 80, y: 190, w: 160, h: 10 }, { fill: c.accent, stroke: c.accent, sw: 0 });
      tips.forEach((tip, i) => {
        s.ellipse(
          { x: 80, y: 270 + i * 150, w: 80, h: 80 },
          { fill: c.accent, stroke: c.accent, sw: 0 },
        );
        s.label({ x: 80, y: 270 + i * 150, w: 80, h: 80 }, String(i + 1), 40, onColor(c.accent));
        s.text(200, 290 + i * 150, tip, 44, c.ink);
      });
      break;
    case 1:
      s.text(80, 70, t.name, 64, c.ink);
      tips.slice(0, 4).forEach((tip, i) => {
        const y = 200 + i * 200;
        s.rect(
          { x: 80 + i * 30, y, w: 840, h: 160 },
          { fill: c.surface, stroke: i % 2 ? c.accent2 : c.accent, sw: 3, r: 24 },
        );
        s.text(130 + i * 30, y + 52, tip, 42, c.ink);
      });
      break;
    case 2:
      s.text(80, 80, t.name, 48, c.muted);
      s.text(80, 190, String(tips.length), 420, c.accent);
      s.text(80, 700, wrap(`ways to try: ${tips[0]!.toLowerCase()}`, 22), 56, c.ink);
      s.text(80, 940, 'Swipe for the rest', 36, c.muted);
      break;
    case 3:
      s.rect({ x: 0, y: 0, w: 400, h: 1080 }, { fill: c.accent, stroke: c.accent, sw: 0 });
      s.text(40, 120, wrap(t.name, 9), 70, onColor(c.accent));
      tips.forEach((tip, i) => {
        s.text(450, 130 + i * 180, `0${i + 1}`, 40, c.accent);
        s.text(450, 190 + i * 180, wrap(tip, 22), 38, c.ink);
      });
      break;
    case 4:
      s.text(80, 80, t.name, 68, c.ink);
      tips.forEach((tip, i) => {
        s.rect({ x: 80, y: 250 + i * 150, w: 64, h: 64 }, { stroke: c.accent, sw: 5, r: 12 });
        if (i < 2) s.label({ x: 80, y: 250 + i * 150, w: 64, h: 64 }, '✓', 44, c.accent);
        s.text(180, 262 + i * 150, tip, 44, c.ink);
      });
      break;
  }
  return { objects: s.objects, shape: `square post, ${SOCIAL_NAMES[layout]} layout` };
}

// ------------------------------------------------------------------ stories (1080 x 1920)

export type StoryLayout = 0 | 1 | 2;
const STORY_NAMES = ['vertical tips', 'this or that', 'countdown'] as const;

export function story(t: TipTopic, layout: StoryLayout, c: Scheme): DesignResult {
  const W = 1080;
  const s = new Sheet();
  if (layout === 0) {
    centered(s, W, 200, t.name, 76, c.ink);
    s.rect({ x: W / 2 - 90, y: 320, w: 180, h: 10 }, { fill: c.accent, stroke: c.accent, sw: 0 });
    t.tips.forEach((tip, i) => {
      s.rect(
        { x: 100, y: 440 + i * 250, w: 880, h: 200 },
        { fill: c.surface, stroke: i % 2 ? c.accent2 : c.accent, sw: 3, r: 28 },
      );
      s.text(150, 510 + i * 250, wrap(tip, 26), 44, c.ink);
    });
  } else if (layout === 1) {
    centered(s, W, 220, 'This or that?', 90, c.ink);
    centered(s, W, 360, t.name, 44, c.muted);
    [0, 1].forEach((i) => {
      const fill = i === 0 ? c.accent : c.accent2;
      s.rect({ x: 100, y: 560 + i * 520, w: 880, h: 420 }, { fill, stroke: fill, sw: 0, r: 36 });
      s.label(
        { x: 100, y: 560 + i * 520, w: 880, h: 420 },
        wrap(t.tips[i]!, 24),
        54,
        onColor(fill),
      );
    });
    centered(s, W, 1700, 'Tap to vote', 40, c.muted);
  } else {
    centered(s, W, 240, t.name, 64, c.muted);
    s.ellipse({ x: 190, y: 480, w: 700, h: 700 }, { stroke: c.accent, sw: 14 });
    s.label({ x: 190, y: 480, w: 700, h: 700 }, String(t.tips.length), 360, c.accent);
    centered(s, W, 1300, 'ideas to try today', 56, c.ink);
    centered(s, W, 1420, t.tips[0]!, 44, c.muted);
  }
  return { objects: s.objects, shape: `story, ${STORY_NAMES[layout]} layout` };
}

export function quotePost(q: QuoteTopic, line: number, layout: 0 | 1, c: Scheme): DesignResult {
  const W = 1080;
  const s = new Sheet();
  const text = wrap(q.lines[line % q.lines.length]!, 24);
  if (layout === 0) {
    s.text(80, 60, '“', 360, c.accent);
    s.text(80, 380, text, 60, c.ink);
    s.text(80, 900, q.heading, 38, c.muted);
  } else {
    s.rect(
      { x: 60, y: 60, w: W - 120, h: W - 120 },
      { fill: c.surface, stroke: c.accent, sw: 4, r: 40 },
    );
    centeredBlock(s, W, 320, text, 62, c.ink);
    centered(s, W, 820, q.heading, 38, c.accent);
  }
  return {
    objects: s.objects,
    shape: `quote post, ${layout === 0 ? 'open quote mark' : 'framed card'}`,
  };
}

// ------------------------------------------------------------------ invitations (480 x 672)

export type InviteLayout = 0 | 1 | 2;
const INVITE_NAMES = ['classic', 'banner', 'framed'] as const;

export function invitation(t: EventTopic, layout: InviteLayout, c: Scheme): DesignResult {
  const W = 480;
  const s = new Sheet();
  if (layout === 0) {
    centered(s, W, 90, 'You are invited to', 20, c.muted);
    centeredBlock(s, W, 150, wrap(t.name, 14), 48, c.ink);
    s.rect({ x: W / 2 - 40, y: 300, w: 80, h: 4 }, { fill: c.accent, stroke: c.accent, sw: 0 });
    centered(s, W, 340, t.tagline, 22, c.accent);
    centered(s, W, 470, t.detail, 20, c.ink);
    centered(s, W, 505, t.where, 20, c.muted);
    centered(s, W, 600, 'Kindly reply by email', 16, c.muted);
  } else if (layout === 1) {
    s.rect({ x: 0, y: 0, w: W, h: 250 }, { fill: c.accent, stroke: c.accent, sw: 0 });
    s.text(36, 70, wrap(t.name, 13), 46, onColor(c.accent));
    s.text(36, 290, t.tagline, 22, c.ink);
    s.text(36, 400, t.detail, 20, c.ink);
    s.text(36, 435, t.where, 20, c.muted);
    s.rect({ x: 36, y: 540, w: 200, h: 54 }, { fill: c.accent2, stroke: c.accent2, sw: 0, r: 27 });
    s.label({ x: 36, y: 540, w: 200, h: 54 }, 'RSVP', 20, onColor(c.accent2));
  } else {
    s.rect({ x: 24, y: 24, w: W - 48, h: 624 }, { stroke: c.accent, sw: 4, r: 18 });
    s.ellipse({ x: W / 2 - 40, y: 70, w: 80, h: 80 }, { stroke: c.accent2, sw: 3 });
    s.label({ x: W / 2 - 40, y: 70, w: 80, h: 80 }, '✦', 40, c.accent2);
    centeredBlock(s, W, 200, wrap(t.name, 13), 40, c.ink);
    centered(s, W, 360, t.tagline, 20, c.accent);
    centered(s, W, 470, t.detail, 18, c.ink);
    centered(s, W, 500, t.where, 18, c.muted);
  }
  return { objects: s.objects, shape: `invitation, ${INVITE_NAMES[layout]} layout` };
}

// ------------------------------------------------------------------ resumes (794 x 1123)

export type ResumeLayout = 0 | 1 | 2;
const RESUME_NAMES = ['sidebar', 'classic', 'timeline'] as const;

export function resume(r: ResumeRole, layout: ResumeLayout, c: Scheme): DesignResult {
  const s = new Sheet();
  const body = (x: number, y: number, w: number) => {
    s.text(x, y, 'Profile', 22, c.accent);
    s.text(x, y + 36, wrap(r.summary, Math.floor(w / 9)), 17, c.ink);
    s.text(x, y + 150, 'Highlights', 22, c.accent);
    r.highlights.forEach((h, i) => {
      s.ellipse(
        { x, y: y + 202 + i * 74, w: 10, h: 10 },
        { fill: c.accent, stroke: c.accent, sw: 0 },
      );
      s.text(x + 24, y + 192 + i * 74, wrap(h, Math.floor((w - 24) / 9)), 17, c.ink);
    });
  };
  if (layout === 0) {
    s.rect({ x: 0, y: 0, w: 260, h: 1123 }, { fill: c.surface, stroke: c.surface, sw: 0 });
    s.text(28, 60, 'Your Name', 32, c.ink);
    s.text(28, 110, r.title, 18, c.accent);
    s.text(28, 190, 'Skills', 22, c.accent);
    r.skills.forEach((k, i) => s.text(28, 232 + i * 34, k, 17, c.ink));
    s.text(28, 480, 'Contact', 22, c.accent);
    s.text(28, 520, 'you@example.com\n+00 000 000 000\nYour City', 16, c.muted);
    body(300, 60, 440);
  } else if (layout === 1) {
    s.text(60, 60, 'Your Name', 44, c.ink);
    s.text(60, 120, r.title, 22, c.accent);
    s.line(60, 165, 674, 0, c.accent, 3);
    s.text(60, 180, 'you@example.com · +00 000 000 000 · Your City', 15, c.muted);
    body(60, 240, 674);
    s.text(60, 640, 'Skills', 22, c.accent);
    r.skills.forEach((k, i) => {
      s.rect({ x: 60 + i * 130, y: 690, w: 118, h: 40 }, { stroke: c.accent, sw: 2, r: 20 });
      s.label({ x: 60 + i * 130, y: 690, w: 118, h: 40 }, k, 14, c.ink);
    });
  } else {
    s.rect({ x: 0, y: 0, w: 794, h: 200 }, { fill: c.accent, stroke: c.accent, sw: 0 });
    s.text(60, 56, 'Your Name', 46, onColor(c.accent));
    s.text(60, 120, r.title, 22, onColor(c.accent));
    s.line(120, 270, 0, 720, c.accent, 4);
    ['Profile', 'Highlights', 'Skills'].forEach((h, i) => {
      const y = 260 + i * 240;
      s.ellipse({ x: 106, y: y + 4, w: 28, h: 28 }, { fill: c.accent, stroke: c.accent, sw: 0 });
      s.text(160, y, h, 24, c.accent);
      const content =
        i === 0 ? r.summary : i === 1 ? r.highlights.join('\n') : r.skills.join(' · ');
      s.text(160, y + 40, wrap(content, 55), 17, c.ink);
    });
  }
  return { objects: s.objects, shape: `A4 résumé, ${RESUME_NAMES[layout]} layout` };
}

// ------------------------------------------------------------------ flashcards (1123 x 794)

export function flashcards(sub: FlashSubject, layout: 0 | 1, c: Scheme): DesignResult {
  const s = new Sheet();
  s.text(50, 36, `${sub.name}: flashcards`, 36, c.ink);
  if (layout === 0) {
    sub.cards.forEach(([q, a], i) => {
      const x = 50 + (i % 3) * 350;
      const y = 130 + Math.floor(i / 3) * 320;
      s.rect({ x, y, w: 320, h: 290 }, { fill: c.surface, stroke: c.accent, sw: 3, r: 20 });
      s.text(x + 20, y + 20, wrap(q, 24), 22, c.ink);
      s.line(x + 20, y + 170, 280, 0, c.muted, 1.5);
      s.text(x + 20, y + 186, wrap(a, 26), 19, c.accent);
    });
  } else {
    sub.cards.forEach(([q, a], i) => {
      const y = 120 + i * 130;
      s.rect({ x: 50, y, w: 520, h: 110 }, { fill: c.surface, stroke: c.accent, sw: 3, r: 16 });
      s.text(70, y + 30, wrap(q, 40), 21, c.ink);
      s.rect({ x: 590, y, w: 480, h: 110 }, { stroke: c.accent2, sw: 3, r: 16 });
      s.text(610, y + 30, wrap(a, 38), 21, c.muted);
    });
  }
  return {
    objects: s.objects,
    shape: `${sub.cards.length} cards, ${layout === 0 ? 'question over answer grid' : 'question and answer rows'}`,
  };
}

// ------------------------------------------------------------------ business cards (1050 x 600)

export type CardLayout = 0 | 1 | 2;
const CARD_NAMES = ['side bar', 'centred', 'corner block'] as const;

export function businessCard(r: ResumeRole, layout: CardLayout, c: Scheme): DesignResult {
  const W = 1050;
  const s = new Sheet();
  if (layout === 0) {
    s.rect({ x: 0, y: 0, w: 70, h: 600 }, { fill: c.accent, stroke: c.accent, sw: 0 });
    s.text(130, 120, 'Your Name', 64, c.ink);
    s.text(130, 210, r.title, 34, c.accent);
    s.text(130, 380, 'you@example.com\n+00 000 000 000\nyourwebsite.example', 28, c.muted);
  } else if (layout === 1) {
    centered(s, W, 130, 'Your Name', 70, c.ink);
    centered(s, W, 230, r.title, 36, c.accent);
    s.rect({ x: W / 2 - 60, y: 310, w: 120, h: 6 }, { fill: c.accent2, stroke: c.accent2, sw: 0 });
    centered(s, W, 380, 'you@example.com · +00 000 000 000', 28, c.muted);
  } else {
    s.rect({ x: W - 360, y: 0, w: 360, h: 600 }, { fill: c.accent, stroke: c.accent, sw: 0 });
    s.label({ x: W - 360, y: 0, w: 360, h: 600 }, wrap(r.title, 12), 44, onColor(c.accent));
    s.text(70, 130, 'Your Name', 64, c.ink);
    s.text(70, 360, 'you@example.com\n+00 000 000 000', 28, c.muted);
  }
  return { objects: s.objects, shape: `business card, ${CARD_NAMES[layout]} layout` };
}

// ------------------------------------------------------------------ report covers (794 x 1123)

export type CoverLayout = 0 | 1 | 2;
const COVER_NAMES = ['colour band', 'title block', 'minimal'] as const;

export function reportCover(t: ProjectTopic, layout: CoverLayout, c: Scheme): DesignResult {
  const W = 794;
  const s = new Sheet();
  if (layout === 0) {
    s.rect({ x: 0, y: 380, w: W, h: 300 }, { fill: c.accent, stroke: c.accent, sw: 0 });
    s.text(60, 440, wrap(t.name, 18), 64, onColor(c.accent));
    s.text(60, 150, 'Status report', 26, c.muted);
    s.text(60, 900, `Prepared by: Your name\nDate: Month Year`, 22, c.muted);
  } else if (layout === 1) {
    s.rect({ x: 60, y: 120, w: 674, h: 460 }, { fill: c.surface, stroke: c.accent, sw: 4, r: 8 });
    s.text(100, 200, wrap(t.name, 20), 58, c.ink);
    s.text(100, 440, 'Progress, risks and next steps', 26, c.accent);
    s.text(60, 900, 'Prepared by: Your name\nDate: Month Year', 22, c.muted);
  } else {
    s.text(60, 120, 'REPORT', 22, c.accent);
    s.line(60, 160, 120, 0, c.accent, 5);
    s.text(60, 440, wrap(t.name, 16), 76, c.ink);
    s.text(60, 760, `Contents\n${t.items.slice(0, 4).join('\n')}`, 20, c.muted);
  }
  return { objects: s.objects, shape: `A4 report cover, ${COVER_NAMES[layout]} layout` };
}
