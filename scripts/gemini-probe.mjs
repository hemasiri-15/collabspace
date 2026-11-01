#!/usr/bin/env node
/**
 * Read-only Gemini connectivity probe. Standalone: imports nothing from CollabSpace, writes no files.
 *
 *   ( set -a; . ./.env; set +a; node scripts/gemini-probe.mjs [--timeout-ms 60000] [--ipv4] )
 *
 * Reads GEMINI_API_KEY and GEMINI_MODEL from the environment. The key is sent only in the
 * x-goog-api-key header. Nothing prints the key, request headers or raw response bodies; error
 * details come from Google's error.status / error.message fields, cut to 160 characters, with the
 * key redacted.
 *
 * At most four HTTP requests, strictly one after another, no retries, no fallback models:
 *   1  GET  /models?pageSize=200                          (uses no generation quota)
 *   2  POST /models/{PRIMARY}:generateContent             default thinking
 *   3  POST /models/{PRIMARY}:generateContent             thinkingConfig.thinkingLevel = "low"
 *   4  POST /interactions                                 generation_config.thinking_level = "low"
 * Requests 2-4 each use a few tokens of free-tier quota. The model list is only displayed.
 *
 * Each request has one timer covering connect, headers AND reading the whole body. Ctrl+C aborts
 * the active request (including a half-read body) or an in-progress pause at once, prints what
 * was done, and exits with code 130. A second Ctrl+C exits immediately.
 *
 * Worst-case runtime: 4 x timeout + 3 pauses = 4 x 60 s + 3 x 3 s = 249 s (4 min 9 s).
 */
/* global console, process, performance, fetch, setTimeout, clearTimeout, AbortController, URL */
import dns from 'node:dns';

const argv = process.argv.slice(2);

function numberFlag(name, fallback, min, max) {
  const i = argv.indexOf(name);
  if (i < 0) return fallback;
  const n = Number(argv[i + 1]);
  if (!Number.isFinite(n) || n < min || n > max) {
    console.error(`${name} must be a number between ${min} and ${max}. Nothing was sent.`);
    process.exit(2);
  }
  return n;
}

const TIMEOUT_MS = numberFlag('--timeout-ms', 60_000, 1_000, 120_000);
const PAUSE_MS = 3_000;
if (argv.includes('--ipv4')) dns.setDefaultResultOrder('ipv4first');

const KEY = process.env.GEMINI_API_KEY;
const PRIMARY = process.env.GEMINI_MODEL;
if (!KEY || !PRIMARY) {
  console.error(
    'GEMINI_API_KEY and GEMINI_MODEL must be set in the environment. Nothing was sent.',
  );
  process.exit(2);
}

// The base URL can be overridden only so this script can be tested against a local fake server.
// The override is refused unless it points at this machine, so a stray variable can never send the
// key to another host.
const GOOGLE_BASE = 'https://generativelanguage.googleapis.com/v1beta';
let BASE = GOOGLE_BASE;
if (process.env.GEMINI_PROBE_BASE) {
  let host = '';
  try {
    host = new URL(process.env.GEMINI_PROBE_BASE).hostname;
  } catch {
    // fall through to the refusal below
  }
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(host)) {
    console.error('GEMINI_PROBE_BASE may only point at localhost. Nothing was sent.');
    process.exit(2);
  }
  BASE = process.env.GEMINI_PROBE_BASE.replace(/\/+$/, '');
}

const PROMPT = 'Reply with exactly: OK';
// Generous on purpose: thinking tokens count against this limit, and a tiny cap would confound the test.
const MAX_OUT = 256;
const INDENT = ' '.repeat(54);

const redact = (s) =>
  String(s).split(KEY).join('[redacted-key]').replace(/\s+/g, ' ').slice(0, 160);

// ---- cancellation -------------------------------------------------------------------------
let cancelled = false;
let activeRequest = null; // AbortController of the request in flight
let wakePause = null; // resolves the pause in progress
let sigints = 0;
process.on('SIGINT', () => {
  sigints += 1;
  if (sigints > 1) process.exit(130);
  cancelled = true;
  activeRequest?.abort();
  wakePause?.();
});

/** A pause that ends early when Ctrl+C is pressed. */
const pause = (ms) =>
  new Promise((resolve) => {
    const timer = setTimeout(done, ms);
    function done() {
      clearTimeout(timer);
      wakePause = null;
      resolve();
    }
    wakePause = done;
  });

// ---- one request --------------------------------------------------------------------------
const rows = [];

