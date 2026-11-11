import { describe, expect, it, vi } from 'vitest';
import { base64ToBytes, bytesToBase64 } from './base64';
import { ApiError, createHttpBoardsApi, NetworkError } from './boardsApi';

const summary = {
  id: 'board-12345',
  title: 'T',
  kind: 'whiteboard',
  createdAt: '2026-01-01T00:00:00.000000Z',
  updatedAt: '2026-01-01T00:00:00.000000Z',
  revision: 0,
  objectCount: 0,
};
const token = 'fake-editor-token-123456789012345678901234';
const reply = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

function client(fetchImpl: typeof fetch) {
  return createHttpBoardsApi(fetchImpl, 'http://x');
}

describe('base64 helpers', () => {
  it('round-trips arbitrary bytes, including large buffers', () => {
    const bytes = new Uint8Array(200_000).map((_, i) => (i * 31) % 256);
    expect(base64ToBytes(bytesToBase64(bytes))).toEqual(bytes);
    expect(bytesToBase64(new Uint8Array([0, 0]))).toBe('AAA=');
  });
});

describe('http boards api', () => {
  it('sends the right requests', async () => {
    const f = vi.fn(async () => reply(200, { board: summary }));
    const api = client(f as unknown as typeof fetch);
    await api.rename('board-12345', 'New', token);
    expect(f).toHaveBeenCalledWith(
      'http://x/api/v1/boards/board-12345',
      expect.objectContaining({ method: 'PATCH', body: JSON.stringify({ title: 'New' }) }),
    );
    await api.saveDocument('board-12345', {
      baseRevision: 3,
      document: { format: 'yjs-v1', state: 'AAA=' },
    }, token);
    expect(f).toHaveBeenLastCalledWith(
      'http://x/api/v1/boards/board-12345/document',
      expect.objectContaining({ method: 'PUT' }),
    );
  });

  it('encodes ids in the path and builds the list query', async () => {
    const f = vi.fn(async (_url: string, _init?: RequestInit) =>
      reply(200, { items: [], nextCursor: null }),
    );
    const api = client(f as unknown as typeof fetch);
    await api.list({ limit: 5, cursor: 'a b' });
    expect(f.mock.calls[0]![0]).toBe('http://x/api/v1/boards?limit=5&cursor=a+b');
  });

  it('turns error responses into ApiError with code and details', async () => {
    const api = client((async () =>
      reply(409, {
        error: { code: 'revision_conflict', message: 'stale', details: { currentRevision: 4 } },
      })) as unknown as typeof fetch);
    const err = await api
      .saveDocument('board-12345', { baseRevision: 0, document: { format: 'yjs-v1', state: '' } }, token)
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({
      status: 409,
      code: 'revision_conflict',
      details: { currentRevision: 4 },
    });
  });

  it('maps failed fetches to NetworkError', async () => {
    const api = client((async () => {
      throw new TypeError('fetch failed');
    }) as unknown as typeof fetch);
    await expect(api.list()).rejects.toBeInstanceOf(NetworkError);
  });

  it('rejects responses that do not match the contract', async () => {
    const api = client((async () => reply(200, { board: { id: 1 } })) as unknown as typeof fetch);
    await expect(api.create({})).rejects.toMatchObject({ code: 'bad_response' });
  });

  it('handles non-JSON error bodies and 204 deletes', async () => {
    const bad = client(
      (async () => new Response('<html>oops</html>', { status: 502 })) as unknown as typeof fetch,
    );
    await expect(bad.list()).rejects.toMatchObject({ status: 502, code: 'http_error' });
    const del = client((async () => reply(204)) as unknown as typeof fetch);
    await expect(del.remove('board-12345', token)).resolves.toBeUndefined();
  });

  it('lets caller cancellation propagate instead of reporting a network error', async () => {
    const controller = new AbortController();
    const api = client(
      ((_url: string, init: RequestInit) =>
        new Promise((_resolve, reject) => {
          init.signal!.addEventListener('abort', () =>
            reject(new DOMException('aborted', 'AbortError')),
          );
        })) as unknown as typeof fetch,
    );
    const p = api.get('board-12345', token, controller.signal);
    controller.abort();
    await expect(p).rejects.toMatchObject({ name: 'AbortError' });
  });
});
