import {
  DOCUMENT_FORMAT,
  previewObjectsOf,
  type CreateBoardRequest,
  type DocumentKind,
  type PageSpec,
  type Template,
  DEFAULT_ANIMATION,
} from '@collabspace/shared';
import { BoardDoc, validateDocumentModel } from '@collabspace/collaboration';
import { bytesToBase64 } from '../api/base64';
import { evaluateCompatibility, type Capabilities } from './compat';

export class TemplateError extends Error {
  constructor(
    message: string,
    readonly code: 'incompatible' | 'invalid' | 'build_failed',
    options?: ErrorOptions,
  ) {
    super(message, options);
  }
}

/** The page a design or deck template creates: its declared size, on its own or the theme colour. */
export function pageOf(t: Template): PageSpec | null {
  if (!t.page) return null;
  return {
    width: t.page.width,
    height: t.page.height,
    background: t.page.background ?? t.theme.background,
    label: t.page.label,
  };
}

/**
 * Build an independent project document from a template, in the model of the template's editor.
 *
 * Objects are deep-cloned (structuredClone) before being added, so nothing the new document holds
 * is shared with the template; ids and z-order are assigned fresh by the document, and a deck's
 * slides get fresh ids too. The result is validated against its kind's rules before it can reach
 * persistence.
 */
export function buildProjectDoc(t: Template, caps?: Capabilities): BoardDoc {
  const compat = evaluateCompatibility(t, caps);
  if (compat.status !== 'available') throw new TemplateError(compat.reason, 'incompatible');
  const content = t.content;
  const kind = content.editor;
  if (kind !== 'whiteboard' && kind !== 'design' && kind !== 'presentation')
    throw new TemplateError('Unsupported template.', 'incompatible');

  const doc = new BoardDoc();
  try {
    if (content.editor === 'whiteboard') {
      for (const object of structuredClone(content.objects)) doc.add(object);
    } else {
      const page = pageOf(t);
      if (!page) throw new Error('missing page');
      doc.setPage(page);
      if (content.editor === 'design') {
        for (const object of structuredClone(content.objects)) doc.add(object);
      } else {
        for (const slide of structuredClone(content.slides)) {
          const slideId = doc.addSlide();
          for (const object of slide.objects) doc.add({ ...object, slide: slideId });
        }
      }
    }
  } catch (err) {
    doc.destroy();
    throw new TemplateError(`"${t.title}" could not be built.`, 'build_failed', { cause: err });
  }
  const problem = validateDocumentModel(kind, doc);
  if (doc.size === 0 || doc.invalidIds.size > 0 || problem) {
    doc.destroy();
    throw new TemplateError(`"${t.title}" produced an invalid document.`, 'invalid');
  }
  return doc;
}

/** The exact body for `POST /api/v1/boards`. The project kind is the template's editor. */
export function projectRequestFromTemplate(t: Template, caps?: Capabilities): CreateBoardRequest {
  const doc = buildProjectDoc(t, caps);
  try {
    return {
      title: t.title,
      kind: t.content.editor as DocumentKind,
      document: { format: DOCUMENT_FORMAT, state: bytesToBase64(doc.encodeState()) },
    };
  } finally {
    doc.destroy();
  }
}

/** Objects for a template's preview (any template, including preview-only). Never persisted. */
export function buildPreviewDoc(t: Template): BoardDoc {
  const doc = new BoardDoc();
  for (const object of structuredClone(previewObjectsOf(t))) doc.add(object);
  return doc;
}

/** Preview of one slide of a presentation template (or the whole preview for other kinds). */
export function buildSlidePreviewDoc(t: Template, index: number): BoardDoc {
  const c = t.content;
  if (c.editor !== 'presentation') return buildPreviewDoc(t);
  const doc = new BoardDoc();
  for (const object of structuredClone(c.slides[index]?.objects ?? [])) doc.add(object);
  return doc;
}

/** A blank project of `kind` with the given page (designs, presentations). */
export function blankProjectRequest(
  kind: DocumentKind,
  options: { title?: string; page?: PageSpec } = {},
): CreateBoardRequest {
  if (kind === 'whiteboard') return {};
  if (kind === 'workspace') {
    // A workspace has no page: an empty document, sent explicitly because only whiteboards may omit it.
    const empty = new BoardDoc();
    try {
      return {
        title: options.title ?? 'Untitled workspace',
        kind,
        document: { format: DOCUMENT_FORMAT, state: bytesToBase64(empty.encodeState()) },
      };
    } finally {
      empty.destroy();
    }
  }
  const page = options.page;
  if (!page) throw new Error(`A blank ${kind} needs a page size.`);
  const doc = new BoardDoc();
  try {
    doc.setPage(page);
    if (kind === 'presentation') doc.addSlide();
    return {
      ...(options.title ? { title: options.title } : {}),
      kind,
      document: { format: DOCUMENT_FORMAT, state: bytesToBase64(doc.encodeState()) },
    };
  } finally {
    doc.destroy();
  }
}

/** An animation is a presentation whose slides are frames: a landscape page, a few empty frames, timing set. */
export const ANIMATION_PAGE: PageSpec = {
  width: 960,
  height: 540,
  background: '#ffffff',
  label: 'Animation 16:9',
};

export function blankAnimationRequest(
  options: { title?: string; frames?: number } = {},
): CreateBoardRequest {
  const doc = new BoardDoc();
  try {
    doc.setPage(ANIMATION_PAGE);
    const frames = Math.max(1, Math.min(12, options.frames ?? 3));
    for (let i = 0; i < frames; i++) doc.addSlide();
    doc.setAnimation(DEFAULT_ANIMATION);
    return {
      title: options.title ?? 'Untitled animation',
      kind: 'presentation',
      document: { format: DOCUMENT_FORMAT, state: bytesToBase64(doc.encodeState()) },
    };
  } finally {
    doc.destroy();
  }
}
