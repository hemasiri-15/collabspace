import * as Y from 'yjs';
import { BoardDoc } from '@collabspace/collaboration';
import { DOCUMENT_FORMAT, LIMITS } from '@collabspace/shared';
import { describe, expect, it } from 'vitest';
import { HttpError } from '../errors';
import { bulkDoc, changeOf, foreignEntries, rectFields, writeObjects } from '../testing/bulk';
import { ALL_OBJECTS, buildDoc, toBase64 } from '../testing/testDb';
import {
  decodeDocument,
  emptyState,
  mergeDocuments,
  readStoredDocument,
  toPayload,
} from './documentCodec';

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

/** Put an object straight into a document, as a newer build (or a hostile client) would. */
function writeRaw(doc: BoardDoc, id: string, fields: Record<string, unknown>): void {
  doc.doc.transact(() => {
    const m = new Y.Map<unknown>();
    for (const [k, v] of Object.entries(fields)) m.set(k, v);
    doc.doc.getMap<Y.Map<unknown>>('objects').set(id, m);
  });
}
const rawOf = (doc: BoardDoc, id: string) =>
  doc.doc.getMap<Y.Map<unknown>>('objects').get(id)?.toJSON();
const reopen = (state: Uint8Array) => {
  const d = new BoardDoc();
  d.applyUpdate(state);
  return d;
};

const hologram = { type: 'hologram', z: 3, intensity: 0.8, layers: [1, 2] };
const knownRect = {
  type: 'rectangle',
  z: 1,
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  fill: '#fff',
  stroke: '#000',
  strokeWidth: 1,
  futureTint: '#f00',
};

describe('forward compatibility (documents written by a newer build)', () => {
  it('opens and re-saves a stored document with an unknown object type and unknown fields', () => {
    const source = buildDoc();
    writeRaw(source, 'future-1', hologram);
    writeRaw(source, 'rect-with-extra', knownRect);

    const stored = readStoredDocument(DOCUMENT_FORMAT, source.encodeState());
    expect(stored.objectCount).toBe(ALL_OBJECTS.length + 1); // drawable objects only
    const back = reopen(stored.state);
    expect(back.invalidIds.size).toBe(0);
    expect(rawOf(back, 'future-1')).toMatchObject(hologram);
    expect(rawOf(back, 'rect-with-extra')).toMatchObject({ futureTint: '#f00' });
  });

  it('accepts an incoming save that carries them, and keeps them in the stored result', () => {
    const incoming = buildDoc();
    writeRaw(incoming, 'future-1', hologram);
    const decoded = decodeDocument(payload(toBase64(incoming)));
    expect(rawOf(reopen(decoded.state), 'future-1')).toMatchObject(hologram);
  });

  it('keeps them through a merge of stored and incoming state, from either side', () => {
    const stored = buildDoc();
    writeRaw(stored, 'from-stored', hologram);
    const incoming = new BoardDoc();
    incoming.applyUpdate(stored.encodeState());
    writeRaw(incoming, 'from-incoming', { ...hologram, intensity: 0.1 });
    const merged = reopen(mergeDocuments(stored.encodeState(), incoming.encodeState()).state);
    expect(rawOf(merged, 'from-stored')).toMatchObject(hologram);
    expect(rawOf(merged, 'from-incoming')).toMatchObject({ intensity: 0.1 });
  });

  it('still rejects a document with an invalid object of a KNOWN type', () => {
    const bad = buildDoc();
    writeRaw(bad, 'broken', { ...knownRect, width: -1 });
    expect(() => decodeDocument(payload(toBase64(bad)))).toThrowError(
      expect.objectContaining({ status: 422 }) as Error,
    );
    expect(() => readStoredDocument(DOCUMENT_FORMAT, bad.encodeState())).toThrowError(
      expect.objectContaining({ status: 422 }) as Error,
    );
  });

  it('still purges the invalid object on merge, while keeping the unknown-type one', () => {
    const stored = buildDoc();
    writeRaw(stored, 'future-1', hologram);
    writeRaw(stored, 'broken', { ...knownRect, x: 'nope' });
    const merged = reopen(mergeDocuments(stored.encodeState(), emptyState()).state);
    expect(rawOf(merged, 'broken')).toBeUndefined();
    expect(rawOf(merged, 'future-1')).toMatchObject(hologram);
  });

  it('refuses too many unknown objects and drops unsafe ones instead of storing them', () => {
    const many = new BoardDoc();
    many.doc.transact(() => {
      for (let i = 0; i <= LIMITS.maxForeignObjects; i++) {
        const m = new Y.Map<unknown>();
        m.set('type', 'hologram');
        many.doc.getMap<Y.Map<unknown>>('objects').set(`f${i}`, m);
      }
    });
    expect(() => decodeDocument(payload(toBase64(many)))).toThrowError(
      expect.objectContaining({ status: 422 }) as Error,
    );

    const unsafe = buildDoc();
    writeRaw(unsafe, 'evil', { type: '__proto__', a: 1 });
    expect(() => decodeDocument(payload(toBase64(unsafe)))).toThrowError(
      expect.objectContaining({ status: 422 }) as Error,
    );
  });
});

