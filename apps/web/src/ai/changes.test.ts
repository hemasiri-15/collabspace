import { describe, expect, it } from 'vitest';
import { BoardDoc } from '@collabspace/collaboration';
import type { DesignSuggestion } from '@collabspace/shared';
import {
  StaleSuggestionError,
  applySuggestion,
  applyText,
  describeChanges,
  designRequestFor,
  summarize,
} from './changes';

const text = (t: string) =>
  ({
    type: 'text',
    x: 1.234,
    y: 2,
    width: 100,
    height: 30,
    text: t,
    fontSize: 20,
    color: 'auto',
  }) as const;

describe('summaries sent to the model', () => {
  it('rounds, caps text and omits identity fields', () => {
    const doc = new BoardDoc();
    const o = doc.add(text('x'.repeat(500)));
    const s = summarize(o);
    expect(s.x).toBe(1.2);
    expect(s.text).toHaveLength(120);
    expect(Object.keys(s).sort()).toEqual([
      'color',
      'fontSize',
      'height',
      'id',
      'text',
      'type',
      'width',
      'x',
      'y',
    ]);
  });
  it('returns null for an empty document and caps large ones', () => {
    const doc = new BoardDoc();
    expect(designRequestFor(doc, 'whiteboard')).toBeNull();
    for (let i = 0; i < 80; i++) doc.add(text(`t${i}`));
    expect(designRequestFor(doc, 'whiteboard')!.objects).toHaveLength(60);
    expect(designRequestFor(doc, 'whiteboard')!.page).toBeUndefined();
  });
});

describe('applying proposals', () => {
  it('applyText re-measures text and is a single undo step', () => {
    const doc = new BoardDoc();
    const o = doc.add(text('hi'));
    applyText(doc, o.id, 'a much longer line of text');
    const after = doc.getObject(o.id)!;
    expect(after).toMatchObject({ text: 'a much longer line of text' });
    expect((after as { width: number }).width).not.toBe(100);
    doc.undo();
    expect(doc.getObject(o.id)).toMatchObject({ text: 'hi', width: 100 });
  });
  it('applyText refuses a deleted object and over-long text', () => {
    const doc = new BoardDoc();
    const o = doc.add(text('hi'));
    expect(() => applyText(doc, o.id, 'x'.repeat(5001))).toThrow();
    doc.remove([o.id]);
    expect(() => applyText(doc, o.id, 'x')).toThrow(StaleSuggestionError);
  });
  it('applySuggestion is all-or-nothing', () => {
    const doc = new BoardDoc();
    const a = doc.add(text('a'));
    const s: DesignSuggestion = {
      title: 't',
      rationale: 'r',
      changes: [
        { objectId: a.id, set: { x: 50 } },
        { objectId: 'ghost', set: { x: 1 } },
      ],
    };
    expect(() => applySuggestion(doc, s)).toThrow(StaleSuggestionError);
    expect(doc.getObject(a.id)).toMatchObject({ x: 1.234 }); // the valid half was NOT applied
  });
  it('describeChanges reads live values and flags deleted objects', () => {
    const doc = new BoardDoc();
    const a = doc.add(text('Title'));
    const s: DesignSuggestion = {
      title: 't',
      rationale: 'r',
      changes: [
        { objectId: a.id, set: { fontSize: 40 } },
        { objectId: 'ghost', set: { x: 1 } },
      ],
    };
    const d = describeChanges(doc, s);
    expect(d[0]!.lines[0]).toEqual({ field: 'Font size', before: '20', after: '40' });
    expect(d[1]).toMatchObject({ exists: false, label: 'Deleted object' });
  });
});
