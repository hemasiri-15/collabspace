import { LIMITS, type BoardObject, type BoardObjectPatch } from '@collabspace/shared';

export type PlacementField = 'x' | 'y' | 'width' | 'height';

/** Objects whose width/height are stored fields the user may set directly. */
export const hasBox = (o: BoardObject): boolean =>
  o.type === 'rectangle' ||
  o.type === 'ellipse' ||
  o.type === 'sticky' ||
  o.type === 'image' ||
  o.type === 'projectRef';

export function placementOf(o: BoardObject, field: PlacementField): number | undefined {
  if (field === 'x') return o.x;
  if (field === 'y') return o.y;
  return hasBox(o) ? (o as { width: number; height: number })[field] : undefined;
}

/**
 * Turn typed text into a valid patch, or `null` when it should be ignored (not a number, or the
 * field does not apply). Values are clamped to the schema's limits rather than rejected, so a typo
 * like an extra zero can never produce an object the document refuses.
 */
export function placementPatch(
  o: BoardObject,
  field: PlacementField,
  raw: string,
): BoardObjectPatch | null {
  const n = Number(raw.trim());
  if (raw.trim() === '' || !Number.isFinite(n)) return null;
  if ((field === 'width' || field === 'height') && !hasBox(o)) return null;
  const rounded = Math.round(n * 100) / 100;
  if (field === 'x' || field === 'y') {
    const v = Math.max(-LIMITS.maxCoordinate, Math.min(LIMITS.maxCoordinate, rounded));
    return { [field]: v } as BoardObjectPatch;
  }
  const v = Math.max(1, Math.min(LIMITS.maxSize, rounded));
  return { [field]: v } as BoardObjectPatch;
}

export const radiusOf = (o: BoardObject): number | undefined =>
  o.type === 'rectangle' ? (o.radius ?? 0) : undefined;

export function radiusPatch(
  objects: readonly BoardObject[],
  raw: string,
): Array<[string, BoardObjectPatch]> {
  const n = Number(raw.trim());
  if (raw.trim() === '' || !Number.isFinite(n)) return [];
  const rounded = Math.round(n);
  return objects
    .filter((o) => o.type === 'rectangle')
    .map((o) => {
      const max = Math.floor(
        Math.min((o as { width: number }).width, (o as { height: number }).height) / 2,
      );
      return [o.id, { radius: Math.max(0, Math.min(max, rounded)) }] as [string, BoardObjectPatch];
    });
}
