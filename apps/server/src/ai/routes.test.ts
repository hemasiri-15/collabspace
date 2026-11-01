import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import { Writable } from 'node:stream';
import { pino } from 'pino';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from '../app';
import { loadEnv } from '../env';
import { LOG_REDACT } from '../logger';
import { createAiService } from './index';
import { FakeProvider, deckDraft, designDraft } from './fakeProvider';

const KEY = 'sk-live-ROUTE-TEST-KEY-abcdef';
let server: Server | undefined;
afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (res: Response): Promise<any> => res.json();

async function start(envOverrides: Record<string, string> = {}, provider?: FakeProvider) {
  const logs: string[] = [];
  const logger = pino(
    { level: 'debug', redact: LOG_REDACT },
    new Writable({
      write(c, _e, cb) {
        logs.push(String(c));
        cb();
      },
    }),
  );
  const env = loadEnv({ NODE_ENV: 'test', ...envOverrides });
  const ai = createAiService(env, logger, provider ? { provider } : {});
  server = createServer(createApp({ logger, ai }));
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/ai`;
  const post = (path: string, body: unknown, raw = false) =>
    fetch(`${base}${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: raw ? (body as string) : JSON.stringify(body),
    });
  return { base, post, logs };
}

const validBrief = { brief: { schemaVersion: 1, prompt: 'a poster for a spring sale' } };

describe('AI is off by default', () => {
  it('reports disabled status and answers 503 on every operation', async () => {
    const { base, post } = await start();
    const status = await json(await fetch(`${base}/status`));
    expect(status).toMatchObject({ enabled: false, provider: 'none', reason: 'disabled' });
    for (const [path, body] of [
      ['/generate', validBrief],
      ['/writing', { operation: 'fix', text: 'hi' }],
      ['/design', { kind: 'design', objects: [{ id: 'a', type: 'text', x: 0, y: 0 }] }],
    ] as const) {
      const res = await post(path, body);
      expect(res.status).toBe(503);
      expect((await json(res)).error.code).toBe('ai_unavailable');
    }
  });

  it('reports a missing key as unavailable and never echoes configuration', async () => {
    const { base, post } = await start({ AI_PROVIDER: 'openai' });
    const status = await json(await fetch(`${base}/status`));
    expect(status).toMatchObject({ enabled: false, provider: 'openai', reason: 'missing_key' });
    const res = await post('/writing', { operation: 'fix', text: 'hi' });
    expect(res.status).toBe(503);
    expect((await json(res)).error.message).toMatch(/no API key/i);
  });
});

