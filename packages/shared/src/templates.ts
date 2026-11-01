import { z } from 'zod';
import { boardObjectSchema, LIMITS, type NewBoardObject } from './objects';
import { MAX_SLIDES } from './pages';

/** Highest template schema this build understands. Newer files are rejected, never half-read. */
export const TEMPLATE_SCHEMA_VERSION = 1;

/** Product discovery categories. These are NOT a claim that an editor exists for each. */
export const CATEGORY_IDS = [
  'whiteboard',
  'presentation',
  'social',
  'poster',
  'invitation',
  'document',
  'resume',
  'study',
  'website',
  'video',
] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export const CATEGORY_LABELS: Record<CategoryId, string> = {
  whiteboard: 'Whiteboards',
  presentation: 'Presentations',
  social: 'Social Media',
  poster: 'Posters',
  invitation: 'Invitations',
  document: 'Documents',
  resume: 'Resumes',
  study: 'Study Materials',
  website: 'Websites',
  video: 'Video',
};

/** Editors a template can target. Only some exist; see compat.ts. */
/**
 * The editor that would open a template's project. `whiteboard`, `design` and `presentation` have
 * editors; the rest are concepts that can only be previewed (see `compat.ts`).
 */
export const EDITOR_KINDS = [
  'whiteboard',
  'design',
  'presentation',
  'document',
  'website',
  'video',
  'image',
] as const;
export type EditorKind = (typeof EDITOR_KINDS)[number];

/** Template objects are board objects WITHOUT identity: ids and z-order are assigned on creation. */
const templateObjectSchema = z.custom<NewBoardObject>((value) => {
  if (typeof value !== 'object' || value === null) return false;
  if ('id' in value || 'z' in value || 'slide' in value) return false;
  return boardObjectSchema.safeParse({ ...value, id: 'template-check', z: 0 }).success;
}, 'Invalid board object (templates must use the real board schema and carry no id/z).');

const slug = z
  .string()
  .min(2)
  .max(64)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, digits and single hyphens.');
