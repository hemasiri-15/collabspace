import { describe, expect, it } from 'vitest';
import { BoardDoc } from '@collabspace/collaboration';
import { base64ToBytes } from '../api/base64';
import { findTemplate, TEMPLATES } from './catalog';
import { buildTemplateDoc, InvalidTemplateError, templateDocumentPayload } from './instantiate';
import { TEMPLATE_CATEGORIES } from './types';

describe('template catalogue', () => {
  it('has unique stable ids and known categories', () => {
    const ids = TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    const cats = new Set<string>(TEMPLATE_CATEGORIES.map((c) => c.id));
    for (const t of TEMPLATES) {
      expect(cats.has(t.category), t.id).toBe(true);
      expect(t.version).toBeGreaterThanOrEqual(1);
      expect(t.name.length).toBeGreaterThan(0);
    }
  });

  it.each(TEMPLATES.map((t) => [t.id, t] as const))(
    '%s builds a valid, non-empty, round-trippable document',
    (_id, template) => {
      const doc = buildTemplateDoc(template);
      expect(doc.size).toBeGreaterThan(3);
      expect(doc.invalidIds.size).toBe(0);
      const copy = new BoardDoc();
      copy.applyUpdate(base64ToBytes(templateDocumentPayload(template).state));
      expect(copy.size).toBe(doc.size);
    },
  );

  it('keeps framed templates inside their declared page', () => {
    for (const t of TEMPLATES.filter((x) => x.page)) {
      const doc = buildTemplateDoc(t);
      const frame = doc.getObjects().find((o) => o.type === 'rectangle' && o.x === 0 && o.y === 0)!;
      expect(frame, t.id).toMatchObject({ width: t.page!.width, height: t.page!.height });
    }
  });

  it('creates independent documents: editing one never affects another or the definition', () => {
    const t = findTemplate('mind-map')!;
    const a = buildTemplateDoc(t);
    const b = buildTemplateDoc(t);
    expect(
      new Set([...a.getObjects().map((o) => o.id), ...b.getObjects().map((o) => o.id)]).size,
    ).toBe(a.size + b.size); // no shared object ids
    const before = b.size;
    a.remove(a.getObjects().map((o) => o.id));
    expect(a.size).toBe(0);
    expect(b.size).toBe(before);
    expect(buildTemplateDoc(t).size).toBe(before); // definition unchanged
  });

  it('rejects a template that builds nothing or throws', () => {
    const base = TEMPLATES[0]!;
    expect(() => buildTemplateDoc({ ...base, build: () => {} })).toThrow(InvalidTemplateError);
    expect(() =>
      buildTemplateDoc({
        ...base,
        build: () => {
          throw new Error('boom');
        },
      }),
    ).toThrow(InvalidTemplateError);
  });
});
