import { C, NOTE, Sheet } from './author';
import type { TemplateInput } from '@collabspace/shared';

const THEME = { background: '#0d1015', ink: '#e6e9ef', accent: '#14b8a6' } as const;
const ORIGINAL = { kind: 'original' } as const;

type Entry = {
  id: string;
  title: string;
  description: string;
  category?: TemplateInput['category'];
  tags: string[];
  sheet: Sheet;
};

const wb = ({
  id,
  title,
  description,
  category = 'whiteboard',
  tags,
  sheet,
}: Entry): TemplateInput => ({
  schemaVersion: 1,
  id,
  version: 1,
  title,
  description,
  category,
  tags,
  theme: THEME,
  content: { editor: 'whiteboard', objects: sheet.objects },
  license: ORIGINAL,
});

function brainstorm(): Sheet {
  const s = new Sheet();
  s.heading(0, -70, 'Brainstorm: what is the problem?');
  s.ellipse({ x: 330, y: 150, w: 260, h: 130 }, { stroke: C.teal, sw: 3 });
  s.label({ x: 330, y: 150, w: 260, h: 130 }, 'Central\nquestion', 24);
  const lanes: Array<[string, string, number, number, string]> = [
    ['Ideas', C.teal, -40, -120, NOTE.mint],
    ['Questions', C.violet, 640, -120, NOTE.violet],
    ['Risks', C.rose, -40, 320, NOTE.pink],
    ['Next steps', C.amber, 640, 320, NOTE.yellow],
  ];
  for (const [name, color, x, y, note] of lanes) {
    const b = s.lane({ x, y, w: 300, h: 250 }, name, color);
    s.sticky(b.x, b.y, 'Add a thought', note, 130, 100);
    s.sticky(b.x + 140, b.y + 20, 'Add another', note, 130, 100);
  }
  return s;
}

function planning(): Sheet {
  const s = new Sheet();
  s.heading(0, -70, 'Project plan');
  const phases: Array<[string, string]> = [
    ['Discover', C.blue],
    ['Design', C.violet],
    ['Build', C.teal],
    ['Launch', C.amber],
  ];
  phases.forEach(([name, color], i) => {
    const x = i * 290;
    s.rect({ x, y: 0, w: 230, h: 70 }, { stroke: color, fill: color + '22', r: 35, sw: 3 });
    s.label({ x, y: 0, w: 230, h: 70 }, name, 22);
    if (i < phases.length - 1) s.arrow(x + 236, 35, 48, 0);
    const b = s.lane({ x, y: 110, w: 230, h: 360 }, 'Tasks', color);
    s.sticky(b.x, b.y, 'Task', NOTE.yellow, 190, 90);
    s.sticky(b.x, b.y + 105, 'Task', NOTE.yellow, 190, 90);
    s.text(b.x, b.y + 225, 'Owner:', 16, C.auto);
    s.line(b.x + 56, b.y + 242, 130, 0);
  });
  s.text(0, 500, 'Target date:', 18);
  s.line(112, 518, 180, 0);
  return s;
}

function weekly(): Sheet {
  const s = new Sheet();
  s.heading(0, -70, 'Weekly team planning');
  s.rect({ x: 0, y: 0, w: 1220, h: 70 }, { stroke: C.teal, r: 14 });
  s.text(20, 20, "This week's focus:", 22, C.teal);
  ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach((day, i) => {
    const weekend = i > 4;
    const b = s.lane({ x: i * 175, y: 100, w: 165, h: 380 }, day, weekend ? C.violet : C.blue);
    if (!weekend) s.sticky(b.x - 4, b.y, '', NOTE.blue, 145, 100);
    s.text(b.x, b.y + 130, 'Notes', 14, C.auto);
  });
  return s;
}

function research(): Sheet {
  const s = new Sheet();
  s.heading(0, -70, 'Research planning');
  s.rect({ x: 0, y: 0, w: 960, h: 100 }, { stroke: C.violet, r: 14, sw: 3 });
  s.text(20, 14, 'Research question', 18, C.violet);
  s.text(20, 46, 'What do we want to find out, and why does it matter?', 22);
  const cols: Array<[string, string, string]> = [
    ['Sources', C.blue, NOTE.blue],
    ['Methods', C.teal, NOTE.mint],
    ['Findings', C.amber, NOTE.yellow],
  ];
  cols.forEach(([name, color, note], i) => {
    const b = s.lane({ x: i * 330, y: 130, w: 300, h: 330 }, name, color);
    s.sticky(b.x, b.y, 'Add item', note, 150, 100);
    s.sticky(b.x + 120, b.y + 120, 'Add item', note, 150, 100);
  });
  s.text(0, 490, 'Timeline', 20, C.rose);
  s.arrow(0, 530, 960, 0, C.rose);
  ['Plan', 'Collect', 'Analyse', 'Write up'].forEach((m, i) => {
    s.ellipse({ x: 30 + i * 300, y: 520, w: 20, h: 20 }, { stroke: C.rose, fill: C.rose });
    s.text(10 + i * 300, 552, m, 16);
  });
  return s;
}

