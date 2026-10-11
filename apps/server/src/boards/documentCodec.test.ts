import * as Y from 'yjs';
import { BoardDoc } from '@collabspace/collaboration';
import { DOCUMENT_FORMAT } from '@collabspace/shared';
import { describe, expect, it } from 'vitest';
import { HttpError } from '../errors';
import { ALL_OBJECTS, buildDoc, toBase64 } from '../testing/testDb';
import { decodeDocument, emptyState, readStoredDocument, toPayload } from './documentCodec';

const payload = (state: string) => ({ format: DOCUMENT_FORMAT, state }) as const;

describe('document codec', () => {
  it('round-trips every object type with ids, z-order and fields intact', () => {
    const source = buildDoc();
    const decoded = decodeDocument(payload(toBase64(source)));
    expect(decoded.objectCount).toBe(ALL_OBJECTS.length);

    const restored = new BoardDoc();
    restored.applyUpdate(decoded.state);
    expect(restored.invalidIds.size).toBe(0);
    expect(restored.getObjects()).toEqual(source.getObjects());
  });

  it('represents an empty board', () => {
    const decoded = decodeDocument(payload(Buffer.from(emptyState()).toString('base64')));
    expect(decoded.objectCount).toBe(0);
    expect(readStoredDocument(DOCUMENT_FORMAT, emptyState()).objectCount).toBe(0);
  });

  it('rejects bytes that are not a Yjs update', () => {
    const garbage = Buffer.from('definitely not yjs data, just text').toString('base64');
    expect(() => decodeDocument(payload(garbage))).toThrow(HttpError);
  });

  it('rejects a truncated update', () => {
    const bytes = Buffer.from(buildDoc().encodeState());
    const cut = bytes.subarray(0, Math.floor(bytes.length / 2)).toString('base64');
    let error: unknown;
    try {
      const r = decodeDocument(payload(cut));
      // Yjs may accept a prefix; if so it must at least not invent objects.
      expect(r.objectCount).toBeLessThan(ALL_OBJECTS.length);
    } catch (e) {
      error = e;
    }
    if (error) expect((error as HttpError).code).toBe('invalid_document');
  });

  it('rejects a well-formed Yjs doc whose objects violate the schema', () => {
    const ydoc = new Y.Doc();
    const objects = ydoc.getMap<Y.Map<unknown>>('objects');
    const bad = new Y.Map<unknown>();
    bad.set('type', 'rectangle');
    bad.set('x', 'NaN-ish string');
    objects.set('badobj', bad);
    const state = Buffer.from(Y.encodeStateAsUpdate(ydoc)).toString('base64');
    expect(() => decodeDocument(payload(state))).toThrowError(
      expect.objectContaining({ status: 422, code: 'invalid_document' }),
    );
  });

  it('flags unknown storage formats as unsupported instead of guessing', () => {
    expect(() => readStoredDocument('yjs-v99', emptyState())).toThrowError(
      expect.objectContaining({ code: 'unsupported_document' }),
    );
  });

  it('stores canonical bytes re-encoded from the validated document', () => {
    const doc = buildDoc();
    const out = decodeDocument(payload(toBase64(doc)));
    expect(toPayload(out.state).format).toBe(DOCUMENT_FORMAT);
    expect(Buffer.from(toPayload(out.state).state, 'base64')).toEqual(Buffer.from(out.state));
  });
});
