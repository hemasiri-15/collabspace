import { beforeEach, describe, expect, it } from 'vitest';
import {
  getCachedBoards,
  removeCachedBoard,
  saveCachedBoard,
  updateCachedBoard,
} from './boardIndex';

const board = {
  id: 'offline-index-test',
  title: 'Offline board',
  kind: 'whiteboard' as const,
  createdAt: '2026-11-05T10:00:00.000Z',
  updatedAt: '2026-11-05T10:00:00.000Z',
  revision: 1,
  objectCount: 2,
};

describe('boardIndex', () => {
  beforeEach(() => localStorage.clear());

  it('saves and reads cached boards', () => {
    saveCachedBoard(board);
    expect(getCachedBoards()).toEqual([board]);
  });

  it('updates only an existing cached board', () => {
    saveCachedBoard(board);
    const renamed = { ...board, title: 'Renamed board' };

    updateCachedBoard(renamed);

    expect(getCachedBoards()).toEqual([renamed]);

    updateCachedBoard({ ...board, id: 'not-cached' });
    expect(getCachedBoards()).toEqual([renamed]);
  });

  it('removes a cached board', () => {
    saveCachedBoard(board);
    removeCachedBoard(board.id);
    expect(getCachedBoards()).toEqual([]);
  });

  it('ignores invalid stored data', () => {
    localStorage.setItem('collabspace.cached-boards', 'not-json');
    expect(getCachedBoards()).toEqual([]);
  });
});
