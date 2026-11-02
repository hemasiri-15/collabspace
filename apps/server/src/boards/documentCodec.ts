import { BoardDoc, validateDocumentModel, type LimitBreach } from '@collabspace/collaboration';
import {
  API_LIMITS,
  CURRENT_SCHEMA_VERSION,
  DOCUMENT_FORMAT,
  LIMITS,
  type DocumentKind,
  type DocumentPayload,
} from '@collabspace/shared';
import { HttpError } from '../errors';

export interface DecodedDocument {
  /** Canonical bytes to store: the state re-encoded from a validated BoardDoc, not the client's bytes. */
  state: Uint8Array;
  objectCount: number;
}

/** The state of an empty board (a Yjs doc with no content). */
export function emptyState(): Uint8Array {
  const doc = new BoardDoc();
  try {
    return doc.encodeState();
  } finally {
    doc.destroy();
  }
}

/**
 * Turn client-supplied base64 into validated, canonical Yjs state.
 *
 * Validation = actually loading it into a BoardDoc. Objects that fail the shared zod schema are
 * counted as invalid and the whole document is rejected, so malformed content can never reach
 * storage and later crash an editor. Re-encoding drops any bytes we did not understand.
 */
export function decodeDocument(
  payload: Pick<DocumentPayload, 'state'>,
  kind: DocumentKind = 'whiteboard',
): DecodedDocument {
  const bytes = Buffer.from(payload.state, 'base64');
  if (bytes.length > API_LIMITS.maxDocumentBytes) {
    throw new HttpError(413, 'payload_too_large', 'The document is too large to save.');
  }
  return loadAndValidate(bytes, 'invalid_document', 422, kind);
}

/** Validate state read back from storage. Failure means the stored row is unusable. */
export function readStoredDocument(
  format: string,
  state: Uint8Array,
  kind: DocumentKind = 'whiteboard',
): DecodedDocument {
  if (format !== DOCUMENT_FORMAT) {
    throw new HttpError(
      422,
      'unsupported_document',
      `This board uses document format "${format}", which this server cannot read.`,
    );
  }
  return loadAndValidate(state, 'unsupported_document', 422, kind);
}

function loadAndValidate(
  bytes: Uint8Array,
  code: 'invalid_document' | 'unsupported_document',
  status: number,
  kind: DocumentKind,
): DecodedDocument {
  const doc = new BoardDoc();
  try {
    try {
      doc.applyUpdate(bytes, 'storage');
    } catch {
      throw new HttpError(status, code, 'The document is not a valid board document.');
    }
    if (doc.invalidIds.size > 0) {
      throw new HttpError(status, code, 'The document contains invalid objects.', {
        invalidObjects: doc.invalidIds.size,
      });
    }
    // Objects of a type this build does not know are kept, never trimmed: a document over any limit
    // (total objects, recognised and preserved together, or the preserved data) is refused whole.
    const breach = doc.limitBreach();
    if (breach) throw limitBreachError(breach, status, code);
    // Kind-specific structure (a design's page, a deck's slides) is checked like object validity:
    // a project that would not open correctly is refused before it is stored.
    const problem = validateDocumentModel(kind, doc);
    if (problem) throw new HttpError(status, code, problem);
    return { state: doc.encodeState(), objectCount: doc.size };
  } finally {
    doc.destroy();
  }
}

/** The safe client-facing error for a document that is over a document-wide limit. */
export function limitBreachError(
  breach: LimitBreach,
  status = 422,
  code: 'invalid_document' | 'unsupported_document' = 'invalid_document',
): HttpError {
  if (breach === 'objects') {
    return new HttpError(status, code, 'The document has too many objects.', {
      maxObjects: LIMITS.maxObjectsPerBoard,
    });
  }
  return new HttpError(
    status,
    code,
    'The document holds too much data of types this version does not support.',
    { maxObjects: LIMITS.maxForeignObjects, maxBytes: LIMITS.maxForeignBytes },
  );
}

export function toPayload(state: Uint8Array): DocumentPayload {
  return {
    format: DOCUMENT_FORMAT,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    state: Buffer.from(state).toString('base64'),
  };
}

/**
 * Union of two Yjs states. A save never replaces stored content with a client snapshot: it merges,
 * so concurrent edits survive and nothing deleted by either side comes back.
 */
export function mergeDocuments(
  stored: Uint8Array,
  incoming: Uint8Array,
  kind: DocumentKind = 'whiteboard',
): DecodedDocument {
  const doc = new BoardDoc();
  try {
    doc.applyUpdate(stored, 'storage');
    doc.applyUpdate(incoming, 'storage');
    doc.purgeInvalid();
    const breach = doc.limitBreach();
    if (breach) throw limitBreachError(breach);
    const problem = validateDocumentModel(kind, doc);
    if (problem) throw new HttpError(422, 'invalid_document', problem);
    return { state: doc.encodeState(), objectCount: doc.size };
  } finally {
    doc.destroy();
  }
}