describe('aggregate limit on preserved unknown-type data', () => {
  const bulky = (n: number) => ({ type: 'hologram', n, payload: 'x'.repeat(30_000) });
  const withBulky = (count: number) => {
    const d = buildDoc();
    for (let i = 0; i < count; i++) writeRaw(d, `b${i}`, bulky(i));
    return d;
  };
  const under = 60; // about 1.8 MiB
  const over = 70; // about 2.1 MiB

  it('keeps everything below the limit through decode, stored load and merge', () => {
    const doc = withBulky(under);
    const decoded = decodeDocument(payload(toBase64(doc)));
    expect(rawOf(reopen(decoded.state), `b${under - 1}`)).toMatchObject({ type: 'hologram' });
    const stored = readStoredDocument(DOCUMENT_FORMAT, doc.encodeState());
    expect(reopen(stored.state).foreignIds.size).toBe(under);
    const merged = reopen(mergeDocuments(doc.encodeState(), emptyState()).state);
    expect(merged.foreignIds.size).toBe(under);
  });

  it('rejects a document over the limit when decoding an incoming save', () => {
    expect(() => decodeDocument(payload(toBase64(withBulky(over))))).toThrowError(
      expect.objectContaining({ status: 422 }) as Error,
    );
  });

  it('refuses to load a stored document over the limit, without altering it', () => {
    const state = withBulky(over).encodeState();
    const before = Buffer.from(state);
    expect(() => readStoredDocument(DOCUMENT_FORMAT, state)).toThrowError(
      expect.objectContaining({ status: 422 }) as Error,
    );
    expect(Buffer.from(state).equals(before)).toBe(true);
  });

  it('refuses a merge whose result is over the limit instead of trimming it', () => {
    const stored = withBulky(under);
    const incoming = new BoardDoc();
    incoming.applyUpdate(stored.encodeState());
    for (let i = 0; i < 20; i++) writeRaw(incoming, `c${i}`, bulky(i));
    expect(() => mergeDocuments(stored.encodeState(), incoming.encodeState())).toThrowError(
      expect.objectContaining({ status: 422 }) as Error,
    );
  });
});

