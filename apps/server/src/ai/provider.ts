/**
 * Provider-neutral text generation, plus the OpenAI Responses API implementation.
 *
 * The API key is read once by the caller and held in a closure here. It is only ever placed in the
 * Authorization header of the outgoing request: it is not in any error message, log field or
 * return value. Provider response bodies are never copied into errors either (they can echo
 * prompts), only the HTTP status and a fixed `kind`.
 */

export type AiFailureKind =
  | 'unavailable' // not configured
  | 'auth' // the provider rejected our credentials
  | 'rate_limited' // the provider is throttling us
  | 'timeout'
  | 'cancelled'
  | 'network'
  | 'bad_status' // any other non-2xx, or a provider-reported failure
  | 'invalid_response' // 2xx but not a usable body
  | 'incomplete' // generation stopped early (e.g. token limit)
  | 'refused'; // the model declined

export class AiProviderError extends Error {
  constructor(
    readonly kind: AiFailureKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'AiProviderError';
  }
}

export interface TokenUsage {
  inputTokens?: number;
  outputTokens?: number;
  totalTokens?: number;
}

export interface TextRequest {
  /** Fixed instructions written by this server. */
  system: string;
  /** Untrusted, user-derived content. */
  user: string;
  maxOutputTokens: number;
  /** Ask for a single JSON object. The caller must still validate it. */
  json?: boolean;
  signal?: AbortSignal;
}

export interface TextResult {
  text: string;
  model: string;
  usage?: TokenUsage;
}

export interface TextProvider {
  readonly name: string;
  readonly model: string;
  generateText(request: TextRequest): Promise<TextResult>;
}

export interface OpenAiOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
  fetch?: typeof fetch;
}

const RESPONSES_URL = 'https://api.openai.com/v1/responses';
const MAX_RESPONSE_CHARS = 1_000_000;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const count = (v: unknown): number | undefined =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : undefined;

/** Pull usable output text and usage out of a Responses API body. Pure, so it is easy to test. */
export function parseResponsesBody(body: unknown): { text: string; usage?: TokenUsage } {
  if (!isRecord(body)) throw new AiProviderError('invalid_response', 'Unexpected provider reply.');
  if (body.error !== undefined && body.error !== null)
    throw new AiProviderError('bad_status', 'The provider reported an error.');
  const status = body.status;
  if (status !== undefined && status !== 'completed') {
    throw new AiProviderError(
      status === 'incomplete' ? 'incomplete' : 'bad_status',
      status === 'incomplete'
        ? 'The provider stopped before finishing.'
        : 'The provider did not complete the request.',
    );
  }
  if (!Array.isArray(body.output))
    throw new AiProviderError('invalid_response', 'The provider returned no output.');

  const parts: string[] = [];
  for (const item of body.output) {
    if (!isRecord(item) || item.type !== 'message' || !Array.isArray(item.content)) continue;
    for (const c of item.content) {
      if (!isRecord(c)) continue;
      if (c.type === 'refusal') throw new AiProviderError('refused', 'The model declined.');
      if (c.type === 'output_text' && typeof c.text === 'string') parts.push(c.text);
    }
  }
  const text = parts.join('');
  if (text.trim() === '')
    throw new AiProviderError('invalid_response', 'The provider returned empty output.');

  let usage: TokenUsage | undefined;
  if (isRecord(body.usage)) {
    const u: TokenUsage = {
      inputTokens: count(body.usage.input_tokens),
      outputTokens: count(body.usage.output_tokens),
      totalTokens: count(body.usage.total_tokens),
    };
    if (u.inputTokens !== undefined || u.outputTokens !== undefined || u.totalTokens !== undefined)
      usage = u;
  }
  return { text, usage };
}

