import { describe, expect, it } from 'vitest';
import {
  CATEGORY_IDS,
  loadLibrary,
  MAX_SLIDES,
  objectCount,
  parseTemplate,
  TEMPLATE_SCHEMA_VERSION,
  type Template,
  type TemplateInput,
} from '@collabspace/shared';
import { BoardDoc, validateDocumentModel } from '@collabspace/collaboration';
import { IMPLEMENTED_EDITORS } from '../editors/registry';
import { objectBounds } from '../canvas/geometry';
import { base64ToBytes } from '../api/base64';
import { categoryStatus, categorySummary, evaluateCompatibility } from './compat';
import {
  blankProjectRequest,
  buildPreviewDoc,
  buildProjectDoc,
  buildSlidePreviewDoc,
  pageOf,
  projectRequestFromTemplate,
  TemplateError,
} from './instantiate';
import { findTemplate, library, TEMPLATES } from './registry';
import { searchTemplates } from './search';

const rect = {
  type: 'rectangle',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  fill: 'transparent',
  stroke: 'auto',
  strokeWidth: 2,
} as const;
const valid = (over: Record<string, unknown> = {}): TemplateInput =>
  ({
    schemaVersion: 1,
    id: 'sample-template',
    version: 1,
    title: 'Sample',
    description: 'A sample.',
    category: 'whiteboard',
    tags: ['sample'],
    theme: { background: '#000000', ink: '#ffffff', accent: '#14b8a6' },
    content: { editor: 'whiteboard', objects: [rect] },
    license: { kind: 'original' },
    ...over,
  }) as TemplateInput;

describe('schema validation', () => {
  it('accepts a valid template and fills defaults', () => {
    const r = parseTemplate(valid());
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.template.assets).toEqual([]);
  });

  it.each([
    ['bad id', { id: 'Not A Slug' }],
    ['empty title', { title: '  ' }],
    ['unknown category', { category: 'cooking' }],
    ['unknown field', { surprise: true }],
    ['bad colour', { theme: { background: 'red', ink: '#ffffff', accent: '#14b8a6' } }],
    ['zero page width', { page: { width: 0, height: 100, label: 'x' } }],
    ['fractional page', { page: { width: 10.5, height: 100, label: 'x' } }],
    ['no objects', { content: { editor: 'whiteboard', objects: [] } }],
    ['invalid object', { content: { editor: 'whiteboard', objects: [{ ...rect, width: -5 }] } }],
    ['object with id', { content: { editor: 'whiteboard', objects: [{ ...rect, id: 'x' }] } }],
    [
      'unknown object type',
      { content: { editor: 'whiteboard', objects: [{ type: 'video', x: 0, y: 0 }] } },
    ],
    ['unknown editor', { content: { editor: 'hologram', objects: [rect] } }],
    [
      'remote asset',
      { assets: [{ id: 'logo', kind: 'image', src: 'https://x.test/a.png', license: 'cc0' }] },
    ],
    [
      'duplicate assets',
      {
        assets: [
          { id: 'a', kind: 'image', src: 'a.png', license: 'original' },
          { id: 'a', kind: 'image', src: 'b.png', license: 'original' },
        ],
      },
    ],
  ])('rejects %s', (_name, over) => {
    const r = parseTemplate(valid(over));
    expect(r.ok).toBe(false);
  });

  it('rejects a non-object and a newer schema version safely', () => {
    expect(parseTemplate(null).ok).toBe(false);
    expect(parseTemplate('nope').ok).toBe(false);
    const r = parseTemplate(valid({ schemaVersion: TEMPLATE_SCHEMA_VERSION + 1 }));
    expect(r).toMatchObject({ ok: false, code: 'unsupported_version' });
  });

  it('flags duplicate ids and reports every rejection instead of throwing', () => {
    const lib = loadLibrary([
      valid(),
      valid(),
      valid({ id: 'second', title: '' }),
      valid({ id: 'third' }),
    ]);
    expect(lib.templates.map((t) => t.id)).toEqual(['sample-template', 'third']);
    expect(lib.rejected.map((r) => r.code)).toEqual(['duplicate_id', 'invalid']);
  });
});

