import type { AddressInfo } from 'node:net';
import { createServer, type Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { createApp } from './app';
import { loadEnv } from './env';
import { createLogger } from './logger';

let server: Server | undefined;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const json = async (res: Response): Promise<any> => res.json();
afterEach(() => new Promise<void>((r) => (server ? server.close(() => r()) : r())));

async function start(checks?: Record<string, () => Promise<boolean>>): Promise<string> {
  const logger = createLogger({ LOG_LEVEL: 'silent', NODE_ENV: 'test' });
  server = createServer(createApp({ logger, checks }));
  await new Promise<void>((r) => server!.listen(0, '127.0.0.1', r));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

describe('health endpoints', () => {
  it('reports liveness', async () => {
    const base = await start();
    const res = await fetch(`${base}/healthz`);
    expect(res.status).toBe(200);
    expect((await json(res)).status).toBe('ok');
  });

  it('is ready when every check passes', async () => {
    const base = await start({ db: async () => true });
    const res = await fetch(`${base}/readyz`);
    expect(res.status).toBe(200);
    expect((await json(res)).checks).toEqual({ db: 'up' });
  });

  it('returns 503 when a dependency is down or throws', async () => {
    const base = await start({
      db: async () => {
        throw new Error('connection refused');
      },
    });
    const res = await fetch(`${base}/readyz`);
    expect(res.status).toBe(503);
    expect((await json(res)).checks).toEqual({ db: 'down' });
  });
});

describe('error handling', () => {
  it('returns a JSON 404 for unknown API routes', async () => {
    const base = await start();
    const res = await fetch(`${base}/api/nope`);
    expect(res.status).toBe(404);
    expect((await json(res)).error.code).toBe('not_found');
  });

  it('rejects oversized and malformed JSON bodies without leaking details', async () => {
    const base = await start();
    const big = await fetch(`${base}/api/x`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ v: 'a'.repeat(300_000) }),
    });
    expect(big.status).toBe(413);
    const bad = await fetch(`${base}/api/x`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{not json',
    });
    expect(bad.status).toBe(400);
    expect(JSON.stringify(await json(bad))).not.toContain('Unexpected');
  });
});

describe('environment validation', () => {
  it('applies defaults', () => {
    expect(loadEnv({}).PORT).toBe(4000);
  });
  it('fails fast with a readable message', () => {
    expect(() => loadEnv({ PORT: 'abc' })).toThrow(/PORT/);
  });
});
