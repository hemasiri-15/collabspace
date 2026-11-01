import { describe, expect, it } from 'vitest';
import {
  AiProviderError,
  createOpenAiProvider,
  parseResponsesBody,
  type AiFailureKind,
} from './provider';

const KEY = 'sk-test-SECRET-KEY-1234567890';

function okBody(text = '{"a":1}', extra: object = {}) {
  return {
    id: 'resp_1',
    model: 'gpt-test-2025',
    status: 'completed',
    output: [{ type: 'message', role: 'assistant', content: [{ type: 'output_text', text }] }],
    usage: { input_tokens: 12, output_tokens: 7, total_tokens: 19 },
    ...extra,
  };
}
const reply = (status: number, body: unknown) =>
  Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));

function make(fetchImpl: typeof fetch, timeoutMs = 1000) {
  return createOpenAiProvider({ apiKey: KEY, model: 'gpt-test', timeoutMs, fetch: fetchImpl });
}
const req = { system: 'sys', user: 'usr', maxOutputTokens: 100 };

async function failure(p: Promise<unknown>): Promise<AiProviderError> {
  try {
    await p;
  } catch (e) {
    return e as AiProviderError;
  }
  throw new Error('expected a failure');
}

describe('OpenAI Responses provider', () => {
  it('sends the documented request and returns text, model and usage', async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const p = make((url, init) => {
      seen = { url: String(url), init: init! };
      return reply(200, okBody());
    });
    const r = await p.generateText({ ...req, json: true });
    expect(r).toEqual({
      text: '{"a":1}',
      model: 'gpt-test-2025',
      usage: { inputTokens: 12, outputTokens: 7, totalTokens: 19 },
    });
    expect(seen!.url).toBe('https://api.openai.com/v1/responses');
    expect(seen!.init.method).toBe('POST');
    const headers = seen!.init.headers as Record<string, string>;
    expect(headers.authorization).toBe(`Bearer ${KEY}`);
    const body = JSON.parse(seen!.init.body as string);
    expect(body).toEqual({
      model: 'gpt-test',
      instructions: 'sys',
      input: 'usr',
      max_output_tokens: 100,
      store: false,
      text: { format: { type: 'json_object' } },
    });
  });

  it('omits the JSON format when plain text is requested', async () => {
    let body: Record<string, unknown> = {};
    const p = make((_u, init) => {
      body = JSON.parse(init!.body as string);
      return reply(200, okBody('hi'));
    });
    await p.generateText(req);
    expect(body.text).toBeUndefined();
  });

  it.each<[number, AiFailureKind]>([
    [401, 'auth'],
    [403, 'auth'],
    [429, 'rate_limited'],
    [500, 'bad_status'],
    [503, 'bad_status'],
    [400, 'bad_status'],
  ])('maps HTTP %i to %s without leaking the body or the key', async (status, kind) => {
    const p = make(() =>
      reply(status, { error: { message: `echo of prompt usr and key ${KEY}`, type: 'x' } }),
    );
    const err = await failure(p.generateText(req));
    expect(err).toBeInstanceOf(AiProviderError);
    expect(err.kind).toBe(kind);
    const everything = `${err.message} ${err.stack ?? ''} ${JSON.stringify(err)}`;
    expect(everything).not.toContain(KEY);
    expect(everything).not.toContain('echo of prompt');
  });

  it('reports a network failure', async () => {
    const p = make(() => Promise.reject(new TypeError(`fetch failed for ${KEY}`)));
    const err = await failure(p.generateText(req));
    expect(err.kind).toBe('network');
    expect(`${err.message} ${err.stack}`).not.toContain(KEY);
  });

  it('times out and aborts the underlying request', async () => {
    let aborted = false;
    const p = make(
      (_u, init) =>
        new Promise((_res, rej) => {
          init!.signal!.addEventListener('abort', () => {
            aborted = true;
            rej(new DOMException('aborted', 'AbortError'));
          });
        }),
      20,
    );
    const err = await failure(p.generateText(req));
    expect(err.kind).toBe('timeout');
    expect(aborted).toBe(true);
  });

  it('cancels when the caller aborts, and never calls fetch if already aborted', async () => {
    const ac = new AbortController();
    const p = make(
      (_u, init) =>
        new Promise((_res, rej) =>
          init!.signal!.addEventListener('abort', () => rej(new DOMException('a', 'AbortError'))),
        ),
    );
    const pending = failure(p.generateText({ ...req, signal: ac.signal }));
    ac.abort();
    expect((await pending).kind).toBe('cancelled');

    let called = false;
    const q = make(() => {
      called = true;
      return reply(200, okBody());
    });
    expect((await failure(q.generateText({ ...req, signal: ac.signal }))).kind).toBe('cancelled');
    expect(called).toBe(false);
  });

  it('rejects a 200 whose body is not JSON', async () => {
    const err = await failure(make(() => reply(200, '<html>oops</html>')).generateText(req));
    expect(err.kind).toBe('invalid_response');
  });

  it('rejects an oversized reply', async () => {
    const err = await failure(make(() => reply(200, 'x'.repeat(1_100_000))).generateText(req));
    expect(err.kind).toBe('invalid_response');
  });
});