describe('shipped library', () => {
  it('has no rejected templates and unique ids', () => {
    expect(library.rejected).toEqual([]);
    const ids = TEMPLATES.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(TEMPLATES.length).toBeGreaterThanOrEqual(24);
  });

  it('is deeply frozen so definitions cannot be mutated', () => {
    const t = TEMPLATES[0]!;
    expect(Object.isFrozen(t)).toBe(true);
    expect(() => {
      (t as { title: string }).title = 'hacked';
    }).toThrow();
    const content = t.content;
    if (content.editor === 'whiteboard') {
      expect(() => {
        (content.objects[0] as { x: number }).x = 999;
      }).toThrow();
    }
  });

  it('gives whiteboards visual variety, not retitled copies', () => {
    const shapes = TEMPLATES.filter((t) => t.content.editor === 'whiteboard').map((t) =>
      t.content.editor === 'whiteboard'
        ? JSON.stringify(t.content.objects.map((o) => [o.type, Math.round(o.x), Math.round(o.y)]))
        : '',
    );
    expect(new Set(shapes).size).toBe(shapes.length);
  });

  it('every creatable template builds a valid non-trivial document and every template previews', () => {
    for (const t of TEMPLATES) {
      const preview = buildPreviewDoc(t);
      expect(preview.size, t.id).toBeGreaterThan(2);
      expect(preview.invalidIds.size, t.id).toBe(0);
      if (evaluateCompatibility(t).status === 'available') {
        const doc = buildProjectDoc(t);
        expect(doc.size, t.id).toBe(objectCount(t));
        expect(validateDocumentModel(t.content.editor as 'design', doc), t.id).toBeNull();
      }
    }
  });

  it('declares a page for every design and presentation and keeps content on it', () => {
    for (const t of TEMPLATES.filter(
      (x) => x.content.editor === 'design' || x.content.editor === 'presentation',
    )) {
      expect(t.page, t.id).toBeDefined();
      const page = pageOf(t)!;
      const sheets =
        t.content.editor === 'presentation'
          ? t.content.slides.map((sl) => sl.objects)
          : t.content.editor === 'design'
            ? [t.content.objects]
            : [];
      for (const objects of sheets) {
        const doc = new BoardDoc();
        for (const o of objects) doc.add(structuredClone(o));
        for (const o of doc.getObjects()) {
          const b = objectBounds(o);
          const cx = b.x + b.width / 2;
          const cy = b.y + b.height / 2;
          expect(
            cx >= 0 && cx <= page.width && cy >= 0 && cy <= page.height,
            `${t.id} ${o.type}`,
          ).toBe(true);
        }
      }
    }
  });

  it('ships real multi-slide decks with different content on every slide', () => {
    const decks = TEMPLATES.filter((t) => t.content.editor === 'presentation');
    expect(decks.length).toBeGreaterThanOrEqual(3);
    for (const d of decks) {
      if (d.content.editor !== 'presentation') continue;
      expect(d.content.slides.length, d.id).toBeGreaterThanOrEqual(5);
      const fingerprints = d.content.slides.map((sl) => JSON.stringify(sl.objects));
      expect(new Set(fingerprints).size, d.id).toBe(fingerprints.length);
    }
  });
});

describe('compatibility', () => {
  it('a template is creatable exactly when its editor exists in this build', () => {
    for (const t of TEMPLATES) {
      const c = evaluateCompatibility(t);
      expect(c.status === 'available').toBe(IMPLEMENTED_EDITORS.includes(t.content.editor));
      if (c.status === 'preview-only') expect(c.reason.length).toBeGreaterThan(10);
    }
  });

  it('derives category status from real templates', () => {
    expect(categoryStatus('whiteboard', TEMPLATES)).toBe('available');
    expect(categoryStatus('presentation', TEMPLATES)).toBe('available'); // real decks exist
    expect(categoryStatus('resume', TEMPLATES)).toBe('available'); // an A4 design
    expect(categoryStatus('document', TEMPLATES)).toBe('preview-only'); // no document editor
    expect(categoryStatus('website', TEMPLATES)).toBe('preview-only');
    expect(categoryStatus('video', TEMPLATES)).toBe('coming-later');
    expect(categorySummary(TEMPLATES).map((c) => c.id)).toEqual([...CATEGORY_IDS]);
  });

  it('follows the capabilities it is given', () => {
    const deck = TEMPLATES.find((t) => t.content.editor === 'presentation')!;
    expect(evaluateCompatibility(deck, { editors: ['whiteboard', 'design'] }).status).toBe(
      'preview-only',
    );
    expect(evaluateCompatibility(deck, { editors: ['presentation'] }).status).toBe('available');
    expect(categoryStatus('whiteboard', TEMPLATES, { editors: [] })).toBe('preview-only');
    const concept = TEMPLATES.find((t) => t.content.editor === 'website')!;
    // A concept stays preview-only even if someone claims the editor: it carries no real model.
    expect(() => buildProjectDoc(concept, { editors: ['website'] })).toThrow(TemplateError);
  });
});

