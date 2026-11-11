import { z } from 'zod';
import { isAllowedImageSrc, MAX_IMAGE_SRC_LENGTH } from './art';
import { GRADIENT_MAX_LENGTH, isValidGradient } from './paint';

/**
 * Board object model.
 *
 * Every canvas object is a flat record with a stable id. Fields are deliberately flat
 * (no nested style objects) so that the Yjs-backed document can merge concurrent edits
 * per field: one user moving a shape while another recolours it keeps both changes.
 *
 * Coordinates are world units. Freehand points and line/arrow end offsets are stored
 * relative to the object's (x, y) origin so that moving an object only touches x and y.
 */

export const LIMITS = {
  maxTextLength: 5_000,
  maxFreehandCoords: 20_000,
  maxCoordinate: 1_000_000,
  maxSize: 100_000,
  maxObjectsPerBoard: 20_000,
  /**
   * Objects of a type this build does not know are kept untouched, within three bounds: each one at
   * most `maxForeignObjectBytes`, at most `maxForeignObjects` of them, and at most `maxForeignBytes`
   * in total (2 MiB, half of the 4 MiB document limit, so preserved data can never crowd out the
   * drawable content). A document over a bound is refused, never trimmed.
   */
  maxForeignObjects: 2_000,
  maxForeignObjectBytes: 32_768,
  maxForeignBytes: 2 * 1024 * 1024,
} as const;

const coord = z.number().finite().min(-LIMITS.maxCoordinate).max(LIMITS.maxCoordinate);
const size = z.number().finite().min(0).max(LIMITS.maxSize);
const color = z.string().min(1).max(32);
const strokeWidth = z.number().finite().min(0).max(64);
const fontSize = z.number().finite().min(6).max(512);
/** Optional gradient fill (see paint.ts). When present it is drawn instead of `fill`. */
const fillGradient = z
  .string()
  .max(GRADIENT_MAX_LENGTH)
  .refine(isValidGradient, 'invalid gradient')
  .optional();

/**
 * Optional visual transforms, supported by the rectangle-framed types only (rectangle, ellipse,
 * text, sticky, image). Absent means "no rotation" / "fully opaque": legacy objects never carry
 * them and writers omit them rather than store a default.
 *
 * `rotation` is in degrees, clockwise on screen (y points down), about the centre of the object's
 * (x, y, width, height) frame. Writers normalise to (-180, 180] with `normalizeRotation`; the
 * schema accepts a full turn either way so an equivalent angle is never rejected (and the object
 * purged). `opacity` is 0..1 and applies to the object as a whole (a group), not per stroke.
 */
const rotation = z.number().finite().min(-360).max(360).optional();
const opacity = z.number().finite().min(0).max(1).optional();
const visual = { rotation, opacity };

/** Normalise an angle in degrees to the interval (-180, 180]. Equivalent angles give one result. */
export function normalizeRotation(degrees: number): number {
  if (!Number.isFinite(degrees)) return 0;
  let r = degrees % 360;
  if (r > 180) r -= 360;
  else if (r <= -180) r += 360;
  return r === 0 ? 0 : r; // never -0
}

const base = {
  id: z.string().min(1).max(64),
  /** Stacking order. Higher draws on top; ties are broken by id for determinism. */
  z: z.number().finite(),
  createdBy: z.string().max(64).optional(),
  /**
   * Presentations only: the id of the slide this object belongs to. Whiteboards and designs never
   * set it. Kept on the object (not beside it) so moving, undoing and syncing an object can never
   * separate it from its slide.
   */
  slide: z.string().min(1).max(64).optional(),
  /**
   * Editor-level lock. A locked object can still be selected (so it can be unlocked) and can still
   * be copied, but the editor will not move, resize, rotate, edit, align, restyle or delete it.
   * Absent means unlocked: writers omit the field rather than store `false`. This is a convenience
   * for the person editing, NOT an access control: a build that does not know the field ignores it,
   * and the server does not enforce it.
   */
  locked: z.boolean().optional(),
  /**
   * Objects sharing a `groupId` are one group: clicking one selects them all, and they move, scale,
   * copy and delete together. The group is just this shared id (no separate record), so concurrent
   * edits to different members still merge per field. Groups do not nest. Absent means ungrouped.
   */
  groupId: z.string().min(1).max(64).optional(),
};

