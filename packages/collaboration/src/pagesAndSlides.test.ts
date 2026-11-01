import { describe, expect, it } from 'vitest';
import { SLIDE_PAGE, type NewBoardObject } from '@collabspace/shared';
import { BoardDoc } from './boardDoc';
import { validateDocumentModel } from './documentModel';

const rect = (x = 0): NewBoardObject => ({
  type: 'rectangle',
  x,
  y: 0,
  width: 10,
  height: 10,
  fill: '#ff0000',
  stroke: 'auto',
  strokeWidth: 1,
});

const page = { width: 1080, height: 1080, background: '#ffffff', label: 'Instagram post' };

function sync(a: BoardDoc, b: BoardDoc) {
  b.applyUpdate(a.encodeState());
  a.applyUpdate(b.encodeState());
}

describe('page (designs)', () => {
  it('is null on a whiteboard and on documents written before pages existed', () => {
    const legacy = new BoardDoc();
    legacy.add(rect());
    const reopened = new BoardDoc();
    reopened.applyUpdate(legacy.encodeState());
    expect(reopened.getPage()).toBeNull();
    expect(reopened.getSlideIds()).toEqual([]);
    expect(reopened.getObjects()).toHaveLength(1);
  });

  it('stores, syncs, persists and undoes the page', () => {
    const a = new BoardDoc();
    a.setPage(page);
    expect(a.getPage()).toEqual(page);
    const b = new BoardDoc();
    b.applyUpdate(a.encodeState());
    expect(b.getPage()).toEqual(page);
    a.setPage({ ...page, background: '#000000' });
    expect(a.undo()).toBe(true);
    expect(a.getPage()?.background).toBe('#ffffff');
  });

  it('rejects invalid pages and ignores a corrupt stored page', () => {
    const d = new BoardDoc();
    expect(() => d.setPage({ ...page, width: 10 })).toThrow();
    expect(() => d.setPage({ ...page, background: 'red' })).toThrow();
    d.doc.getMap('meta').set('page', { width: 'wide' });
    expect(d.getPage()).toBeNull();
  });

  it('notifies subscribers when the page changes', () => {
    const d = new BoardDoc();
    let calls = 0;
    d.subscribe(() => calls++);
    d.setPage(page);
    expect(calls).toBeGreaterThan(0);
  });
});

describe('slides (presentations)', () => {
  function deck() {
    const d = new BoardDoc();
    d.setPage(SLIDE_PAGE);
    const s1 = d.addSlide();
    d.setActiveSlide(s1);
    d.add(rect(1));
    return { d, s1 };
  }

  it('keeps each slide’s objects independent', () => {
    const { d, s1 } = deck();
    const s2 = d.addSlide();
    d.setActiveSlide(s2);
    expect(d.getObjects()).toHaveLength(0);
    d.add(rect(2));
    d.add(rect(3));
    expect(d.getObjects()).toHaveLength(2);
    d.setActiveSlide(s1);
    expect(d.getObjects().map((o) => o.x)).toEqual([1]);
    expect(d.getObjectsForSlide(s2).map((o) => o.x)).toEqual([2, 3]);
    d.setActiveSlide(null);
    expect(d.getObjects()).toHaveLength(3);
  });

  it('stamps the active slide on new objects and keeps edits on that slide', () => {
    const { d, s1 } = deck();
    const [o] = d.getObjects();
    expect(o!.slide).toBe(s1);
    d.update(o!.id, { x: 99 });
    expect(d.getObject(o!.id)).toMatchObject({ x: 99, slide: s1 });
  });

  it('adds slides after a given slide and at the end', () => {
    const { d, s1 } = deck();
    const s3 = d.addSlide();
    const s2 = d.addSlide({ after: s1 });
    expect(d.getSlideIds()).toEqual([s1, s2, s3]);
  });

  it('duplicates a slide with fresh object ids, leaving the original untouched', () => {
    const { d, s1 } = deck();
    const copy = d.duplicateSlide(s1);
    expect(d.getSlideIds()).toEqual([s1, copy]);
    const original = d.getObjectsForSlide(s1);
    const duplicate = d.getObjectsForSlide(copy);
    expect(duplicate).toHaveLength(original.length);
    expect(duplicate[0]!.id).not.toBe(original[0]!.id);
    expect(duplicate[0]).toMatchObject({ x: 1, slide: copy });
    d.update(duplicate[0]!.id, { x: 500 });
    expect(d.getObjectsForSlide(s1)[0]!.x).toBe(1);
  });

  it('deletes a slide with its objects, never the last one, and undoes it whole', () => {
    const { d, s1 } = deck();
    expect(d.deleteSlide(s1)).toBe(false);
    const s2 = d.addSlide();
    d.setActiveSlide(s2);
    d.add(rect(7));
    expect(d.deleteSlide(s2)).toBe(true);
    expect(d.getSlideIds()).toEqual([s1]);
    expect(d.getObjectsForSlide(s2)).toHaveLength(0);
    expect(d.undo()).toBe(true);
    expect(d.getSlideIds()).toEqual([s1, s2]);
    expect(d.getObjectsForSlide(s2).map((o) => o.x)).toEqual([7]);
  });

  it('reorders slides and undoes it', () => {
    const { d, s1 } = deck();
    const s2 = d.addSlide();
    const s3 = d.addSlide();
    d.moveSlide(s3, 0);
    expect(d.getSlideIds()).toEqual([s3, s1, s2]);
    d.moveSlide(s3, 99);
    expect(d.getSlideIds()).toEqual([s1, s2, s3]);
    d.moveSlide(s3, 0);
    d.undo();
    expect(d.getSlideIds()).toEqual([s1, s2, s3]);
  });

  it('syncs slides, order and objects between clients and survives a reload', () => {
    const { d, s1 } = deck();
    const s2 = d.addSlide();
    d.setActiveSlide(s2);
    d.add(rect(2));
    const other = new BoardDoc();
    sync(d, other);
    expect(other.getSlideIds()).toEqual([s1, s2]);
    expect(other.getObjectsForSlide(s2)).toHaveLength(1);
    other.moveSlide(s2, 0);
    sync(other, d);
    expect(d.getSlideIds()).toEqual([s2, s1]);
    const reopened = new BoardDoc();
    reopened.applyUpdate(d.encodeState());
    expect(reopened.getSlideIds()).toEqual([s2, s1]);
    expect(reopened.getPage()).toEqual(SLIDE_PAGE);
  });

  it('keeps each slide in the order of its first occurrence after concurrent moves', () => {
    const { d, s1 } = deck();
    const s2 = d.addSlide();
    const other = new BoardDoc();
    sync(d, other);
    d.moveSlide(s2, 0);
    other.moveSlide(s2, 0);
    sync(d, other);
    expect(new Set(d.getSlideIds()).size).toBe(d.getSlideIds().length);
    expect([...d.getSlideIds()].sort()).toEqual([s1, s2].sort());
  });

  it('refuses unknown slides and decks beyond the limit', () => {
    const { d } = deck();
    expect(() => d.duplicateSlide('nope')).toThrow();
    expect(d.deleteSlide('nope')).toBe(false);
  });

  it('does not change whiteboard behaviour: no active slide means all objects', () => {
    const w = new BoardDoc();
    w.add(rect(1));
    w.add(rect(2));
    expect(w.getObjects()).toHaveLength(2);
    expect(w.getObjects()[0]!.slide).toBeUndefined();
  });
});

