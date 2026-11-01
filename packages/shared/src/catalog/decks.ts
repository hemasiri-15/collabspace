import type { NewBoardObject } from '../objects';
import { Sheet, textSize, wrap } from './draw';
import { onColor, type Scheme } from './schemes';
import type { Pitch, ProjectTopic, ResearchTalk, TipTopic } from './topics';

export interface DeckResult {
  slides: NewBoardObject[][];
  shape: string;
}

const W = 1920;
const H = 1080;
const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);

function centered(s: Sheet, y: number, text: string, size: number, color: string): void {
  s.text((W - textSize(text, size).width) / 2, y, text, size, color);
}

// ------------------------------------------------------------------ slide building blocks

function titleSlide(
  title: string,
  subtitle: string,
  c: Scheme,
  variant: 0 | 1 | 2,
): NewBoardObject[] {
  const s = new Sheet();
  if (variant === 0) {
    s.rect({ x: 0, y: 0, w: 28, h: H }, { fill: c.accent, stroke: c.accent, sw: 0 });
    s.text(140, 300, wrap(title, 26), 104, c.ink);
    s.text(140, 700, subtitle, 44, c.muted);
    s.text(140, 940, 'Presenter name · Month Year', 32, c.muted);
  } else if (variant === 1) {
    s.rect({ x: 0, y: 0, w: W, h: 540 }, { fill: c.accent, stroke: c.accent, sw: 0 });
    s.text(140, 140, wrap(title, 30), 96, onColor(c.accent));
    s.text(140, 640, subtitle, 46, c.ink);
    s.text(140, 940, 'Presenter name · Month Year', 32, c.muted);
  } else {
    s.ellipse({ x: 1180, y: 160, w: 640, h: 640 }, { fill: c.accent, stroke: c.accent, sw: 0 });
    s.ellipse({ x: 1380, y: 520, w: 380, h: 380 }, { fill: c.accent2, stroke: c.accent2, sw: 0 });
    s.text(140, 320, wrap(title, 20), 100, c.ink);
    s.text(140, 720, subtitle, 44, c.muted);
  }
  return s.objects;
}

function bulletsSlide(
  heading: string,
  bullets: readonly string[],
  c: Scheme,
  variant: 'list' | 'cards',
): NewBoardObject[] {
  const s = new Sheet();
  s.text(120, 90, heading, 72, c.ink);
  s.rect({ x: 120, y: 200, w: 140, h: 8 }, { fill: c.accent, stroke: c.accent, sw: 0 });
  if (variant === 'list') {
    bullets.forEach((b, i) => {
      s.ellipse(
        { x: 130, y: 330 + i * 150, w: 24, h: 24 },
        { fill: i % 2 ? c.accent2 : c.accent, stroke: i % 2 ? c.accent2 : c.accent, sw: 0 },
      );
      s.text(190, 308 + i * 150, wrap(b, 52), 52, c.ink);
    });
  } else {
    const w = (W - 240 - 40 * (bullets.length - 1)) / bullets.length;
    bullets.forEach((b, i) => {
      const x = 120 + i * (w + 40);
      s.rect(
        { x, y: 330, w, h: 520 },
        { fill: c.surface, stroke: i % 2 ? c.accent2 : c.accent, sw: 3, r: 28 },
      );
      s.text(x + 36, 370, String(i + 1).padStart(2, '0'), 64, i % 2 ? c.accent2 : c.accent);
      s.text(x + 36, 500, wrap(b, Math.max(10, Math.floor((w - 72) / 26))), 42, c.ink);
    });
  }
  return s.objects;
}

function columnsSlide(
  heading: string,
  left: { title: string; items: readonly string[] },
  right: { title: string; items: readonly string[] },
  c: Scheme,
): NewBoardObject[] {
  const s = new Sheet();
  s.text(120, 90, heading, 72, c.ink);
  [left, right].forEach((col, i) => {
    const x = 120 + i * 880;
    const color = i === 0 ? c.accent : c.accent2;
    s.rect({ x, y: 280, w: 800, h: 640 }, { fill: c.surface, stroke: color, sw: 3, r: 28 });
    s.text(x + 40, 320, col.title, 48, color);
    col.items.forEach((it, j) => s.text(x + 40, 440 + j * 130, wrap(`• ${it}`, 36), 38, c.ink));
  });
  return s.objects;
}

function statementSlide(label: string, statement: string, c: Scheme): NewBoardObject[] {
  const s = new Sheet();
  s.text(160, 200, label.toUpperCase(), 36, c.accent);
  s.text(160, 300, wrap(statement, 38), 76, c.ink);
  return s.objects;
}