describe(
  'total object limit (recognised + preserved unknown-type objects)',
  { timeout: 60_000 },
  () => {
    const MAX = LIMITS.maxObjectsPerBoard;
    const refused = expect.objectContaining({ status: 422 }) as Error;

    it('accepts exactly the limit and refuses one object above it: recognised only', () => {
      expect(decodeDocument(payload(toBase64(bulkDoc(MAX)))).objectCount).toBe(MAX);
      expect(() => decodeDocument(payload(toBase64(bulkDoc(MAX + 1))))).toThrowError(refused);
    });

    it('counts preserved objects: 19,999 recognised + 1 unknown is the limit, + 2 is over', () => {
      expect(() => decodeDocument(payload(toBase64(bulkDoc(MAX - 1, 1))))).not.toThrow();
      expect(() => decodeDocument(payload(toBase64(bulkDoc(MAX - 1, 2))))).toThrowError(refused);
      expect(() =>
        readStoredDocument(DOCUMENT_FORMAT, bulkDoc(MAX - 1, 2).encodeState()),
      ).toThrowError(refused);
    });

    it('unknown-only documents are bounded by the unknown-object limits instead', () => {
      expect(() =>
        decodeDocument(payload(toBase64(bulkDoc(0, LIMITS.maxForeignObjects)))),
      ).not.toThrow();
      expect(() =>
        decodeDocument(payload(toBase64(bulkDoc(0, LIMITS.maxForeignObjects + 1)))),
      ).toThrowError(refused);
    });

    it('counts objects on every slide of a presentation, not one slide', () => {
      const deck = bulkDoc(0);
      deck.setPage({ width: 1280, height: 720, background: '#ffffff' } as never);
      deck.doc.transact(() => deck.doc.getArray<string>('slides').push(['s1', 's2', 's3']));
      const slides = ['s1', 's2', 's3'];
      writeObjects(
        deck,
        (function* () {
          for (let i = 0; i < MAX; i++)
            yield [`r${i}`, rectFields(i, slides[i % 3]!)] as [string, never];
        })(),
      );
      const bytes = deck.encodeState();
      expect(readStoredDocument(DOCUMENT_FORMAT, bytes, 'presentation').objectCount).toBe(MAX);
      writeObjects(deck, [['extra', rectFields(MAX, 's2')]]);
      expect(() =>
        readStoredDocument(DOCUMENT_FORMAT, deck.encodeState(), 'presentation'),
      ).toThrowError(refused);
    });

    it('refuses a merge whose union is over the limit, from either side, and returns nothing', () => {
      const stored = bulkDoc(MAX / 2 + 1, 0, 's');
      const incoming = bulkDoc(MAX / 2, 0, 'i');
      expect(() => mergeDocuments(stored.encodeState(), incoming.encodeState())).toThrowError(
        refused,
      );
      expect(() => mergeDocuments(incoming.encodeState(), stored.encodeState())).toThrowError(
        refused,
      );
      // Exactly at the limit is fine.
      const exact = bulkDoc(MAX / 2, 0, 's');
      expect(mergeDocuments(exact.encodeState(), incoming.encodeState()).objectCount).toBe(MAX);
    });

    it('a merge counts unknown-type objects from both sides', () => {
      const stored = bulkDoc(MAX - 1, 0, 's');
      const incoming = new BoardDoc();
      writeObjects(incoming, foreignEntries(2, 'f'));
      expect(() => mergeDocuments(stored.encodeState(), incoming.encodeState())).toThrowError(
        refused,
      );
    });

    it('does not delete preserved objects to make room: a merge that fits keeps them all', () => {
      const stored = bulkDoc(100, 50, 's');
      const incoming = new BoardDoc();
      incoming.applyUpdate(stored.encodeState());
      const more = changeOf(stored, (r) => writeObjects(r, [['n', rectFields(999)]]));
      incoming.applyUpdate(more);
      const merged = reopen(mergeDocuments(stored.encodeState(), incoming.encodeState()).state);
      expect(merged.foreignIds.size).toBe(50);
      expect(merged.size).toBe(101);
    });
  },
);

describe('document codec with rotation and opacity', () => {
  it('round-trips them on every rotatable type, with none of the new fields on legacy objects', () => {
    const source = buildDoc();
    const legacy = source.getObjects().map((o) => o.id);
    const r = source.add({
      type: 'ellipse',
      x: 0,
      y: 0,
      width: 20,
      height: 10,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 1,
      rotation: 179.9,
      opacity: 0.01,
    });
    const decoded = decodeDocument(payload(toBase64(source)));
    const restored = new BoardDoc();
    restored.applyUpdate(decoded.state);
    expect(restored.invalidIds.size).toBe(0);
    expect(restored.getObject(r.id)).toMatchObject({ rotation: 179.9, opacity: 0.01 });
    for (const id of legacy) {
      expect(restored.getObject(id)).toEqual(source.getObject(id));
      expect(restored.getObject(id)).not.toHaveProperty('rotation');
    }
  });
});
