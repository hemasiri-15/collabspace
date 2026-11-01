import type { BoardDoc } from '@collabspace/collaboration';
import {
  AI_LIMITS,
  LIMITS,
  type BoardObject,
  type DesignChange,
  type DesignObjectSummary,
  type DesignRequest,
  type DesignSuggestion,
} from '@collabspace/shared';
import { measureText } from '../canvas/text';
import { layerLabel } from '../components/LayersPanel';

/** Text objects and sticky notes are the ones the writing tools can edit. */
export function isWritable(o: BoardObject): o is Extract<BoardObject, { type: 'text' | 'sticky' }> {
  return o.type === 'text' || o.type === 'sticky';
}

/** The compact description of one object that is sent to the model. No ids of other documents. */
export function summarize(o: BoardObject): DesignObjectSummary {
  const base = { id: o.id, type: o.type, x: round(o.x), y: round(o.y) };
  switch (o.type) {
    case 'image':
    case 'projectRef':
      return { ...base, width: round(o.width), height: round(o.height) };
    case 'rectangle':
    case 'ellipse':
      return {
        ...base,
        width: round(o.width),
        height: round(o.height),
        fill: o.fill,
        stroke: o.stroke,
      };
    case 'line':
    case 'arrow':
      return { ...base, stroke: o.stroke };
    case 'freehand':
      return { ...base, stroke: o.stroke };
    case 'text':
    case 'sticky':
      return {
        ...base,
        width: round(o.width),
        height: round(o.height),
        fontSize: o.fontSize,
        color: o.color,
        text: o.text.slice(0, AI_LIMITS.maxObjectTextChars),
      };
  }
}

const round = (n: number) => Math.round(n * 10) / 10;

/** The request for a layout review of what is on the editor's current page or slide. */
export function designRequestFor(
  doc: BoardDoc,
  kind: DesignRequest['kind'],
  goal?: string,
): DesignRequest | null {
  const objects = doc.getObjects().slice(0, AI_LIMITS.maxDesignObjects).map(summarize);
  if (objects.length === 0) return null;
  const page = doc.getPage();
  return {
    kind,
    ...(page && { page: { width: page.width, height: page.height, background: page.background } }),
    objects,
    ...(goal?.trim() && { goal: goal.trim() }),
  };
}

export class StaleSuggestionError extends Error {}

/**
 * Turn one suggestion into document updates, against the document AS IT IS NOW. Throws
 * `StaleSuggestionError` when an object it targets has since been deleted, so a suggestion made
 * for an earlier state is never half-applied.
 */
export function suggestionEntries(
  doc: BoardDoc,
  suggestion: DesignSuggestion,
): Array<[string, DesignChange]> {
  return suggestion.changes.map((c) => {
    if (!doc.getObject(c.objectId))
      throw new StaleSuggestionError('The design changed since this suggestion was made.');
    return [c.objectId, c.set];
  });
}

/** Apply a suggestion as ONE undoable edit. Throws if any resulting object would be invalid. */
export function applySuggestion(doc: BoardDoc, suggestion: DesignSuggestion): number {
  const entries = suggestionEntries(doc, suggestion);
  doc.updateMany(entries);
  return entries.length;
}

/** One undoable edit that replaces a text object's or sticky's words (and re-measures a text). */
export function applyText(doc: BoardDoc, id: string, text: string): void {
  const obj = doc.getObject(id);
  if (!obj || !isWritable(obj)) throw new StaleSuggestionError('That text no longer exists.');
  if (text.length > LIMITS.maxTextLength) throw new Error('The suggestion is too long.');
  if (obj.type === 'text') {
    const m = measureText(text, obj.fontSize);
    doc.update(id, { text, width: m.width, height: m.height });
  } else doc.update(id, { text });
}

export interface ChangeLine {
  field: string;
  before: string;
  after: string;
}

const FIELD_LABELS: Record<string, string> = {
  x: 'X',
  y: 'Y',
  width: 'Width',
  height: 'Height',
  fill: 'Fill',
  stroke: 'Stroke',
  color: 'Text colour',
  fontSize: 'Font size',
};

const show = (v: unknown) =>
  typeof v === 'number' ? String(Math.round(v * 10) / 10) : String(v ?? '—');

/** Human-readable before/after lines for the preview, read from the live document. */
export function describeChanges(
  doc: BoardDoc,
  suggestion: DesignSuggestion,
): Array<{ id: string; label: string; exists: boolean; lines: ChangeLine[] }> {
  return suggestion.changes.map((c) => {
    const obj = doc.getObject(c.objectId);
    return {
      id: c.objectId,
      label: obj ? layerLabel(obj) : 'Deleted object',
      exists: Boolean(obj),
      lines: Object.entries(c.set).map(([field, after]) => ({
        field: FIELD_LABELS[field] ?? field,
        before: obj ? show((obj as Record<string, unknown>)[field]) : '—',
        after: show(after),
      })),
    };
  });
}
