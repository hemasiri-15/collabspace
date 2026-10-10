import { z } from 'zod';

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
} as const;

const coord = z.number().finite().min(-LIMITS.maxCoordinate).max(LIMITS.maxCoordinate);
const size = z.number().finite().min(0).max(LIMITS.maxSize);
const color = z.string().min(1).max(32);
const strokeWidth = z.number().finite().min(0).max(64);
const fontSize = z.number().finite().min(6).max(512);

const base = {
  id: z.string().min(1).max(64),
  /** Stacking order. Higher draws on top; ties are broken by id for determinism. */
  z: z.number().finite(),
  createdBy: z.string().max(64).optional(),
};

export const rectangleSchema = z.object({
  ...base,
  type: z.literal('rectangle'),
  x: coord,
  y: coord,
  width: size,
  height: size,
  fill: color,
  stroke: color,
  strokeWidth,
  radius: z.number().finite().min(0).max(1_000).optional(),
});

export const ellipseSchema = z.object({
  ...base,
  type: z.literal('ellipse'),
  x: coord,
  y: coord,
  width: size,
  height: size,
  fill: color,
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
  x: coord,
  y: coord,
  width: size,
  height: size,
  text: z.string().max(LIMITS.maxTextLength),
  fontSize,
  color,
});

export const boardObjectSchema = z.discriminatedUnion('type', [
  rectangleSchema,
  ellipseSchema,
  lineSchema,
  arrowSchema,
  freehandSchema,
  textSchema,
  stickySchema,
]);

export type RectangleObject = z.infer<typeof rectangleSchema>;
export type EllipseObject = z.infer<typeof ellipseSchema>;
export type LineObject = z.infer<typeof lineSchema>;
export type ArrowObject = z.infer<typeof arrowSchema>;
export type FreehandObject = z.infer<typeof freehandSchema>;
export type TextObject = z.infer<typeof textSchema>;
export type StickyObject = z.infer<typeof stickySchema>;

export type BoardObject = z.infer<typeof boardObjectSchema>;
export type ObjectType = BoardObject['type'];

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
