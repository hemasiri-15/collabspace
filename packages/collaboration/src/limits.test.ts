import { describe, expect, it } from 'vitest';
import * as Y from 'yjs';
import { foreignObjectBytes, LIMITS } from '@collabspace/shared';
import { BoardDoc } from './boardDoc';

/**
 * Boundaries of the document-wide limits: total objects (recognised + preserved unknown-type),
 * and the preserved unknown-type data (per object, count, aggregate bytes). Nothing is trimmed to
 * fit: a limit is either respected or the update/document is refused.
 */

const objects = (d: BoardDoc) => d.doc.getMap<Y.Map<unknown>>('objects');

/** Write many raw objects in one transaction (the bulk is what keeps these fixtures cheap). */
function writeMany(d: BoardDoc, entries: Iterable<[string, Record<string, unknown>]>): void {
  d.doc.transact(() => {
    for (const [id, fields] of entries) {
      const m = new Y.Map<unknown>();
      for (const [k, v] of Object.entries(fields)) m.set(k, v);
      objects(d).set(id, m);
    }
  });
}

const rect = (z: number, slide?: string) => ({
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

/** A preserved object whose JSON is exactly `bytes` long (ASCII filler). */
function sized(bytes: number, type = 'hologram'): Record<string, unknown> {
  const base = JSON.stringify({ type, p: '' }).length;
  expect(bytes).toBeGreaterThanOrEqual(base);
  return { type, p: 'x'.repeat(bytes - base) };
}

const tiny = { type: 'hologram' };

function* range<T>(n: number, make: (i: number) => T): Generator<T> {
  for (let i = 0; i < n; i++) yield make(i);
}

/** Update from `from` to a replica that has applied `change` on top of it. */
function updateFrom(from: BoardDoc, change: (d: BoardDoc) => void): Uint8Array {
  const replica = new BoardDoc();
  replica.applyUpdate(from.encodeState());
  change(replica);
  return replica.encodeUpdateSince(from.encodeStateVector());
}

describe('per-object size of a preserved object (UTF-8 JSON bytes)', () => {
  it('keeps an object of exactly 32 KiB and refuses one byte more', () => {
    expect(foreignObjectBytes(sized(LIMITS.maxForeignObjectBytes))).toBe(
      LIMITS.maxForeignObjectBytes,
    );
    expect(foreignObjectBytes(sized(LIMITS.maxForeignObjectBytes + 1))).toBeNull();

    const d = new BoardDoc();
    writeMany(d, [['at', sized(LIMITS.maxForeignObjectBytes)]]);
    writeMany(d, [['over', sized(LIMITS.maxForeignObjectBytes + 1)]]);
    expect(d.foreignIds.has('at')).toBe(true);
    expect(d.foreignIds.has('over')).toBe(false);
    expect(d.invalidIds.has('over')).toBe(true); // refused data is treated like any invalid object
  });

  it('counts bytes, not characters: multibyte text reaches the limit sooner', () => {
    const base = JSON.stringify({ type: 'hologram', p: '' }).length;
    // "é" is 2 bytes in UTF-8, "€" 3, an emoji 4 (and 2 UTF-16 units).
    const room = LIMITS.maxForeignObjectBytes - base;
    const two = { type: 'hologram', p: 'é'.repeat(Math.floor(room / 2)) };
    expect(foreignObjectBytes(two)).toBe(base + 2 * Math.floor(room / 2));
    const overTwo = { type: 'hologram', p: 'é'.repeat(Math.floor(room / 2) + 1) };
    expect(foreignObjectBytes(overTwo)).toBeNull(); // 16,384 characters would pass a char count
    expect(foreignObjectBytes({ type: 'hologram', p: '€'.repeat(Math.floor(room / 3)) })).not.toBe(
      null,
    );
    expect(foreignObjectBytes({ type: 'hologram', p: '€'.repeat(Math.floor(room / 3) + 1) })).toBe(
      null,
    );
    expect(foreignObjectBytes({ type: 'hologram', p: '😀'.repeat(Math.floor(room / 4) + 1) })).toBe(
      null,
    );
  });

  it('refuses values that cannot be serialised or whose type is not a safe name', () => {
    expect(foreignObjectBytes({ type: 'hologram', n: BigInt(1) })).toBeNull(); // JSON.stringify throws
    const cyclic: Record<string, unknown> = { type: 'hologram' };
    cyclic.self = cyclic;
    expect(foreignObjectBytes(cyclic)).toBeNull();
    let deep: unknown = 'leaf';
    for (let i = 0; i < 200_000; i++) deep = [deep]; // blows the stack inside JSON.stringify
    expect(foreignObjectBytes({ type: 'hologram', deep })).toBeNull();
    for (const type of ['__proto__', 'constructor ', '', 'x'.repeat(33), '1abc', 'a b', 'a.b', 7]) {
      expect(foreignObjectBytes({ type })).toBeNull();
    }
    expect(foreignObjectBytes(null)).toBeNull();
    expect(foreignObjectBytes([{ type: 'hologram' }])).toBeNull();
    expect(foreignObjectBytes('hologram')).toBeNull();
  });

  it('a BigInt stored in the document makes the object invalid, not a crash or a bypass', () => {
    const d = new BoardDoc();
    writeMany(d, [['big', { type: 'hologram', n: BigInt(5) }]]);
    expect(d.foreignIds.has('big')).toBe(false);
    expect(d.invalidIds.has('big')).toBe(true);
  });

  it('cannot hide bytes in a "__proto__" field (toJSON would not count them)', () => {
    const d = new BoardDoc();
    writeMany(d, [
      ['evil-obj', { type: 'hologram', ['__proto__']: { pad: 'x'.repeat(100_000) } }],
      ['evil-str', { type: 'hologram', ['__proto__']: 'x'.repeat(100_000) }],
      ['fine', tiny],
    ]);
    expect([...d.foreignIds]).toEqual(['fine']);
    expect(d.invalidIds.has('evil-obj')).toBe(true);
    expect(d.invalidIds.has('evil-str')).toBe(true);
    expect(d.foreignBytes).toBe(JSON.stringify(tiny).length);
  });
});

describe('number of preserved objects', () => {
  it('allows exactly 2,000 and reports 2,001 as over the limit, without deleting any', () => {
    const d = new BoardDoc();
    writeMany(
      d,
      range(LIMITS.maxForeignObjects, (i) => [`f${i}`, tiny]),
    );
    expect(d.foreignIds.size).toBe(2_000);
    expect(d.foreignLimitsExceeded()).toBe(false);
    expect(d.limitBreach()).toBeNull();

    writeMany(d, [['one-more', tiny]]);
    expect(d.foreignIds.size).toBe(2_001);
    expect(d.limitBreach()).toBe('foreign');
    expect(d.purgeInvalid()).toEqual([]); // nothing is removed to fit
    expect(d.foreignIds.size).toBe(2_001);
  });
});

describe('aggregate size of preserved objects', () => {
  const MIB2 = LIMITS.maxForeignBytes;

  it('allows exactly 2 MiB (64 objects of 32 KiB) and refuses growth beyond it', () => {
    const per = LIMITS.maxForeignObjectBytes;
    const d = new BoardDoc();
    writeMany(
      d,
      range(MIB2 / per, (i) => [`a${i}`, sized(per)]),
    );
    expect(d.foreignBytes).toBe(MIB2);
    expect(d.limitBreach()).toBeNull();
    // Even the smallest legal object would take it over.
    expect(d.wouldBreakLimits(updateFrom(d, (r) => writeMany(r, [['z', tiny]])))).toBe('foreign');
    expect(d.foreignIds.size).toBe(64);
  });

  it('is exactly at the limit with 2 MiB - 1 free: a byte-exact boundary', () => {
    // 2 MiB - 1 byte in total passes; 2 MiB passes; 2 MiB + 1 fails (sizes spread over 65 objects).
    const make = (total: number) => {
      const d = new BoardDoc();
      const n = 65;
      const each = Math.floor(total / n);
      const extra = total - each * n;
      writeMany(
        d,
        range(n, (i) => [`o${i}`, sized(each + (i < extra ? 1 : 0))]),
      );
      return d;
    };
    expect(make(MIB2 - 1).limitBreach()).toBeNull();
    expect(make(MIB2).limitBreach()).toBeNull();
    const over = make(MIB2 + 1);
    expect(over.foreignBytes).toBe(MIB2 + 1);
    expect(over.limitBreach()).toBe('foreign');
  });
});

describe('total objects: recognised + preserved, across all slides', { timeout: 60_000 }, () => {
  const MAX = LIMITS.maxObjectsPerBoard;

  it('counts recognised objects only', () => {
    const d = new BoardDoc();
    writeMany(
      d,
      range(MAX, (i) => [`r${i}`, rect(i)]),
    );
    expect(d.totalObjects).toBe(MAX);
    expect(d.limitBreach()).toBeNull();
    writeMany(d, [['extra', rect(MAX)]]);
    expect(d.totalObjects).toBe(MAX + 1);
    expect(d.limitBreach()).toBe('objects');
    expect(d.getObjects()).toHaveLength(MAX + 1); // nothing was trimmed
  });

  it('counts preserved objects only', () => {
    const d = new BoardDoc();
    writeMany(
      d,
      range(LIMITS.maxForeignObjects, (i) => [`f${i}`, tiny]),
    );
    expect(d.totalObjects).toBe(2_000);
    expect(d.size).toBe(0); // the recognised count alone would miss them
  });

  it('counts both together: recognised + preserved is what the limit applies to', () => {
    const d = new BoardDoc();
    writeMany(
      d,
      range(MAX - 2, (i) => [`r${i}`, rect(i)]),
    );
    writeMany(d, [
      ['f1', tiny],
      ['f2', tiny],
    ]);
    expect(d.size).toBe(MAX - 2);
    expect(d.foreignIds.size).toBe(2);
    expect(d.totalObjects).toBe(MAX); // exactly at the limit
    expect(d.limitBreach()).toBeNull();
    writeMany(d, [['f3', tiny]]);
    expect(d.totalObjects).toBe(MAX + 1); // one above
    expect(d.limitBreach()).toBe('objects');
  });

  it('counts objects on every slide, not just the active one', () => {
    const d = new BoardDoc();
    writeMany(d, [
      ['a', rect(1, 's1')],
      ['b', rect(2, 's2')],
      ['c', rect(3, 's3')],
    ]);
    d.setActiveSlide('s1');
    expect(d.getObjects()).toHaveLength(1); // the editing view is one slide...
    expect(d.size).toBe(3); // ...but the document holds three
    expect(d.totalObjects).toBe(3);
    writeMany(d, [['f', tiny]]);
    expect(d.totalObjects).toBe(4);
  });

  it('does not count objects that fail validation (they are purged)', () => {
    const d = new BoardDoc();
    writeMany(d, [
      ['ok', rect(1)],
      ['bad', { ...rect(2), width: -5 }],
    ]);
    expect(d.totalObjects).toBe(1);
  });
});

describe(
  'wouldBreakLimits: only growth past a limit is refused, and nothing is changed',
  { timeout: 60_000 },
  () => {
    const MAX = LIMITS.maxObjectsPerBoard;

    it('refuses an update that takes the total from exactly the limit to one above', () => {
      const live = new BoardDoc();
      writeMany(
        live,
        range(MAX - 1, (i) => [`r${i}`, rect(i)]),
      );
      const before = live.encodeState();

      const toLimit = updateFrom(live, (r) => writeMany(r, [['n1', rect(MAX)]]));
      expect(live.wouldBreakLimits(toLimit)).toBeNull(); // exactly 20,000
      live.applyUpdate(toLimit);
      expect(live.totalObjects).toBe(MAX);

      const aboveLimit = updateFrom(live, (r) => writeMany(r, [['n2', rect(MAX + 1)]]));
      expect(live.wouldBreakLimits(aboveLimit)).toBe('objects');
      const foreignAbove = updateFrom(live, (r) => writeMany(r, [['n3', tiny]]));
      expect(live.wouldBreakLimits(foreignAbove)).toBe('objects'); // preserved objects count too
      expect(live.totalObjects).toBe(MAX); // nothing was applied
      expect(live.encodeState().length).toBeGreaterThan(before.length); // (it has n1)
      expect(live.has('n2')).toBe(false);
    });

    it('lets an over-limit document shrink, and an update that adds and removes net-shrink', () => {
      const over = new BoardDoc();
      writeMany(
        over,
        range(MAX + 3, (i) => [`r${i}`, rect(i)]),
      );
      expect(over.limitBreach()).toBe('objects');

      const shrink = updateFrom(over, (r) => r.remove(['r0', 'r1']));
      expect(over.wouldBreakLimits(shrink)).toBeNull();
      const mixed = updateFrom(over, (r) => {
        r.remove(['r0', 'r1', 'r2']);
        writeMany(r, [['n', rect(MAX + 10)]]); // 3 out, 1 in: net -2
      });
      expect(over.wouldBreakLimits(mixed)).toBeNull();
      const grow = updateFrom(over, (r) => writeMany(r, [['n', rect(MAX + 11)]]));
      expect(over.wouldBreakLimits(grow)).toBe('objects');
      expect(over.totalObjects).toBe(MAX + 3); // untouched throughout
    });

    it('judges preserved data on net change when an update both removes and adds', () => {
      const live = new BoardDoc();
      writeMany(
        live,
        range(LIMITS.maxForeignObjects, (i) => [`f${i}`, tiny]),
      );
      const swap = updateFrom(live, (r) => {
        r.doc.transact(() => objects(r).delete('f0'));
        writeMany(r, [['g', tiny]]); // one out, one in: still 2,000
      });
      expect(live.wouldBreakLimits(swap)).toBeNull();
      const net = updateFrom(live, (r) => writeMany(r, [['g', tiny]]));
      expect(live.wouldBreakLimits(net)).toBe('foreign');
      expect(live.foreignIds.size).toBe(2_000);
      expect(live.foreignIds.has('f0')).toBe(true); // the rejected check deleted nothing
    });

    it('a rejected update leaves preserved data byte for byte as it was', () => {
      const live = new BoardDoc();
      writeMany(
        live,
        range(64, (i) => [`a${i}`, sized(LIMITS.maxForeignObjectBytes)]),
      );
      const snapshot = JSON.stringify([...live.foreignIds].sort());
      const bytes = live.foreignBytes;
      const grow = updateFrom(live, (r) => writeMany(r, [['more', sized(100)]]));
      expect(live.wouldBreakLimits(grow)).toBe('foreign');
      expect(JSON.stringify([...live.foreignIds].sort())).toBe(snapshot);
      expect(live.foreignBytes).toBe(bytes);
    });

    it('reports pending updates, which could integrate later', () => {
      const live = new BoardDoc();
      expect(live.hasPendingUpdates()).toBe(false);
      // The second of two changes by one client, delivered without the first: it has a gap before it
      // and waits inside the document until the first arrives.
      const client = new BoardDoc();
      writeMany(client, [['first', tiny]]);
      const afterFirst = client.encodeStateVector();
      writeMany(client, [['second', tiny]]);
      const second = client.encodeUpdateSince(afterFirst);
      live.applyUpdate(second);
      expect(live.hasPendingUpdates()).toBe(true);
      expect(live.foreignIds.size).toBe(0); // nothing is visible yet...
      live.applyUpdate(client.encodeUpdateSince(live.encodeStateVector()));
      expect(live.foreignIds.size).toBe(2); // ...until the missing change arrives
      expect(live.hasPendingUpdates()).toBe(false);
    });
  },
);

describe('mayBreakLimits: the cheap gate in front of the exact check', { timeout: 60_000 }, () => {
  const MAX = LIMITS.maxObjectsPerBoard;
  /** An update that adds objects, built on its own replica (like a client's small edit). */
  const adds = (entries: Array<[string, Record<string, unknown>]>) => {
    const d = new BoardDoc();
    writeMany(d, entries);
    return d.encodeState();
  };

  it('lets ordinary edits through without building a copy of the board', () => {
    const live = new BoardDoc();
    writeMany(
      live,
      range(500, (i) => [`r${i}`, rect(i)]),
    );
    expect(live.mayBreakLimits(adds([['n', rect(9)]]))).toBe(false);
    expect(live.mayBreakLimits(updateFrom(live, (r) => r.update('r0', { x: 99 })))).toBe(false);
    expect(live.mayBreakLimits(updateFrom(live, (r) => r.remove(['r1', 'r2'])))).toBe(false);
  });

  it('flags updates that add objects when the board is close to a limit', () => {
    const live = new BoardDoc();
    writeMany(
      live,
      range(MAX - 2, (i) => [`r${i}`, rect(i)]),
    );
    expect(live.mayBreakLimits(adds([['a', rect(1)]]))).toBe(false); // fits with room to spare
    expect(
      live.mayBreakLimits(
        adds([
          ['a', rect(1)],
          ['b', rect(2)],
          ['c', rect(3)],
        ]),
      ),
    ).toBe(true); // three could reach 20,001
  });

  it('flags an update that could add enough unknown-type data to reach the aggregate limit', () => {
    const live = new BoardDoc();
    const many = range(65, (i) => [`f${i}`, tiny] as [string, Record<string, unknown>]);
    expect(live.mayBreakLimits(adds([...many]))).toBe(true); // 65 x 32 KiB could exceed 2 MiB
    expect(live.mayBreakLimits(adds([['f', tiny]]))).toBe(false);
  });

  it('flags changing an object type, which could turn recognised objects into unknown ones', () => {
    const live = new BoardDoc();
    writeMany(
      live,
      range(LIMITS.maxForeignObjects + 1, (i) => [`r${i}`, rect(i)]),
    );
    const flip = updateFrom(live, (r) =>
      r.doc.transact(() => {
        for (const m of objects(r).values()) m.set('type', 'hologram');
      }),
    );
    expect(live.mayBreakLimits(flip)).toBe(true);
    expect(live.wouldBreakLimits(flip)).toBe('foreign'); // and the exact check refuses it
    expect(live.size).toBe(LIMITS.maxForeignObjects + 1); // none was changed
  });

  it('flags replacing an object: a small unknown object swapped for a large one', () => {
    const live = new BoardDoc();
    writeMany(
      live,
      range(64, (i) => [`f${i}`, sized(LIMITS.maxForeignObjectBytes - 100)]),
    );
    writeMany(live, [['small', tiny]]);
    const swap = updateFrom(live, (r) =>
      writeMany(r, [['small', sized(LIMITS.maxForeignObjectBytes)]]),
    );
    expect(live.mayBreakLimits(swap)).toBe(true);
    expect(live.wouldBreakLimits(swap)).toBe('foreign');
  });

  it('flags an edit inside a preserved object, but not inside an ordinary one', () => {
    const live = new BoardDoc();
    writeMany(live, [
      ['known', rect(1)],
      ['future', { type: 'hologram', note: 'a' }],
    ]);
    const growForeign = updateFrom(live, (r) =>
      r.doc.transact(() => objects(r).get('future')!.set('note', 'b'.repeat(30_000))),
    );
    expect(live.mayBreakLimits(growForeign)).toBe(true);
    expect(live.mayBreakLimits(updateFrom(live, (r) => r.update('known', { x: 5 })))).toBe(false);
  });

  it('treats pending updates as risky, and bytes that are not an update as an error', () => {
    const live = new BoardDoc();
    const client = new BoardDoc();
    writeMany(client, [['first', tiny]]);
    const afterFirst = client.encodeStateVector();
    writeMany(client, [['second', tiny]]);
    live.applyUpdate(client.encodeUpdateSince(afterFirst)); // waits for 'first'
    expect(live.hasPendingUpdates()).toBe(true);
    expect(live.mayBreakLimits(adds([['x', rect(1)]]))).toBe(true);
    expect(() => new BoardDoc().mayBreakLimits(new Uint8Array([255, 255, 255, 1, 2]))).toThrow();
  });

  it('is sound: whenever the exact check refuses an update, the gate flags it', () => {
    const scenarios: Array<[BoardDoc, Uint8Array]> = [];
    const full = new BoardDoc();
    writeMany(
      full,
      range(MAX, (i) => [`r${i}`, rect(i)]),
    );
    scenarios.push([full, adds([['n', rect(1)]])]);
    scenarios.push([full, adds([['n', tiny]])]);
    const held = new BoardDoc();
    writeMany(
      held,
      range(LIMITS.maxForeignObjects, (i) => [`f${i}`, tiny]),
    );
    scenarios.push([held, adds([['n', tiny]])]);
    scenarios.push([held, updateFrom(held, (r) => writeMany(r, [['f0', sized(2_000)]]))]);
    const bytes = new BoardDoc();
    writeMany(
      bytes,
      range(64, (i) => [`b${i}`, sized(LIMITS.maxForeignObjectBytes)]),
    );
    scenarios.push([bytes, adds([['n', tiny]])]);
    scenarios.push([bytes, updateFrom(bytes, (r) => writeMany(r, [['b0', sized(1_000)]]))]);
    for (const [doc, update] of scenarios) {
      const refused = doc.wouldBreakLimits(update) !== null;
      if (refused) expect(doc.mayBreakLimits(update)).toBe(true);
    }
    expect(scenarios.filter(([d, u]) => d.wouldBreakLimits(u) !== null).length).toBeGreaterThan(3);
  });
});
