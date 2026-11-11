import {
  contrastInk,
  linearGradientLine,
  parseGradient,
  renderArtSvg,
  type BoardObject,
  type PageSpec,
} from '@collabspace/shared';
import { objectBounds, unionBounds } from '../canvas/geometry';
import { frameCentre, frameOf, opacityOf, rotationOf } from '../canvas/rotation';
import { resolveColor } from '../canvas/palette';
import { FONT_FAMILY, LINE_HEIGHT, measureLine, wrapLines } from '../canvas/text';

export const JSON_FORMAT = 'collabspace-board';
export const JSON_VERSION = 1;

export interface ExportSlide {
  id: string;
  objects: readonly BoardObject[];
}

export interface ExportMeta {
  /** Designs and decks: the page they are drawn on. */
  page?: PageSpec | null;
  /** Decks: every slide in order. When present, `objects` is omitted from the file. */
  slides?: readonly ExportSlide[];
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
      // Whiteboards keep the original shape. Designs add `page`; decks add `page` and `slides`.
      ...(meta.page ? { page: meta.page } : {}),
      ...(meta.slides ? { slides: meta.slides } : { objects }),
    },
    null,
    2,
  );
}

export interface SvgOptions {
  /** Designs and slides: export exactly this page (its size, its background) instead of the content bounds. */
  page?: PageSpec | null;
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
  const page = options.page ?? null;
  const padding = options.padding ?? 40;
  const bounds = unionBounds(objects.map(objectBounds)) ?? { x: 0, y: 0, width: 240, height: 120 };
  const x = page ? 0 : bounds.x - padding;
  const y = page ? 0 : bounds.y - padding;
  const width = page ? page.width : Math.max(1, bounds.width + padding * 2);
  const height = page ? page.height : Math.max(1, bounds.height + padding * 2);
  const ink = page ? contrastInk(page.background) : options.ink;
  const background = page ? page.background : options.background;

  const body = objects.map((o) => svgObject(o, ink)).join('\n  ');
  const bg = background
    ? `\n  <rect x="${num(x)}" y="${num(y)}" width="${num(width)}" height="${num(height)}" fill="${escapeXml(background!)}"/>`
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

const safeId = (value: string): string => value.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40) || 'x';

/**
 * Gradient definition for a shape plus the paint reference that uses it, or null when the shape has
 * no (valid) gradient. Uses the same geometry as the canvas renderer.
 */
function gradientPaint(
  objectId: string,
  value: string | undefined,
  x: number,
  y: number,
  width: number,
  height: number,
): { def: string; ref: string } | null {
  const g = value ? parseGradient(value) : null;
  if (!g || width <= 0 || height <= 0) return null;
  const gid = `grad-${safeId(objectId)}`;
  const stops = g.stops
    .map((s) => `<stop offset="${num(s.at)}" stop-color="${escapeXml(s.color)}"/>`)
    .join('');
  if (g.kind === 'radial') {
    const cx = x + width / 2;
    const cy = y + height / 2;
    return {
      def: `<defs><radialGradient id="${gid}" gradientUnits="userSpaceOnUse" cx="${num(cx)}" cy="${num(cy)}" r="${num(Math.max(width, height) / 2)}">${stops}</radialGradient></defs>`,
      ref: `url(#${gid})`,
    };
  }
  const l = linearGradientLine(g.angle, x, y, width, height);
  return {
    def: `<defs><linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${num(l.x1)}" y1="${num(l.y1)}" x2="${num(l.x2)}" y2="${num(l.y2)}">${stops}</linearGradient></defs>`,
    ref: `url(#${gid})`,
  };
}

/** Exports show the card frame and title; the live preview is a screen-only feature. */
function svgProjectRef(o: Extract<BoardObject, { type: 'projectRef' }>, ink: string): string {
  const id = `data-id="${escapeXml(o.id)}"`;
  const color = escapeXml(ink);
  return `<g ${id}><title>${escapeXml(o.title)}</title><rect x="${num(o.x)}" y="${num(o.y)}" width="${num(o.width)}" height="${num(o.height)}" rx="12" fill="none" stroke="${color}" stroke-opacity="0.5" stroke-width="2"/><text x="${num(o.x + 16)}" y="${num(o.y + 30)}" font-family="${escapeXml(FONT_FAMILY)}" font-size="18" font-weight="600" fill="${color}">${escapeXml(o.title)}</text></g>`;
}