export const rectangleSchema = z.object({
  ...base,
  type: z.literal('rectangle'),
  ...visual,
  x: coord,
  y: coord,
  width: size,
  height: size,
  fill: color,
  fillGradient,
  stroke: color,
  strokeWidth,
  radius: z.number().finite().min(0).max(1_000).optional(),
});

export const ellipseSchema = z.object({
  ...base,
  type: z.literal('ellipse'),
  ...visual,
  x: coord,
  y: coord,
  width: size,
  height: size,
  fill: color,
  fillGradient,
  stroke: color,
  strokeWidth,
});

export const lineSchema = z.object({
  ...base,
  type: z.literal('line'),
  x: coord,
  y: coord,
  /** End point offset from (x, y). The start point is always (x, y). */
  dx: coord,
  dy: coord,
  stroke: color,
  strokeWidth,
});

export const arrowSchema = z.object({
  ...base,
  type: z.literal('arrow'),
  x: coord,
  y: coord,
  dx: coord,
  dy: coord,
  stroke: color,
  strokeWidth,
});

export const freehandSchema = z.object({
  ...base,
  type: z.literal('freehand'),
  x: coord,
  y: coord,
  /** Flat [x0, y0, x1, y1, ...] relative to (x, y). */
  points: z
    .array(z.number().finite().min(-LIMITS.maxCoordinate).max(LIMITS.maxCoordinate))
    .max(LIMITS.maxFreehandCoords)
    .refine((p) => p.length % 2 === 0, 'points must contain x/y pairs'),
  stroke: color,
  strokeWidth,
});

export const textSchema = z.object({
  ...base,
  type: z.literal('text'),
  ...visual,
  x: coord,
  y: coord,
  /** Cached measured size, refreshed whenever the text or font size changes. */
  width: size,
  height: size,
  text: z.string().max(LIMITS.maxTextLength),
  fontSize,
  color,
});

export const stickySchema = z.object({
  ...base,
  type: z.literal('sticky'),
  ...visual,
  x: coord,
  y: coord,
  width: size,
  height: size,
  text: z.string().max(LIMITS.maxTextLength),
  fontSize,
  color,
});

/**
 * A picture. `src` is either a built-in artwork reference (`art:...`, see art.ts) or a small
 * embedded raster data URI. Remote URLs are deliberately not allowed: they would leak viewers'
 * addresses to third parties and break offline use and export.
 */
export const imageSchema = z.object({
  ...base,
  type: z.literal('image'),
  ...visual,
  x: coord,
  y: coord,
  width: size,
  height: size,
  src: z.string().min(1).max(MAX_IMAGE_SRC_LENGTH).refine(isAllowedImageSrc, 'unsupported image'),
  /** Accessible description, also used by the exporter. */
  alt: z.string().max(200).optional(),
  /** `cover` fills the frame (cropping), `contain` shows the whole picture. Default `cover`. */
  fit: z.enum(['cover', 'contain']).optional(),
  radius: z.number().finite().min(0).max(5_000).optional(),
});

/**
 * A reference to another project, placed on a workspace. It stores only a stable id, a frame and a
 * cached label, never the referenced document, so a workspace update stays a few hundred bytes no
 * matter how large the project is. The workspace shows a LINKED PREVIEW (a read-only render of the
 * project's last saved state, refreshed on demand); editing happens in the project itself, which
 * opens from the card. If the project is deleted the card shows that it is missing.
 */
