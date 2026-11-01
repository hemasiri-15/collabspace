import type { NewBoardObject } from '../objects';
import { Sheet, wrap, type Box } from './draw';
import type { ArchTopic, ProjectTopic, StoryTopic } from './topics';

/** Accents that read on both the dark and light canvas (same family the hand-made templates use). */
export const WB_ACCENTS = [
  '#14b8a6',
  '#3b82f6',
  '#8b5cf6',
  '#f43f5e',
  '#f59e0b',
  '#22c55e',
] as const;
export const WB_NOTES = ['#fde68a', '#a7f3d0', '#fbcfe8', '#bfdbfe', '#ddd6fe', '#fed7aa'] as const;

const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
const rot = <T>(arr: readonly T[], n: number): T[] => arr.map((_, i) => arr[(i + n) % arr.length]!);

export interface WbResult {
  objects: NewBoardObject[];
  /** Short human summary of this variant's structure, used in the description. */
  shape: string;
}

// ------------------------------------------------------------------ columns (retro, kanban, sprint, SWOT)

interface Column {
  name: string;
  notes: string[];
}

function columnsBoard(
  title: string,
  cols: Column[],
  shift: number,
  opts: { cardStyle: 'sticky' | 'card'; subtitle?: string },
): Sheet {
  const s = new Sheet();
  const accents = rot(WB_ACCENTS, shift);
  const notes = rot(WB_NOTES, shift);
  const colW = 250;
  const gap = 26;
  s.text(0, -92, title, 34);
  if (opts.subtitle) s.text(0, -46, opts.subtitle, 17, '#8b94a6');
  const maxNotes = Math.max(...cols.map((c) => c.notes.length));
  const h = 74 + maxNotes * 132 + 24;
  cols.forEach((col, i) => {
    const x = i * (colW + gap);
    const color = accents[i % accents.length]!;
    const lane: Box = { x, y: 0, w: colW, h };
    s.rect(lane, { stroke: color, r: 14 });
    s.text(x + 16, 14, col.name, 22, color);
    s.line(x + 16, 54, colW - 32, 0, color, 1.5);
    col.notes.forEach((n, j) => {
      const y = 70 + j * 132;
      if (opts.cardStyle === 'sticky') {
        s.sticky(x + 28, y, wrap(n, 20), notes[(i + j) % notes.length]!, 194, 116, 16);
      } else {
        s.rect(
          { x: x + 16, y, w: colW - 32, h: 116 },
          { stroke: color, fill: 'transparent', r: 10 },
        );
        s.rect({ x: x + 16, y, w: 8, h: 116 }, { stroke: color, fill: color, r: 4 });
        s.text(x + 38, y + 14, wrap(n, 20), 16);
      }
    });
  });
  return s;
}

export type RetroStyle = 'classic' | 'start-stop' | 'four-ls';

const RETRO = {
  classic: {
    names: ['Went well', 'Could improve', 'Actions'],
    frames: [
      [
        (x: string) => `${x} went smoothly`,
        (x: string) => `Good teamwork on ${lc(x)}`,
        (x: string) => `${x} was clearer than last time`,
      ],
      [
        (x: string) => `${x} took longer than planned`,
        (x: string) => `Unclear owner for ${lc(x)}`,
        (x: string) => `Handoffs around ${lc(x)} were slow`,
      ],
      [
        (x: string) => `Agree an owner for ${lc(x)}`,
        (x: string) => `Write the checklist for ${lc(x)}`,
        (x: string) => `Review ${lc(x)} again next sprint`,
      ],
    ],
  },
  'start-stop': {
    names: ['Start', 'Stop', 'Continue'],
    frames: [
      [
        (x: string) => `Start a short review of ${lc(x)}`,
        (x: string) => `Start sharing ${lc(x)} progress earlier`,
        (x: string) => `Start pairing on ${lc(x)}`,
      ],
      [
        (x: string) => `Stop rushing ${lc(x)} at the end`,
        (x: string) => `Stop adding scope to ${lc(x)}`,
        (x: string) => `Stop deciding ${lc(x)} in side chats`,
      ],
      [
        (x: string) => `Keep the ${lc(x)} stand-up note`,
        (x: string) => `Keep demoing ${lc(x)} weekly`,
        (x: string) => `Keep celebrating ${lc(x)} wins`,
      ],
    ],
  },
  'four-ls': {
    names: ['Liked', 'Learned', 'Lacked', 'Longed for'],
    frames: [
      [
        (x: string) => `I liked how ${lc(x)} was shared`,
        (x: string) => `I liked the pace of ${lc(x)}`,
        (x: string) => `I liked the support on ${lc(x)}`,
      ],
      [
        (x: string) => `I learned a lot from ${lc(x)}`,
        (x: string) => `I learned what blocks ${lc(x)}`,
        (x: string) => `I learned who to ask about ${lc(x)}`,
      ],
      [
        (x: string) => `We lacked time for ${lc(x)}`,
        (x: string) => `We lacked context on ${lc(x)}`,
        (x: string) => `We lacked tests around ${lc(x)}`,
      ],
      [
        (x: string) => `I longed for clearer goals on ${lc(x)}`,
        (x: string) => `I longed for fewer meetings about ${lc(x)}`,
        (x: string) => `I longed for a demo of ${lc(x)}`,
      ],
    ],
  },
} as const;

