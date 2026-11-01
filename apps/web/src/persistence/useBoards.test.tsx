import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import { BoardsApiProvider } from '../api/BoardsApiContext';
import { FakeBoardsApi } from '../testing/fakeBoardsApi';
import { useBoards } from './useBoards';

/** A list() whose responses are released by hand, so the order they arrive in is controlled. */
function deferredApi() {
  const api = new FakeBoardsApi();
  const pending: Array<{ q: string | undefined; release: () => void; signal?: AbortSignal }> = [];
  const real = api.list.bind(api);
  api.list = ((options: Parameters<typeof real>[0] & { signal?: AbortSignal } = {}) =>
    new Promise((resolve, reject) => {
      pending.push({
        q: options.q,
        signal: options.signal,
        release: () => real(options).then(resolve, reject),
      });
    })) as typeof api.list;
  return { api, pending };
}

const wrapper = (api: FakeBoardsApi) =>
  function Wrapper({ children }: { children: ReactNode }) {
    return <BoardsApiProvider api={api}>{children}</BoardsApiProvider>;
  };

describe('useBoards: changing the query', () => {
  it('goes from a matching result to an empty one', async () => {
    const api = new FakeBoardsApi();
    api.seed('Quarterly roadmap');
    api.seed('Retro notes');
    const { result, rerender } = renderHook(({ q }) => useBoards(q), {
      wrapper: wrapper(api),
      initialProps: { q: 'road' },
    });
    await waitFor(() => expect(result.current.state).toMatchObject({ status: 'ready' }));
    expect(result.current.state.status === 'ready' && result.current.state.items).toHaveLength(1);

    rerender({ q: 'zzz' });
    expect(result.current.state.status).toBe('loading');
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    expect(result.current.state.status === 'ready' && result.current.state.items).toEqual([]);
  });

  it('ignores a slow answer to an old query that arrives after the newer one', async () => {
    const { api, pending } = deferredApi();
    api.seed('Quarterly roadmap');
    const { result, rerender } = renderHook(({ q }) => useBoards(q), {
      wrapper: wrapper(api),
      initialProps: { q: 'road' },
    });
    rerender({ q: 'zzz' });
    expect(pending.map((p) => p.q)).toEqual(['road', 'zzz']);
    // The first request is cancelled the moment the query changes.
    expect(pending[0]!.signal?.aborted).toBe(true);

    await act(async () => {
      pending[1]!.release(); // the newer, empty answer arrives first
      await Promise.resolve();
    });
    await waitFor(() => expect(result.current.state.status).toBe('ready'));
    await act(async () => {
      pending[0]!.release(); // the stale, non-empty answer arrives late
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(result.current.state.status === 'ready' && result.current.state.items).toEqual([]);
  });
});
