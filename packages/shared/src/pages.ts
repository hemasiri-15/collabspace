import { z } from 'zod';

/**
 * A page is the bounded canvas of a design or a slide: real dimensions in CSS pixels (1 unit = 1px
 * at 100% zoom) and a solid background. Whiteboards have no page.
 */
export const PAGE_LIMITS = { min: 64, max: 8_000 } as const;

const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Expected a #rrggbb colour.');

export const pageSpecSchema = z
  .object({
    width: z.number().int().min(PAGE_LIMITS.min).max(PAGE_LIMITS.max),
    height: z.number().int().min(PAGE_LIMITS.min).max(PAGE_LIMITS.max),
    background: hex,
    /** Human label, e.g. "Instagram post". Informational only. */
    label: z.string().trim().max(60).optional(),
  })
  .strict();
export type PageSpec = z.infer<typeof pageSpecSchema>;

export function parsePageSpec(raw: unknown): PageSpec | null {
  const r = pageSpecSchema.safeParse(raw);
  return r.success ? r.data : null;
}

export interface PagePreset {
  id: string;
  label: string;
  width: number;
  height: number;
  /** Where it is typically used. */
  note: string;
}

/** Design presets. Sizes are the commonly published pixel dimensions for each format. */
export const DESIGN_PRESETS: readonly PagePreset[] = [
  {
    id: 'instagram-post',
    label: 'Instagram post',
    width: 1080,
    height: 1080,
    note: 'Square, 1080 × 1080',
  },
  {
    id: 'instagram-story',
    label: 'Story / vertical video',
    width: 1080,
    height: 1920,
    note: '9:16, 1080 × 1920',
  },
  {
    id: 'poster-a3',
    label: 'Poster (A3 portrait)',
    width: 1123,
    height: 1587,
    note: 'A3 at 96 dpi',
  },
  { id: 'flyer-a4', label: 'Flyer / A4 page', width: 794, height: 1123, note: 'A4 at 96 dpi' },
  {
    id: 'invitation',
    label: 'Invitation (5 × 7 in)',
    width: 480,
    height: 672,
    note: '5 × 7 in at 96 dpi',
  },
  {
    id: 'certificate',
    label: 'Certificate (A4 landscape)',
    width: 1123,
    height: 794,
    note: 'A4 landscape at 96 dpi',
  },
  {
    id: 'presentation-16-9',
    label: 'Widescreen 16:9',
    width: 1920,
    height: 1080,
    note: '1920 × 1080',
  },
  { id: 'banner', label: 'Banner (3:1)', width: 1500, height: 500, note: '1500 × 500' },
];

/** Slides are always 16:9. A deck's page size is fixed so every slide matches. */
export const SLIDE_PAGE: PageSpec = {
  width: 1920,
  height: 1080,
  background: '#ffffff',
  label: 'Widescreen 16:9',
};

export const MAX_SLIDES = 100;

/** Black or white, whichever reads better on `background`. Used to resolve the `auto` ink on a page. */
export function contrastInk(background: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(background);
  if (!m) return '#1b2230';
  const n = parseInt(m[1]!, 16);
  const lin = (c: number) => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const l = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return l > 0.4 ? '#1b2230' : '#f5f7fa';
}
