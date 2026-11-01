import { BoardDoc } from '@collabspace/collaboration';
import type { NewBoardObject } from '@collabspace/shared';
import { SAMPLE_BOARDS } from '../../board/sampleBoards';
import { buildMindMap } from '../designs';
import type { TemplateInput } from '@collabspace/shared';

/** Run an older document-based builder once and keep the resulting objects as plain data. */
function collect(build: (doc: BoardDoc) => void): NewBoardObject[] {
  const doc = new BoardDoc();
  build(doc);
  const objects = doc.getObjects().map((o) => {
    const { id: _id, z: _z, ...rest } = o;
    return rest as NewBoardObject;
  });
  doc.destroy();
  return objects;
}

const sample = (id: string) => SAMPLE_BOARDS.find((b) => b.id === id)!;
const THEME = { background: '#0d1015', ink: '#e6e9ef', accent: '#14b8a6' } as const;

export const legacyTemplates: TemplateInput[] = [
  {
    schemaVersion: 1,
    id: 'mind-map',
    version: 2,
    title: 'Mind map',
    description: 'A central idea with six coloured branches to fill in.',
    category: 'whiteboard',
    tags: ['mind map', 'brainstorm', 'ideas', 'concept'],
    theme: THEME,
    content: { editor: 'whiteboard', objects: collect(buildMindMap) },
    license: { kind: 'original' },
  },
  {
    schemaVersion: 1,
    id: 'sprint-retro',
    version: 2,
    title: 'Retrospective board',
    description: sample('sprint-retro').description,
    category: 'whiteboard',
    tags: ['retro', 'agile', 'team', 'reflection'],
    theme: THEME,
    content: { editor: 'whiteboard', objects: collect(sample('sprint-retro').build) },
    license: { kind: 'original' },
  },
  {
    schemaVersion: 1,
    id: 'welcome',
    version: 2,
    title: 'Welcome tour',
    description: sample('welcome').description,
    category: 'whiteboard',
    tags: ['tour', 'tutorial', 'getting started', 'basics'],
    theme: THEME,
    content: { editor: 'whiteboard', objects: collect(sample('welcome').build) },
    license: { kind: 'original' },
  },
  {
    schemaVersion: 1,
    id: 'checkout-architecture',
    version: 2,
    title: 'Architecture diagram',
    description: sample('checkout-architecture').description,
    category: 'whiteboard',
    tags: ['diagram', 'architecture', 'engineering', 'system'],
    theme: THEME,
    content: { editor: 'whiteboard', objects: collect(sample('checkout-architecture').build) },
    license: { kind: 'original' },
  },
];
