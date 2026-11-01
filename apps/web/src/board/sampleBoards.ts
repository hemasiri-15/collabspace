import type { BoardDoc } from '@collabspace/collaboration';
import { measureText } from '../canvas/text';

export interface SampleBoard {
  id: string;
  title: string;
  description: string;
  build: (doc: BoardDoc) => void;
}

const STICKY = {
  yellow: '#fde68a',
  mint: '#a7f3d0',
  pink: '#fbcfe8',
  blue: '#bfdbfe',
  violet: '#ddd6fe',
} as const;
const INK = '#e6e9ef';
const MUTED = '#7d8798';

interface Node {
  x: number;
  y: number;
  w: number;
  h: number;
}

function node(
  doc: BoardDoc,
  at: Node,
  label: string,
  opts: { fill?: string; stroke?: string; sub?: string } = {},
): Node {
  doc.add({
    type: 'rectangle',
    x: at.x,
    y: at.y,
    width: at.w,
    height: at.h,
    fill: opts.fill ?? '#171c26',
    stroke: opts.stroke ?? '#3b4558',
    strokeWidth: 2,
    radius: 12,
  });
  centeredText(doc, at, label, 18, INK, opts.sub ? -9 : 0);
  if (opts.sub) centeredText(doc, at, opts.sub, 13, MUTED, 15);
  return at;
}

function centeredText(
  doc: BoardDoc,
  box: Node,
  text: string,
  fontSize: number,
  color: string,
  dy = 0,
) {
  const m = measureText(text, fontSize);
  doc.add({
    type: 'text',
    x: box.x + (box.w - m.width) / 2,
    y: box.y + (box.h - m.height) / 2 + dy,
    width: m.width,
    height: m.height,
    text,
    fontSize,
    color,
  });
}

/** Arrow between box edges, aiming from centre to centre. */
function connect(doc: BoardDoc, a: Node, b: Node, color = '#5b6678'): void {
  const ac = { x: a.x + a.w / 2, y: a.y + a.h / 2 };
  const bc = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
  const dx = bc.x - ac.x;
  const dy = bc.y - ac.y;
  const edge = (n: Node) =>
    Math.min(n.w / 2 / Math.max(Math.abs(dx), 1e-6), n.h / 2 / Math.max(Math.abs(dy), 1e-6));
  const gap = 6;
  const len = Math.hypot(dx, dy);
  const ta = edge(a) + gap / len;
  const tb = 1 - edge(b) - gap / len;
  doc.add({
    type: 'arrow',
    x: ac.x + dx * ta,
    y: ac.y + dy * ta,
    dx: dx * (tb - ta),
    dy: dy * (tb - ta),
    stroke: color,
    strokeWidth: 2.5,
  });
}

function sticky(doc: BoardDoc, x: number, y: number, text: string, color: string) {
  doc.add({ type: 'sticky', x, y, width: 170, height: 130, text, fontSize: 17, color });
}

function title(doc: BoardDoc, x: number, y: number, text: string, size = 26) {
  const m = measureText(text, size, 600);
  doc.add({
    type: 'text',
    x,
    y,
    width: m.width,
    height: m.height,
    text,
    fontSize: size,
    color: MUTED,
  });
}

const welcome: SampleBoard = {
  id: 'welcome',
  title: 'Welcome tour',
  description: 'Shapes, sticky notes, arrows and freehand ink on an infinite canvas.',
  build(doc) {
    title(doc, 0, -70, 'Welcome to CollabSpace');
    doc.add({
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 260,
      height: 150,
      fill: '#12303a',
      stroke: '#5eead4',
      strokeWidth: 3,
      radius: 16,
    });
    doc.add({
      type: 'ellipse',
      x: 360,
      y: 10,
      width: 200,
      height: 130,
      fill: '#2a2147',
      stroke: '#a78bfa',
      strokeWidth: 3,
    });
    centeredText(doc, { x: 0, y: 0, w: 260, h: 150 }, 'Rectangle', 22, INK);
    centeredText(doc, { x: 360, y: 10, w: 200, h: 130 }, 'Ellipse', 22, INK);
    doc.add({ type: 'arrow', x: 272, y: 75, dx: 76, dy: 0, stroke: '#8b95a7', strokeWidth: 3 });
    sticky(doc, 20, 230, 'Pan with the hand tool, space + drag, or two fingers', STICKY.yellow);
    sticky(doc, 220, 250, 'Ctrl/Cmd + scroll to zoom at the cursor', STICKY.mint);
    sticky(doc, 420, 230, 'Shapes and notes are objects, not pixels', STICKY.pink);
    const wave: number[] = [];
    for (let i = 0; i <= 40; i++) wave.push(i * 8, Math.sin(i / 3.2) * 26);
    doc.add({ type: 'freehand', x: 620, y: 80, points: wave, stroke: '#fb7185', strokeWidth: 5 });
    doc.add({ type: 'line', x: 620, y: 150, dx: 330, dy: 0, stroke: '#3b4558', strokeWidth: 2 });
  },
};

