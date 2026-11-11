import { beforeEach, describe, expect, it } from 'vitest';
import { LIMITS, boardObjectSchema, isAllowedImageSrc } from '@collabspace/shared';
import {
  ASSETS,
  MAX_RECENTS,
  PALETTES,
  loadFavourites,
  loadRecents,
  pushRecent,
  searchAssets,
  toggleFavourite,
} from './library';

describe('asset library catalogue', () => {
  it('has unique ids and a sensible size', () => {
    const ids = new Set(ASSETS.map((a) => a.id));
    expect(ids.size).toBe(ASSETS.length);
    expect(ASSETS.length).toBeGreaterThanOrEqual(30);
  });

  it('every asset in every palette builds objects the board schema accepts', () => {
    for (const asset of ASSETS) {
      for (const palette of PALETTES) {
        const objects = asset.build({ palette, accent: '#e11d48' });
        expect(objects.length).toBeGreaterThan(0);
        expect(objects.length).toBeLessThanOrEqual(8);
        objects.forEach((o, i) => {
          const parsed = boardObjectSchema.safeParse({ ...o, id: `x${i}`, z: i });
          expect(parsed.success, `${asset.id}/${palette.id}#${i}`).toBe(true);
          if (o.type === 'image') expect(isAllowedImageSrc(o.src)).toBe(true);
        });
      }
    }
  });

  it('stays far below the per-board object limit', () => {
    const biggest = Math.max(
      ...ASSETS.map((a) => a.build({ palette: PALETTES[0]!, accent: '#000000' }).length),
    );
    expect(biggest).toBeLessThan(LIMITS.maxObjectsPerBoard / 100);
  });

  it('recolours backgrounds with the chosen palette', () => {
    const bg = ASSETS.find((a) => a.id === 'bg-aurora')!;
    const sunset = PALETTES.find((p) => p.id === 'sunset')!;
    const [o] = bg.build({ palette: sunset, accent: '#000000' });
    expect(o).toMatchObject({ type: 'image' });
    expect((o as { src: string }).src).toContain('a=2b1055');
  });
});

describe('searchAssets', () => {
  it('filters by category, name and tags', () => {
    expect(searchAssets('', 'badges', [], []).every((a) => a.category === 'badges')).toBe(true);
    expect(searchAssets('polaroid', 'all', [], []).map((a) => a.id)).toEqual(['frame-polaroid']);
    expect(searchAssets('arrow flow', 'all', [], []).length).toBeGreaterThan(0);
    expect(searchAssets('zzzz-nothing', 'all', [], [])).toEqual([]);
  });

  it('favourites and recents tabs use their lists, dropping unknown ids', () => {
    expect(searchAssets('', 'favourites', ['badge-new'], []).map((a) => a.id)).toEqual([
      'badge-new',
    ]);
    expect(searchAssets('', 'recent', [], ['badge-hot', 'gone']).map((a) => a.id)).toEqual([
      'badge-hot',
    ]);
  });
});

describe('per-viewer persistence', () => {
  beforeEach(() => localStorage.clear());

  it('toggles favourites and keeps them', () => {
    let f = toggleFavourite([], 'badge-new');
    expect(loadFavourites()).toEqual(['badge-new']);
    f = toggleFavourite(f, 'badge-new');
    expect(f).toEqual([]);
    expect(loadFavourites()).toEqual([]);
  });

  it('keeps recents newest first, deduplicated and capped', () => {
    let r: string[] = [];
    for (const a of ASSETS.slice(0, MAX_RECENTS + 5)) r = pushRecent(r, a.id);
    expect(r.length).toBe(MAX_RECENTS);
    r = pushRecent(r, r[3]!);
    expect(r[0]).toBe(loadRecents()[0]);
    expect(new Set(r).size).toBe(r.length);
  });

  it('ignores corrupt or unknown stored data and survives broken storage', () => {
    localStorage.setItem('collabspace.assets.favourites', '{"nope":1}');
    expect(loadFavourites()).toEqual([]);
    localStorage.setItem('collabspace.assets.recent', JSON.stringify(['badge-new', 'evil', 5]));
    expect(loadRecents()).toEqual(['badge-new']);
    const orig = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new Error('blocked');
    };
    try {
      expect(() => pushRecent([], 'badge-new')).not.toThrow();
    } finally {
      Storage.prototype.setItem = orig;
    }
  });
});