describe('search and filters', () => {
  const ids = (list: readonly Template[]) => list.map((t) => t.id);

  it('matches title, description, tags and category label', () => {
    expect(ids(searchTemplates(TEMPLATES, { text: 'kanban' }))).toContain('kanban-board');
    expect(ids(searchTemplates(TEMPLATES, { text: 'swot' }))[0]).toBe('swot-analysis'); // title/tag beat the rest
    expect(ids(searchTemplates(TEMPLATES, { text: 'agile' }))).toEqual(
      expect.arrayContaining(['kanban-board', 'sprint-retro']),
    );
    expect(ids(searchTemplates(TEMPLATES, { text: 'pitch' }))).toContain('startup-pitch-deck');
    expect(ids(searchTemplates(TEMPLATES, { text: 'resumes' }))).toContain('modern-resume'); // category label
    expect(ids(searchTemplates(TEMPLATES, { text: 'tutorial' }))).toContain('welcome'); // tag
  });

  it('is case/accent-insensitive, requires every word, and returns nothing for nonsense', () => {
    expect(ids(searchTemplates(TEMPLATES, { text: 'KANBAN' }))).toContain('kanban-board');
    expect(ids(searchTemplates(TEMPLATES, { text: 'kanban tasks' }))).toContain('kanban-board');
    expect(searchTemplates(TEMPLATES, { text: 'kanban zebra' })).toEqual([]);
    expect(searchTemplates(TEMPLATES, { text: 'zzqqxx' })).toEqual([]);
  });

  it('filters by category, availability and id set, and combines them', () => {
    expect(
      searchTemplates(TEMPLATES, { category: 'presentation' }).every(
        (t) => t.category === 'presentation',
      ),
    ).toBe(true);
    expect(searchTemplates(TEMPLATES, { category: 'video' })).toEqual([]);
    const available = searchTemplates(TEMPLATES, { availableOnly: true });
    expect(available.every((t) => evaluateCompatibility(t).status === 'available')).toBe(true);
    expect(available.length).toBeLessThan(TEMPLATES.length);
    expect(
      ids(
        searchTemplates(TEMPLATES, {
          ids: new Set(['swot-analysis', 'landing-page-concept']),
          availableOnly: true,
        }),
      ),
    ).toEqual(['swot-analysis']);
    expect(
      ids(searchTemplates(TEMPLATES, { text: 'plan', category: 'study', availableOnly: true })),
    ).toEqual(expect.arrayContaining(['study-planning-board', 'weekly-planner']));
    expect(
      searchTemplates(TEMPLATES, { text: 'plan', category: 'study', availableOnly: true }).every(
        (t) => t.category === 'study',
      ),
    ).toBe(true);
  });

  it('is deterministic and does not reorder or mutate its input', () => {
    const before = ids(TEMPLATES);
    const a = ids(searchTemplates(TEMPLATES, { text: 'board' }));
    const b = ids(searchTemplates([...TEMPLATES].reverse(), { text: 'board' }));
    expect(a).toEqual(b);
    expect(ids(TEMPLATES)).toEqual(before);
    const titles = searchTemplates(TEMPLATES).map((t) => t.title);
    expect(titles).toEqual([...titles].sort((x, y) => x.localeCompare(y, 'en')));
  });
});