function kanban(): Sheet {
  const s = new Sheet();
  s.heading(0, -70, 'Kanban board');
  const cols: Array<[string, string, string[]]> = [
    ['To do', C.blue, ['Write spec', 'Set up repo', 'Draft copy']],
    ['Doing', C.amber, ['Build login']],
    ['Review', C.violet, []],
    ['Done', C.green, ['Kick-off']],
  ];
  cols.forEach(([name, color, cards], i) => {
    const b = s.lane({ x: i * 280, y: 0, w: 260, h: 520 }, name, color);
    cards.forEach((text, j) => s.sticky(b.x + 5, b.y + j * 130, text, NOTE.yellow, 220, 110));
  });
  return s;
}

function meeting(): Sheet {
  const s = new Sheet();
  s.heading(0, -70, 'Meeting notes');
  s.rect({ x: 0, y: 0, w: 1000, h: 80 }, { r: 14 });
  s.text(20, 14, 'Date:', 18, C.teal);
  s.text(280, 14, 'Facilitator:', 18, C.teal);
  s.text(560, 14, 'Note-taker:', 18, C.teal);
  s.text(20, 44, 'Attendees:', 18, C.teal);
  s.lane({ x: 0, y: 110, w: 280, h: 420 }, 'Agenda', C.blue);
  ['1.', '2.', '3.', '4.'].forEach((n, i) => s.text(24, 176 + i * 60, n, 20));
  s.lane({ x: 300, y: 110, w: 420, h: 420 }, 'Notes', C.violet);
  const a = s.lane({ x: 740, y: 110, w: 260, h: 420 }, 'Action items', C.rose);
  s.sticky(a.x, a.y, 'Who · what · by when', NOTE.pink, 220, 100);
  s.sticky(a.x, a.y + 115, 'Who · what · by when', NOTE.pink, 220, 100);
  return s;
}

function journey(): Sheet {
  const s = new Sheet();
  s.heading(0, -70, 'User journey map');
  const stages = ['Discover', 'Consider', 'Sign up', 'Use', 'Share'];
  const rows = ['Actions', 'Thoughts', 'Pain points'];
  s.rect({ x: 0, y: 0, w: 1260, h: 60 }, { r: 12, stroke: C.teal });
  stages.forEach((st, i) => s.label({ x: 150 + i * 222, y: 0, w: 222, h: 60 }, st, 20, C.teal));
  rows.forEach((r, j) => {
    s.rect(
      { x: 0, y: 80 + j * 140, w: 1260, h: 130 },
      { r: 12, stroke: [C.blue, C.violet, C.rose][j]! },
    );
    s.text(16, 130 + j * 140, r, 18, [C.blue, C.violet, C.rose][j]!);
    stages.forEach((_, i) =>
      s.sticky(158 + i * 222, 90 + j * 140, '', [NOTE.blue, NOTE.violet, NOTE.pink][j]!, 205, 110),
    );
  });
  s.text(16, 520, 'Feeling', 18, C.amber);
  s.line(150, 600, 1110, 0, C.auto, 1);
  s.curve(150, 560, [0, 30, 150, 10, 300, 55, 470, 20, 640, 70, 800, 25, 960, 15], C.amber);
  return s;
}

function swot(): Sheet {
  const s = new Sheet();
  s.heading(0, -70, 'SWOT analysis');
  const q: Array<[string, string, string, number, number]> = [
    ['Strengths', C.green, NOTE.mint, 0, 0],
    ['Weaknesses', C.rose, NOTE.pink, 440, 0],
    ['Opportunities', C.blue, NOTE.blue, 0, 330],
    ['Threats', C.amber, NOTE.yellow, 440, 330],
  ];
  for (const [name, color, note, x, y] of q) {
    const b = s.lane({ x, y, w: 420, h: 310 }, name, color, color + '14');
    s.sticky(b.x, b.y, 'Add a point', note, 160, 100);
    s.sticky(b.x + 170, b.y + 60, 'Add a point', note, 160, 100);
  }
  return s;
}

function studyPlan(): Sheet {
  const s = new Sheet();
  s.heading(0, -70, 'Study plan');
  const goals = s.lane({ x: 0, y: 0, w: 380, h: 200 }, 'Goals', C.teal);
  s.sticky(goals.x, goals.y, 'Exam date & target grade', NOTE.mint, 200, 100);
  const topics = s.lane({ x: 0, y: 220, w: 380, h: 300 }, 'Topics to cover', C.violet);
  ['Topic 1', 'Topic 2', 'Topic 3'].forEach((t, i) => {
    s.rect({ x: topics.x, y: topics.y + i * 66, w: 22, h: 22 }, { r: 4 });
    s.text(topics.x + 36, topics.y + i * 66, t, 20);
  });
  ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'].forEach((d, i) => {
    const b = s.lane({ x: 410 + i * 170, y: 0, w: 160, h: 330 }, d, C.blue);
    s.sticky(b.x - 4, b.y, 'Session', NOTE.blue, 140, 90);
  });
  const res = s.lane({ x: 410, y: 350, w: 840, h: 170 }, 'Resources', C.amber);
  s.sticky(res.x, res.y - 6, 'Book / notes', NOTE.yellow, 170, 90);
  s.sticky(res.x + 190, res.y - 6, 'Videos', NOTE.yellow, 170, 90);
  return s;
}

