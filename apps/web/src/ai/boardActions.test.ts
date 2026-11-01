import { describe, expect, it } from 'vitest';
import type { BoardObject, FlowchartResult } from '@collabspace/shared';
import { flowchartObjects, planClusters, selectionItems } from './boardActions';

const sticky = (id: string, x: number, y: number, text = id): BoardObject => ({
  id,
  z: 1,
  type: 'sticky',
  x,
  y,
  width: 170,
  height: 130,
  text,
  fontSize: 17,
  color: '#fde68a',
});

describe('selectionItems', () => {
  it('keeps only text-bearing objects and bounds their text', () => {
    const rect: BoardObject = {
      id: 'r',
      z: 1,
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 5,
      height: 5,
      fill: 'transparent',
      stroke: 'auto',
      strokeWidth: 1,
    };
    const items = selectionItems([
      sticky('a', 0, 0, 'x'.repeat(500)),
      rect,
      sticky('b', 0, 0, '   '),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]!.text).toHaveLength(200);
  });
});

describe('planClusters', () => {
  it('lays groups out as non-overlapping columns with headings and moves only positions', () => {
    const sel = [sticky('a', 0, 0), sticky('b', 200, 0), sticky('c', 400, 0), sticky('d', 600, 0)];
    const plan = planClusters(sel, {
      clusters: [
        { title: 'One', itemIds: ['a', 'c'] },
        { title: 'Two', itemIds: ['b'] },
      ],
    });
    expect(plan.headings.map((h) => (h.type === 'text' ? h.text : ''))).toEqual(['One', 'Two']);
    const move = Object.fromEntries(plan.moves);
    expect(move.a!.x).toBe(move.c!.x);
    expect(move.c!.y).toBeGreaterThan(move.a!.y + 130);
    expect(move.b!.x).toBeGreaterThan(move.a!.x + 170);
    expect(plan.moves.find(([id]) => id === 'd')).toBeUndefined(); // ungrouped note stays put
    expect(move.a!.x).toBeGreaterThan(770); // columns go clear of the notes left in place
  });
});

describe('flowchartObjects', () => {
  const result: FlowchartResult = {
    steps: [
      { id: 's1', label: 'Start', kind: 'start', next: ['s2'] },
      { id: 's2', label: 'Ok?', kind: 'decision', next: ['s3', 's4'] },
      { id: 's3', label: 'Yes path', kind: 'step', next: ['s5'] },
      { id: 's4', label: 'No path', kind: 'step', next: ['s5'] },
      { id: 's5', label: 'End', kind: 'end', next: [] },
    ],
  };
  it('emits a shape and label per step and an arrow per link, with no overlaps', () => {
    const objs = flowchartObjects(result, { x: 0, y: 0 });
    expect(objs.filter((o) => o.type === 'arrow')).toHaveLength(5);
    const shapes = objs.filter((o) => o.type === 'rectangle' || o.type === 'ellipse');
    expect(shapes).toHaveLength(5);
    for (const a of shapes)
      for (const b of shapes) {
        if (a === b || !('width' in a) || !('width' in b)) continue;
        const overlap =
          a.x < b.x + b.width &&
          b.x < a.x + a.width &&
          a.y < b.y + b.height &&
          b.y < a.y + a.height;
        expect(overlap).toBe(false);
      }
  });
  it('keeps unreachable steps instead of dropping them', () => {
    const odd: FlowchartResult = {
      steps: [
        { id: 's1', label: 'A', kind: 'step', next: [] },
        { id: 's2', label: 'B', kind: 'step', next: [] },
      ],
    };
    expect(
      flowchartObjects(odd, { x: 0, y: 0 }).filter((o) => o.type === 'rectangle'),
    ).toHaveLength(2);
  });
});