const checkout: SampleBoard = {
  id: 'checkout-architecture',
  title: 'Checkout architecture',
  description: 'A service diagram: gateway, three services, a queue and a database.',
  build(doc) {
    title(doc, 0, -70, 'Checkout: request flow');
    const client = node(doc, { x: 0, y: 140, w: 150, h: 72 }, 'Web client');
    const gateway = node(doc, { x: 230, y: 140, w: 170, h: 72 }, 'API gateway', {
      stroke: '#5eead4',
      fill: '#12303a',
    });
    const orders = node(doc, { x: 500, y: 20, w: 170, h: 78 }, 'Orders', { sub: 'service' });
    const payments = node(doc, { x: 500, y: 140, w: 170, h: 78 }, 'Payments', {
      sub: 'service',
      stroke: '#a78bfa',
      fill: '#2a2147',
    });
    const inventory = node(doc, { x: 500, y: 260, w: 170, h: 78 }, 'Inventory', { sub: 'service' });
    const queue = node(doc, { x: 770, y: 20, w: 170, h: 78 }, 'Event queue', {
      sub: 'async',
      stroke: '#fbbf24',
      fill: '#33290f',
    });
    const db = node(doc, { x: 770, y: 200, w: 170, h: 78 }, 'PostgreSQL', {
      sub: 'database',
      stroke: '#60a5fa',
      fill: '#0f2540',
    });
    connect(doc, client, gateway);
    connect(doc, gateway, orders);
    connect(doc, gateway, payments);
    connect(doc, gateway, inventory);
    connect(doc, orders, queue);
    connect(doc, payments, db);
    connect(doc, inventory, db);
  },
};

const retro: SampleBoard = {
  id: 'sprint-retro',
  title: 'Sprint retro',
  description: 'A brainstorming board with sticky notes grouped into three columns.',
  build(doc) {
    const cols: Array<[string, string, string[], string]> = [
      [
        'Went well',
        '#5eead4',
        ['Shipped the canvas engine', 'Pairing sessions helped'],
        STICKY.mint,
      ],
      ['Could improve', '#fb7185', ['Flaky reconnect tests', 'Docs lag behind code'], STICKY.pink],
      ['Actions', '#fbbf24', ['Add reconnect e2e test', 'Write sync protocol doc'], STICKY.yellow],
    ];
    cols.forEach(([name, stroke, notes, color], i) => {
      const x = i * 260;
      doc.add({
        type: 'rectangle',
        x,
        y: 0,
        width: 240,
        height: 420,
        fill: 'transparent',
        stroke,
        strokeWidth: 2,
        radius: 14,
      });
      const m = measureText(name, 20, 600);
      doc.add({
        type: 'text',
        x: x + (240 - m.width) / 2,
        y: 18,
        width: m.width,
        height: m.height,
        text: name,
        fontSize: 20,
        color: stroke,
      });
      notes.forEach((text, j) => sticky(doc, x + 35, 70 + j * 150, text, color));
    });
    title(doc, 0, -70, 'Sprint retro');
  },
};

export const SAMPLE_BOARDS: readonly SampleBoard[] = [welcome, checkout, retro];

export const BLANK_BOARD: SampleBoard = {
  id: 'blank',
  title: 'Untitled board',
  description: 'An empty canvas.',
  build() {},
};

export function findBoard(id: string): SampleBoard | undefined {
  return id === BLANK_BOARD.id ? BLANK_BOARD : SAMPLE_BOARDS.find((b) => b.id === id);
}
