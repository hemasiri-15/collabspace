import type { BoardDoc } from '@collabspace/collaboration';
import { measureText } from '../canvas/text';

/** Light "paper" palette: these templates carry their own page colour so they read in both themes. */
export const PAPER = {
  page: '#faf8f4',
  ink: '#16181d',
  muted: '#5b6272',
  line: '#d9d4c9',
  teal: '#0f766e',
  tealSoft: '#ccfbf1',
  coral: '#e8503a',
  coralSoft: '#fde1db',
  amber: '#f4b740',
  navy: '#17233b',
} as const;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

function text(
  doc: BoardDoc,
  x: number,
  y: number,
  value: string,
  fontSize: number,
  color: string,
  weight = 600,
) {
  const m = measureText(value, fontSize, weight);
  doc.add({ type: 'text', x, y, width: m.width, height: m.height, text: value, fontSize, color });
  return m;
}

function centered(
  doc: BoardDoc,
  box: Box,
  value: string,
  fontSize: number,
  color: string,
  dy = 0,
  weight = 600,
) {
  const m = measureText(value, fontSize, weight);
  doc.add({
    type: 'text',
    x: box.x + (box.w - m.width) / 2,
    y: box.y + (box.h - m.height) / 2 + dy,
    width: m.width,
    height: m.height,
    text: value,
    fontSize,
    color,
  });
}

function page(doc: BoardDoc, w: number, h: number, fill: string = PAPER.page) {
  doc.add({
    type: 'rectangle',
    x: 0,
    y: 0,
    width: w,
    height: h,
    fill,
    stroke: PAPER.line,
    strokeWidth: 2,
    radius: 6,
  });
}

function rect(doc: BoardDoc, b: Box, fill: string, stroke = 'transparent', radius = 0, sw = 2) {
  doc.add({
    type: 'rectangle',
    x: b.x,
    y: b.y,
    width: b.w,
    height: b.h,
    fill,
    stroke,
    strokeWidth: sw,
    radius,
  });
}

/** 16:9 title slide. */
export function buildTitleSlide(doc: BoardDoc) {
  const W = 1280;
  const H = 720;
  page(doc, W, H, PAPER.navy);
  rect(doc, { x: 80, y: 96, w: 72, h: 8 }, PAPER.amber);
  text(doc, 80, 150, 'Your big idea,\nin one clear line', 76, '#ffffff', 700);
  text(
    doc,
    80,
    400,
    'A short supporting sentence that says who it is for\nand why it matters now.',
    28,
    '#b8c2d9',
    500,
  );
  rect(doc, { x: 80, y: 560, w: 220, h: 56 }, PAPER.teal, 'transparent', 28);
  centered(doc, { x: 80, y: 560, w: 220, h: 56 }, 'Presenter name', 22, '#ffffff');
  doc.add({
    type: 'ellipse',
    x: 860,
    y: 140,
    width: 340,
    height: 340,
    fill: PAPER.teal,
    stroke: 'transparent',
    strokeWidth: 2,
  });
  doc.add({
    type: 'ellipse',
    x: 960,
    y: 360,
    width: 240,
    height: 240,
    fill: PAPER.coral,
    stroke: 'transparent',
    strokeWidth: 2,
  });
  text(doc, 80, 660, 'Date · Event · CollabSpace', 18, '#7f8ba6', 500);
}

