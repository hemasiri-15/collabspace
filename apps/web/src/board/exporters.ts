import type { BoardObject } from '@collabspace/shared';
import { objectBounds, unionBounds } from '../canvas/geometry';
import { resolveColor } from '../canvas/palette';
import { FONT_FAMILY, LINE_HEIGHT, measureLine, wrapLines } from '../canvas/text';

export const JSON_FORMAT = 'collabspace-board';
export const JSON_VERSION = 1;

export interface ExportMeta {
  title?: string;
  exportedAt?: Date;
}

/** Full-fidelity export: every object exactly as stored, in paint order. */
export function exportBoardJson(objects: readonly BoardObject[], meta: ExportMeta = {}): string {
  return JSON.stringify(
    {
      format: JSON_FORMAT,
      version: JSON_VERSION,
      title: meta.title ?? 'Untitled board',
      exportedAt: (meta.exportedAt ?? new Date()).toISOString(),
      objects,
    },
    null,
    2,
  );
}

export interface SvgOptions {
  /** Colours for `auto` (ink) and an optional solid background. Omit background for transparency. */
  ink: string;
  background?: string;
  padding?: number;
}

export function escapeXml(value: string): string {
  return (
    value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&apos;')
      // Characters that are illegal in XML 1.0 would make the whole file unparseable.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
  );
}

const num = (n: number): string => (Number.isFinite(n) ? String(Math.round(n * 100) / 100) : '0');

/**
 * Standalone SVG of the board. Text is real <text> (selectable, searchable), colours are resolved
 * to concrete values, and every dynamic value is escaped, since board data may come from other
 * users in later stages.
 */
export function exportBoardSvg(objects: readonly BoardObject[], options: SvgOptions): string {
  const padding = options.padding ?? 40;
  const bounds = unionBounds(objects.map(objectBounds)) ?? { x: 0, y: 0, width: 240, height: 120 };
  const x = bounds.x - padding;
  const y = bounds.y - padding;
  const width = Math.max(1, bounds.width + padding * 2);
  const height = Math.max(1, bounds.height + padding * 2);
  const ink = options.ink;

  const body = objects.map((o) => svgObject(o, ink)).join('\n  ');
  const bg = options.background
    ? `\n  <rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${escapeXml(options.background)}"/>`
    : '';

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${num(x)} ${num(y)} ${num(width)} ${num(height)}" width="${num(width)}" height="${num(height)}">`,
    `  <title>CollabSpace board</title>${bg}`,
    `  ${body}`,
    `</svg>`,
    '',
  ].join('\n');
}

function paintAttrs(
  fill: string | undefined,
  stroke: string,
  strokeWidth: number,
  ink: string,
): string {
  const f =
    fill === undefined || fill === 'transparent' || fill === 'none' || fill === ''
      ? 'none'
      : resolveColor(fill, ink);
  const s = strokeWidth > 0 && stroke !== 'transparent' ? resolveColor(stroke, ink) : 'none';
  return `fill="${escapeXml(f)}" stroke="${escapeXml(s)}" stroke-width="${num(strokeWidth)}"`;
}

function textElement(
  lines: readonly string[],
  x: number,
  y: number,
  fontSize: number,
  color: string,
): string {
  const tspans = lines
    .map(
      (line, i) =>
        `<tspan x="${num(x)}" y="${num(y + fontSize * 0.85 + i * fontSize * LINE_HEIGHT)}">${escapeXml(line) || ' '}</tspan>`,
    )
    .join('');
  return `<text font-family="${escapeXml(FONT_FAMILY)}" font-size="${num(fontSize)}" font-weight="500" fill="${escapeXml(color)}" xml:space="preserve">${tspans}</text>`;
}