describe('status exposes capability, never credentials', () => {
  it('with a key configured, the key appears in no response, header or log', async () => {
    const calls: unknown[] = [];
    // Fake fetch stands in for OpenAI; the key is real-looking but never used outside this process.
    const fakeFetch: typeof fetch = async (_u, init) => {
      calls.push(init);
      return new Response(
        JSON.stringify({
          status: 'completed',
          model: 'gpt-x',
          output: [
            {
              type: 'message',
              content: [{ type: 'output_text', text: JSON.stringify({ suggestion: 'Better.' }) }],
            },
          ],
          usage: { input_tokens: 10, output_tokens: 5, total_tokens: 15 },
        }),
        { status: 200 },
      );
    };
    const logs: string[] = [];
    const logger = pino(
      { level: 'debug', redact: LOG_REDACT },
      new Writable({ write: (c, _e, cb) => (logs.push(String(c)), cb()) }),
    );
    const env = loadEnv({ NODE_ENV: 'test', AI_PROVIDER: 'openai', OPENAI_API_KEY: KEY });
    const ai = createAiService(env, logger, { fetch: fakeFetch });
    server = createServer(createApp({ logger, ai }));
    await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1/ai`;

    const statusRes = await fetch(`${base}/status`);
    const statusText = await statusRes.text();
    expect(JSON.parse(statusText)).toMatchObject({
      enabled: true,
      provider: 'openai',
      model: 'gpt-4.1-mini',
    });
    const res = await fetch(`${base}/writing`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: 'Bearer client-token' },
      body: JSON.stringify({ operation: 'fix', text: 'hello wrld' }),
    });
    const body = await res.text();
    const usage = await (await fetch(`${base}/usage`)).text();

    const everything = [
      statusText,
      body,
      usage,
      [...res.headers.entries()].join(),
      logs.join(''),
    ].join('\n');
    expect(everything).not.toContain(KEY);
    expect(everything).not.toContain('client-token');
    expect(everything).not.toContain('hello wrld');
    // the key did travel, but only to the provider, in its Authorization header
    expect((calls[0] as RequestInit).headers).toMatchObject({ authorization: `Bearer ${KEY}` });
    expect(JSON.parse(body)).toMatchObject({ suggestion: 'Better.', usage: { inputTokens: 10 } });
    expect(res.headers.get('cache-control')).toBe('no-store');
  });
});

describe('request validation', () => {
  const fake = () => new FakeProvider().reply(designDraft());

  it.each([
    ['unknown top-level field', '/generate', { ...validBrief, evil: true }],
    ['unknown brief field', '/generate', { brief: { schemaVersion: 1, prompt: 'x', sneaky: 1 } }],
    ['empty prompt', '/generate', { brief: { schemaVersion: 1, prompt: '   ' } }],
    ['over-long prompt', '/generate', { brief: { schemaVersion: 1, prompt: 'x'.repeat(501) } }],
    ['wrong schema version', '/generate', { brief: { schemaVersion: 2, prompt: 'x' } }],
    ['bad editor', '/generate', { ...validBrief, editor: 'website' }],
    ['unknown operation', '/writing', { operation: 'hack', text: 'x' }],
    ['over-long text', '/writing', { operation: 'fix', text: 'x'.repeat(2001) }],
    ['tone without a tone', '/writing', { operation: 'tone', text: 'x' }],
    ['extra writing field', '/writing', { operation: 'fix', text: 'x', model: 'gpt-5' }],
    ['no objects', '/design', { kind: 'design', objects: [] }],
    [
      'too many objects',
      '/design',
      {
        kind: 'design',
        objects: Array.from({ length: 61 }, (_, i) => ({ id: `o${i}`, type: 'text', x: 0, y: 0 })),
      },
    ],
    [
      'client-supplied cost',
      '/design',
      { kind: 'design', objects: [{ id: 'a', type: 'text', x: 0, y: 0 }], costUsd: 0 },
    ],
  ])('rejects %s with 400 and calls no provider', async (_n, path, body) => {
    const provider = fake();
    const { post } = await start({}, provider);
    const res = await post(path, body);
    expect(res.status).toBe(400);
    expect((await json(res)).error.code).toBe('validation_failed');
    expect(provider.requests).toHaveLength(0);
  });

  it('rejects malformed JSON and oversized bodies without leaking internals', async () => {
    const provider = fake();
    const { post } = await start({}, provider);
    const bad = await post('/writing', '{not json', true);
    expect(bad.status).toBe(400);
    const big = await post(
      '/writing',
      JSON.stringify({ operation: 'fix', text: 'x'.repeat(80_000) }),
      true,
    );
    expect(big.status).toBe(413);
    expect(JSON.stringify(await json(big))).not.toMatch(/stack|at .*\.ts/);
    expect(provider.requests).toHaveLength(0);
  });
});

describe('operations over HTTP', () => {
  it('generates a project proposal and returns it; nothing is persisted (no board API exists here)', async () => {
    const provider = new FakeProvider().reply(deckDraft());
    const { post } = await start({}, provider);
    const res = await post('/generate', { ...validBrief, editor: 'presentation' });
    expect(res.status).toBe(200);
    const body = await json(res);
    expect(body.proposal.content.editor).toBe('presentation');
    expect(body.proposal.content.slides).toHaveLength(2);
    expect(body.usage).toMatchObject({ inputTokens: 100 });
  });

  it('returns 502 ai_invalid_output for a bad draft and does not expose the model text', async () => {
    const provider = new FakeProvider().reply('LEAKY MODEL TEXT not json');
    const { post } = await start({}, provider);
    const res = await post('/generate', validBrief);
    expect(res.status).toBe(502);
    const text = JSON.stringify(await json(res));
    expect(text).toContain('ai_invalid_output');
    expect(text).not.toContain('LEAKY');
  });

  it('rate limits over HTTP with a 429 and a retry hint', async () => {
    const provider = new FakeProvider().reply({ suggestion: 'a' }, { suggestion: 'b' });
    const { post } = await start({ AI_RATE_LIMIT_PER_MINUTE: '2' }, provider);
    const body = { operation: 'fix', text: 'x' };
    expect((await post('/writing', body)).status).toBe(200);
    expect((await post('/writing', body)).status).toBe(200);
    const limited = await post('/writing', body);
    expect(limited.status).toBe(429);
    expect((await json(limited)).error.details.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('usage summary is labelled process-local and carries no content', async () => {
    const provider = new FakeProvider().reply({ suggestion: 'SECRET-OUT' });
    const { post, base } = await start(
      { AI_PRICE_INPUT_PER_MTOK_USD: '1', AI_PRICE_OUTPUT_PER_MTOK_USD: '2' },
      provider,
    );
    await post('/writing', { operation: 'fix', text: 'SECRET-IN' });
    const text = await (await fetch(`${base}/usage`)).text();
    const u = JSON.parse(text);
    expect(u).toMatchObject({ scope: 'process', requests: 1, outcomes: { ok: 1 } });
    expect(u.note).toMatch(/resets on restart/i);
    expect(u.costNote).toMatch(/estimate/i);
    expect(text).not.toMatch(/SECRET/);
  });
});

describe('AI environment', () => {
  it('defaults to off with documented defaults', () => {
    const env = loadEnv({ NODE_ENV: 'test' });
    expect(env).toMatchObject({
      AI_PROVIDER: 'none',
      OPENAI_MODEL: 'gpt-4.1-mini',
      AI_REQUEST_TIMEOUT_MS: 30000,
      AI_RATE_LIMIT_PER_MINUTE: 20,
    });
    expect(env.OPENAI_API_KEY).toBeUndefined();
  });
  it('treats a blank key as unset and bounds numbers', () => {
    expect(loadEnv({ NODE_ENV: 'test', OPENAI_API_KEY: '   ' }).OPENAI_API_KEY).toBeUndefined();
    expect(() => loadEnv({ NODE_ENV: 'test', AI_REQUEST_TIMEOUT_MS: '10' })).toThrow(
      /AI_REQUEST_TIMEOUT_MS/,
    );
    expect(() => loadEnv({ NODE_ENV: 'test', AI_REQUEST_TIMEOUT_MS: '999999' })).toThrow();
    expect(() => loadEnv({ NODE_ENV: 'test', AI_PROVIDER: 'bogus' })).toThrow(/AI_PROVIDER/);
    expect(() => loadEnv({ NODE_ENV: 'test', AI_MAX_OUTPUT_TOKENS: '1' })).toThrow();
  });
  it('does not estimate cost unless both rates are set', async () => {
    const provider = new FakeProvider().reply({ suggestion: 'a' });
    const { post } = await start({ AI_PRICE_INPUT_PER_MTOK_USD: '1' }, provider);
    const res = await post('/writing', { operation: 'fix', text: 'x' });
    expect((await json(res)).usage.estimatedCostUsd).toBeUndefined();
  });
});
