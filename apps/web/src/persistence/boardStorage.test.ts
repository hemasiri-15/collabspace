import { describe, expect, it } from 'vitest';
import { BoardDoc } from '@collabspace/collaboration';
import { createBoardStorage } from './boardStorage';

describe('boardStorage', () => {
  it('saves and restores board summary', async () => {
    const board = {
      id: 'board-storage-test',
      title: 'Offline Board',
      kind: 'whiteboard' as const,
      createdAt: '2026-11-04T10:00:00.000Z',
      updatedAt: '2026-11-04T10:00:00.000Z',
      revision: 1,
      objectCount: 0,
    };

    const doc = new BoardDoc();
    const storage = createBoardStorage(board.id, doc);

    await storage.whenSynced();
    await storage.saveBoardSummary(board);

    expect(await storage.getBoardSummary()).toEqual(board);

    await storage.destroy();
    doc.destroy();
  });

  it('restores saved Yjs updates after reopening storage', async () => {
    const boardId = 'board-update-test';

    const firstDoc = new BoardDoc();
    const firstStorage = createBoardStorage(boardId, firstDoc);

    await firstStorage.whenSynced();

    firstDoc.doc.getMap('offline-test').set('message', 'Saved offline');

    await new Promise((resolve) => setTimeout(resolve, 50));

    await firstStorage.destroy();
    firstDoc.destroy();

    const secondDoc = new BoardDoc();
    const secondStorage = createBoardStorage(boardId, secondDoc);

    await secondStorage.whenSynced();

    expect(secondDoc.doc.getMap('offline-test').get('message')).toBe(
      'Saved offline',
    );

    await secondStorage.destroy();
    secondDoc.destroy();
  });
});