describe('parseResponsesBody', () => {
  it('joins multiple output_text parts and skips non-message items', () => {
    const r = parseResponsesBody({
      status: 'completed',
      output: [
        { type: 'reasoning', summary: [] },
        {
          type: 'message',
          content: [
            { type: 'output_text', text: 'a' },
            { type: 'output_text', text: 'b' },
          ],
        },
      ],
    });
    expect(r.text).toBe('ab');
    expect(r.usage).toBeUndefined();
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['no output', { status: 'completed' }],
    ['output not an array', { output: 'x' }],
    ['empty output list', { output: [] }],
    ['whitespace-only text', okBody('   \n ')],
    ['no output_text', { output: [{ type: 'message', content: [{ type: 'image' }] }] }],
  ])('rejects %s as invalid_response', (_n, body) => {
    expect(() => parseResponsesBody(body)).toThrowError(
      expect.objectContaining({ kind: 'invalid_response' }),
    );
  });

  it('rejects an incomplete response (e.g. token limit)', () => {
    expect(() =>
      parseResponsesBody({
        ...okBody(),
        status: 'incomplete',
        incomplete_details: { reason: 'max_output_tokens' },
      }),
    ).toThrowError(expect.objectContaining({ kind: 'incomplete' }));
  });

  it.each(['failed', 'cancelled', 'queued', 'in_progress'])('rejects status %s', (status) => {
    expect(() => parseResponsesBody({ ...okBody(), status })).toThrowError(
      expect.objectContaining({ kind: 'bad_status' }),
    );
  });

  it('rejects a reported error and a refusal', () => {
    expect(() => parseResponsesBody({ ...okBody(), error: { code: 'x' } })).toThrowError(
      expect.objectContaining({ kind: 'bad_status' }),
    );
    expect(() =>
      parseResponsesBody({
        status: 'completed',
        output: [{ type: 'message', content: [{ type: 'refusal', refusal: 'no' }] }],
      }),
    ).toThrowError(expect.objectContaining({ kind: 'refused' }));
  });

  it('keeps only sane token counts and treats missing usage as unknown', () => {
    expect(parseResponsesBody(okBody('x', { usage: { input_tokens: 5 } })).usage).toEqual({
      inputTokens: 5,
      outputTokens: undefined,
      totalTokens: undefined,
    });
    expect(
      parseResponsesBody(okBody('x', { usage: { input_tokens: -1, output_tokens: 'many' } })).usage,
    ).toBeUndefined();
    expect(parseResponsesBody(okBody('x', { usage: undefined })).usage).toBeUndefined();
  });
});