function svgObject(o: BoardObject, ink: string): string {
  const id = `data-id="${escapeXml(o.id)}"`;
  switch (o.type) {
    case 'rectangle':
      return `<rect ${id} x="${num(o.x)}" y="${num(o.y)}" width="${num(o.width)}" height="${num(o.height)}"${o.radius ? ` rx="${num(o.radius)}"` : ''} ${paintAttrs(o.fill, o.stroke, o.strokeWidth, ink)}/>`;
    case 'ellipse':
      return `<ellipse ${id} cx="${num(o.x + o.width / 2)}" cy="${num(o.y + o.height / 2)}" rx="${num(o.width / 2)}" ry="${num(o.height / 2)}" ${paintAttrs(o.fill, o.stroke, o.strokeWidth, ink)}/>`;
    case 'line':
    case 'arrow': {
      const stroke = escapeXml(resolveColor(o.stroke, ink));
      const x2 = o.x + o.dx;
      const y2 = o.y + o.dy;
      const line = `<line x1="${num(o.x)}" y1="${num(o.y)}" x2="${num(x2)}" y2="${num(y2)}" stroke="${stroke}" stroke-width="${num(o.strokeWidth)}" stroke-linecap="round"/>`;
      if (o.type === 'line' || (o.dx === 0 && o.dy === 0)) return `<g ${id}>${line}</g>`;
      const angle = Math.atan2(o.dy, o.dx);
      const len = Math.max(10, o.strokeWidth * 4.5);
      const p = (a: number) =>
        `${num(x2 - len * Math.cos(angle + a))},${num(y2 - len * Math.sin(angle + a))}`;
      return `<g ${id}>${line}<polyline points="${p(-0.45)} ${num(x2)},${num(y2)} ${p(0.45)}" fill="none" stroke="${stroke}" stroke-width="${num(o.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"/></g>`;
    }
    case 'freehand': {
      const stroke = escapeXml(resolveColor(o.stroke, ink));
      const pts = o.points;
      if (pts.length < 4) {
        return `<circle ${id} cx="${num(o.x + (pts[0] ?? 0))}" cy="${num(o.y + (pts[1] ?? 0))}" r="${num(o.strokeWidth / 2)}" fill="${stroke}"/>`;
      }
      // Same midpoint-quadratic smoothing as the canvas renderer.
      let d = `M${num(o.x + pts[0]!)} ${num(o.y + pts[1]!)}`;
      for (let i = 2; i + 3 < pts.length; i += 2) {
        const mx = (pts[i]! + pts[i + 2]!) / 2;
        const my = (pts[i + 1]! + pts[i + 3]!) / 2;
        d += ` Q${num(o.x + pts[i]!)} ${num(o.y + pts[i + 1]!)} ${num(o.x + mx)} ${num(o.y + my)}`;
      }
      d += ` L${num(o.x + pts[pts.length - 2]!)} ${num(o.y + pts[pts.length - 1]!)}`;
      return `<path ${id} d="${d}" fill="none" stroke="${stroke}" stroke-width="${num(o.strokeWidth)}" stroke-linecap="round" stroke-linejoin="round"/>`;
    }
    case 'text':
      return `<g ${id}>${textElement(o.text.split('\n'), o.x, o.y, o.fontSize, resolveColor(o.color, ink))}</g>`;
    case 'sticky': {
      const pad = 14;
      const lines = wrapLines(
        (s) => measureLine(s, o.fontSize),
        o.text,
        Math.max(10, o.width - pad * 2),
      );
      const maxLines = Math.max(1, Math.floor((o.height - pad * 2) / (o.fontSize * LINE_HEIGHT)));
      return `<g ${id}><rect x="${num(o.x)}" y="${num(o.y)}" width="${num(o.width)}" height="${num(o.height)}" rx="6" fill="${escapeXml(o.color)}"/>${textElement(lines.slice(0, maxLines), o.x + pad, o.y + pad, o.fontSize, '#1f2430')}</g>`;
    }
  }
}

/** A safe file name stem from a board title. */
export function slugify(title: string): string {
  const slug = title
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'board';
}
