import { normalizeRotation, type BoardObject, type BoardObjectPatch } from '@collabspace/shared';
import { isLocked } from '../canvas/objectState';
import { isTransformable, opacityOf, rotationOf } from '../canvas/rotation';

/**
 * Inspector model for rotation and opacity. Only the rectangle-framed types (rectangle, ellipse,
 * text, sticky, image) have them. Patches follow the writers' rule: back to the default means the
 * field is removed, so an object returned to upright and opaque is exactly a legacy object again.
 */

type Entries = Array<[string, BoardObjectPatch]>;

/** The objects a rotation/opacity edit would change: supported types that are not locked. */
export const editableVisual = (objects: readonly BoardObject[]): BoardObject[] =>
  objects.filter((o) => isTransformable(o) && !isLocked(o));

export const supportsVisual = (objects: readonly BoardObject[]): boolean =>
  objects.some((o) => isTransformable(o));

/** Whole degrees shown in the field; one decimal is kept (the stored value is not rounded). */
export const rotationDegrees = (o: BoardObject): number => rotationOf(o);
export const opacityPercent = (o: BoardObject): number => Math.round(opacityOf(o) * 100);

/** Parse what a person typed ("45", "-30°", "12.5"). Null when it is not a finite number. */
export function parseNumber(raw: string): number | null {
  const cleaned = raw.trim().replace(/[°%]$/, '').trim();
  if (cleaned === '' || !/^[-+]?(\d+\.?\d*|\.\d+)$/.test(cleaned)) return null;
  const n = Number(cleaned);
  return Number.isFinite(n) ? n : null;
}

export function rotationPatch(objects: readonly BoardObject[], raw: string): Entries {
  const n = parseNumber(raw);
  if (n === null) return [];
  const next = normalizeRotation(n);
  return editableVisual(objects)
    .filter((o) => rotationOf(o) !== next)
    .map((o) => [o.id, { rotation: next === 0 ? undefined : next }]);
}

/** `raw` is a percentage 0 to 100; values outside it are clamped, not rejected. */
export function opacityPatch(objects: readonly BoardObject[], raw: string): Entries {
  const n = parseNumber(raw);
  if (n === null) return [];
  const clamped = Math.min(100, Math.max(0, n)) / 100;
  return editableVisual(objects)
    .filter((o) => Math.abs(opacityOf(o) - clamped) > 1e-9)
    .map((o) => [o.id, { opacity: clamped >= 1 ? undefined : clamped }]);
}

export function opacityPatchValue(objects: readonly BoardObject[], percent: number): Entries {
  return opacityPatch(objects, String(percent));
}