export function retro(
  topic: ProjectTopic,
  style: RetroStyle,
  perColumn: 2 | 3,
  shift: number,
): WbResult {
  const def = RETRO[style];
  const cols = def.names.map((name, ci) => ({
    name,
    notes: Array.from({ length: perColumn }, (_, j) => {
      const item = topic.items[(ci * 2 + j) % topic.items.length]!;
      return def.frames[ci]![j % 3]!(item);
    }),
  }));
  const sheet = columnsBoard(`${topic.name}: retrospective`, cols, shift, {
    cardStyle: 'sticky',
    subtitle: 'Add a note to each column, then vote on what to discuss',
  });
  return {
    objects: sheet.objects,
    shape: `${def.names.length} columns (${def.names.join(', ')}), ${perColumn} starter notes each`,
  };
}

const KANBAN_SETS: Record<3 | 4 | 5, string[]> = {
  3: ['To do', 'Doing', 'Done'],
  4: ['To do', 'Doing', 'Review', 'Done'],
  5: ['Backlog', 'To do', 'Doing', 'Review', 'Done'],
};

export function kanban(
  topic: ProjectTopic,
  columns: 3 | 4 | 5,
  cardStyle: 'sticky' | 'card',
  shift: number,
): WbResult {
  const names = KANBAN_SETS[columns];
  const cols: Column[] = names.map((name) => ({ name, notes: [] }));
  topic.items.forEach((item, i) => cols[i % columns]!.notes.push(item));
  const sheet = columnsBoard(`${topic.name}: board`, cols, shift, {
    cardStyle,
    subtitle: 'Drag cards between columns as work moves',
  });
  return {
    objects: sheet.objects,
    shape: `${columns} columns (${names.join(' → ')}), ${topic.items.length} cards as ${cardStyle === 'card' ? 'outlined cards' : 'sticky notes'}`,
  };
}

export function sprintPlanning(topic: ProjectTopic, withGoal: boolean, shift: number): WbResult {
  const s = new Sheet();
  const accents = rot(WB_ACCENTS, shift);
  const notes = rot(WB_NOTES, shift);
  s.text(0, -92, `${topic.name}: sprint planning`, 34);
  let top = 0;
  if (withGoal) {
    s.rect({ x: 0, y: 0, w: 1100, h: 96 }, { stroke: accents[0]!, r: 14 });
    s.text(18, 12, 'Sprint goal', 20, accents[0]!);
    s.text(18, 48, `Deliver ${lc(topic.items[0]!)} and ${lc(topic.items[1]!)}`, 22);
    top = 124;
  }
  const lanes = [
    { name: 'Backlog', items: topic.items.slice(4) },
    { name: 'This sprint', items: topic.items.slice(0, 4) },
    {
      name: 'Risks and questions',
      items: ['What could block us?', `Who decides on ${lc(topic.items[2]!)}?`],
    },
  ];
  lanes.forEach((lane, i) => {
    const x = i * 372;
    const color = accents[(i + 1) % accents.length]!;
    s.rect(
      { x, y: top, w: 340, h: 70 + Math.max(lane.items.length, 2) * 132 },
      { stroke: color, r: 14 },
    );
    s.text(x + 16, top + 14, lane.name, 22, color);
    lane.items.forEach((it, j) =>
      s.sticky(
        x + 70,
        top + 66 + j * 132,
        wrap(it, 20),
        notes[(i + j) % notes.length]!,
        200,
        116,
        16,
      ),
    );
  });
  return {
    objects: s.objects,
    shape: `${withGoal ? 'goal banner plus ' : ''}three lanes: backlog, this sprint, risks`,
  };
}

