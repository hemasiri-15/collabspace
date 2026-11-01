import type { BoardDoc } from '@collabspace/collaboration';
import {
  BOARD_ACTION_LIMITS,
  type BoardObject,
  type ClusterResult,
  type FlowchartResult,
  type NewBoardObject,
  type SummarizeResult,
  type BoardActionItem,
} from '@collabspace/shared';
import { DEFAULT_STYLE } from '../canvas/drawing';
import { measureText } from '../canvas/text';
import { isWritable } from './changes';

/** The text-bearing objects in a selection, as the {id,text} items the AI service takes. */
export function selectionItems(selected: readonly BoardObject[]): BoardActionItem[] {
  const out: BoardActionItem[] = [];
  for (const o of selected) {
    if (!isWritable(o)) continue;
    const text = o.text.trim().slice(0, BOARD_ACTION_LIMITS.itemTextChars);
    if (text) out.push({ id: o.id, text });
    if (out.length >= BOARD_ACTION_LIMITS.maxItems) break;
  }
  return out;
}

const bounds = (objs: readonly BoardObject[]) => {
  let x = Infinity;
  let y = Infinity;
  let maxX = -Infinity;
  for (const o of objs) {
    x = Math.min(x, o.x);
    y = Math.min(y, o.y);
    maxX = Math.max(maxX, o.x + ('width' in o ? o.width : 0));
  }
  return Number.isFinite(x) ? { x, y, maxX } : { x: 0, y: 0, maxX: 0 };
};

const heading = (text: string, x: number, y: number): NewBoardObject => {
  const m = measureText(text, 22, 700);
  return {
    type: 'text',
    x,
    y,
    width: m.width,
    height: m.height,
    text,
    fontSize: 22,
    color: DEFAULT_STYLE.textColor,
  };
};

export interface ClusterPlan {
  moves: Array<[string, { x: number; y: number }]>;
  headings: NewBoardObject[];
}

/**
 * Lay groups out as columns starting at the selection's top-left: a heading, then the group's own
 * notes in their original order. Notes that were not placed in a group stay where they are.
 * Existing notes are only MOVED (their text and colour never change).
 */
export function planClusters(
  selected: readonly BoardObject[],
  result: ClusterResult,
  gap = 24,
): ClusterPlan {
  const byId = new Map(selected.map((o) => [o.id, o]));
  const grouped = new Set(result.clusters.flatMap((c) => c.itemIds));
  const rest = selected.filter((o) => !grouped.has(o.id));
  const origin = bounds(selected);
  const moves: ClusterPlan['moves'] = [];
  const headings: NewBoardObject[] = [];
  // Start left of nothing: columns go in the free area to the right of the current selection.
  let cx = rest.length ? Math.max(origin.maxX, origin.x) + 80 : origin.x;
  for (const c of result.clusters) {
    const members = c.itemIds.map((id) => byId.get(id)).filter((o): o is BoardObject => !!o);
    if (members.length === 0) continue;
    const colW = Math.max(...members.map((o) => ('width' in o ? o.width : 160)), 160);
    headings.push(heading(c.title, cx, origin.y));
    let y = origin.y + 44;
    for (const o of members) {
      moves.push([o.id, { x: cx, y }]);
      y += ('height' in o ? o.height : 100) + gap;
    }
    cx += colW + 56;
  }
  return { moves, headings };
}

export function applyClusters(doc: BoardDoc, plan: ClusterPlan): void {
  doc.beginGesture();
  try {
    doc.updateMany(plan.moves);
    for (const h of plan.headings) doc.add(h);
  } finally {
    doc.endGesture();
  }
}

/** One sticky note holding the summary, with key points beneath it, to the right of the selection. */
export function summaryObjects(
  selected: readonly BoardObject[],
  result: SummarizeResult,
): NewBoardObject[] {
  const origin = bounds(selected);
  const text = `${result.summary}\n\n${result.keyPoints.map((p) => `• ${p}`).join('\n')}`;
  const fontSize = 16;
  const width = 360;
  const lines = text
    .split('\n')
    .reduce((n, l) => n + Math.max(1, Math.ceil((l.length * fontSize * 0.56) / (width - 24))), 0);
  return [
    {
      type: 'sticky',
      x: origin.maxX + 80,
      y: origin.y,
      width,
      height: Math.min(1400, Math.max(160, Math.round(lines * fontSize * 1.35 + 40))),
      text,
      fontSize,
      color: DEFAULT_STYLE.stickyColor,
    },
  ];
}

