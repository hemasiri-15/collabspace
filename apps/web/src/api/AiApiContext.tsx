import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { AiStatus } from '@collabspace/shared';
import { createHttpAiApi, type AiApi } from './aiApi';

const AiApiContext = createContext<AiApi>(createHttpAiApi());

export function AiApiProvider({ api, children }: { api: AiApi; children: ReactNode }) {
  return <AiApiContext.Provider value={api}>{children}</AiApiContext.Provider>;
}

export function useAiApi(): AiApi {
  return useContext(AiApiContext);
}

export type AiAvailability =
  { phase: 'loading' } | { phase: 'on'; status: AiStatus } | { phase: 'off'; message: string };

const OFF_MESSAGES = {
  disabled: 'AI is turned off on this server.',
  missing_key: 'AI is set up on this server but has no API key yet.',
} as const;

/**
 * Whether AI can be used right now. Any failure to learn that (old server, offline) counts as
 * "off" with an honest message: the UI never offers a button it cannot back.
 */
export function useAiAvailability(): AiAvailability {
  const api = useAiApi();
  const [state, setState] = useState<AiAvailability>({ phase: 'loading' });
  useEffect(() => {
    const controller = new AbortController();
    api
      .status(controller.signal)
      .then((status) =>
        setState(
          status.enabled
            ? { phase: 'on', status }
            : { phase: 'off', message: OFF_MESSAGES[status.reason ?? 'disabled'] },
        ),
      )
      .catch(() => {
        if (!controller.signal.aborted)
          setState({ phase: 'off', message: 'AI is not available: the server did not answer.' });
      });
    return () => controller.abort();
  }, [api]);
  return state;
}
