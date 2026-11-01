import type { DocumentKind, EditorKind } from '@collabspace/shared';

/**
 * The editor registry: the single place that says which project kinds this build can really open
 * and what each one supports. Everything that depends on the answer (routing, Creative Home,
 * template compatibility, export menus, project badges) reads it from here, so a format cannot be
 * advertised without an editor behind it, and adding an editor is one entry plus its UI.
 *
 * Whiteboards, designs and presentations deliberately share one canvas engine and one real-time
 * document (Yjs), but they are different products: they differ in structure (no page / one page /
 * ordered slides), in what is exported, and in how they are validated. Those differences are data
 * here and behaviour in `BoardPage`, never a pretence that one model fits all.
 */
export type ExportFormat = 'png' | 'svg' | 'json' | 'pdf';

export interface EditorDef {
  kind: DocumentKind;
  /** Singular noun for badges and buttons ("Whiteboard"). */
  label: string;
  /** What people create with it. */
  creates: string;
  description: string;
  /** Structure of the document, which decides the editor chrome. */
  structure: 'infinite-canvas' | 'single-page' | 'slides';
  /** Export formats this editor offers. */
  exports: readonly ExportFormat[];
}

export const EDITORS: Readonly<Record<DocumentKind, EditorDef>> = {
  whiteboard: {
    kind: 'whiteboard',
    label: 'Whiteboard',
    creates: 'brainstorms, plans and diagrams',
    description: 'An infinite canvas for thinking together in real time.',
    structure: 'infinite-canvas',
    exports: ['png', 'svg', 'json'],
  },
  design: {
    kind: 'design',
    label: 'Design',
    creates: 'posters, social posts, invitations and certificates',
    description: 'A single page with real dimensions, text, shapes and image export.',
    structure: 'single-page',
    exports: ['png', 'svg', 'json'],
  },
  presentation: {
    kind: 'presentation',
    label: 'Presentation',
    creates: 'slide decks',
    description: 'Separate, independently editable slides you can reorder and export as a PDF.',
    structure: 'slides',
    exports: ['pdf', 'png', 'svg', 'json'],
  },
  workspace: {
    kind: 'workspace',
    label: 'Workspace',
    creates: 'a shared space that arranges your other projects',
    description:
      'An infinite canvas where projects sit side by side as live previews, with notes and sketches around them.',
    structure: 'infinite-canvas',
    exports: ['png', 'json'],
  },
};

export const EDITOR_LIST: readonly EditorDef[] = [
  EDITORS.whiteboard,
  EDITORS.design,
  EDITORS.presentation,
  EDITORS.workspace,
];

/** Template editors this build can create projects for. Drives template compatibility. */
export const IMPLEMENTED_EDITORS: readonly EditorKind[] = EDITOR_LIST.map((e) => e.kind).filter(
  (k): k is Exclude<DocumentKind, 'workspace'> => k !== 'workspace',
);

/** Resolve a project's editor. Unknown kinds (from a newer server) have none. */
export function editorFor(kind: string): EditorDef | null {
  return Object.prototype.hasOwnProperty.call(EDITORS, kind) ? EDITORS[kind as DocumentKind] : null;
}

export const projectPath = (id: string): string => `/board/${id}`;
