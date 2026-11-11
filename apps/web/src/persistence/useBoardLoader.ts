import { useCallback, useEffect, useState } from 'react';
import { BoardDoc } from '@collabspace/collaboration';
import type { BoardSummary } from '@collabspace/shared';
import { base64ToBytes } from '../api/base64';
import { ApiError, NetworkError } from '../api/boardsApi';
import { useBoardsApi } from '../api/BoardsApiContext';
import { createBoardStorage } from './boardStorage';
import { saveCachedBoard } from './boardIndex';
import { getBoardAccessToken, saveEditorToken } from './boardAccess';

export type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; board: BoardSummary; doc: BoardDoc; accessToken: string }
  | { status: 'not-found' }
  | { status: 'unreadable'; message: string }
  | { status: 'error'; message: string; offline: boolean };

export function useBoardLoader(boardId: string): {
  state: LoadState;
  reload: () => void;
} {
  const api = useBoardsApi();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    let doc: BoardDoc | null = null;
    let storage: ReturnType<typeof createBoardStorage> | null = null;

    setState({ status: 'loading' });

    async function load() {
      let accessToken = getBoardAccessToken(boardId);
      if (!accessToken) {
        try {
          accessToken = await api.claimLegacyEditorToken(boardId);
          saveEditorToken(boardId, accessToken);
        } catch (err) {
          if (!cancelled) {
            if (err instanceof ApiError && err.status === 404) {
              setState({ status: 'not-found' });
            } else {
              setState({
                status: 'error',
                offline: false,
                message: err instanceof ApiError ? err.message : 'Could not recover this board’s Editor access.',
              });
            }
          }
          return;
        }
      }

      try {
        const currentDoc = new BoardDoc();
        doc = currentDoc;

        const currentStorage = createBoardStorage(boardId, currentDoc);
        storage = currentStorage;

        // Restore local updates before loading the server state.
        await currentStorage.whenSynced();

        if (cancelled) return;

        try {
          const { board, document } = await api.get(
            boardId,
            accessToken,
            controller.signal,
          );

          if (cancelled) return;

          if (board.kind !== 'whiteboard') {
            setState({
              status: 'unreadable',
              message: `This is a "${board.kind}" project, which this version cannot open.`,
            });
            return;
          }

          // Merge server state with the restored local state.
          currentDoc.applyUpdate(base64ToBytes(document.state), 'storage');
          currentDoc.clearHistory();

          // Caching failure should not prevent online access.
          try {
            await currentStorage.saveBoardSummary(board);
          } catch {
            // Continue with the server-loaded board.
          }

          saveCachedBoard(board);

          if (cancelled) return;

          setState({ status: 'ready', board, doc: currentDoc, accessToken });
        } catch (err) {
          if (cancelled) return;

          if (err instanceof NetworkError) {
            let cachedBoard: BoardSummary | null = null;

            try {
              cachedBoard = await currentStorage.getBoardSummary();
            } catch {
              // No usable cached metadata is available.
            }

            if (cancelled) return;

            if (cachedBoard?.kind === 'whiteboard') {
              currentDoc.clearHistory();
              setState({
                status: 'ready',
                board: cachedBoard,
                doc: currentDoc,
                accessToken,
              });
              return;
            }
          }

          if (
            err instanceof ApiError &&
            (err.status === 404 || err.code === 'validation_failed')
          ) {
            setState({ status: 'not-found' });
          } else if (
            err instanceof ApiError &&
            err.code === 'unsupported_document'
          ) {
            setState({ status: 'unreadable', message: err.message });
          } else {
            setState({
              status: 'error',
              offline: err instanceof NetworkError,
              message:
                err instanceof NetworkError
                  ? 'Cannot reach the server and no offline copy is available.'
                  : err instanceof ApiError
                    ? err.message
                    : 'Something went wrong while loading the board.',
            });
          }
        }
      } catch {
        if (!cancelled) {
          setState({
            status: 'error',
            offline: true,
            message: 'Could not restore the board from browser storage.',
          });
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
      controller.abort();

      if (storage) {
        void storage.destroy().catch(() => {}).finally(() => {
          doc?.destroy();
        });
      } else {
        doc?.destroy();
      }
    };
  }, [api, boardId, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  return { state, reload };
}
