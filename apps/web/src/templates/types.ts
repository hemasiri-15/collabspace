import type { BoardDoc } from '@collabspace/collaboration';

export const TEMPLATE_CATEGORIES = [
  { id: 'whiteboard', label: 'Whiteboards' },
  { id: 'brainstorm', label: 'Mind maps & brainstorming' },
  { id: 'presentation', label: 'Presentations' },
  { id: 'poster', label: 'Posters & flyers' },
  { id: 'social', label: 'Social media' },
] as const;

export type TemplateCategory = (typeof TEMPLATE_CATEGORIES)[number]['id'];

/**
 * A template is a *definition*: a pure function that builds fresh content into an empty
 * BoardDoc. It is never edited in place. Creating a project runs `build` into a new document and
 * saves that, so every project owns an independent copy and the definition cannot be mutated.
 */
export interface TemplateDefinition {
  /** Stable. Never reuse or change an id once shipped. */
  id: string;
  /** Bump when the content changes; recorded for future migrations, not stored in documents yet. */
  version: number;
  name: string;
  category: TemplateCategory;
  description: string;
  /** Intended page size in board units, for templates designed around a frame. */
  page?: { width: number; height: number; label: string };
  build: (doc: BoardDoc) => void;
}