export function swot(topic: ProjectTopic, layout: 'grid' | 'bands', shift: number): WbResult {
  const s = new Sheet();
  const accents = rot(WB_ACCENTS, shift);
  const notes = rot(WB_NOTES, shift);
  s.text(0, -92, `${topic.name}: SWOT`, 34);
  const quads = [
    {
      name: 'Strengths',
      items: [`Clear scope for ${lc(topic.items[0]!)}`, `Strong ${lc(topic.items[1]!)}`],
    },
    {
      name: 'Weaknesses',
      items: [`Little time for ${lc(topic.items[2]!)}`, `Gaps in ${lc(topic.items[3]!)}`],
    },
    {
      name: 'Opportunities',
      items: [`Reuse the ${lc(topic.items[4]!)}`, `Improve ${lc(topic.items[5]!)} early`],
    },
    {
      name: 'Threats',
      items: [`Delay in ${lc(topic.items[6]!)}`, `Unclear ${lc(topic.items[7]!)}`],
    },
  ];
  quads.forEach((q, i) => {
    const color = accents[i % accents.length]!;
    const box: Box =
      layout === 'grid'
        ? { x: (i % 2) * 520, y: Math.floor(i / 2) * 330, w: 490, h: 300 }
        : { x: 0, y: i * 200, w: 1010, h: 176 };
    s.rect(box, { stroke: color, r: 16 });
    s.text(box.x + 18, box.y + 14, q.name, 24, color);
    q.items.forEach((it, j) =>
      s.sticky(
        box.x + (layout === 'grid' ? 22 + j * 226 : 230 + j * 330),
        box.y + (layout === 'grid' ? 74 : 28),
        wrap(it, 22),
        notes[(i + j) % notes.length]!,
        210,
        layout === 'grid' ? 120 : 120,
        16,
      ),
    );
  });
  return {
    objects: s.objects,
    shape: layout === 'grid' ? 'four quadrants in a 2 by 2 grid' : 'four horizontal bands',
  };
}

// ------------------------------------------------------------------ flows

export type FlowOrientation = 'row' | 'column' | 'snake';

export function flowchart(
  topic: ProjectTopic,
  orientation: FlowOrientation,
  steps: 6 | 8,
  shift: number,
): WbResult {
  const s = new Sheet();
  const accents = rot(WB_ACCENTS, shift);
  const items = topic.items.slice(0, steps);
  s.text(0, -92, `${topic.name}: process`, 34);
  const bw = 230;
  const bh = 84;
  const perRow = orientation === 'column' ? 1 : 4;
  const hx = 70;
  const vy = 66;
  const pos = items.map((_, i) => {
    const row = Math.floor(i / perRow);
    let col = i % perRow;
    if (orientation === 'snake' && row % 2 === 1) col = perRow - 1 - col;
    return { x: col * (bw + hx), y: row * (bh + vy), row, col };
  });
  items.forEach((it, i) => {
    const p = pos[i]!;
    const color = accents[i % accents.length]!;
    const isEnds = i === 0 || i === items.length - 1;
    const b: Box = { x: p.x, y: p.y, w: bw, h: bh };
    if (isEnds) s.ellipse(b, { stroke: color, sw: 3 });
    else s.rect(b, { stroke: color, sw: 2.5, r: 14 });
    s.label(b, wrap(`${i + 1}. ${it}`, 22), 17);
    const n = pos[i + 1];
    if (!n) return;
    if (n.x !== p.x && n.y === p.y) {
      const dir = n.x > p.x ? 1 : -1;
      s.arrow(dir > 0 ? p.x + bw : p.x, p.y + bh / 2, dir * hx, 0, color);
    } else if (n.y !== p.y && n.x === p.x) {
      s.arrow(p.x + bw / 2, p.y + bh, 0, vy, color);
    } else {
      // wrap from the end of one row to the start of the next
      s.arrow(p.x + bw / 2, p.y + bh, n.x - p.x, vy, color);
    }
  });
  return {
    objects: s.objects,
    shape: `${steps} linked steps laid out as a ${orientation === 'snake' ? 'snaking path' : orientation}`,
  };
}

