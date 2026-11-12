import { describe, expect, it } from 'vitest';
import { ghostFrames, type OnionSettings } from './onion';

const doc = { getObjectsForSlide: (id: string) => [{ id: `o-${id}` }] as never };
const ids = ['a', 'b', 'c', 'd', 'e'];
const on = (o: Partial<OnionSettings> = {}): OnionSettings => ({
  enabled: true,
  before: 1,
  after: 0,
  ...o,
});

describe('onion skin', () => {
  it('is empty when off, with no active frame, or for an unknown frame', () => {
    expect(ghostFrames(doc, ids, 'c', { enabled: false, before: 2, after: 2 })).toEqual([]);
    expect(ghostFrames(doc, ids, null, on())).toEqual([]);
    expect(ghostFrames(doc, ids, 'zz', on())).toEqual([]);
  });

  it('shows the previous frame by default', () => {
    const g = ghostFrames(doc, ids, 'c', on());
    expect(g).toHaveLength(1);
    expect((g[0]!.objects[0] as { id: string }).id).toBe('o-b');
  });

  it('orders farthest first and fades with distance; later frames are fainter than earlier ones', () => {
    const g = ghostFrames(doc, ids, 'c', on({ before: 2, after: 2 }));
    expect(g.map((x) => (x.objects[0] as { id: string }).id)).toEqual(['o-a', 'o-b', 'o-e', 'o-d']);
    expect(g[0]!.alpha).toBeLessThan(g[1]!.alpha);
    expect(g[3]!.alpha).toBeLessThan(g[1]!.alpha);
    expect(g.every((x) => x.alpha > 0 && x.alpha < 0.5)).toBe(true);
  });

  it('skips frames that do not exist at the ends and clamps silly settings', () => {
    expect(ghostFrames(doc, ids, 'a', on({ before: 3 }))).toEqual([]);
    expect(ghostFrames(doc, ids, 'c', on({ before: 99, after: -4 }))).toHaveLength(2);
  });
});
