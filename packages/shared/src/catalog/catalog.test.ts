import { describe, expect, it } from 'vitest';
import { generateCatalog } from './generate';
import { COLLECTIONS } from './collections';
import { buildThumb, thumbSchema } from './summary';

const cat = generateCatalog();

describe('generated catalogue', () => {
  it('has no rejected records', () => {
    expect(cat.rejected).toEqual([]);
  });
  it('has 1,000+ valid, unique records', () => {
    console.log('CATALOG COUNT', cat.records.length);
    const per: Record<string, number> = {};
    for (const r of cat.records) per[r.collection] = (per[r.collection] ?? 0) + 1;
    console.log('PER COLLECTION', JSON.stringify(per));
    expect(cat.records.length).toBeGreaterThanOrEqual(1000);
    expect(new Set(cat.records.map((r) => r.template.id)).size).toBe(cat.records.length);
    expect(new Set(cat.records.map((r) => r.contentHash)).size).toBe(cat.records.length);
    expect(new Set(cat.records.map((r) => r.template.title)).size).toBe(cat.records.length);
  });
  it('covers every collection', () => {
    const seen = new Set(cat.records.map((r) => r.collection));
    for (const c of COLLECTIONS) expect(seen.has(c.id)).toBe(true);
  });
  it('is deterministic', () => {
    const again = generateCatalog();
    expect(again.records.map((r) => r.contentHash)).toEqual(cat.records.map((r) => r.contentHash));
  });
  it('only uses editors that exist', () => {
    for (const r of cat.records)
      expect(['whiteboard', 'design', 'presentation']).toContain(r.template.content.editor);
  });
});

describe('catalogue quality', () => {
  it('keeps design objects within their page and reports outliers', () => {
    const bad: string[] = [];
    for (const r of cat.records) {
      const t = r.template;
      if (t.content.editor !== 'design' || !t.page) continue;
      for (const o of t.content.objects) {
        if ('x' in o && 'width' in o) {
          if (
            o.x < -1 ||
            o.y < -1 ||
            o.x + o.width > t.page.width + 1 ||
            o.y + o.height > t.page.height + 1
          )
            bad.push(`${t.id}:${o.type}`);
        }
      }
    }
    console.log('OUT OF PAGE', bad.length, bad.slice(0, 10).join(' '));
    expect(bad.length).toBe(0);
  });
});

describe('thumbnails', () => {
  it('every record yields a valid compact thumbnail with real headline text where there is one', () => {
    let withText = 0;
    for (const r of cat.records) {
      const th = buildThumb(r.template);
      expect(thumbSchema.safeParse(th).success).toBe(true);
      expect(th.items.length).toBeGreaterThan(0);
      if (th.items.some((i) => typeof i[6] === 'string')) withText++;
    }
    expect(withText).toBeGreaterThan(400);
  });
  it('keeps the artwork aspect ratio of its page', () => {
    const poster = cat.records.find((r) => r.collection === 'cinematic-poster')!;
    const th = buildThumb(poster.template);
    expect(th.w / th.h).toBeCloseTo(1123 / 1587, 3);
  });

  describe('flagship templates', () => {
    const flagship = cat.records.filter((r) => r.source === 'flagship');
    it('has at least 60 designs plus decks and diagrams, all tagged', () => {
      expect(flagship.length).toBeGreaterThanOrEqual(70);
      for (const r of flagship) expect(r.template.tags).toContain('flagship');
      expect(
        cat.records
          .filter((r) => r.source !== 'flagship')
          .every((r) => !r.template.tags.includes('flagship')),
      ).toBe(true);
    });
    it('covers designs, decks and whiteboards', () => {
      const editors = new Set(flagship.map((r) => r.template.content.editor));
      expect([...editors].sort()).toEqual(['design', 'presentation', 'whiteboard']);
    });
    it('uses gradients and pictures in thumbnails', () => {
      const kinds = new Set<number>();
      for (const r of flagship) for (const i of buildThumb(r.template).items) kinds.add(i[0]);
      expect(kinds.has(6)).toBe(true);
      expect(kinds.has(8)).toBe(true);
    });
  });
});
