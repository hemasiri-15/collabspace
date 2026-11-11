import {
  LIMITS,
  parseBoardObject,
  type BoardObject,
  type NewBoardObject,
} from '@collabspace/shared';

/**
 * Copy and paste of board objects.
 *
 * What goes on the clipboard is JSON text tagged with `app`, so it can travel through the system
 * clipboard to another tab, board or slide. Everything read back is untrusted: each object is
 * re-validated with the same schema the document uses, unknown fields are dropped, and the sizes
 * are bounded. Ids, stacking order, the slide an object lived on and its author are never copied:
 * the document assigns them when the objects are pasted.
 */

export const CLIPBOARD_APP = 'collabspace-objects';
export const MAX_CLIP_OBJECTS = 500;
export const MAX_CLIP_CHARS = 4_000_000;

export interface ClipboardPayload {
  app: typeof CLIPBOARD_APP;
  v: 1;
  /** Ids of the objects copied, so a paste into the same board can step aside from the originals. */
  sourceIds: string[];
  objects: NewBoardObject[];
}

/** JSON for the objects in the order they stack (bottom first), or null when there is nothing. */
export function serializeObjects(objects: readonly BoardObject[]): string | null {
  const ordered = [...objects].sort((a, b) => a.z - b.z || (a.id < b.id ? -1 : 1));
  if (ordered.length === 0 || ordered.length > MAX_CLIP_OBJECTS) return null;
  const payload: ClipboardPayload = {
    app: CLIPBOARD_APP,
    v: 1,
    sourceIds: ordered.map((o) => o.id),
    objects: ordered.map((o) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id, z, createdBy, slide, ...rest } = o;
      return rest as NewBoardObject;
    }),
  };
  const text = JSON.stringify(payload);
  return text.length > MAX_CLIP_CHARS ? null : text;
}

export type ParsedClipboard =
  | { kind: 'objects'; objects: NewBoardObject[]; sourceIds: string[] }
  | { kind: 'text'; text: string }
  | { kind: 'empty' }
  | { kind: 'invalid'; reason: string };

/** Interpret pasted text: our own payload, ordinary text, nothing, or a payload that is not valid. */
export function parseClipboardText(raw: string): ParsedClipboard {
  if (!raw || !raw.trim()) return { kind: 'empty' };
  if (
    raw.length <= MAX_CLIP_CHARS &&
    raw.trimStart().startsWith('{') &&
    raw.includes(CLIPBOARD_APP)
  ) {
    let data: unknown;
    try {
      data = JSON.parse(raw);
    } catch {
      data = null;
    }
    if (data && typeof data === 'object' && (data as { app?: unknown }).app === CLIPBOARD_APP) {
      const d = data as { v?: unknown; objects?: unknown; sourceIds?: unknown };
      if (d.v !== 1 || !Array.isArray(d.objects)) {
        return {
          kind: 'invalid',
          reason: 'This clipboard content is from an unsupported version.',
        };
      }
      if (d.objects.length === 0) return { kind: 'empty' };
      if (d.objects.length > MAX_CLIP_OBJECTS) {
        return {
          kind: 'invalid',
          reason: `Too many objects to paste at once (limit ${MAX_CLIP_OBJECTS}).`,
        };
      }
      const objects: NewBoardObject[] = [];
      for (const candidate of d.objects) {
        if (!candidate || typeof candidate !== 'object') {
          return { kind: 'invalid', reason: 'The clipboard contains an object that is not valid.' };
        }
        // Validate as a full object with throwaway id and order, then take those back off.
        const parsed = parseBoardObject({ ...(candidate as object), id: 'clip', z: 0 });
        if (!parsed) {
          return { kind: 'invalid', reason: 'The clipboard contains an object that is not valid.' };
        }
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id, z, createdBy, slide, ...rest } = parsed;
        objects.push(rest as NewBoardObject);
      }
      const sourceIds = Array.isArray(d.sourceIds)
        ? d.sourceIds.filter((s): s is string => typeof s === 'string').slice(0, MAX_CLIP_OBJECTS)
        : [];
      return { kind: 'objects', objects, sourceIds };
    }
  }
  return { kind: 'text', text: raw.slice(0, LIMITS.maxTextLength) };
}