function svgImage(o: Extract<BoardObject, { type: 'image' }>): string {
  const id = `data-id="${escapeXml(o.id)}"`;
  const title = o.alt ? `<title>${escapeXml(o.alt)}</title>` : '';
  const clipId = `clip-${safeId(o.id)}`;
  const clip = o.radius
    ? `<clipPath id="${clipId}"><rect x="${num(o.x)}" y="${num(o.y)}" width="${num(o.width)}" height="${num(o.height)}" rx="${num(o.radius)}"/></clipPath>`
    : '';
  const clipAttr = o.radius ? ` clip-path="url(#${clipId})"` : '';
  if (o.src.startsWith('art:')) {
    const art = renderArtSvg(o.src, o.width, o.height, safeId(o.id));
    if (!art) return `<g ${id}/>`;
    const inner = art.replace(
      '<svg ',
      `<svg x="${num(o.x)}" y="${num(o.y)}" width="${num(o.width)}" height="${num(o.height)}" `,
    );
    // The width/height attributes written by the generator come first; drop that duplicate pair.
    const sized = inner.replace(
      / width="\d+" height="\d+" preserveAspectRatio/,
      ' preserveAspectRatio',
    );
    return `<g ${id}${clipAttr}>${title}${clip}${sized}</g>`;
  }
  const fit = (o.fit ?? 'cover') === 'cover' ? 'xMidYMid slice' : 'xMidYMid meet';
  return `<g ${id}${clipAttr}>${title}${clip}<image x="${num(o.x)}" y="${num(o.y)}" width="${num(o.width)}" height="${num(o.height)}" preserveAspectRatio="${fit}" href="${escapeXml(o.src)}"/></g>`;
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

/** More precision than `num` for angles and opacity, which are not coordinates. */
const num4 = (n: number): string => (Number.isFinite(n) ? String(Math.round(n * 1e4) / 1e4) : '0');

/**
 * One object, with its optional rotation and opacity. Both go on a wrapping group, so the opacity
 * applies to the object as a whole (a group, as in the canvas renderer's offscreen layer) and the
 * rotation turns everything it contains, gradients and clips included, about the centre of the
 * object's frame: `rotate(deg cx cy)` is the same map as the renderer's translate, rotate,
 * translate back. An object with neither is returned exactly as before.
 */
function svgObject(o: BoardObject, ink: string): string {
  const inner = svgObjectPlain(o, ink);
  const deg = rotationOf(o);
  const alpha = opacityOf(o);
  if (deg === 0 && alpha === 1) return inner;
  const c = frameCentre(frameOf(o)!);
  const transform = deg !== 0 ? ` transform="rotate(${num4(deg)} ${num4(c.x)} ${num4(c.y)})"` : '';
  const opacity = alpha < 1 ? ` opacity="${num4(alpha)}"` : '';
  return `<g${transform}${opacity}>${inner}</g>`;
}

function svgObjectPlain(o: BoardObject, ink: string): string {
  const id = `data-id="${escapeXml(o.id)}"`;
  switch (o.type) {
    case 'rectangle': {
      const grad = gradientPaint(o.id, o.fillGradient, o.x, o.y, o.width, o.height);
      const attrs = paintAttrs(grad ? grad.ref : o.fill, o.stroke, o.strokeWidth, ink);
      return `${grad ? grad.def : ''}<rect ${id} x="${num(o.x)}" y="${num(o.y)}" width="${num(o.width)}" height="${num(o.height)}"${o.radius ? ` rx="${num(o.radius)}"` : ''} ${attrs}/>`;
    }
    case 'ellipse': {
      const grad = gradientPaint(o.id, o.fillGradient, o.x, o.y, o.width, o.height);
      const attrs = paintAttrs(grad ? grad.ref : o.fill, o.stroke, o.strokeWidth, ink);
      return `${grad ? grad.def : ''}<ellipse ${id} cx="${num(o.x + o.width / 2)}" cy="${num(o.y + o.height / 2)}" rx="${num(o.width / 2)}" ry="${num(o.height / 2)}" ${attrs}/>`;
    }
    case 'image':
      return svgImage(o);
    case 'projectRef':
      return svgProjectRef(o, ink);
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
