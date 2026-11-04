import { IndexeddbPersistence } from 'y-indexeddb';
import {
  boardSummarySchema,
  type BoardSummary,
} from '@collabspace/shared';
import type { BoardDoc } from '@collabspace/collaboration';

const DATABASE_PREFIX = 'collabspace-board-';
const SUMMARY_KEY = 'board-summary';

export function createBoardStorage(boardId: string, doc: BoardDoc) {
  const provider = new IndexeddbPersistence(
    `${DATABASE_PREFIX}${boardId}`,
    doc.doc,
  );

  async function whenSynced(): Promise<void> {
    await provider.whenSynced;
  }

  async function getBoardSummary(): Promise<BoardSummary | null> {
    const value = await provider.get(SUMMARY_KEY);

    if (typeof value !== 'string') return null;

    try {
      const parsed = boardSummarySchema.safeParse(JSON.parse(value));
      return parsed.success ? parsed.data : null;
    } catch {
      return null;
    }
  }

  async function saveBoardSummary(board: BoardSummary): Promise<void> {
    await provider.set(SUMMARY_KEY, JSON.stringify(board));
  }

  async function destroy(): Promise<void> {
    await provider.destroy();
  }

  return {
    provider,
    whenSynced,
    getBoardSummary,
    saveBoardSummary,
    destroy,
  };
}