function timelineSlide(heading: string, steps: readonly string[], c: Scheme): NewBoardObject[] {
  const s = new Sheet();
  s.text(120, 90, heading, 72, c.ink);
  s.line(160, 560, W - 320, 0, c.accent, 6);
  const gap = (W - 320) / (steps.length - 1);
  steps.forEach((st, i) => {
    const x = 160 + i * gap;
    s.ellipse(
      { x: x - 22, y: 538, w: 44, h: 44 },
      { fill: i % 2 ? c.accent2 : c.accent, stroke: i % 2 ? c.accent2 : c.accent, sw: 0 },
    );
    s.text(x - 110, i % 2 ? 640 : 380, wrap(st, 16), 32, c.ink);
  });
  return s.objects;
}

function closingSlide(heading: string, line: string, c: Scheme): NewBoardObject[] {
  const s = new Sheet();
  s.rect({ x: 0, y: 0, w: W, h: H }, { fill: c.surface, stroke: c.surface, sw: 0 });
  centered(s, 380, heading, 110, c.ink);
  centered(s, 560, line, 46, c.muted);
  s.rect({ x: W / 2 - 90, y: 700, w: 180, h: 10 }, { fill: c.accent, stroke: c.accent, sw: 0 });
  return s.objects;
}

// ------------------------------------------------------------------ decks

type Variant = 0 | 1 | 2;

export function researchDeck(t: ResearchTalk, v: Variant, c: Scheme): DeckResult {
  const slides = [
    titleSlide(t.name, 'A research presentation', c, v),
    statementSlide('Research question', t.question, c),
    bulletsSlide('Method', t.method, c, v === 1 ? 'cards' : 'list'),
    bulletsSlide('Findings', t.findings, c, v === 0 ? 'list' : 'cards'),
    columnsSlide(
      'Limits and next steps',
      { title: 'Limits', items: ['Small sample', 'Self-reported measures'] },
      { title: 'Next', items: t.next },
      c,
    ),
    closingSlide('Questions?', 'Thank you for listening', c),
  ];
  return {
    slides,
    shape: `${slides.length} slides, ${v === 0 ? 'bar' : v === 1 ? 'banner' : 'shape'} title, ${v === 1 ? 'card' : 'list'} method`,
  };
}

export function pitchDeck(p: Pitch, v: Variant, c: Scheme): DeckResult {
  const slides = [
    titleSlide(p.name, 'Pitch deck', c, v),
    statementSlide('The problem', p.problem, c),
    statementSlide('Our idea', p.solution, c),
    bulletsSlide('Early proof', p.proof, c, 'cards'),
    columnsSlide(
      'What we need',
      { title: 'The ask', items: [p.ask] },
      { title: 'What you get', items: ['Regular progress notes', 'Open numbers', 'A clear plan'] },
      c,
    ),
    closingSlide('Thank you', 'Questions and discussion', c),
  ];
  return {
    slides,
    shape: `${slides.length} slides: problem, idea, proof, ask (${v === 0 ? 'bar' : v === 1 ? 'banner' : 'shape'} title)`,
  };
}

export function projectDeck(t: ProjectTopic, v: 0 | 1, c: Scheme): DeckResult {
  const done = t.items.slice(0, 3);
  const next = t.items.slice(3, 6);
  const slides = [
    titleSlide(`${t.name}: status update`, 'Progress, risks and next steps', c, v === 0 ? 0 : 2),
    bulletsSlide('Where we are', done, c, v === 0 ? 'list' : 'cards'),
    columnsSlide(
      'Risks and decisions',
      {
        title: 'Risks',
        items: [`${t.items[6]!} is not scheduled`, `${t.items[7]!} needs an owner`],
      },
      { title: 'Decisions needed', items: [`Priority of ${lc(t.items[3]!)}`, 'Who signs off'] },
      c,
    ),
    timelineSlide('What happens next', [...next, t.items[6]!, t.items[7]!], c),
    closingSlide('Thank you', 'Comments welcome in the project board', c),
  ];
  return {
    slides,
    shape: `${slides.length} slides, ${v === 0 ? 'list' : 'card'} progress and a five-step timeline`,
  };
}

export function lessonDeck(t: TipTopic, v: 0 | 1, c: Scheme): DeckResult {
  const slides = [
    titleSlide(t.name, 'A short lesson', c, v === 0 ? 1 : 0),
    bulletsSlide('What you will learn', t.tips.slice(0, 3), c, 'list'),
    bulletsSlide('Try it', t.tips.slice(2), c, v === 0 ? 'cards' : 'list'),
    statementSlide('Remember', `${t.tips[0]!}. Then ${lc(t.tips[1]!)}.`, c),
    closingSlide('Practice time', 'Pick one idea and try it today', c),
  ];
  return {
    slides,
    shape: `${slides.length} slides, ${v === 0 ? 'banner' : 'bar'} title with a practice slide`,
  };
}
