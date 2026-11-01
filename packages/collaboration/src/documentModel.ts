import { MAX_SLIDES, type DocumentKind } from '@collabspace/shared';
import type { BoardDoc } from './boardDoc';

/**
 * Structural rules each project kind must satisfy, beyond every object being individually valid.
 * Returns a plain-language problem, or null when the document is a sound project of that kind.
 *
 * Used when a project is created (the server refuses a malformed one) and when it is opened (the
 * editor shows a clear message instead of misbehaving). Whiteboards have no structure to check, so
 * every document written before project kinds existed remains valid.
 */
export function validateDocumentModel(kind: DocumentKind, doc: BoardDoc): string | null {
  // Project references only make sense on a workspace; elsewhere they would render as dead cards.
  if (kind !== 'workspace' && doc.getObjects().some((o) => o.type === 'projectRef'))
    return 'Project references can only be placed on a workspace.';
  switch (kind) {
    case 'whiteboard':
    case 'workspace':
      return null;
    case 'design':
      return doc.getPage() ? null : 'A design needs a valid page size and background.';
    case 'presentation': {
      if (!doc.getPage()) return 'A presentation needs a valid slide size and background.';
      const slides = doc.getSlideIds();
      if (slides.length === 0) return 'A presentation needs at least one slide.';
      if (slides.length > MAX_SLIDES)
        return `A presentation can have at most ${MAX_SLIDES} slides.`;
      const known = new Set(slides);
      for (const o of doc.getObjects())
        if (!o.slide || !known.has(o.slide)) return 'An object does not belong to any slide.';
      return null;
    }
  }
}
