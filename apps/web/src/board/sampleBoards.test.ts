import { BoardDoc } from '@collabspace/collaboration';
import { describe, expect, it } from 'vitest';
import { contentBounds } from '../canvas/geometry';
import { BLANK_BOARD, SAMPLE_BOARDS, findBoard } from './sampleBoards';

describe('sample boards', () => {
  it.each(SAMPLE_BOARDS.map((b) => [b.id, b] as const))(
    '%s builds only valid objects',
    (_id, board) => {
      const doc = new BoardDoc();
      expect(() => board.build(doc)).not.toThrow();
      expect(doc.size).toBeGreaterThan(5);
      expect(doc.invalidIds.size).toBe(0);
      const bounds = contentBounds(doc.getObjects());
      expect(bounds && bounds.width > 0 && bounds.height > 0).toBe(true);
    },
  );

  it('has unique ids and resolves boards by id', () => {
    const ids = SAMPLE_BOARDS.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(findBoard('welcome')?.title).toBe('Welcome tour');
    expect(findBoard(BLANK_BOARD.id)).toBe(BLANK_BOARD);
    expect(findBoard('nope')).toBeUndefined();
  });

  it('the blank board is empty', () => {
    const doc = new BoardDoc();
    BLANK_BOARD.build(doc);
    expect(doc.size).toBe(0);
  });
});
