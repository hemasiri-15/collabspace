import { createId, type BoardObject } from '@collabspace/shared';

/**
 * Lock and group helpers. Both are plain optional fields on the objects (`locked`, `groupId`), so
 * nothing here owns state: every function reads objects and returns ids or patches.
 */

export const isLocked = (o: BoardObject): boolean => o.locked === true;

/** The objects an edit may change: everything not locked. */
export const unlocked = <T extends BoardObject>(objects: readonly T[]): T[] =>
  objects.filter((o) => !isLocked(o));

/**
 * The ids to select when `ids` are selected: each id plus every other member of its group. Order is
 * kept (the given ids first), with no duplicates.
 */
export function withGroupMembers(all: readonly BoardObject[], ids: readonly string[]): string[] {
  const wanted = new Set(ids);
  const groups = new Set<string>();
  for (const o of all) if (wanted.has(o.id) && o.groupId) groups.add(o.groupId);
  const out = [...new Set(ids)];
  if (groups.size === 0) return out;
  for (const o of all) if (o.groupId && groups.has(o.groupId) && !wanted.has(o.id)) out.push(o.id);
  return out;
}

/** Ids of every member of the group that `id` belongs to (just `[id]` when it is not grouped). */
export function groupOf(all: readonly BoardObject[], id: string): string[] {
  return withGroupMembers(all, [id]);
}

/**
 * Patches that put `objects` into one new group. Objects that already belonged to a group leave it
 * (groups do not nest). Fewer than two unlocked-or-not objects make no group.
 */
export function groupPatches(
  objects: readonly BoardObject[],
  newId: () => string = createId,
): Array<[string, { groupId: string }]> {
  if (objects.length < 2) return [];
  const groupId = newId();
  return objects.map((o) => [o.id, { groupId }]);
}

/**
 * Patches that dissolve every group that any of `objects` belongs to. `all` supplies the members
 * that are not themselves selected, so no one is left holding a stale group id.
 */
export function ungroupPatches(
  all: readonly BoardObject[],
  objects: readonly BoardObject[],
): Array<[string, { groupId: undefined }]> {
  const groups = new Set(objects.map((o) => o.groupId).filter((g): g is string => !!g));
  if (groups.size === 0) return [];
  return all
    .filter((o) => o.groupId && groups.has(o.groupId))
    .map((o) => [o.id, { groupId: undefined }]);
}

/**
 * Copies get fresh group ids so a duplicate never joins the original's group. A group only
 * survives in the copy if at least two of its members were copied.
 */
export function remapGroups<T extends { groupId?: string | undefined }>(
  objects: readonly T[],
  newId: () => string = createId,
): T[] {
  const count = new Map<string, number>();
  for (const o of objects) if (o.groupId) count.set(o.groupId, (count.get(o.groupId) ?? 0) + 1);
  const fresh = new Map<string, string>();
  return objects.map((o) => {
    if (!o.groupId) return o;
    if ((count.get(o.groupId) ?? 0) < 2) {
      const { groupId: _dropped, ...rest } = o;
      void _dropped;
      return rest as T;
    }
    if (!fresh.has(o.groupId)) fresh.set(o.groupId, newId());
    return { ...o, groupId: fresh.get(o.groupId)! };
  });
}
