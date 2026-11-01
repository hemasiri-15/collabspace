import type { TemplateInput } from '@collabspace/shared';
import { Sheet } from './author';

/** Every slide is 1920 × 1080. Layout helpers return plain objects: slides are data. */
const W = 1920;
const H = 1080;
const PAGE = { width: W, height: H, label: 'Widescreen 16:9' };

interface Palette {
  bg: string;
  ink: string;
  muted: string;
  accent: string;
  panel: string;
}

class Slides {
  constructor(private readonly p: Palette) {}
  readonly list: Sheet[] = [];

  private next(): Sheet {
    const s = new Sheet();
    this.list.push(s);
    return s;
  }

  private heading(s: Sheet, title: string): void {
    s.rect({ x: 120, y: 96, w: 96, h: 10 }, { fill: this.p.accent, stroke: 'transparent' });
    s.text(120, 130, title, 76, this.p.ink);
  }

  title(title: string, subtitle: string, meta: string): this {
    const { p } = this;
    const s = this.next();
    s.ellipse({ x: 1240, y: 200, w: 560, h: 560 }, { fill: p.accent, stroke: 'transparent' });
    s.ellipse({ x: 1100, y: 520, w: 300, h: 300 }, { fill: p.panel, stroke: 'transparent' });
    s.rect({ x: 120, y: 220, w: 140, h: 14 }, { fill: p.accent, stroke: 'transparent' });
    s.text(120, 280, title, 120, p.ink);
    s.text(120, 680, subtitle, 44, p.muted);
    s.text(120, 940, meta, 30, p.muted);
    return this;
  }

  bullets(title: string, items: string[]): this {
    const { p } = this;
    const s = this.next();
    this.heading(s, title);
    items.forEach((item, i) => {
      const y = 330 + i * 130;
      s.ellipse({ x: 120, y: y + 14, w: 28, h: 28 }, { fill: p.accent, stroke: 'transparent' });
      s.text(180, y, item, 52, p.ink);
    });
    return this;
  }

  twoColumns(title: string, left: [string, string[]], right: [string, string[]]): this {
    const { p } = this;
    const s = this.next();
    this.heading(s, title);
    [left, right].forEach(([head, items], col) => {
      const x = 120 + col * 900;
      s.rect({ x, y: 320, w: 780, h: 640 }, { fill: p.panel, stroke: 'transparent', r: 28 });
      s.text(x + 48, 360, head, 52, p.accent);
      items.forEach((item, i) => s.text(x + 48, 480 + i * 110, `•  ${item}`, 40, p.ink));
    });
    return this;
  }

  stats(title: string, items: Array<[string, string]>): this {
    const { p } = this;
    const s = this.next();
    this.heading(s, title);
    items.forEach(([value, label], i) => {
      const x = 120 + i * 590;
      s.rect({ x, y: 340, w: 540, h: 560 }, { fill: p.panel, stroke: 'transparent', r: 28 });
      s.text(x + 48, 420, value, 140, p.accent);
      s.text(x + 48, 700, label, 40, p.ink);
    });
    return this;
  }

  steps(title: string, items: Array<[string, string]>): this {
    const { p } = this;
    const s = this.next();
    this.heading(s, title);
    s.line(180, 500, 1560, 0, p.muted, 3);
    items.forEach(([head, body], i) => {
      const x = 120 + i * 440;
      s.ellipse({ x: x + 20, y: 460, w: 80, h: 80 }, { fill: p.accent, stroke: 'transparent' });
      s.label({ x: x + 20, y: 460, w: 80, h: 80 }, String(i + 1), 40, p.bg);
      s.text(x, 590, head, 48, p.ink);
      s.text(x, 670, body, 32, p.muted);
    });
    return this;
  }

  closing(title: string, lines: string[]): this {
    const { p } = this;
    const s = this.next();
    s.ellipse({ x: 1380, y: -140, w: 700, h: 700 }, { fill: p.accent, stroke: 'transparent' });
    s.text(120, 330, title, 130, p.ink);
    lines.forEach((l, i) => s.text(120, 620 + i * 70, l, 40, p.muted));
    return this;
  }
}

