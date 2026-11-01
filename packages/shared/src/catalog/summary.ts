import { z } from 'zod';
import type { Template } from '../templates';
import { CATEGORY_IDS, templateSchema } from '../templates';
import { CATALOG_EDITORS, COLLECTION_IDS } from './collections';

/**
 * Compact preview geometry stored next to each catalogue record so list pages can draw a
 * thumbnail without downloading template content. Each item is [kind, x, y, w, h, colour]:
 * kind 0 = filled rectangle, 1 = ellipse, 2 = line, 3 = text/sticky block (drawn as a bar or real
 * headline text), 4/5 = outlined rectangle/ellipse, 6/7 = gradient rectangle/ellipse (the gradient
 * string follows the fallback colour, then an optional corner radius), 8 = picture (an `art:` or
 * embedded-raster reference follows the placeholder colour, then an optional corner radius).
 */
export const thumbSchema = z.object({
  w: z.number().positive().max(10_000),
  h: z.number().positive().max(10_000),
  bg: z.string().max(32),
  items: z
    .array(
      z
        .tuple([
          z.number().int().min(0).max(8),
          z.number(),
          z.number(),
          z.number(),
          z.number(),
          z.string().max(32),
        ])
        .rest(z.union([z.string().max(200), z.number()])),
    )
    .max(120),
});
export type Thumb = z.infer<typeof thumbSchema>;

export const templateSummarySchema = z.object({
  id: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.enum(CATEGORY_IDS),
  collection: z.enum(COLLECTION_IDS),
  editor: z.enum(CATALOG_EDITORS),
  tags: z.array(z.string()),
  pageLabel: z.string().nullable(),
  slideCount: z.number().int().nullable(),
  objectCount: z.number().int(),
  thumb: thumbSchema,
  /** Hand-composed showcase templates (as opposed to the generated catalogue). */
  flagship: z.boolean().default(false),
});
export type TemplateSummary = z.infer<typeof templateSummarySchema>;

export const listTemplatesQuerySchema = z.object({
  q: z.string().trim().max(80).optional(),
  collection: z.enum(COLLECTION_IDS).optional(),
  category: z.enum(CATEGORY_IDS).optional(),
  editor: z.enum(CATALOG_EDITORS).optional(),
  flagship: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(60).default(24),
});
export type ListTemplatesQuery = z.infer<typeof listTemplatesQuerySchema>;

export interface TemplatePage {
  items: TemplateSummary[];
  total: number;
  page: number;
  limit: number;
  pageCount: number;
}

/** Build the thumbnail geometry for a template (first page or first slide). */
export function buildThumb(t: Template): Thumb {
  const objs =
    t.content.editor === 'presentation'
      ? (t.content.slides[0]?.objects ?? [])
      : t.content.editor === 'whiteboard' || t.content.editor === 'design'
        ? t.content.objects
        : [];
  const items: Thumb['items'] = [];
  let w = t.page?.width ?? 0;
  let h = t.page?.height ?? 0;
  const r = (n: number) => Math.round(n);
  const bounds = { x: 0, y: 0 };
  if (!t.page) {
    // whiteboards have no page: fit to content bounds
    let minX = Infinity,
      minY = Infinity,
      maxX = -Infinity,
      maxY = -Infinity;
    for (const o of objs) {
      const ox = o.x,
        oy = o.y;
      const ex = ox + ('width' in o ? o.width : 'dx' in o ? o.dx : 0);
      const ey = oy + ('height' in o ? o.height : 'dy' in o ? o.dy : 0);
      minX = Math.min(minX, ox, ex);
      minY = Math.min(minY, oy, ey);
      maxX = Math.max(maxX, ox, ex);
      maxY = Math.max(maxY, oy, ey);
    }
    if (!Number.isFinite(minX)) {
      minX = 0;
      minY = 0;
      maxX = 800;
      maxY = 600;
    }
    bounds.x = minX - 20;
    bounds.y = minY - 20;
    w = maxX - minX + 40;
    h = maxY - minY + 40;
  }
  for (const o of objs) {
    if (items.length >= 120) break;
    const x = r(o.x - bounds.x),
      y = r(o.y - bounds.y);
    const clear = (v: string) => v === 'transparent' || v === 'none';
    const stroke = (v: string) => (v === 'auto' ? t.theme.ink : v);
    if (o.type === 'image') {
      items.push([8, x, y, r(o.width), r(o.height), '#808090', o.src, r(o.radius ?? 0)]);
    } else if (o.type === 'rectangle' || o.type === 'ellipse') {
      const filled = !clear(o.fill);
      const solid = o.type === 'rectangle' ? 0 : 1;
      if (o.fillGradient) {
        items.push([
          solid === 0 ? 6 : 7,
          x,
          y,
          r(o.width),
          r(o.height),
          o.fill,
          o.fillGradient,
          o.type === 'rectangle' ? r(o.radius ?? 0) : 0,
        ]);
      } else if (filled) items.push([solid, x, y, r(o.width), r(o.height), o.fill]);
      else if (!clear(o.stroke))
        items.push([solid === 0 ? 4 : 5, x, y, r(o.width), r(o.height), stroke(o.stroke)]);
    } else if (o.type === 'line' || o.type === 'arrow')
      items.push([2, x, y, r(o.dx), r(o.dy), stroke(o.stroke)]);
    else if (o.type === 'sticky') items.push([0, x, y, r(o.width), r(o.height), o.color]);
    else if (o.type === 'text' && o.fontSize >= 36) {
      // Headline-size text is kept as real text so the thumbnail reads like the design.
      const ink = o.color === 'auto' ? t.theme.ink : o.color;
      o.text
        .split('\n')
        .slice(0, 3)
        .forEach((line, i) => {
          const text = line.trim().slice(0, 28);
          if (!text) return;
          const w = Math.min(o.width, Math.round(text.length * o.fontSize * 0.56));
          items.push([
            3,
            x,
            y + Math.round(i * o.fontSize * 1.3),
            w,
            Math.round(o.fontSize * 1.2),
            ink,
            text,
            o.fontSize,
          ]);
        });
    } else if (o.type === 'text')
      items.push([
        3,
        x,
        y,
        r(o.width),
        r(Math.min(o.height, o.fontSize * 1.2)),
        o.color === 'auto' ? t.theme.ink : o.color,
      ]);
  }
  return {
    w: Math.max(1, r(w)),
    h: Math.max(1, r(h)),
    bg: t.page?.background ?? t.theme.background,
    items,
  };
}

export const templatePageSchema = z.object({
  items: z.array(templateSummarySchema),
  total: z.number().int().min(0),
  page: z.number().int().min(1),
  limit: z.number().int().min(1),
  pageCount: z.number().int().min(1),
});

export const templateDetailSchema = z.object({
  summary: templateSummarySchema,
  template: templateSchema,
});
export type TemplateDetail = z.infer<typeof templateDetailSchema>;