function roadmap(): Sheet {
  const s = new Sheet();
  s.heading(0, -70, 'Product roadmap');
  const cols: Array<[string, string]> = [
    ['Now', C.teal],
    ['Next', C.violet],
    ['Later', C.amber],
  ];
  ['Growth', 'Core product', 'Platform'].forEach((theme, j) => {
    s.text(0, 100 + j * 200 + 60, theme, 20, C.auto);
  });
  cols.forEach(([name, color], i) => {
    s.rect(
      { x: 130 + i * 380, y: 0, w: 360, h: 56 },
      { stroke: color, fill: color + '22', r: 28, sw: 3 },
    );
    s.label({ x: 130 + i * 380, y: 0, w: 360, h: 56 }, name, 22);
    [0, 1, 2].forEach((j) => {
      s.rect({ x: 130 + i * 380, y: 76 + j * 200, w: 360, h: 180 }, { stroke: color, r: 14 });
      s.sticky(
        146 + i * 380,
        94 + j * 200,
        'Initiative',
        [NOTE.mint, NOTE.violet, NOTE.yellow][i]!,
        200,
        100,
      );
    });
  });
  return s;
}

function flashcards(): Sheet {
  const s = new Sheet();
  s.heading(0, -70, 'Flashcards');
  const colors = [NOTE.blue, NOTE.mint, NOTE.pink, NOTE.violet, NOTE.orange, NOTE.yellow];
  colors.forEach((c, i) => {
    const x = (i % 3) * 330;
    const y = Math.floor(i / 3) * 290;
    s.rect({ x, y, w: 310, h: 270 }, { r: 16, stroke: C.auto });
    s.text(x + 16, y + 12, `Card ${i + 1}`, 14, C.teal);
    s.sticky(x + 20, y + 40, 'Term or question', c, 270, 90);
    s.text(x + 20, y + 146, 'Answer', 14, C.rose);
    s.line(x + 20, y + 172, 270, 0, C.auto, 1);
    s.line(x + 20, y + 212, 270, 0, C.auto, 1);
  });
  return s;
}

export const whiteboardTemplates: TemplateInput[] = [
  wb({
    id: 'brainstorming-board',
    title: 'Brainstorming board',
    description: 'A central question with lanes for ideas, questions, risks and next steps.',
    tags: ['brainstorm', 'ideas', 'workshop', 'team'],
    sheet: brainstorm(),
  }),
  wb({
    id: 'project-planning-board',
    title: 'Project planning board',
    description: 'Four phases from discovery to launch, each with task notes and an owner.',
    tags: ['project', 'plan', 'phases', 'timeline'],
    sheet: planning(),
  }),
  wb({
    id: 'weekly-team-planning',
    title: 'Weekly team planning',
    description: 'A week of day columns with a focus banner and note slots.',
    tags: ['weekly', 'planner', 'team', 'schedule'],
    sheet: weekly(),
  }),
  wb({
    id: 'research-planning-board',
    title: 'Research planning board',
    description: 'A research question, source and method lanes, and a milestone timeline.',
    tags: ['research', 'study', 'thesis', 'academic'],
    sheet: research(),
  }),
  wb({
    id: 'kanban-board',
    title: 'Kanban task board',
    description: 'To do, doing, review and done lanes with starter task cards.',
    tags: ['kanban', 'tasks', 'agile', 'workflow'],
    sheet: kanban(),
  }),
  wb({
    id: 'meeting-notes-board',
    title: 'Meeting notes board',
    description: 'Agenda, free-form notes and action items with attendee fields.',
    tags: ['meeting', 'notes', 'agenda', 'actions'],
    sheet: meeting(),
  }),
  wb({
    id: 'user-journey-map',
    title: 'User journey map',
    description: 'Five stages across actions, thoughts and pain points with an emotion curve.',
    tags: ['ux', 'journey', 'research', 'customer'],
    sheet: journey(),
  }),
  wb({
    id: 'swot-analysis',
    title: 'SWOT analysis',
    description: 'Four tinted quadrants for strengths, weaknesses, opportunities and threats.',
    tags: ['swot', 'strategy', 'analysis', 'business'],
    sheet: swot(),
  }),
  wb({
    id: 'study-planning-board',
    title: 'Study planning board',
    description: 'Goals, a topic checklist, a weekday schedule and resources.',
    category: 'study',
    tags: ['study', 'exam', 'schedule', 'student'],
    sheet: studyPlan(),
  }),
  wb({
    id: 'product-roadmap',
    title: 'Product roadmap',
    description: 'Now, next and later across three themes, one initiative per cell.',
    tags: ['roadmap', 'product', 'strategy', 'planning'],
    sheet: roadmap(),
  }),
  wb({
    id: 'flashcards-board',
    title: 'Flashcard board',
    description: 'Six editable cards with a term note and answer lines.',
    category: 'study',
    tags: ['flashcards', 'study', 'revision', 'memory'],
    sheet: flashcards(),
  }),
];