describe('schema: editor-specific content', () => {
  const page = { width: 1920, height: 1080, label: '16:9' };
  const slide = { objects: [rect] };

  it('requires a page for designs and presentations', () => {
    expect(parseTemplate(valid({ content: { editor: 'design', objects: [rect] } })).ok).toBe(false);
    expect(parseTemplate(valid({ page, content: { editor: 'design', objects: [rect] } })).ok).toBe(
      true,
    );
    expect(parseTemplate(valid({ content: { editor: 'presentation', slides: [slide] } })).ok).toBe(
      false,
    );
    expect(
      parseTemplate(valid({ page, content: { editor: 'presentation', slides: [slide] } })).ok,
    ).toBe(true);
  });

  it('rejects empty decks, empty slides and too many slides', () => {
    const deck = (slides: unknown) => valid({ page, content: { editor: 'presentation', slides } });
    expect(parseTemplate(deck([])).ok).toBe(false);
    expect(parseTemplate(deck([{ objects: [] }])).ok).toBe(false);
    expect(parseTemplate(deck(Array.from({ length: MAX_SLIDES + 1 }, () => slide))).ok).toBe(false);
  });

  it('rejects objects that name their own slide or carry identity', () => {
    const bad = (extra: Record<string, unknown>) =>
      valid({
        page,
        content: { editor: 'presentation', slides: [{ objects: [{ ...rect, ...extra }] }] },
      });
    expect(parseTemplate(bad({ slide: 'abc' })).ok).toBe(false);
    expect(parseTemplate(bad({ id: 'abc' })).ok).toBe(false);
  });

  it('keeps whiteboard content shape unchanged and rejects the wrong shape per editor', () => {
    expect(parseTemplate(valid({ content: { editor: 'whiteboard', slides: [slide] } })).ok).toBe(
      false,
    );
    expect(parseTemplate(valid({ page, content: { editor: 'design', slides: [slide] } })).ok).toBe(
      false,
    );
  });
});

describe('creating designs and presentations', () => {
  const poster = findTemplate('event-poster')!;
  const deck = findTemplate('research-presentation')!;

  it('builds a design with its real page and objects, in the design kind', () => {
    const req = projectRequestFromTemplate(poster);
    expect(req).toMatchObject({ title: 'Event poster', kind: 'design' });
    const doc = new BoardDoc();
    doc.applyUpdate(base64ToBytes(req.document!.state));
    expect(doc.getPage()).toMatchObject({ width: 1080, height: 1440, background: '#faf8f4' });
    expect(doc.size).toBe(objectCount(poster));
    expect(validateDocumentModel('design', doc)).toBeNull();
  });

  it('builds a presentation with separate slides, each owning only its own objects', () => {
    const req = projectRequestFromTemplate(deck);
    expect(req.kind).toBe('presentation');
    const doc = new BoardDoc();
    doc.applyUpdate(base64ToBytes(req.document!.state));
    const slides = doc.getSlideIds();
    expect(slides.length).toBeGreaterThanOrEqual(5);
    const content = deck.content;
    if (content.editor !== 'presentation') throw new Error('expected a deck');
    slides.forEach((id, i) =>
      expect(doc.getObjectsForSlide(id).length).toBe(content.slides[i]!.objects.length),
    );
    expect(doc.getPage()).toMatchObject({ width: 1920, height: 1080 });
    expect(validateDocumentModel('presentation', doc)).toBeNull();
  });

  it('gives every created deck fresh slide and object ids and shares nothing with the template', () => {
    const a = buildProjectDoc(deck);
    const b = buildProjectDoc(deck);
    expect(a.getSlideIds().some((id) => b.getSlideIds().includes(id))).toBe(false);
    expect(a.getObjects().some((o) => b.has(o.id))).toBe(false);
    const snapshot = JSON.stringify(deck);
    const first = a.getSlideIds()[0]!;
    a.setActiveSlide(first);
    a.updateMany(a.getObjects().map((o) => [o.id, { x: o.x + 50 }] as const));
    a.deleteSlide(a.getSlideIds()[1]!);
    expect(JSON.stringify(deck)).toBe(snapshot);
    expect(b.getSlideIds().length).toBe(buildProjectDoc(deck).getSlideIds().length);
    if (deck.content.editor !== 'presentation') throw new Error('expected a deck');
    // b is untouched by edits made to a: its first slide still matches the template exactly.
    expect(b.getObjectsForSlide(b.getSlideIds()[0]!).map((o) => o.x)).toEqual(
      deck.content.slides[0]!.objects.map((o) => o.x),
    );
  });

  it('previews individual slides without creating anything', () => {
    if (deck.content.editor !== 'presentation') throw new Error('expected a deck');
    expect(buildSlidePreviewDoc(deck, 2).size).toBe(deck.content.slides[2]!.objects.length);
    expect(buildPreviewDoc(deck).size).toBe(deck.content.slides[0]!.objects.length);
  });

  it('builds blank projects of each kind with a valid model', () => {
    expect(blankProjectRequest('whiteboard')).toEqual({});
    const page = { width: 1080, height: 1080, background: '#ffffff', label: 'Square' };
    const d = blankProjectRequest('design', { page });
    const designDoc = new BoardDoc();
    designDoc.applyUpdate(base64ToBytes(d.document!.state));
    expect(validateDocumentModel('design', designDoc)).toBeNull();
    const p = blankProjectRequest('presentation', { page: { ...page, width: 1920, height: 1080 } });
    const deckDoc = new BoardDoc();
    deckDoc.applyUpdate(base64ToBytes(p.document!.state));
    expect(deckDoc.getSlideIds()).toHaveLength(1);
    expect(validateDocumentModel('presentation', deckDoc)).toBeNull();
    expect(() => blankProjectRequest('design')).toThrow();
  });
});

