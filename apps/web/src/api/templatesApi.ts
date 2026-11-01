import {
  templateDetailSchema,
  templatePageSchema,
  type ListTemplatesQuery,
  type TemplateDetail,
  type TemplatePage,
} from '@collabspace/shared';
import { createRequester } from './boardsApi';

/** What the UI needs from the template catalogue. Components depend on this, never on fetch. */
export interface TemplatesApi {
  list(query: Partial<ListTemplatesQuery>, signal?: AbortSignal): Promise<TemplatePage>;
  get(id: string, signal?: AbortSignal): Promise<TemplateDetail>;
}

export function createHttpTemplatesApi(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  baseUrl = '',
): TemplatesApi {
  const request = createRequester(fetchImpl, baseUrl);
  return {
    list(query, signal) {
      const p = new URLSearchParams();
      for (const [k, v] of Object.entries(query))
        if (v !== undefined && v !== '') p.set(k, String(v));
      const qs = p.toString();
      return request('GET', `/templates${qs ? `?${qs}` : ''}`, templatePageSchema, { signal });
    },
    get: (id, signal) =>
      request('GET', `/templates/${encodeURIComponent(id)}`, templateDetailSchema, { signal }),
  };
}
