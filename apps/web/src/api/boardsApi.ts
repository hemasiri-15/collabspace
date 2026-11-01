import {
  API_PREFIX,
  boardListResponseSchema,
  boardResponseSchema,
  boardWithDocumentResponseSchema,
  type BoardSummary,
  type CreateBoardRequest,
  type SaveDocumentRequest,
  type DocumentPayload,
} from '@collabspace/shared';

/** Structural subset of a zod schema, so the web app needs no direct zod dependency. */
interface Schema<T> {
  safeParse(value: unknown): { success: true; data: T } | { success: false };
}

/** The server answered with an error (or something unusable). */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

/** The server could not be reached at all (offline, refused, timed out). */
export class NetworkError extends Error {
  constructor(message = 'Cannot reach the server.') {
    super(message);
    this.name = 'NetworkError';
  }
}

export interface BoardPage {
  items: BoardSummary[];
  nextCursor: string | null;
}

/** Everything the UI needs from persistence. React components depend on this, not on fetch. */
export interface BoardsApi {
  list(options?: {
    limit?: number;
    cursor?: string;
    q?: string;
    signal?: AbortSignal;
  }): Promise<BoardPage>;
  create(request?: CreateBoardRequest): Promise<BoardSummary>;
  get(
    id: string,
    signal?: AbortSignal,
  ): Promise<{ board: BoardSummary; document: DocumentPayload }>;
  rename(id: string, title: string): Promise<BoardSummary>;
  saveDocument(id: string, request: SaveDocumentRequest): Promise<BoardSummary>;
  remove(id: string): Promise<void>;
}

const REQUEST_TIMEOUT_MS = 20_000;

export type Requester = <T>(
  method: string,
  path: string,
  schema: Schema<T> | null,
  options?: { body?: unknown; signal?: AbortSignal },
) => Promise<T>;

/** One JSON-over-HTTP helper shared by the boards and AI clients: timeouts, error mapping, parsing. */
export function createRequester(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  baseUrl = '',
  timeoutMs = REQUEST_TIMEOUT_MS,
): Requester {
  async function request<T>(
    method: string,
    path: string,
    schema: Schema<T> | null,
    options: { body?: unknown; signal?: AbortSignal } = {},
  ): Promise<T> {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    const forward = () => controller.abort();
    options.signal?.addEventListener('abort', forward);
    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}${API_PREFIX}${path}`, {
        method,
        signal: controller.signal,
        headers: options.body === undefined ? {} : { 'content-type': 'application/json' },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
      });
    } catch (err) {
      if (options.signal?.aborted) throw err; // the caller cancelled: let the abort propagate
      throw new NetworkError();
    } finally {
      clearTimeout(timeout);
      options.signal?.removeEventListener('abort', forward);
    }

    if (response.status === 204) return undefined as T;
    let json: unknown;
    try {
      json = await response.json();
    } catch {
      json = undefined;
    }
    if (!response.ok) {
      const e = (
        json as { error?: { code?: string; message?: string; details?: Record<string, unknown> } }
      )?.error;
      throw new ApiError(
        response.status,
        e?.code ?? 'http_error',
        e?.message ?? `Request failed (${response.status})`,
        e?.details,
      );
    }
    if (!schema) return undefined as T;
    const parsed = schema.safeParse(json);
    if (!parsed.success)
      throw new ApiError(502, 'bad_response', 'The server sent an unexpected response.');
    return parsed.data;
  }

  return request;
}

export function createHttpBoardsApi(
  fetchImpl: typeof fetch = (...args) => fetch(...args),
  baseUrl = '',
): BoardsApi {
  const request = createRequester(fetchImpl, baseUrl);

  return {
    list: ({ limit, cursor, q: search, signal } = {}) => {
      const q = new URLSearchParams();
      if (limit) q.set('limit', String(limit));
      if (cursor) q.set('cursor', cursor);
      if (search) q.set('q', search);
      const qs = q.size ? `?${q}` : '';
      return request('GET', `/boards${qs}`, boardListResponseSchema, { signal });
    },
    create: async (body = {}) =>
      (await request('POST', '/boards', boardResponseSchema, { body })).board,
    get: (id, signal) =>
      request('GET', `/boards/${encodeURIComponent(id)}`, boardWithDocumentResponseSchema, {
        signal,
      }),
    rename: async (id, title) =>
      (
        await request('PATCH', `/boards/${encodeURIComponent(id)}`, boardResponseSchema, {
          body: { title },
        })
      ).board,
    saveDocument: async (id, body) =>
      (
        await request('PUT', `/boards/${encodeURIComponent(id)}/document`, boardResponseSchema, {
          body,
        })
      ).board,
    remove: async (id) => {
      await request('DELETE', `/boards/${encodeURIComponent(id)}`, null);
    },
  };
}