export function roadmap(
  topic: ProjectTopic,
  layout: 'timeline' | 'lanes',
  periods: 4 | 6,
  shift: number,
): WbResult {
  const s = new Sheet();
  const accents = rot(WB_ACCENTS, shift);
  const notes = rot(WB_NOTES, shift);
  s.text(0, -92, `${topic.name}: roadmap`, 34);
  const w = 1100 / periods;
  const labels = Array.from({ length: periods }, (_, i) =>
    periods === 4 ? `Q${i + 1}` : `Month ${i + 1}`,
  );
  if (layout === 'timeline') {
    s.arrow(0, 160, 1130, 0, accents[0]!, 4);
    topic.items.slice(0, periods * 2 - 2).forEach((it, i) => {
      const x = 30 + (i * 1050) / Math.max(periods * 2 - 3, 1);
      const up = i % 2 === 0;
      s.ellipse(
        { x: x - 9, y: 151, w: 18, h: 18 },
        { stroke: accents[i % accents.length]!, fill: accents[i % accents.length]!, sw: 2 },
      );
      s.line(x, up ? 70 : 170, 0, up ? 82 : 60, accents[i % accents.length]!, 1.5);
      s.sticky(x - 90, up ? -40 : 230, wrap(it, 20), notes[i % notes.length]!, 180, 110, 15);
    });
    labels.forEach((l, i) =>
      s.text(30 + (i * 1050) / (periods - 1) - 20, 176 + (i % 2 ? 180 : 0), l, 15, '#8b94a6'),
    );
  } else {
    labels.forEach((l, i) => {
      s.rect({ x: i * w, y: 0, w: w - 12, h: 60 }, { stroke: accents[i % accents.length]!, r: 10 });
      s.label({ x: i * w, y: 0, w: w - 12, h: 60 }, l, 20, accents[i % accents.length]!);
    });
    ['Build', 'Launch', 'Learn'].forEach((lane, li) => {
      s.text(0, 86 + li * 150, lane, 18, accents[(li + 1) % accents.length]!);
      s.line(0, 118 + li * 150, 1100, 0, accents[(li + 1) % accents.length]!, 1);
      for (let p = 0; p < periods; p++) {
        const it = topic.items[(li * periods + p) % topic.items.length]!;
        if ((li + p) % 2 === 0)
          s.sticky(
            p * w + 6,
            128 + li * 150,
            wrap(it, 18),
            notes[(li + p) % notes.length]!,
            Math.min(w - 24, 200),
            100,
            14,
          );
      }
    });
  }
  return {
    objects: s.objects,
    shape: `${periods} ${periods === 4 ? 'quarters' : 'months'} as a ${layout === 'timeline' ? 'milestone timeline' : 'swim-lane grid'}`,
  };
}

export function journey(topic: ProjectTopic, stages: 5 | 6, shift: number): WbResult {
  const s = new Sheet();
  const accents = rot(WB_ACCENTS, shift);
  const notes = rot(WB_NOTES, shift);
  s.text(0, -92, `${topic.name}: customer journey`, 34);
  const w = 1120 / stages;
  const mood = [40, 100, 30, 120, 60, 20];
  topic.items.slice(0, stages).forEach((it, i) => {
    const x = i * w;
    s.rect({ x, y: 0, w: w - 14, h: 56 }, { stroke: accents[i % accents.length]!, r: 10 });
    s.label({ x, y: 0, w: w - 14, h: 56 }, wrap(it, 16), 15, accents[i % accents.length]!);
    s.sticky(x, 80, wrap(`Doing: ${lc(it)}`, 18), notes[i % notes.length]!, w - 14, 100, 14);
    s.sticky(
      x,
      196,
      wrap(`Thinking about ${lc(it)}`, 18),
      notes[(i + 2) % notes.length]!,
      w - 14,
      100,
      14,
    );
    s.ellipse(
      { x: x + w / 2 - 20, y: 330 + mood[i % mood.length]!, w: 28, h: 28 },
      { stroke: accents[i % accents.length]!, fill: accents[i % accents.length]!, sw: 2 },
    );
  });
  s.text(0, 316, 'Feeling', 17, '#8b94a6');
  s.line(0, 460, 1120, 0, '#8b94a6', 1);
  return { objects: s.objects, shape: `${stages} stages with doing, thinking and a feeling track` };
}