async function call(step) {
  const started = performance.now();
  const ctl = new AbortController();
  activeRequest = ctl;
  let timedOut = false;
  // One timer for the whole operation: it is cleared only after the body has been read.
  const timer = setTimeout(() => {
    timedOut = true;
    ctl.abort();
  }, TIMEOUT_MS);
  const row = { label: step.label, status: '-', secs: '-', detail: '' };
  let json;
  try {
    const res = await fetch(`${BASE}${step.path}`, {
      method: step.method,
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', 'x-goog-api-key': KEY },
      ...(step.body ? { body: JSON.stringify(step.body) } : {}),
    });
    row.status = String(res.status);
    const raw = await res.text();
    try {
      json = JSON.parse(raw);
    } catch {
      row.detail = 'reply was not JSON';
    }
    if (!res.ok) {
      const e = json?.error;
      row.detail = redact(
        `${e?.status ?? e?.code ?? ''} ${e?.message ?? ''}`.trim() || 'no error body',
      );
    }
  } catch (err) {
    if (cancelled) {
      row.status = 'CANCELLED';
      row.detail = 'stopped by Ctrl+C';
    } else if (timedOut) {
      row.status = 'TIMEOUT';
      row.detail = `no complete response within ${TIMEOUT_MS / 1000}s`;
    } else {
      row.status = 'NETWORK';
      row.detail = redact(err?.cause?.code ?? err?.name ?? 'fetch failed');
    }
  } finally {
    clearTimeout(timer);
    activeRequest = null;
  }
  row.secs = ((performance.now() - started) / 1000).toFixed(1);
  rows.push(row);
  console.log(
    `${row.label.padEnd(54)} ${row.status.padEnd(9)} ${row.secs.padStart(6)}s  ${row.detail}`,
  );
  return { row, json };
}

// ---- what to print after each request -----------------------------------------------------
function showModels({ row, json }) {
  if (row.status !== '200' || !Array.isArray(json?.models)) return;
  const usable = json.models
    .filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent'))
    .map((m) => String(m.name).replace(/^models\//, ''))
    .sort();
  console.log(
    `${INDENT} ${json.models.length} models visible, ${usable.length} support generateContent`,
  );
  console.log(`${INDENT} primary listed: ${usable.includes(PRIMARY) ? 'yes' : 'NO'}`);
  console.log(`${INDENT} models supporting generateContent (names only, none tested):`);
  for (const name of usable) console.log(`${INDENT}   ${name}`);
}

function showGenerate({ row, json }) {
  if (row.status !== '200') return;
  const c = json?.candidates?.[0];
  const u = json?.usageMetadata ?? {};
  const preview = (c?.content?.parts ?? [])
    .map((p) => (typeof p?.text === 'string' ? p.text : ''))
    .join('')
    .trim()
    .slice(0, 20);
  console.log(
    `${INDENT} finish=${c?.finishReason ?? '?'} thoughtTokens=${u.thoughtsTokenCount ?? 0} outTokens=${u.candidatesTokenCount ?? 0} preview=${JSON.stringify(redact(preview))}`,
  );
}

function showInteraction({ row }) {
  if (row.status === '200') console.log(`${INDENT} reply received (shape not parsed here)`);
}

// ---- the four requests, in order ----------------------------------------------------------
const generatePath = `/models/${encodeURIComponent(PRIMARY)}:generateContent`;
const generateBody = (thinkingLevel) => ({
  systemInstruction: { parts: [{ text: 'You are a connectivity test.' }] },
  contents: [{ role: 'user', parts: [{ text: PROMPT }] }],
  generationConfig: {
    maxOutputTokens: MAX_OUT,
    ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
  },
});

const STEPS = [
  { label: 'models.list', method: 'GET', path: '/models?pageSize=200', after: showModels },
  {
    label: `generateContent ${PRIMARY} default thinking`,
    method: 'POST',
    path: generatePath,
    body: generateBody(),
    after: showGenerate,
  },
  {
    label: `generateContent ${PRIMARY} thinkingLevel=low`,
    method: 'POST',
    path: generatePath,
    body: generateBody('low'),
    after: showGenerate,
  },
  {
    label: `interactions ${PRIMARY} thinking_level=low`,
    method: 'POST',
    path: '/interactions',
    body: {
      model: PRIMARY,
      input: PROMPT,
      system_instruction: 'You are a connectivity test.',
      generation_config: { max_output_tokens: MAX_OUT, thinking_level: 'low' },
    },
    after: showInteraction,
  },
];

console.log(
  `Gemini probe. primary model: ${PRIMARY}. per-request timeout: ${TIMEOUT_MS / 1000}s. Key: set (not shown).\n`,
);
console.log('LABEL'.padEnd(54), 'STATUS'.padEnd(9), 'TIME'.padStart(7), ' DETAIL');

for (let i = 0; i < STEPS.length; i += 1) {
  if (cancelled) break;
  if (i > 0) await pause(PAUSE_MS);
  if (cancelled) break;
  STEPS[i].after(await call(STEPS[i]));
}

// ---- summary ------------------------------------------------------------------------------
const ok = rows.filter((r) => r.status === '200');
console.log(`\nSummary: ${ok.length} of ${rows.length} requests returned HTTP 200.`);
for (const r of rows.filter((x) => x.status !== '200'))
  console.log(`  not ok: ${r.label} -> ${r.status} after ${r.secs}s ${r.detail}`);
if (cancelled) {
  for (const s of STEPS.slice(rows.length)) console.log(`  not run: ${s.label}`);
  console.log('Cancelled by Ctrl+C.');
  process.exitCode = 130;
} else {
  console.log('No fallback models were tested. Send these lines back; they contain no key.');
}