describe('creating projects from templates', () => {
  const t = findTemplate('swot-analysis')!;

  it('builds independent documents with fresh ids and leaves the template untouched', () => {
    const a = buildProjectDoc(t);
    const b = buildProjectDoc(t);
    const idsA = a.getObjects().map((o) => o.id);
    expect(idsA.some((id) => b.has(id))).toBe(false);
    const snapshot = JSON.stringify(t);
    a.remove(idsA);
    a.add({ ...rect, x: 5 });
    expect(JSON.stringify(t)).toBe(snapshot);
    expect(b.size).toBe(buildProjectDoc(t).size);
  });

  it('does not share nested data (freehand points) between projects or with the template', () => {
    const journey = findTemplate('user-journey-map')!;
    const a = buildProjectDoc(journey);
    const b = buildProjectDoc(journey);
    const pa = a.getObjects().find((o) => o.type === 'freehand')!;
    const pb = b.getObjects().find((o) => o.type === 'freehand')!;
    expect(pa.type === 'freehand' && pb.type === 'freehand' && pa.points !== pb.points).toBe(true);
    const source = (journey.content.editor === 'whiteboard' ? journey.content.objects : []).find(
      (o) => o.type === 'freehand',
    )!;
    expect(
      source.type === 'freehand' && pa.type === 'freehand' && source.points !== pa.points,
    ).toBe(true);
  });

  it('produces a request with the real persistence shape that round-trips', () => {
    const req = projectRequestFromTemplate(t);
    expect(req).toMatchObject({ title: 'SWOT analysis', kind: 'whiteboard' });
    const copy = new BoardDoc();
    copy.applyUpdate(base64ToBytes(req.document!.state));
    expect(copy.size).toBe(buildProjectDoc(t).size);
  });

  it('refuses preview-only templates instead of creating a fake project', () => {
    const concept = findTemplate('landing-page-concept')!;
    expect(() => projectRequestFromTemplate(concept)).toThrow(TemplateError);
    try {
      buildProjectDoc(concept);
    } catch (e) {
      expect((e as TemplateError).code).toBe('incompatible');
    }
  });

  it('an edited project survives serialisation with every property intact', () => {
    const doc = buildProjectDoc(findTemplate('event-poster')!);
    const rectObj = doc.getObjects().find((o) => o.type === 'rectangle')!;
    doc.updateMany([[rectObj.id, { fill: '#123456', radius: 9, x: rectObj.x + 7 }]]);
    const text = doc.getObjects().find((o) => o.type === 'text')!;
    doc.updateMany([[text.id, { text: 'Edited headline', fontSize: 40 }]]);
    const copy = new BoardDoc();
    copy.applyUpdate(doc.encodeState());
    expect(copy.getObjects()).toEqual(doc.getObjects());
    expect(copy.getObject(text.id)).toMatchObject({ text: 'Edited headline', fontSize: 40 });
  });
});