export const projectRefSchema = z.object({
  ...base,
  type: z.literal('projectRef'),
  x: coord,
  y: coord,
  width: size,
  height: size,
  boardId: z.string().regex(/^[A-Za-z0-9_-]{8,64}$/),
  /** Cached title, shown while the real one loads and when the project cannot be read. */
  title: z.string().max(120),
  /** Cached project kind (whiteboard, design, ...), for the badge. */
  projectKind: z.string().max(24).optional(),
});

export const boardObjectSchema = z.discriminatedUnion('type', [
  rectangleSchema,
  ellipseSchema,
  lineSchema,
  arrowSchema,
  freehandSchema,
  textSchema,
  stickySchema,
  imageSchema,
  projectRefSchema,
]);

export type RectangleObject = z.infer<typeof rectangleSchema>;
export type EllipseObject = z.infer<typeof ellipseSchema>;
export type LineObject = z.infer<typeof lineSchema>;
export type ArrowObject = z.infer<typeof arrowSchema>;
export type FreehandObject = z.infer<typeof freehandSchema>;
export type TextObject = z.infer<typeof textSchema>;
export type StickyObject = z.infer<typeof stickySchema>;
export type ImageObject = z.infer<typeof imageSchema>;
export type ProjectRefObject = z.infer<typeof projectRefSchema>;

export type BoardObject = z.infer<typeof boardObjectSchema>;
export type ObjectType = BoardObject['type'];

/**
 * Every object type this build understands. A Record (not a list) so that adding a type to the
 * schema without adding it here is a compile error.
 */
const KNOWN_TYPE_FLAGS: Record<ObjectType, true> = {
  rectangle: true,
  ellipse: true,
  line: true,
  arrow: true,
  freehand: true,
  text: true,
  sticky: true,
  image: true,
  projectRef: true,
};
export const KNOWN_OBJECT_TYPES: ReadonlySet<string> = new Set(Object.keys(KNOWN_TYPE_FLAGS));

const FOREIGN_TYPE_NAME = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;

/**
 * Forward compatibility. A board written by a NEWER build may contain an object type this build
 * has never heard of. Such an object cannot be validated, drawn or edited here, but deleting it
 * would destroy a newer user's work, so it is kept as opaque data instead. It is never rendered,
 * never interpreted and never counted as drawable. Only the shape of the envelope is checked: a
 * plain object whose `type` is a short identifier that is not one of ours, small enough to store.
 * Objects of a KNOWN type are unaffected: they are still fully validated, and an invalid one is
 * still rejected and purged.
 */
export function isPreservableForeignObject(raw: unknown): boolean {
  return foreignObjectBytes(raw) !== null;
}

/**
 * Size in bytes (UTF-8 JSON) of an object that is preservable foreign data, or null when it is not
 * (see `isPreservableForeignObject`). This is the unit the aggregate `maxForeignBytes` is counted in.
 */
export function foreignObjectBytes(raw: unknown): number | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const type = (raw as { type?: unknown }).type;
  if (typeof type !== 'string' || !FOREIGN_TYPE_NAME.test(type) || KNOWN_OBJECT_TYPES.has(type))
    return null;
  try {
    const size = new TextEncoder().encode(JSON.stringify(raw)).length;
    return size <= LIMITS.maxForeignObjectBytes ? size : null;
  } catch {
    return null;
  }
}

/** An object before the document assigns its id and stacking order. */
export type NewBoardObject = BoardObject extends infer T
  ? T extends BoardObject
    ? Omit<T, 'id' | 'z'>
    : never
  : never;

/** A partial update for one object. `type` and `id` are immutable. */
export type BoardObjectPatch = Partial<Omit<BoardObject, 'id' | 'type'>> & Record<string, unknown>;

export function parseBoardObject(value: unknown): BoardObject | null {
  const result = boardObjectSchema.safeParse(value);
  return result.success ? result.data : null;
}

export function createId(): string {
  // crypto.randomUUID is available in browsers (secure contexts) and Node 22.
  return globalThis.crypto.randomUUID().replace(/-/g, '').slice(0, 20);
}
