import { linearGradient } from '../paint';
import type { NewBoardObject } from '../objects';
import { Sheet, textSize, wrap } from './draw';
import { rgba } from './rich';

/**
 * Flagship whiteboards: diagrams with real structure (hierarchy, time, flow) drawn with gradient
 * nodes. Text on nodes uses fixed light ink so it reads on any canvas theme; free text uses `auto`.
 */

const PANEL = '#161d2e';
const EDGE = '#2a3550';
const WHITE = '#ffffff';
const SOFT = '#cbd5e1';

type Pair = readonly [string, string];

export const PAIRS: readonly Pair[] = [
  ['#6366f1', '#d946ef'],
  ['#0ea5e9', '#6366f1'],
  ['#10b981', '#0ea5e9'],
  ['#f97316', '#ec4899'],
  ['#f59e0b', '#ef4444'],
  ['#8b5cf6', '#06b6d4'],
];

// ------------------------------------------------------------------------------------------
// Mind map

export interface MindMapPlan {
  slug: string;
  centre: string[];
  branches: Array<{ name: string; leaves: string[] }>;
}

export function mindMap(plan: MindMapPlan): NewBoardObject[] {
  const s = new Sheet();
  const cx = 1100;
  const cy = 720;
  const n = plan.branches.length;
  // Connectors first so nodes sit on top of them.
  const nodes: Array<() => void> = [];
  plan.branches.forEach((b, i) => {
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    const bx = cx + Math.cos(a) * 470;
    const by = cy + Math.sin(a) * 330;
    const [c1, c2] = PAIRS[i % PAIRS.length]!;
    s.line(cx, cy, bx - cx, by - cy, c1, 4);
    const side = Math.cos(a) >= 0 ? 1 : -1;
    b.leaves.forEach((leaf, j) => {
      const lw = 250;
      const lh = 64;
      const spread = (j - (b.leaves.length - 1) / 2) * 92;
      const lx = side > 0 ? bx + 190 : bx - 190 - lw;
      const ly = by + spread - lh / 2 + (Math.abs(Math.cos(a)) < 0.25 ? (by < cy ? -150 : 150) : 0);
      const ax = side > 0 ? bx + 110 : bx - 110;
      s.line(ax, by, lx + (side > 0 ? 0 : lw) - ax, ly + lh / 2 - by, c2, 2.5);
      nodes.push(() => {
        s.rect({ x: lx, y: ly, w: lw, h: lh }, { fill: PANEL, stroke: c2, sw: 2, r: 16 });
        const t = wrap(leaf, 22);
        const m = textSize(t, 20);
        s.text(lx + 18, ly + (lh - m.height) / 2, t, 20, WHITE);
      });
    });
    nodes.push(() => {
      s.gradient({ x: bx - 120, y: by - 40, w: 240, h: 80 }, linearGradient(135, c1, c2), {
        r: 40,
      });
      s.label({ x: bx - 120, y: by - 40, w: 240, h: 80 }, b.name, 26, WHITE);
    });
  });
  nodes.forEach((draw) => draw());
  s.gradient(
    { x: cx - 190, y: cy - 100, w: 380, h: 200 },
    linearGradient(135, '#312e81', '#7c3aed'),
    { ellipse: true, stroke: '#a5b4fc', sw: 3 },
  );
  s.label({ x: cx - 190, y: cy - 100, w: 380, h: 200 }, plan.centre.join('\n'), 34, WHITE);
  return s.objects;
}

// ------------------------------------------------------------------------------------------
// Roadmap

export interface RoadmapPlan {
  slug: string;
  title: string;
  periods: string[];
  rows: Array<{ label: string; start: number; span: number; text: string }>;
  milestones: Array<{ at: number; label: string }>;
}

export function roadmap(plan: RoadmapPlan): NewBoardObject[] {
  const s = new Sheet();
  const X0 = 360;
  const colW = 360;
  const n = plan.periods.length;
  const top = 160;
  s.text(80, 40, plan.title, 54, 'auto');
  plan.periods.forEach((p, i) => {
    const x = X0 + i * colW;
    s.rect({ x, y: top, w: colW - 10, h: 60 }, { fill: PANEL, stroke: EDGE, sw: 1.5, r: 14 });
    s.label({ x, y: top, w: colW - 10, h: 60 }, p, 24, SOFT);
    s.line(x + (colW - 10) / 2, top + 64, 0, 130 + plan.rows.length * 110, EDGE, 1.5);
  });
  plan.rows.forEach((r, i) => {
    const y = top + 100 + i * 110;
    const [c1, c2] = PAIRS[i % PAIRS.length]!;
    s.text(80, y + 18, r.label, 26, 'auto');
    const x = X0 + r.start * colW;
    const w = r.span * colW - 10;
    s.gradient({ x, y, w, h: 76 }, linearGradient(90, c1, c2), { r: 38 });
    s.text(x + 30, y + 24, r.text, 24, WHITE);
  });
  const my = top + 100 + plan.rows.length * 110 + 20;
  s.line(X0, my + 30, n * colW - 10, 0, EDGE, 2);
  plan.milestones.forEach((m) => {
    const x = X0 + m.at * colW;
    s.gradient({ x: x - 16, y: my + 14, w: 32, h: 32 }, linearGradient(135, '#fde047', '#f97316'), {
      ellipse: true,
    });
    s.text(x - 80, my + 58, wrap(m.label, 16), 20, 'auto');
  });
  return s.objects;
}

