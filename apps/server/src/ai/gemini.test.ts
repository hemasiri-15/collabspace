import { describe, expect, it } from 'vitest';
import { createGeminiProvider, parseGeminiBody, type AiProviderError } from './provider';
import { createAiService } from './index';
import { createLogger } from '../logger';
import { loadEnv } from '../env';

const KEY = 'AIza-test-SECRET-KEY-123456';
const reply = (status: number, body: unknown) =>
  Promise.resolve(new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }));
const ok = (text = '{"a":1}', extra: object = {}) => ({
  candidates: [{ content: { parts: [{ text }] }, finishReason: 'STOP' }],
  usageMetadata: { promptTokenCount: 5, candidatesTokenCount: 3, totalTokenCount: 8 },
  modelVersion: 'test-model-v1',
  ...extra,
});
const req = { system: 'sys', user: 'usr', maxOutputTokens: 100, json: true };
const make = (f: typeof fetch) =>
  createGeminiProvider({ apiKey: KEY, model: 'test-model', timeoutMs: 1000, fetch: f });
async function failure(p: Promise<unknown>): Promise<AiProviderError> {
  try {
    await p;
  } catch (e) {
    return e as AiProviderError;
  }
  throw new Error('expected a failure');
}

describe('Gemini provider (mocked fetch; never calls the network)', () => {
  it('sends the documented request: key in a header, never in the URL', async () => {
    let seen: { url: string; init: RequestInit } | undefined;
    const p = make((url, init) => {
      seen = { url: String(url), init: init! };
      return reply(200, ok());
    });
    const r = await p.generateText(req);
    expect(r).toMatchObject({ text: '{"a":1}', model: 'test-model-v1', usage: { totalTokens: 8 } });
    expect(seen!.url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/test-model:generateContent',
    );
    expect(seen!.url).not.toContain(KEY);
    expect((seen!.init.headers as Record<string, string>)['x-goog-api-key']).toBe(KEY);
    const body = JSON.parse(String(seen!.init.body));
    expect(body.generationConfig).toEqual({
      maxOutputTokens: 100,
      responseMimeType: 'application/json',
    });
    expect(body.systemInstruction.parts[0].text).toBe('sys');
    expect(body.contents[0].parts[0].text).toBe('usr');
  });

  it('maps failures to fixed kinds and never leaks the key or provider body', async () => {
    const cases: Array<[number, string]> = [
      [401, 'auth'],
      [403, 'auth'],
      [429, 'rate_limited'],
      [500, 'bad_status'],
    ];
    for (const [status, kind] of cases) {
      const e = await failure(
        make(() => reply(status, `echo ${KEY} secret prompt`)).generateText(req),
      );
      expect(e.kind).toBe(kind);
      expect(e.message).not.toContain(KEY);
      expect(e.message).not.toContain('secret prompt');
    }
    expect((await failure(make(() => Promise.reject(new Error(KEY))).generateText(req))).kind).toBe(
      'network',
    );
    expect((await failure(make(() => reply(200, 'not json')).generateText(req))).kind).toBe(
      'invalid_response',
    );
  });

  it('times out and supports cancellation', async () => {
    const hang: typeof fetch = (_u, init) =>
      new Promise((_r, rej) =>
        init!.signal!.addEventListener('abort', () => rej(new Error('abort'))),
      );
    const p = createGeminiProvider({ apiKey: KEY, model: 'm', timeoutMs: 30, fetch: hang });
    expect((await failure(p.generateText(req))).kind).toBe('timeout');
    const ctl = new AbortController();
    ctl.abort();
    expect((await failure(make(hang).generateText({ ...req, signal: ctl.signal }))).kind).toBe(
      'cancelled',
    );
  });

  it('parses refusals, truncation and empty replies', () => {
    expect(() =>
      parseGeminiBody({ promptFeedback: { blockReason: 'SAFETY' }, candidates: [] }),
    ).toThrow(/declined/);
    expect(() =>
      parseGeminiBody(
        ok('x', {
          candidates: [{ content: { parts: [{ text: 'x' }] }, finishReason: 'MAX_TOKENS' }],
        }),
      ),
    ).toThrow(/stopped/);
    expect(() => parseGeminiBody(ok('  '))).toThrow(/empty/);
    expect(() => parseGeminiBody({})).toThrow();
    expect(
      parseGeminiBody({ candidates: [{ content: { parts: [{ text: 'a' }, { text: 'b' }] } }] })
        .text,
    ).toBe('ab');
  });
});

describe('Gemini configuration fails closed', () => {
  const logger = createLogger({ LOG_LEVEL: 'silent', NODE_ENV: 'test' });
  it('is unavailable without both key and model', () => {
    for (const extra of [{}, { GEMINI_API_KEY: KEY }, { GEMINI_MODEL: 'm' }]) {
      const env = loadEnv({ NODE_ENV: 'test', AI_PROVIDER: 'gemini', ...extra });
      expect(createAiService(env, logger).status()).toMatchObject({
        enabled: false,
        provider: 'gemini',
        reason: 'missing_key',
      });
    }
  });
  it('is enabled with both, and status never contains the key', () => {
    const env = loadEnv({
      NODE_ENV: 'test',
      AI_PROVIDER: 'gemini',
      GEMINI_API_KEY: KEY,
      GEMINI_MODEL: 'm',
    });
    const s = createAiService(env, logger).status();
    expect(s).toMatchObject({ enabled: true, provider: 'gemini', model: 'm' });
    expect(JSON.stringify(s)).not.toContain(KEY);
  });
  it('defaults to none', () => {
    expect(createAiService(loadEnv({ NODE_ENV: 'test' }), logger).status().enabled).toBe(false);
  });
});