function deck(
  id: string,
  title: string,
  description: string,
  category: TemplateInput['category'],
  tags: string[],
  p: Palette,
  build: (s: Slides) => Slides,
): TemplateInput {
  const slides = build(new Slides(p)).list.map((sheet) => ({ objects: sheet.objects }));
  return {
    schemaVersion: 1,
    id,
    version: 1,
    title,
    description: `${description} ${slides.length} separate slides.`,
    category,
    tags,
    page: { ...PAGE, background: p.bg },
    theme: { background: p.bg, ink: p.ink, accent: p.accent },
    content: { editor: 'presentation', slides },
    license: { kind: 'original' },
  };
}

export const deckTemplates: TemplateInput[] = [
  deck(
    'research-presentation',
    'Research presentation',
    'A clean academic deck: question, method, findings, discussion.',
    'presentation',
    ['research', 'academic', 'deck', 'slides'],
    { bg: '#f4f1ea', ink: '#16181d', muted: '#5b6272', accent: '#0f766e', panel: '#e6e1d4' },
    (s) =>
      s
        .title(
          'What we asked,\nwhat we found',
          'A research summary',
          'Presenter · Department · Date',
        )
        .bullets('Research question', [
          'Why this question matters',
          'What is already known',
          'The gap we address',
          'Our hypothesis',
        ])
        .bullets('Method', ['Participants or data', 'Procedure', 'Measures', 'Analysis'])
        .stats('Findings at a glance', [
          ['00%', 'Main effect'],
          ['0.00', 'Effect size'],
          ['n = 000', 'Sample'],
        ])
        .twoColumns(
          'Discussion',
          ['What it means', ['Key takeaway', 'Link to prior work']],
          ['Limitations', ['What we could not test', 'What to do next']],
        )
        .steps('Next steps', [
          ['Replicate', 'A larger sample'],
          ['Extend', 'New conditions'],
          ['Share', 'Open data'],
          ['Apply', 'In practice'],
        ])
        .closing('Questions?', ['name@university.example', 'Slides and data: link']),
  ),
  deck(
    'seminar-deck',
    'University seminar deck',
    'A calm seminar deck with agenda, concept, discussion and reading list.',
    'presentation',
    ['university', 'seminar', 'lecture', 'slides'],
    { bg: '#17233b', ink: '#f5f7fa', muted: '#b8c2d9', accent: '#f4b740', panel: '#22355a' },
    (s) =>
      s
        .title('Seminar:\nyour topic', 'Course · Semester', 'Presenter name')
        .bullets('Agenda', ['Why this topic', 'Core concepts', 'A worked example', 'Discussion'])
        .twoColumns(
          'A core concept',
          ['Definition', ['In one sentence', 'Why it matters']],
          ['Example', ['A concrete case', 'What to notice']],
        )
        .bullets('Discussion questions', [
          'What surprised you?',
          'Where might this break down?',
          'How would you test it?',
        ])
        .bullets('Takeaways', ['One idea to remember', 'One question to keep asking'])
        .closing('Thank you', ['Reading list on the next page', 'name@university.example']),
  ),
  deck(
    'startup-pitch-deck',
    'Startup pitch deck',
    'Problem, solution, market, traction, team and the ask.',
    'presentation',
    ['startup', 'pitch', 'investor', 'deck'],
    { bg: '#0f1b2d', ink: '#ffffff', muted: '#aab6cc', accent: '#e8503a', panel: '#1a2a44' },
    (s) =>
      s
        .title(
          'The problem\nworth solving',
          'Company name · one-line description',
          'Seed round · Month Year',
        )
        .bullets('The problem', ['Who has it', 'How they cope today', 'What that costs them'])
        .twoColumns(
          'The solution',
          ['Today', ['Slow', 'Manual', 'Expensive']],
          ['With us', ['Fast', 'Automatic', 'Affordable']],
        )
        .stats('Market', [
          ['$0B', 'Total market'],
          ['$0B', 'Reachable market'],
          ['$0M', 'First target'],
        ])
        .steps('Traction', [
          ['Q1', 'Prototype'],
          ['Q2', 'First users'],
          ['Q3', 'Revenue'],
          ['Q4', 'Growth'],
        ])
        .bullets('Business model', ['How we charge', 'Unit economics', 'Path to profit'])
        .stats('Team', [
          ['Name', 'Role · why them'],
          ['Name', 'Role · why them'],
          ['Name', 'Role · why them'],
        ])
        .closing('The ask', ['$0 to reach milestone', 'name@startup.example']),
  ),
];
