import * as Y from 'yjs';
import { BoardDoc } from '@collabspace/collaboration';

/**
 * Cheap bulk fixtures for the document-limit tests. Objects are written straight into the Yjs
 * document in one transaction (as a newer build, or a hostile client, would), so a 20,000-object
 * board takes a fraction of a second instead of one validated `add()` per object.
 */

export type RawObject = Record<string, unknown>;

export const rectFields = (z: number, slide?: string): RawObject => ({
  type: 'rectangle',
  z,
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  fill: '#ffffff',
  stroke: '#000000',
  strokeWidth: 1,
  ...(slide ? { slide } : {}),
});

/** An object of a type this build does not know. */
export const foreignFields = (): RawObject => ({ type: 'hologram', intensity: 1 });

export function writeObjects(doc: BoardDoc, entries: Iterable<[string, RawObject]>): void {
  doc.doc.transact(() => {
    const objects = doc.doc.getMap<Y.Map<unknown>>('objects');
    for (const [id, fields] of entries) {
      const m = new Y.Map<unknown>();
      for (const [k, v] of Object.entries(fields)) m.set(k, v);
      objects.set(id, m);
    }
  });
}

export function* rectEntries(count: number, prefix: string): Generator<[string, RawObject]> {
  for (let i = 0; i < count; i++) yield [`${prefix}${i}`, rectFields(i)];
}

export function* foreignEntries(count: number, prefix: string): Generator<[string, RawObject]> {
  for (let i = 0; i < count; i++) yield [`${prefix}${i}`, foreignFields()];
}

/** A document with `rects` recognised and `foreign` unknown-type objects. */
export function bulkDoc(rects: number, foreign = 0, prefix = 'o'): BoardDoc {
  const doc = new BoardDoc();
  writeObjects(doc, rectEntries(rects, `${prefix}r`));
  writeObjects(doc, foreignEntries(foreign, `${prefix}f`));
  return doc;
}

/** The change a replica of `base` makes: returned as an update that `base` has not seen. */
export function changeOf(base: BoardDoc, change: (replica: BoardDoc) => void): Uint8Array {
  const replica = new BoardDoc();
  replica.applyUpdate(base.encodeState());
  change(replica);
  return replica.encodeUpdateSince(base.encodeStateVector());
}
