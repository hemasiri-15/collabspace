import { SAMPLE_BOARDS } from '../board/sampleBoards';
import { buildEventPoster, buildMindMap, buildSocialSquare, buildTitleSlide } from './designs';
import type { TemplateDefinition } from './types';

const sample = (id: string) => SAMPLE_BOARDS.find((b) => b.id === id)!;

/**
 * The shipped catalogue. Static data by design: definitions are code, user documents are rows in
 * PostgreSQL. Order is display order.
 */
export const TEMPLATES: readonly TemplateDefinition[] = [
  {
    id: 'title-slide',
    version: 1,
    name: 'Title slide',
    category: 'presentation',
    description: 'A 16:9 opening slide. Multi-page decks are not supported yet.',
    page: { width: 1280, height: 720, label: '16:9 slide' },
    build: buildTitleSlide,
  },
  {
    id: 'event-poster',
    version: 1,
    name: 'Event poster',
    category: 'poster',
    description: 'A bold 3:4 poster with date, venue and entry details.',
    page: { width: 720, height: 960, label: '3:4 poster' },
    build: buildEventPoster,
  },
  {
    id: 'social-square',
    version: 1,
    name: 'Announcement post',
    category: 'social',
    description: 'A square social graphic with headline and call to action.',
    page: { width: 800, height: 800, label: '1:1 post' },
    build: buildSocialSquare,
  },
  {
    id: 'mind-map',
    version: 1,
    name: 'Mind map',
    category: 'brainstorm',
    description: 'A central idea with six branches to fill in.',
    build: buildMindMap,
  },
  {
    id: 'sprint-retro',
    version: 1,
    name: sample('sprint-retro').title,
    category: 'brainstorm',
    description: sample('sprint-retro').description,
    build: sample('sprint-retro').build,
  },
  {
    id: 'welcome',
    version: 1,
    name: sample('welcome').title,
    category: 'whiteboard',
    description: sample('welcome').description,
    build: sample('welcome').build,
  },
  {
    id: 'checkout-architecture',
    version: 1,
    name: sample('checkout-architecture').title,
    category: 'whiteboard',
    description: sample('checkout-architecture').description,
    build: sample('checkout-architecture').build,
  },
];

export function findTemplate(id: string): TemplateDefinition | undefined {
  return TEMPLATES.find((t) => t.id === id);
}