export function swimlane(topic: ProjectTopic, shift: number): WbResult {
  const s = new Sheet();
  const accents = rot(WB_ACCENTS, shift);
  s.text(0, -92, `${topic.name}: swim lanes`, 34);
  const lanes = ['Requester', 'Team', 'Reviewer'];
  const stepW = 190;
  lanes.forEach((lane, li) => {
    const y = li * 150;
    s.rect({ x: 0, y, w: 1130, h: 134 }, { stroke: accents[li % accents.length]!, r: 12 });
    s.text(14, y + 52, lane, 20, accents[li % accents.length]!);
  });
  const path = [0, 1, 1, 2, 1, 0];
  path.forEach((lane, i) => {
    const x = 150 + i * (stepW - 14);
    const y = lane * 150 + 30;
    s.rect({ x, y, w: 170, h: 74 }, { stroke: accents[lane % accents.length]!, r: 10 });
    s.label({ x, y, w: 170, h: 74 }, wrap(topic.items[i % topic.items.length]!, 16), 14);
    if (i < path.length - 1) {
      const nl = path[i + 1]!;
      s.arrow(x + 170, y + 37, 20, (nl - lane) * 150, accents[lane % accents.length]!, 2);
    }
  });
  return { objects: s.objects, shape: 'three lanes with a six-step hand-off path' };
}

// ------------------------------------------------------------------ radial (mind map, brainstorm)

export function mindMap(
  topic: ProjectTopic,
  branches: 5 | 6 | 8,
  boxed: boolean,
  shift: number,
): WbResult {
  const s = new Sheet();
  const accents = rot(WB_ACCENTS, shift);
  const notes = rot(WB_NOTES, shift);
  const cx = 480;
  const cy = 320;
  s.text(0, -92, `${topic.name}: mind map`, 34);
  s.ellipse(
    { x: cx - 130, y: cy - 60, w: 260, h: 120 },
    { stroke: accents[0]!, fill: accents[0]!, sw: 3 },
  );
  s.label({ x: cx - 130, y: cy - 60, w: 260, h: 120 }, wrap(topic.name, 16), 22, '#0b0f19');
  for (let i = 0; i < branches; i++) {
    const angle = (i / branches) * Math.PI * 2 - Math.PI / 2;
    const bx = cx + Math.cos(angle) * 360;
    const by = cy + Math.sin(angle) * 250;
    const color = accents[(i + 1) % accents.length]!;
    s.line(
      cx + Math.cos(angle) * 130,
      cy + Math.sin(angle) * 60,
      bx - cx - Math.cos(angle) * 130 - Math.cos(angle) * 0,
      by - cy - Math.sin(angle) * 60,
      color,
      2.5,
    );
    const item = topic.items[i % topic.items.length]!;
    const b: Box = { x: bx - 100, y: by - 32, w: 200, h: 64 };
    if (boxed) s.rect(b, { stroke: color, r: 14, sw: 2.5 });
    s.label(b, wrap(item, 18), 16, boxed ? undefined : color);
    const sub = topic.items[(i + 3) % topic.items.length]!;
    s.sticky(
      bx - 80 + Math.cos(angle) * 20,
      by + (Math.sin(angle) >= 0 ? 44 : -146),
      wrap(`Idea: ${lc(sub)}`, 18),
      notes[i % notes.length]!,
      160,
      96,
      14,
    );
  }
  return {
    objects: s.objects,
    shape: `${branches} branches, ${boxed ? 'boxed' : 'open'} labels, one idea note each`,
  };
}

