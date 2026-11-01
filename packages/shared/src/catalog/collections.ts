import type { CategoryId, EditorKind } from '../templates';

/**
 * Finer-grained discovery groups ("collections") on top of the ten product categories. A
 * collection is a kind of template (a retrospective, a résumé), not a claim that a dedicated
 * editor exists: every one of these opens in the whiteboard, design or presentation editor.
 */
export const COLLECTIONS = [
  { id: 'retrospective', label: 'Retrospectives', category: 'whiteboard', editor: 'whiteboard' },
  { id: 'kanban', label: 'Kanban boards', category: 'whiteboard', editor: 'whiteboard' },
  { id: 'sprint-planning', label: 'Sprint planning', category: 'whiteboard', editor: 'whiteboard' },
  { id: 'swot', label: 'SWOT analysis', category: 'whiteboard', editor: 'whiteboard' },
  { id: 'flowchart', label: 'Flowcharts', category: 'whiteboard', editor: 'whiteboard' },
  {
    id: 'project-roadmap',
    label: 'Project roadmaps',
    category: 'whiteboard',
    editor: 'whiteboard',
  },
  { id: 'user-journey', label: 'User journeys', category: 'whiteboard', editor: 'whiteboard' },
  { id: 'swimlane', label: 'Swim lane diagrams', category: 'whiteboard', editor: 'whiteboard' },
  { id: 'mind-map', label: 'Mind maps', category: 'whiteboard', editor: 'whiteboard' },
  { id: 'brainstorm', label: 'Brainstorming boards', category: 'whiteboard', editor: 'whiteboard' },
  {
    id: 'architecture',
    label: 'Architecture diagrams',
    category: 'whiteboard',
    editor: 'whiteboard',
  },
  { id: 'storyboard', label: 'Storyboards', category: 'video', editor: 'whiteboard' },
  { id: 'event-poster', label: 'Event posters', category: 'poster', editor: 'design' },
  { id: 'business-card', label: 'Business cards', category: 'poster', editor: 'design' },
  { id: 'instagram-post', label: 'Instagram posts', category: 'social', editor: 'design' },
  { id: 'instagram-story', label: 'Instagram stories', category: 'social', editor: 'design' },
  { id: 'quote-post', label: 'Quote posts', category: 'social', editor: 'design' },
  { id: 'invitation', label: 'Invitations', category: 'invitation', editor: 'design' },
  { id: 'resume', label: 'Résumés', category: 'resume', editor: 'design' },
  { id: 'flashcards', label: 'Flashcards', category: 'study', editor: 'design' },
  { id: 'cinematic-poster', label: 'Cinematic posters', category: 'poster', editor: 'design' },
  { id: 'birthday-poster', label: 'Birthday posters', category: 'poster', editor: 'design' },
  { id: 'magazine-cover', label: 'Magazine covers', category: 'document', editor: 'design' },
  { id: 'moodboard', label: 'Brand moodboards', category: 'poster', editor: 'design' },
  { id: 'certificate', label: 'Certificates', category: 'document', editor: 'design' },
  { id: 'infographic', label: 'Infographics', category: 'document', editor: 'design' },
  { id: 'video-thumbnail', label: 'Video thumbnails', category: 'video', editor: 'design' },
  { id: 'music-poster', label: 'Music posters', category: 'poster', editor: 'design' },
  { id: 'portfolio-cover', label: 'Portfolio covers', category: 'document', editor: 'design' },
  { id: 'report-cover', label: 'Report covers', category: 'document', editor: 'design' },
  {
    id: 'research-deck',
    label: 'Research presentations',
    category: 'presentation',
    editor: 'presentation',
  },
  { id: 'pitch-deck', label: 'Pitch decks', category: 'presentation', editor: 'presentation' },
  {
    id: 'status-deck',
    label: 'Project status decks',
    category: 'presentation',
    editor: 'presentation',
  },
  { id: 'lesson-deck', label: 'Lesson decks', category: 'presentation', editor: 'presentation' },
] as const satisfies ReadonlyArray<{
  id: string;
  label: string;
  category: CategoryId;
  editor: EditorKind;
}>;

export type CollectionId = (typeof COLLECTIONS)[number]['id'];
export const COLLECTION_IDS = COLLECTIONS.map((c) => c.id) as [CollectionId, ...CollectionId[]];
export const COLLECTION_LABELS = Object.fromEntries(
  COLLECTIONS.map((c) => [c.id, c.label]),
) as Record<CollectionId, string>;

/** Editors a generated template can open in (only editors that exist today). */
export const CATALOG_EDITORS = ['whiteboard', 'design', 'presentation'] as const;
export type CatalogEditor = (typeof CATALOG_EDITORS)[number];