/** 3:4 event poster. */
export function buildEventPoster(doc: BoardDoc) {
  const W = 720;
  const H = 960;
  page(doc, W, H, PAPER.page);
  rect(doc, { x: 0, y: 0, w: W, h: 420 }, PAPER.coral);
  doc.add({
    type: 'ellipse',
    x: 420,
    y: 70,
    width: 260,
    height: 260,
    fill: PAPER.amber,
    stroke: 'transparent',
    strokeWidth: 2,
  });
  text(doc, 56, 70, 'OPEN\nSTUDIO\nNIGHT', 96, '#ffffff', 800);
  text(doc, 56, 470, 'Friday · 7 PM', 44, PAPER.ink, 700);
  text(
    doc,
    56,
    540,
    'Meet the makers, see work in progress,\nand join a live drawing session.',
    28,
    PAPER.muted,
    500,
  );
  rect(doc, { x: 56, y: 680, w: 608, h: 2 }, PAPER.line);
  text(doc, 56, 710, 'Where', 18, PAPER.coral, 700);
  text(doc, 56, 740, 'Your venue name\n123 Example Street', 26, PAPER.ink, 600);
  text(doc, 400, 710, 'Entry', 18, PAPER.coral, 700);
  text(doc, 400, 740, 'Free · RSVP\ncollabspace.example', 26, PAPER.ink, 600);
  text(
    doc,
    56,
    880,
    'Replace the text, colours and shapes. Everything here is editable.',
    18,
    PAPER.muted,
    500,
  );
}

/** 1:1 social post. */
export function buildSocialSquare(doc: BoardDoc) {
  const S = 800;
  page(doc, S, S, PAPER.tealSoft);
  doc.add({
    type: 'ellipse',
    x: 480,
    y: -60,
    width: 380,
    height: 380,
    fill: PAPER.teal,
    stroke: 'transparent',
    strokeWidth: 2,
  });
  text(doc, 64, 96, 'NEW', 28, PAPER.teal, 800);
  text(doc, 64, 150, 'Announce\nsomething\nworth sharing', 84, PAPER.ink, 800);
  rect(doc, { x: 64, y: 520, w: 300, h: 64 }, PAPER.ink, 'transparent', 32);
  centered(doc, { x: 64, y: 520, w: 300, h: 64 }, 'Learn more →', 26, '#ffffff');
  text(doc, 64, 700, '@yourhandle', 26, PAPER.muted, 600);
}

/** A central idea with six branches. Branch nodes are ordinary editable shapes. */
export function buildMindMap(doc: BoardDoc) {
  const cx = 520;
  const cy = 330;
  const branches: Array<[string, number, number, string, string]> = [
    ['Goals', -400, -210, '#ccfbf1', '#0f766e'],
    ['Audience', 0, -270, '#fde1db', '#e8503a'],
    ['Risks', 400, -210, '#fef3c7', '#b7791f'],
    ['Ideas', -400, 210, '#e0e7ff', '#4f46e5'],
    ['Resources', 0, 270, '#fce7f3', '#be185d'],
    ['Next steps', 400, 210, '#dcfce7', '#15803d'],
  ];
  for (const [label, dx, dy, fill, stroke] of branches) {
    const w = 190;
    const h = 72;
    const bx = cx + dx - w / 2;
    const by = cy + dy - h / 2;
    const ang = Math.atan2(dy, dx);
    // Connector from the edge of the centre node to the edge of the branch node.
    const sx = cx + Math.cos(ang) * 120;
    const sy = cy + Math.sin(ang) * 60;
    const ex = cx + dx - Math.cos(ang) * (Math.abs(dx) > 10 ? 100 : 0);
    const ey = cy + dy - (Math.abs(dx) > 10 ? Math.sin(ang) * 36 : Math.sign(dy) * 40);
    doc.add({
      type: 'line',
      x: sx,
      y: sy,
      dx: ex - sx,
      dy: ey - sy,
      stroke: stroke,
      strokeWidth: 3,
    });
    rect(doc, { x: bx, y: by, w, h }, fill, stroke, 36, 3);
    centered(doc, { x: bx, y: by, w, h }, label, 24, '#16181d');
  }
  doc.add({
    type: 'ellipse',
    x: cx - 130,
    y: cy - 70,
    width: 260,
    height: 140,
    fill: '#16181d',
    stroke: '#16181d',
    strokeWidth: 3,
  });
  centered(doc, { x: cx - 130, y: cy - 70, w: 260, h: 140 }, 'Central\nidea', 30, '#ffffff');
}