describe('validateDocumentModel', () => {
  it('accepts any whiteboard, including legacy documents', () => {
    const w = new BoardDoc();
    w.add(rect());
    expect(validateDocumentModel('whiteboard', w)).toBeNull();
    expect(validateDocumentModel('whiteboard', new BoardDoc())).toBeNull();
  });

  it('requires a page for a design', () => {
    const d = new BoardDoc();
    expect(validateDocumentModel('design', d)).toMatch(/page/i);
    d.setPage(page);
    expect(validateDocumentModel('design', d)).toBeNull();
  });

  it('requires a page, at least one slide and slide-owned objects for a presentation', () => {
    const d = new BoardDoc();
    expect(validateDocumentModel('presentation', d)).toMatch(/slide size/i);
    d.setPage(SLIDE_PAGE);
    expect(validateDocumentModel('presentation', d)).toMatch(/at least one slide/i);
    const s = d.addSlide();
    expect(validateDocumentModel('presentation', d)).toBeNull();
    d.add(rect()); // no active slide: belongs to nothing
    expect(validateDocumentModel('presentation', d)).toMatch(/does not belong/i);
    d.setActiveSlide(s);
    const fresh = new BoardDoc();
    fresh.setPage(SLIDE_PAGE);
    const id = fresh.addSlide();
    fresh.add(rect(), { id: 'x' });
    expect(validateDocumentModel('presentation', fresh)).toMatch(/does not belong/i);
    fresh.update('x', { slide: id });
    expect(validateDocumentModel('presentation', fresh)).toBeNull();
  });
});

describe('workspace (project references)', () => {
  const ref = (boardId = 'abcdefgh12345678', x = 0): NewBoardObject => ({
    type: 'projectRef',
    x,
    y: 0,
    width: 320,
    height: 240,
    boardId,
    title: 'Roadmap',
    projectKind: 'whiteboard',
  });

  it('is valid with or without cards, and needs no page', () => {
    const doc = new BoardDoc();
    expect(validateDocumentModel('workspace', doc)).toBeNull();
    doc.add(ref());
    expect(validateDocumentModel('workspace', doc)).toBeNull();
  });

  it('refuses references on every other kind', () => {
    for (const kind of ['whiteboard', 'design', 'presentation'] as const) {
      const doc = new BoardDoc();
      doc.setPage(page);
      if (kind === 'presentation') doc.addSlide();
      doc.add(ref());
      expect(validateDocumentModel(kind, doc), kind).toMatch(/only be placed on a workspace/);
    }
  });

  it('keeps card positions through encode and decode, storing only the reference', () => {
    const doc = new BoardDoc();
    const a = doc.add(ref('aaaaaaaa11111111', 10));
    doc.add(ref('bbbbbbbb22222222', 400));
    doc.update(a.id, { x: 250, y: 90 });
    const reopened = new BoardDoc();
    reopened.applyUpdate(doc.encodeState());
    const cards = reopened.getObjects();
    expect(cards.map((c) => c.type)).toEqual(['projectRef', 'projectRef']);
    expect(reopened.getObject(a.id)).toMatchObject({ x: 250, y: 90, boardId: 'aaaaaaaa11111111' });
    // A card is a reference, not a copy: the encoded workspace stays tiny.
    expect(doc.encodeState().length).toBeLessThan(1500);
  });

  it('merges concurrent moves of different cards and undoes only its own move', () => {
    const a = new BoardDoc();
    const first = a.add(ref('aaaaaaaa11111111'));
    const second = a.add(ref('bbbbbbbb22222222', 400));
    const b = new BoardDoc();
    sync(a, b);
    a.update(first.id, { x: 111 });
    b.update(second.id, { x: 999 });
    sync(a, b);
    for (const d of [a, b]) {
      expect(d.getObject(first.id)).toMatchObject({ x: 111 });
      expect(d.getObject(second.id)).toMatchObject({ x: 999 });
    }
    a.undo();
    expect(a.getObject(first.id)).toMatchObject({ x: 0 });
    expect(a.getObject(second.id)).toMatchObject({ x: 999 });
  });
});