export function createOpenAiProvider(options: OpenAiOptions): TextProvider {
  const doFetch = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const { apiKey, model, timeoutMs } = options;

  return {
    name: 'openai',
    model,
    async generateText(req) {
      const timer = new AbortController();
      let timedOut = false;
      const timeout = setTimeout(() => {
        timedOut = true;
        timer.abort();
      }, timeoutMs);
      const forward = () => timer.abort();
      if (req.signal?.aborted) {
        clearTimeout(timeout);
        throw new AiProviderError('cancelled', 'The request was cancelled.');
      }
      req.signal?.addEventListener('abort', forward);

      try {
        let res: Response;
        try {
          res = await doFetch(RESPONSES_URL, {
            method: 'POST',
            signal: timer.signal,
            headers: {
              'content-type': 'application/json',
              authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify({
              model,
              instructions: req.system,
              input: req.user,
              max_output_tokens: req.maxOutputTokens,
              // Do not retain prompts on the provider's side by default.
              store: false,
              ...(req.json ? { text: { format: { type: 'json_object' } } } : {}),
            }),
          });
        } catch {
          if (timedOut) throw new AiProviderError('timeout', 'The AI provider timed out.');
          if (req.signal?.aborted)
            throw new AiProviderError('cancelled', 'The request was cancelled.');
          throw new AiProviderError('network', 'Could not reach the AI provider.');
        }

        if (res.status === 401 || res.status === 403)
          throw new AiProviderError(
            'auth',
            'The AI provider rejected the credentials.',
            res.status,
          );
        if (res.status === 429)
          throw new AiProviderError('rate_limited', 'The AI provider is rate limiting.', 429);
        if (!res.ok)
          throw new AiProviderError('bad_status', 'The AI provider returned an error.', res.status);

        let raw: string;
        try {
          raw = await res.text();
        } catch {
          if (timedOut) throw new AiProviderError('timeout', 'The AI provider timed out.');
          throw new AiProviderError('invalid_response', 'Unreadable provider reply.');
        }
        if (raw.length > MAX_RESPONSE_CHARS)
          throw new AiProviderError('invalid_response', 'The provider reply was too large.');
        let body: unknown;
        try {
          body = JSON.parse(raw);
        } catch {
          throw new AiProviderError('invalid_response', 'The provider reply was not JSON.');
        }
        const parsed = parseResponsesBody(body);
        const echoedModel = isRecord(body) && typeof body.model === 'string' ? body.model : model;
        return { text: parsed.text, model: echoedModel, usage: parsed.usage };
      } finally {
        clearTimeout(timeout);
        req.signal?.removeEventListener('abort', forward);
      }
    },
  };
}

// ---------------------------------------------------------------------------------------------
// Gemini (Google AI Studio) via models.generateContent, verified against
// https://ai.google.dev/api/generate-content : POST /v1beta/models/{model}:generateContent,
// body { contents, systemInstruction, generationConfig }, reply { candidates[].content.parts[].text,
// finishReason }. The key travels in the x-goog-api-key header, never in the URL, so it cannot
// leak through request logs. A free tier exists but its limits are per project and per model and
// are shown in AI Studio, so they are not hard-coded here. Not exercised against the live API in
// this repository: tests use an injected fetch.
// ---------------------------------------------------------------------------------------------

export interface GeminiOptions {
  apiKey: string;
  model: string;
  timeoutMs: number;
  fetch?: typeof fetch;
}

/** Pull usable text (and usage when present) out of a generateContent reply. Pure. */
export function parseGeminiBody(body: unknown): { text: string; usage?: TokenUsage } {
  if (!isRecord(body)) throw new AiProviderError('invalid_response', 'Unexpected provider reply.');
  if (isRecord(body.promptFeedback) && body.promptFeedback.blockReason !== undefined)
    throw new AiProviderError('refused', 'The model declined.');
  const first = Array.isArray(body.candidates) ? body.candidates[0] : undefined;
  if (!isRecord(first))
    throw new AiProviderError('invalid_response', 'The provider returned no output.');
  const reason = first.finishReason;
  if (reason === 'MAX_TOKENS')
    throw new AiProviderError('incomplete', 'The provider stopped before finishing.');
  if (reason === 'SAFETY' || reason === 'PROHIBITED_CONTENT' || reason === 'BLOCKLIST')
    throw new AiProviderError('refused', 'The model declined.');
  const parts =
    isRecord(first.content) && Array.isArray(first.content.parts) ? first.content.parts : [];
  const text = parts.map((p) => (isRecord(p) && typeof p.text === 'string' ? p.text : '')).join('');
  if (text.trim() === '')
    throw new AiProviderError('invalid_response', 'The provider returned empty output.');
  let usage: TokenUsage | undefined;
  if (isRecord(body.usageMetadata)) {
    const u: TokenUsage = {
      inputTokens: count(body.usageMetadata.promptTokenCount),
      outputTokens: count(body.usageMetadata.candidatesTokenCount),
      totalTokens: count(body.usageMetadata.totalTokenCount),
    };
    if (u.inputTokens !== undefined || u.outputTokens !== undefined || u.totalTokens !== undefined)
      usage = u;
  }
  return { text, usage };
}

export function createGeminiProvider(options: GeminiOptions): TextProvider {
  const doFetch = options.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const { apiKey, model, timeoutMs } = options;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;

  return {
    name: 'gemini',
    model,
    async generateText(req) {
      const timer = new AbortController();
      let timedOut = false;
      const timeout = setTimeout(() => {
        timedOut = true;
        timer.abort();
      }, timeoutMs);
      const forward = () => timer.abort();
      if (req.signal?.aborted) {
        clearTimeout(timeout);
        throw new AiProviderError('cancelled', 'The request was cancelled.');
      }
      req.signal?.addEventListener('abort', forward);
      try {
        let res: Response;

        for (let attempt = 0; ; attempt++) {
          try {
            res = await doFetch(url, {
              method: 'POST',
              signal: timer.signal,
              headers: {
                'content-type': 'application/json',
                'x-goog-api-key': apiKey,
              },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: req.system }] },
                contents: [{ role: 'user', parts: [{ text: req.user }] }],
                generationConfig: {
                  maxOutputTokens: req.maxOutputTokens,
                  ...(req.json ? { responseMimeType: 'application/json' } : {}),
                },
              }),
            });
          } catch {
            if (timedOut)
              throw new AiProviderError('timeout', 'The AI provider timed out.');

            if (req.signal?.aborted)
              throw new AiProviderError('cancelled', 'The request was cancelled.');

            throw new AiProviderError('network', 'Could not reach the AI provider.');
          }

          // Retry temporary Gemini 503 errors twice.
          if (res.status !== 503 || attempt >= 2) break;

          const delayMs = attempt === 0 ? 1000 : 2000;
          await new Promise((resolve) => setTimeout(resolve, delayMs));

          if (timedOut)
            throw new AiProviderError('timeout', 'The AI provider timed out.');

          if (req.signal?.aborted)
            throw new AiProviderError('cancelled', 'The request was cancelled.');
        }

        if (res.status === 401 || res.status === 403)
          throw new AiProviderError(
            'auth',
            'The AI provider rejected the credentials.',
            res.status,
          );
        if (res.status === 429)
          throw new AiProviderError('rate_limited', 'The AI provider is rate limiting.', 429);
        if (!res.ok)
          throw new AiProviderError('bad_status', 'The AI provider returned an error.', res.status);
        let raw: string;
        try {
          raw = await res.text();
        } catch {
          if (timedOut) throw new AiProviderError('timeout', 'The AI provider timed out.');
          throw new AiProviderError('invalid_response', 'Unreadable provider reply.');
        }
        if (raw.length > MAX_RESPONSE_CHARS)
          throw new AiProviderError('invalid_response', 'The provider reply was too large.');
        let body: unknown;
        try {
          body = JSON.parse(raw);
        } catch {
          throw new AiProviderError('invalid_response', 'The provider reply was not JSON.');
        }
        const parsed = parseGeminiBody(body);
        const echoed =
          isRecord(body) && typeof body.modelVersion === 'string' ? body.modelVersion : model;
        return { text: parsed.text, model: echoed, usage: parsed.usage };
      } finally {
        clearTimeout(timeout);
        req.signal?.removeEventListener('abort', forward);
      }
    },
  };
}