/** Deterministic layered layout of a validated flowchart. Returns shapes, labels and arrows. */
export function flowchartObjects(
  result: FlowchartResult,
  origin: { x: number; y: number },
): NewBoardObject[] {
  const steps = new Map(result.steps.map((s) => [s.id, s]));
  const incoming = new Set(result.steps.flatMap((s) => s.next));
  const start = result.steps.find((s) => !incoming.has(s.id)) ?? result.steps[0]!;
  const depth = new Map<string, number>([[start.id, 0]]);
  const queue = [start.id];
  while (queue.length) {
    const id = queue.shift()!;
    for (const n of steps.get(id)!.next)
      if (!depth.has(n)) {
        depth.set(n, depth.get(id)! + 1);
        queue.push(n);
      }
  }
  // Steps unreachable from the start go on a final row rather than being dropped.
  const last = Math.max(...depth.values(), 0) + 1;
  for (const s of result.steps) if (!depth.has(s.id)) depth.set(s.id, last);

  const W = 200;
  const H = 76;
  const GX = 56;
  const GY = 80;
  const layers = new Map<number, string[]>();
  for (const s of result.steps) {
    const d = depth.get(s.id)!;
    layers.set(d, [...(layers.get(d) ?? []), s.id]);
  }
  const widest = Math.max(...[...layers.values()].map((l) => l.length));
  const pos = new Map<string, { x: number; y: number }>();
  for (const [d, ids] of layers) {
    const rowW = ids.length * W + (ids.length - 1) * GX;
    const full = widest * W + (widest - 1) * GX;
    ids.forEach((id, i) =>
      pos.set(id, { x: origin.x + (full - rowW) / 2 + i * (W + GX), y: origin.y + d * (H + GY) }),
    );
  }

  const out: NewBoardObject[] = [];
  for (const s of result.steps) {
    const p = pos.get(s.id)!;
    const round = s.kind === 'start' || s.kind === 'end';
    const common = {
      x: p.x,
      y: p.y,
      width: W,
      height: H,
      fill: s.kind === 'decision' ? '#fde68a' : 'transparent',
      stroke: DEFAULT_STYLE.stroke,
      strokeWidth: 2,
    };
    out.push(
      round
        ? { type: 'ellipse', ...common }
        : { type: 'rectangle', ...common, radius: s.kind === 'decision' ? 0 : 12 },
    );
    const label = s.label.length > 40 ? `${s.label.slice(0, 39)}…` : s.label;
    const m = measureText(label, 17, 600);
    out.push({
      type: 'text',
      x: p.x + (W - Math.min(m.width, W - 16)) / 2,
      y: p.y + (H - m.height) / 2,
      width: Math.min(m.width, W - 16),
      height: m.height,
      text: label,
      fontSize: 17,
      // Decision fill is a light yellow, so its label must be dark whatever the theme.
      color: s.kind === 'decision' ? '#1f2430' : DEFAULT_STYLE.textColor,
    });
  }
  for (const s of result.steps)
    for (const n of s.next) {
      const a = pos.get(s.id)!;
      const b = pos.get(n)!;
      const sameRow = depth.get(s.id) === depth.get(n);
      const x1 = sameRow ? a.x + (b.x > a.x ? W : 0) : a.x + W / 2;
      const y1 = sameRow ? a.y + H / 2 : a.y + H;
      const x2 = sameRow ? b.x + (b.x > a.x ? 0 : W) : b.x + W / 2;
      const y2 = sameRow ? b.y + H / 2 : b.y;
      out.push({
        type: 'arrow',
        x: x1,
        y: y1,
        dx: x2 - x1,
        dy: y2 - y1,
        stroke: DEFAULT_STYLE.stroke,
        strokeWidth: 2,
      });
    }
  return out;
}

export function addAll(doc: BoardDoc, objects: readonly NewBoardObject[]): void {
  doc.beginGesture();
  try {
    for (const o of objects) doc.add(o);
  } finally {
    doc.endGesture();
  }
}
