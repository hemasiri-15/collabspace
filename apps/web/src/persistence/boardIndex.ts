import {
  boardSummarySchema,
  type BoardSummary,
} from '@collabspace/shared';

const INDEX_KEY = 'collabspace.cached-boards';

function readIndex(): BoardSummary[] {
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    if (!raw) return [];

    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed.flatMap((item) => {
      const result = boardSummarySchema.safeParse(item);
      return result.success ? [result.data] : [];
    });
  } catch {
    return [];
  }
}

function writeIndex(boards: BoardSummary[]): void {
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(boards));
  } catch {
    // The board itself remains available in IndexedDB.
  }
}

export function getCachedBoards(): BoardSummary[] {
  return readIndex();
}

export function saveCachedBoard(board: BoardSummary): void {
  const boards = readIndex().filter((item) => item.id !== board.id);
  writeIndex([board, ...boards]);
}

export function updateCachedBoard(board: BoardSummary): void {
  const boards = readIndex();
  if (!boards.some((item) => item.id === board.id)) return;
  writeIndex(boards.map((item) => item.id === board.id ? board : item));
}

export function removeCachedBoard(boardId: string): void {
  writeIndex(readIndex().filter((board) => board.id !== boardId));
}
