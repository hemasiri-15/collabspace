import { IMPLEMENTED_EDITORS } from '../editors/registry';
import { CATEGORY_IDS, type CategoryId, type EditorKind, type Template } from '@collabspace/shared';

/** What this build of the app can actually create and edit. Extend when a new editor ships. */
export interface Capabilities {
  editors: readonly EditorKind[];
}
export const CURRENT_CAPABILITIES: Capabilities = { editors: IMPLEMENTED_EDITORS };

export type Compatibility = { status: 'available' } | { status: 'preview-only'; reason: string };

const EDITOR_NAMES: Record<EditorKind, string> = {
  whiteboard: 'whiteboard',
  design: 'design',
  presentation: 'presentation',
  document: 'document',
  website: 'website',
  video: 'video',
  image: 'image',
};

/** A template is creatable only if the editor that owns its document model exists in this build. */
export function evaluateCompatibility(
  t: Template,
  caps: Capabilities = CURRENT_CAPABILITIES,
): Compatibility {
  const editor = t.content.editor;
  if (caps.editors.includes(editor)) return { status: 'available' };
  return {
    status: 'preview-only',
    reason:
      'note' in t.content
        ? t.content.note
        : `Needs the ${EDITOR_NAMES[editor]} editor, which is not available.`,
  };
}

export const isCreatable = (t: Template, caps?: Capabilities): boolean =>
  evaluateCompatibility(t, caps).status === 'available';

export type CategoryStatus = 'available' | 'preview-only' | 'coming-later';

/** Derived from the real library, so a category can never claim more than its templates deliver. */
export function categoryStatus(
  category: CategoryId,
  templates: readonly Template[],
  caps?: Capabilities,
): CategoryStatus {
  const inCategory = templates.filter((t) => t.category === category);
  if (inCategory.some((t) => isCreatable(t, caps))) return 'available';
  return inCategory.length > 0 ? 'preview-only' : 'coming-later';
}

export function categorySummary(templates: readonly Template[], caps?: Capabilities) {
  return CATEGORY_IDS.map((id) => ({
    id,
    status: categoryStatus(id, templates, caps),
    count: templates.filter((t) => t.category === id).length,
  }));
}
