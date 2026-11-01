import { useEffect, useState } from 'react';
import type { ListTemplatesQuery, TemplatePage } from '@collabspace/shared';
import { describeError } from '../persistence/useBoards';
import { useTemplatesApi } from '../api/TemplatesApiContext';

export type CatalogState =
  | { status: 'loading'; previous: TemplatePage | null }
  | { status: 'error'; message: string }
  | { status: 'ready'; data: TemplatePage };

/**
 * Loads one server-side page of the catalogue. Changing any filter cancels the request in flight
 * so a slow earlier answer can never overwrite a newer one. The previous page stays visible while
 * the next one loads.
 */
export function useTemplateCatalog(query: Partial<ListTemplatesQuery>, retryKey = 0): CatalogState {
  const api = useTemplatesApi();
  const [state, setState] = useState<CatalogState>({ status: 'loading', previous: null });
  const key = JSON.stringify(query);
  useEffect(() => {
    const ctl = new AbortController();
    setState((s) => ({
      status: 'loading',
      previous: s.status === 'ready' ? s.data : s.status === 'loading' ? s.previous : null,
    }));
    api
      .list(JSON.parse(key) as Partial<ListTemplatesQuery>, ctl.signal)
      .then((data) => !ctl.signal.aborted && setState({ status: 'ready', data }))
      .catch((err: unknown) => {
        if (!ctl.signal.aborted) setState({ status: 'error', message: describeError(err) });
      });
    return () => ctl.abort();
  }, [api, key, retryKey]);
  return state;
}