// ------------------------------------------------------------------------------------------
// Kanban

export interface KanbanPlan {
  slug: string;
  title: string;
  columns: Array<{ name: string; cards: Array<{ text: string; tag: string }> }>;
}

export function kanban(plan: KanbanPlan): NewBoardObject[] {
  const s = new Sheet();
  const colW = 380;
  const gap = 28;
  s.text(80, 40, plan.title, 54, 'auto');
  plan.columns.forEach((col, i) => {
    const x = 80 + i * (colW + gap);
    const [c1, c2] = PAIRS[i % PAIRS.length]!;
    const h = 150 + Math.max(...plan.columns.map((c) => c.cards.length)) * 150;
    s.rect({ x, y: 140, w: colW, h }, { fill: '#10151f', stroke: EDGE, sw: 1.5, r: 22 });
    s.gradient({ x: x + 16, y: 156, w: colW - 32, h: 62 }, linearGradient(90, c1, c2), { r: 16 });
    s.text(x + 36, 172, col.name, 26, WHITE);
    s.textRight(x + colW - 36, 175, String(col.cards.length), 24, WHITE);
    col.cards.forEach((card, j) => {
      const y = 240 + j * 150;
      s.rect({ x: x + 16, y, w: colW - 32, h: 128 }, { fill: PANEL, stroke: EDGE, sw: 1.5, r: 16 });
      s.text(x + 34, y + 18, wrap(card.text, 26), 22, WHITE);
      const tw = Math.max(90, card.tag.length * 11 + 30);
      s.gradient({ x: x + 34, y: y + 84, w: tw, h: 28 }, linearGradient(90, c1, c2), { r: 14 });
      s.label({ x: x + 34, y: y + 84, w: tw, h: 28 }, card.tag, 14, WHITE);
    });
  });
  return s.objects;
}

// ------------------------------------------------------------------------------------------
// User journey

export interface JourneyPlan {
  slug: string;
  title: string;
  stages: Array<{ name: string; feel: number; does: string; thinks: string }>;
}

export function journey(plan: JourneyPlan): NewBoardObject[] {
  const s = new Sheet();
  const n = plan.stages.length;
  const colW = 340;
  const X0 = 200;
  s.text(80, 40, plan.title, 54, 'auto');
  s.text(80, 232, 'Does', 22, 'auto');
  s.text(80, 470, 'Feels', 22, 'auto');
  s.text(80, 760, 'Thinks', 22, 'auto');
  plan.stages.forEach((st, i) => {
    const x = X0 + i * colW;
    const [c1, c2] = PAIRS[i % PAIRS.length]!;
    s.gradient({ x, y: 130, w: colW - 20, h: 70 }, linearGradient(90, c1, c2), { r: 16 });
    s.label({ x, y: 130, w: colW - 20, h: 70 }, st.name, 26, WHITE);
    s.rect({ x, y: 224, w: colW - 20, h: 150 }, { fill: PANEL, stroke: EDGE, sw: 1.5, r: 16 });
    s.text(x + 18, 244, wrap(st.does, 24), 20, WHITE);
    s.rect({ x, y: 740, w: colW - 20, h: 150 }, { fill: PANEL, stroke: EDGE, sw: 1.5, r: 16 });
    s.text(x + 18, 760, wrap(st.thinks, 24), 20, SOFT);
  });
  // Emotion curve: points joined by straight segments, one dot per stage.
  const py = (f: number) => 640 - f * 200;
  s.line(X0, 540, n * colW - 20, 0, EDGE, 1.5);
  plan.stages.forEach((st, i) => {
    const cx = X0 + i * colW + (colW - 20) / 2;
    if (i < n - 1) {
      const nx = X0 + (i + 1) * colW + (colW - 20) / 2;
      s.line(cx, py(st.feel), nx - cx, py(plan.stages[i + 1]!.feel) - py(st.feel), '#818cf8', 4);
    }
  });
  plan.stages.forEach((st, i) => {
    const cx = X0 + i * colW + (colW - 20) / 2;
    s.gradient(
      { x: cx - 24, y: py(st.feel) - 24, w: 48, h: 48 },
      linearGradient(
        135,
        st.feel > 0.5 ? '#34d399' : '#fb7185',
        st.feel > 0.5 ? '#0ea5e9' : '#f97316',
      ),
      { ellipse: true },
    );
  });
  return s.objects;
}

export { rgba };