export function brainstorm(topic: ProjectTopic, clusters: 3 | 4, shift: number): WbResult {
  const s = new Sheet();
  const accents = rot(WB_ACCENTS, shift);
  const notes = rot(WB_NOTES, shift);
  s.text(0, -92, `${topic.name}: brainstorm`, 34);
  s.rect({ x: 330, y: 0, w: 460, h: 90 }, { stroke: accents[0]!, sw: 3, r: 16 });
  s.label(
    { x: 330, y: 0, w: 460, h: 90 },
    wrap(`How might we improve ${lc(topic.items[0]!)}?`, 30),
    22,
  );
  const w = 1120 / clusters;
  const headings = ['Quick wins', 'Big bets', 'Risks', 'Questions'];
  for (let i = 0; i < clusters; i++) {
    const x = i * w;
    const color = accents[(i + 1) % accents.length]!;
    s.rect({ x, y: 140, w: w - 16, h: 420 }, { stroke: color, r: 14 });
    s.text(x + 14, 154, headings[i]!, 20, color);
    [0, 1, 2].forEach((j) =>
      s.sticky(
        x + 16 + j * 8,
        204 + j * 114,
        wrap(topic.items[(i * 2 + j) % topic.items.length]!, 18),
        notes[(i + j) % notes.length]!,
        w - 56,
        100,
        15,
      ),
    );
  }
  return { objects: s.objects, shape: `central question plus ${clusters} clusters of notes` };
}

// ------------------------------------------------------------------ architecture and storyboard

export function architecture(
  topic: ArchTopic,
  direction: 'tiers' | 'columns',
  shift: number,
): WbResult {
  const s = new Sheet();
  const accents = rot(WB_ACCENTS, shift);
  s.text(0, -92, topic.name, 34);
  const tiers = topic.tiers;
  if (direction === 'tiers') {
    tiers.forEach((tier, ti) => {
      const y = ti * 170;
      const color = accents[ti % accents.length]!;
      s.rect({ x: 0, y, w: 1100, h: 140 }, { stroke: color, r: 16 });
      s.text(16, y + 12, tier.name, 20, color);
      tier.parts.forEach((p, pi) => {
        const x = 40 + pi * 260;
        s.rect({ x: x + 100, y: y + 44, w: 230, h: 70 }, { stroke: color, r: 12 });
        s.label({ x: x + 100, y: y + 44, w: 230, h: 70 }, p, 17);
      });
      if (ti < tiers.length - 1) s.arrow(550, y + 140, 0, 30, color);
    });
  } else {
    tiers.forEach((tier, ti) => {
      const x = ti * 290;
      const color = accents[ti % accents.length]!;
      s.rect({ x, y: 0, w: 250, h: 70 + tier.parts.length * 96 }, { stroke: color, r: 16 });
      s.text(x + 16, 12, tier.name, 20, color);
      tier.parts.forEach((p, pi) => {
        s.rect({ x: x + 20, y: 54 + pi * 96, w: 210, h: 72 }, { stroke: color, r: 12 });
        s.label({ x: x + 20, y: 54 + pi * 96, w: 210, h: 72 }, p, 16);
      });
      if (ti < tiers.length - 1) s.arrow(x + 250, 100, 40, 0, color);
    });
  }
  return {
    objects: s.objects,
    shape: `${tiers.length} tiers laid out ${direction === 'tiers' ? 'top to bottom' : 'left to right'}`,
  };
}

export function storyboard(
  topic: StoryTopic,
  cols: 3 | 4,
  captionBelow: boolean,
  shift: number,
): WbResult {
  const s = new Sheet();
  const accents = rot(WB_ACCENTS, shift);
  const notes = rot(WB_NOTES, shift);
  s.text(0, -92, `${topic.name}: storyboard`, 34);
  s.text(
    0,
    -46,
    'Sketch each frame, then edit the caption. This is a planning board, not a video editor.',
    16,
    '#8b94a6',
  );
  const fw = cols === 3 ? 340 : 260;
  const fh = Math.round((fw * 9) / 16);
  topic.scenes.forEach((scene, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x = col * (fw + 34);
    const y = row * (fh + 190);
    const color = accents[i % accents.length]!;
    s.rect({ x, y, w: fw, h: fh }, { stroke: color, sw: 2.5, r: 8 });
    s.text(x + 12, y + 10, `Scene ${i + 1}`, 15, color);
    if (captionBelow) s.text(x, y + fh + 12, wrap(scene, Math.floor(fw / 9)), 16);
    else
      s.sticky(
        x + 16,
        y + fh - 70,
        wrap(scene, Math.floor(fw / 11)),
        notes[i % notes.length]!,
        fw - 32,
        62,
        13,
      );
    if (captionBelow) s.text(x, y + fh + 72, 'Shot: wide · Duration: 5 s', 13, '#8b94a6');
  });
  return {
    objects: s.objects,
    shape: `${topic.scenes.length} frames in ${cols} columns with captions ${captionBelow ? 'below' : 'on the frame'}`,
  };
}
