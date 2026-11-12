import type { BoardDoc } from '@collabspace/collaboration';
import type { BoardObject } from '@collabspace/shared';

export interface OnionSettings {
  enabled: boolean;
  /** How many earlier frames to show (0-3). */
  before: number;
  /** How many later frames to show (0-2). */
  after: number;
}

export const DEFAULT_ONION: OnionSettings = { enabled: false, before: 1, after: 0 };
export const ONION_LIMITS = { before: 3, after: 2 } as const;

export interface Ghost {
  objects: readonly BoardObject[];
  alpha: number;
}

/**
 * The frames to draw faintly behind the current one. The nearest earlier frame is the strongest;
 * each step further away is fainter, and later frames are fainter than earlier ones so the
 * direction of motion reads at a glance.
 */
export function ghostFrames(
  doc: Pick<BoardDoc, 'getObjectsForSlide'>,
  slideIds: readonly string[],
  activeId: string | null,
  settings: OnionSettings,
): Ghost[] {
  if (!settings.enabled || !activeId) return [];
  const at = slideIds.indexOf(activeId);
  if (at < 0) return [];
  const before = Math.min(ONION_LIMITS.before, Math.max(0, Math.trunc(settings.before)));
  const after = Math.min(ONION_LIMITS.after, Math.max(0, Math.trunc(settings.after)));
  const out: Ghost[] = [];
  // Farthest first, so nearer frames paint over fainter ones.
  for (let d = before; d >= 1; d--) {
    const id = slideIds[at - d];
    if (id) out.push({ objects: doc.getObjectsForSlide(id), alpha: 0.34 / d });
  }
  for (let d = after; d >= 1; d--) {
    const id = slideIds[at + d];
    if (id) out.push({ objects: doc.getObjectsForSlide(id), alpha: 0.2 / d });
  }
  return out;
}
