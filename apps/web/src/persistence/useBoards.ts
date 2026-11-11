import { useCallback, useEffect, useRef, useState } from 'react';
import type { BoardSummary } from '@collabspace/shared';
import { ApiError, NetworkError } from '../api/boardsApi';
import { useBoardsApi } from '../api/BoardsApiContext';
import { getCachedBoards, removeCachedBoard, updateCachedBoard } from './boardIndex';
import { getSavedEditorToken } from './boardAccess';

export type ListState =
  | { status: 'loading' }
  | { status: 'error'; message: string }
  | { status: 'ready'; items: BoardSummary[]; nextCursor: string | null; loadingMore: boolean; source: 'server' | 'cache' };

export function describeError(err: unknown): string {
  if (err instanceof NetworkError) return 'Cannot reach the server. Check that it is running.';
  if (err instanceof ApiError) return err.message;
  return 'Something went wrong.';
}

const PAGE_SIZE = 24;

/** Dashboard data: the server's list of boards, plus the mutations the dashboard offers. */
export function useBoards(query = '') {
  const api = useBoardsApi();
  const [state, setState] = useState<ListState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const generation = useRef(0);

  useEffect(() => {
    const controller = new AbortController();
    const mine = ++generation.current;
    setState({ status: 'loading' });
    api
      .list({ limit: PAGE_SIZE, signal: controller.signal, ...(query && { q: query }) })
      .then((page) => {
        if (mine !== generation.current) return;
        setState({
          status: 'ready',
          items: page.items,
          nextCursor: page.nextCursor,
          loadingMore: false,
          source: 'server',
        });
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted || mine !== generation.current) return;

        if (err instanceof NetworkError) {
          const needle = query.toLowerCase();
          const cached = getCachedBoards().filter((board) =>
            !needle || board.title.toLowerCase().includes(needle),
          );

          if (cached.length > 0) {
            setState({
              status: 'ready',
              items: cached,
              nextCursor: null,
              loadingMore: false,
              source: 'cache',
            });
            return;
          }
        }

        setState({ status: 'error', message: describeError(err) });
      });
    return () => controller.abort();
  }, [api, attempt, query]);

  useEffect(() => {
    const handleOnline = () => setAttempt((n) => n + 1);
    window.addEventListener('online', handleOnline);
    return () => window.removeEventListener('online', handleOnline);
  }, []);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  const loadMore = useCallback(async () => {
    if (state.status !== 'ready' || !state.nextCursor || state.loadingMore) return;
    const cursor = state.nextCursor;
    setState({ ...state, loadingMore: true });
    try {
      const page = await api.list({ limit: PAGE_SIZE, cursor, ...(query && { q: query }) });
      setState((s) =>
        s.status === 'ready'
          ? {
              status: 'ready',
              items: [...s.items, ...page.items.filter((b) => !s.items.some((x) => x.id === b.id))],
              nextCursor: page.nextCursor,
              loadingMore: false,
              source: s.source,
            }
          : s,
      );
    } catch (err) {
      setState((s) => (s.status === 'ready' ? { ...s, loadingMore: false } : s));
      throw err;
    }
  }, [api, state, query]);

  const patchItem = useCallback((board: BoardSummary) => {
    setState((s) =>
      s.status === 'ready'
        ? { ...s, items: s.items.map((b) => (b.id === board.id ? board : b)) }
        : s,
    );
  }, []);

  const rename = useCallback(
    async (id: string, title: string) => {
      const token = getSavedEditorToken(id);
      if (!token) throw new Error('Editor access is not available for this board.');
      const board = await api.rename(id, title, token);
      patchItem(board);
      updateCachedBoard(board);
    },
    [api, patchItem],
  );

  const remove = useCallback(
    async (id: string) => {
      try {
        const token = getSavedEditorToken(id);
        if (!token) throw new Error('Editor access is not available for this board.');
        await api.remove(id, token);
      } catch (err) {
        // Already gone is the outcome the user wanted.
        if (!(err instanceof ApiError && err.status === 404)) throw err;
      }
      removeCachedBoard(id);
      setState((s) =>
        s.status === 'ready' ? { ...s, items: s.items.filter((b) => b.id !== id) } : s,
      );
    },
    [api],
  );

  return { state, reload, loadMore, rename, remove };
}
