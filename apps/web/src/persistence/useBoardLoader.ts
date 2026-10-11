import { useCallback, useEffect, useState } from 'react';
import { BoardDoc } from '@collabspace/collaboration';
import type { BoardSummary } from '@collabspace/shared';
import { base64ToBytes } from '../api/base64';
import { ApiError, NetworkError } from '../api/boardsApi';
import { useBoardsApi } from '../api/BoardsApiContext';

export type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; board: BoardSummary; doc: BoardDoc }
  | { status: 'not-found' }
  | { status: 'unreadable'; message: string }
  | { status: 'error'; message: string; offline: boolean };

/**
 * Fetches a board and hydrates a fresh BoardDoc from the saved Yjs state.
 * The doc is built once per load; reloading builds a new one (and so a new undo history).
 */
export function useBoardLoader(boardId: string): { state: LoadState; reload: () => void } {
  const api = useBoardsApi();
  const [state, setState] = useState<LoadState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    setState({ status: 'loading' });
    api
      .get(boardId, controller.signal)
      .then(({ board, document }) => {
        if (controller.signal.aborted) return;
        // Only whiteboards have an editor today; other kinds need their own editor.
        if (board.kind !== 'whiteboard') {
          setState({
            status: 'unreadable',
            message: `This is a "${board.kind}" project, which this version cannot open.`,
          });
          return;
        }
        const doc = new BoardDoc();
        // 'storage' origin: loading must not count as an edit or enter undo history.
        doc.applyUpdate(base64ToBytes(document.state), 'storage');
        doc.clearHistory();
        setState({ status: 'ready', board, doc });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (err instanceof ApiError && (err.status === 404 || err.code === 'validation_failed')) {
          setState({ status: 'not-found' });
        } else if (err instanceof ApiError && err.code === 'unsupported_document') {
          setState({ status: 'unreadable', message: err.message });
        } else {
          setState({
            status: 'error',
            offline: err instanceof NetworkError,
            message:
              err instanceof NetworkError
                ? 'Cannot reach the server. Check that it is running.'
                : err instanceof ApiError
                  ? err.message
                  : 'Something went wrong while loading the board.',
          });
        }
      });
    return () => controller.abort();
  }, [api, boardId, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return { state, reload };
}
