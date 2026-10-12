import { DOCUMENT_FORMAT } from '@collabspace/shared';
import { BoardDoc } from '@collabspace/collaboration';
import { bytesToBase64 } from '../api/base64';
import type { TemplateDefinition } from './types';

export class InvalidTemplateError extends Error {}

/** Build the template into a brand-new document and verify it before anything is saved. */
export function buildTemplateDoc(template: TemplateDefinition): BoardDoc {
  const doc = new BoardDoc();
  try {
    template.build(doc);
  } catch (err) {
    doc.destroy();
    throw new InvalidTemplateError(`Template "${template.id}" failed to build.`, { cause: err });
  }
  if (doc.size === 0 || doc.invalidIds.size > 0) {
    doc.destroy();
    throw new InvalidTemplateError(`Template "${template.id}" produced an invalid document.`);
  }
  return doc;
}

/** The payload for `POST /boards`: a fresh, independent, validated copy. */
export function templateDocumentPayload(template: TemplateDefinition) {
  const doc = buildTemplateDoc(template);
  try {
    return { format: DOCUMENT_FORMAT, state: bytesToBase64(doc.encodeState()) } as const;
  } finally {
    doc.destroy();
  }
}
