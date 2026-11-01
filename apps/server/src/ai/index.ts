import type { Logger } from 'pino';
import type { Env } from '../env';
import { createGeminiProvider, createOpenAiProvider, type TextProvider } from './provider';
import { AiService } from './service';
import { UsageLedger, type Rates } from './usage';

export { AiService } from './service';
export { AiProviderError, createGeminiProvider, createOpenAiProvider } from './provider';
export type { TextProvider } from './provider';

type AiEnv = Pick<
  Env,
  | 'AI_PROVIDER'
  | 'OPENAI_API_KEY'
  | 'OPENAI_MODEL'
  | 'AI_REQUEST_TIMEOUT_MS'
  | 'AI_MAX_OUTPUT_TOKENS'
  | 'AI_RATE_LIMIT_PER_MINUTE'
  | 'AI_GLOBAL_RATE_LIMIT_PER_MINUTE'
  | 'GEMINI_API_KEY'
  | 'GEMINI_MODEL'
  | 'AI_MAX_CONCURRENT'
  | 'AI_PRICE_INPUT_PER_MTOK_USD'
  | 'AI_PRICE_OUTPUT_PER_MTOK_USD'
>;

/**
 * Build the AI service from the environment. Fails closed: with AI_PROVIDER=none, or openai
 * without a key, no provider exists and every AI route answers 503 `ai_unavailable`.
 * The key is handed straight to the provider and never stored on the service or logged.
 */
export function createAiService(
  env: AiEnv,
  logger: Logger,
  options: { fetch?: typeof fetch; provider?: TextProvider } = {},
): AiService {
  let provider: TextProvider | null = options.provider ?? null;
  let reason: 'disabled' | 'missing_key' | undefined;

  if (!provider) {
    if (env.AI_PROVIDER === 'none') reason = 'disabled';
    else if (env.AI_PROVIDER === 'gemini') {
      if (!env.GEMINI_API_KEY || !env.GEMINI_MODEL) {
        reason = 'missing_key';
        logger.warn(
          'AI_PROVIDER=gemini needs both GEMINI_API_KEY and GEMINI_MODEL; AI is unavailable.',
        );
      } else {
        provider = createGeminiProvider({
          apiKey: env.GEMINI_API_KEY,
          model: env.GEMINI_MODEL,
          timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
          fetch: options.fetch,
        });
      }
    } else if (!env.OPENAI_API_KEY) {
      reason = 'missing_key';
      logger.warn('AI_PROVIDER=openai but OPENAI_API_KEY is not set; AI is unavailable.');
    } else {
      provider = createOpenAiProvider({
        apiKey: env.OPENAI_API_KEY,
        model: env.OPENAI_MODEL,
        timeoutMs: env.AI_REQUEST_TIMEOUT_MS,
        fetch: options.fetch,
      });
    }
  }

  const rates: Rates | null =
    env.AI_PRICE_INPUT_PER_MTOK_USD !== undefined && env.AI_PRICE_OUTPUT_PER_MTOK_USD !== undefined
      ? {
          inputPerMTokUsd: env.AI_PRICE_INPUT_PER_MTOK_USD,
          outputPerMTokUsd: env.AI_PRICE_OUTPUT_PER_MTOK_USD,
        }
      : null;

  return new AiService({
    provider,
    logger,
    ledger: new UsageLedger(rates),
    config: {
      provider: env.AI_PROVIDER,
      model: provider?.model,
      reason,
      maxOutputTokens: env.AI_MAX_OUTPUT_TOKENS,
      perClientPerMinute: env.AI_RATE_LIMIT_PER_MINUTE,
      globalPerMinute: env.AI_GLOBAL_RATE_LIMIT_PER_MINUTE,
      maxConcurrent: env.AI_MAX_CONCURRENT,
    },
  });
}