const hex = z.string().regex(/^#[0-9a-fA-F]{6}$/, 'Expected a #rrggbb colour.');
const dimension = z.number().int().min(16).max(20_000);

const pageSchema = z.object({
  width: dimension,
  height: dimension,
  label: z.string().min(1).max(40),
  /** Page colour. Designs and presentations fall back to the theme background. */
  background: hex.optional(),
});

const themeSchema = z.object({
  background: hex,
  ink: hex,
  accent: hex,
  /** A CSS font stack for documentation; the editor renders with its own font today. */
  fontFamily: z.string().min(1).max(200).optional(),
});

const assetSchema = z.object({
  id: slug,
  kind: z.enum(['image', 'font', 'icon']),
  src: z.string().min(1).max(500),
  license: z.string().min(1).max(100),
  attribution: z.string().max(300).optional(),
});

const licenseSchema = z.object({
  kind: z.enum(['original', 'cc0', 'cc-by', 'other']),
  attribution: z.string().max(300).optional(),
});

/**
 * What the project contains. The discriminator is the editor that would open it, and each editor
 * has its own document model: a whiteboard is a bag of objects, a design is objects on one page,
 * a presentation is an ordered list of slides, each with its own objects.
 */
const contentSchema = z.discriminatedUnion('editor', [
  z.object({
    editor: z.literal('whiteboard'),
    objects: z.array(templateObjectSchema).min(1).max(2_000),
  }),
  z.object({
    editor: z.literal('design'),
    objects: z.array(templateObjectSchema).min(1).max(2_000),
  }),
  z.object({
    editor: z.literal('presentation'),
    slides: z
      .array(
        z.object({
          objects: z.array(templateObjectSchema).min(1).max(500),
        }),
      )
      .min(1)
      .max(MAX_SLIDES),
  }),
  // Concepts for editors that do not exist yet. `previewObjects` only draws an honest preview.
  z.object({
    editor: z.enum(['document', 'website', 'video', 'image']),
    previewObjects: z.array(templateObjectSchema).min(1).max(500),
    /** Plain-language reason shown to users. */
    note: z.string().min(1).max(300),
  }),
]);

export const templateSchema = z
  .object({
    schemaVersion: z.literal(TEMPLATE_SCHEMA_VERSION),
    id: slug,
    /** Content revision of this template (not the schema version). */
    version: z.number().int().min(1),
    title: z.string().trim().min(1).max(80),
    description: z.string().trim().min(1).max(280),
    category: z.enum(CATEGORY_IDS),
    tags: z.array(z.string().trim().toLowerCase().min(1).max(30)).max(12),
    page: pageSchema.optional(),
    theme: themeSchema,
    content: contentSchema,
    assets: z.array(assetSchema).max(20).default([]),
    license: licenseSchema,
    /** Declared intent for future migrations (e.g. "page-model-v2"). */
    migration: z.object({ from: z.number().int().min(1), note: z.string().max(200) }).optional(),
  })
  .strict()
  .superRefine((t, ctx) => {
    if (objectCount(t) > LIMITS.maxObjectsPerBoard)
      ctx.addIssue({ code: 'custom', message: 'Too many objects.' });
    if ((t.content.editor === 'design' || t.content.editor === 'presentation') && !t.page)
      ctx.addIssue({
        code: 'custom',
        path: ['page'],
        message: `A ${t.content.editor} template must declare its page size.`,
      });
    const ids = new Set<string>();
    for (const a of t.assets) {
      if (ids.has(a.id)) ctx.addIssue({ code: 'custom', message: `Duplicate asset id ${a.id}.` });
      ids.add(a.id);
      if (/^https?:\/\//i.test(a.src))
        ctx.addIssue({ code: 'custom', message: 'Assets must be local, not remote URLs.' });
      if (t.license.kind === 'original' && a.license !== 'original' && !a.attribution)
        ctx.addIssue({ code: 'custom', message: `Asset ${a.id} needs attribution.` });
    }
  });

export type Template = z.infer<typeof templateSchema>;
/** Authoring shape: defaults (like assets) may be omitted. */
export type TemplateInput = z.input<typeof templateSchema>;

export type ParseResult =
  | { ok: true; template: Template }
  | { ok: false; code: 'unsupported_version' | 'invalid'; message: string };

/** Validate one untrusted template. Never throws. */
export function parseTemplate(raw: unknown): ParseResult {
  if (typeof raw === 'object' && raw !== null && 'schemaVersion' in raw) {
    const v = (raw as { schemaVersion: unknown }).schemaVersion;
    if (typeof v === 'number' && v > TEMPLATE_SCHEMA_VERSION) {
      return {
        ok: false,
        code: 'unsupported_version',
        message: `Template schema v${v} is newer than this app supports (v${TEMPLATE_SCHEMA_VERSION}).`,
      };
    }
  }
  const parsed = templateSchema.safeParse(raw);
  if (parsed.success) return { ok: true, template: parsed.data };
  const issue = parsed.error.issues[0];
  const where = issue?.path.length ? ` at ${issue.path.join('.')}` : '';
  return { ok: false, code: 'invalid', message: `${issue?.message ?? 'Invalid template'}${where}` };
}

export interface Library {
  templates: Template[];
  rejected: Array<{ id: string; code: string; message: string }>;
}

/** Validate a whole collection: rejects invalid entries and every duplicate id after the first. */
export function loadLibrary(raw: readonly unknown[]): Library {
  const templates: Template[] = [];
  const rejected: Library['rejected'] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const id =
      typeof item === 'object' && item && 'id' in item
        ? String((item as { id: unknown }).id)
        : '(unknown)';
    const result = parseTemplate(item);
    if (!result.ok) {
      rejected.push({ id, code: result.code, message: result.message });
    } else if (seen.has(result.template.id)) {
      rejected.push({ id, code: 'duplicate_id', message: `Duplicate template id "${id}".` });
    } else {
      seen.add(result.template.id);
      templates.push(result.template);
    }
  }
  return { templates, rejected };
}

/** Objects a template would create (every slide counted), or draw in its preview. */
export function objectCount(t: Pick<Template, 'content'>): number {
  const c = t.content;
  switch (c.editor) {
    case 'whiteboard':
    case 'design':
      return c.objects.length;
    case 'presentation':
      return c.slides.reduce((n, sl) => n + sl.objects.length, 0);
    default:
      return c.previewObjects.length;
  }
}

/** The objects shown in a template's preview: for a deck, its first slide. */
export function previewObjectsOf(t: Pick<Template, 'content'>): readonly NewBoardObject[] {
  const c = t.content;
  switch (c.editor) {
    case 'whiteboard':
    case 'design':
      return c.objects;
    case 'presentation':
      return c.slides[0]!.objects;
    default:
      return c.previewObjects;
  }
}

export function pageAspect(t: Template): number | null {
  return t.page ? t.page.width / t.page.height : null;
}
