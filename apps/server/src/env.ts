import { z } from 'zod';

const DEV_DATABASE_URL = 'postgres://collabspace:collabspace@localhost:5432/collabspace';

const schema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(0).max(65535).default(4000),
    HOST: z.string().min(1).default('127.0.0.1'),
    LOG_LEVEL: z
      .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
      .default('info'),
    /** PostgreSQL connection string. Required in production; a local-dev default is used otherwise. */
    DATABASE_URL: z.string().min(1).optional(),
    /** Comma-separated browser origins allowed to open realtime sockets. */
    ALLOWED_ORIGINS: z.string().default('http://localhost:5173,http://127.0.0.1:5173'),
    DB_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),
    /** Stage 8. AI is OFF unless an operator selects a provider AND supplies its key. */
    AI_PROVIDER: z.enum(['none', 'openai', 'gemini']).default('none'),
    /** Server-side only. Never sent to the browser, never logged. */
    OPENAI_API_KEY: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : undefined)),
    OPENAI_MODEL: z.string().trim().min(1).max(100).default('gpt-4.1-mini'),
    /** Gemini (optional, off unless AI_PROVIDER=gemini). Server-side only. */
    GEMINI_API_KEY: z
      .string()
      .trim()
      .optional()
      .transform((v) => (v ? v : undefined)),
    /** No default: model names change, so the operator names one they have verified. */
    GEMINI_MODEL: z
      .string()
      .trim()
      .max(100)
      .optional()
      .transform((v) => (v ? v : undefined)),
    AI_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120_000).default(30_000),
    /** Hard ceiling on tokens the model may produce per request. */
    AI_MAX_OUTPUT_TOKENS: z.coerce.number().int().min(64).max(16_000).default(4_000),
    /** Per client address. Process-local: see docs/ai-boundary.md. */
    AI_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(600).default(20),
    AI_GLOBAL_RATE_LIMIT_PER_MINUTE: z.coerce.number().int().min(1).max(6000).default(60),
    AI_MAX_CONCURRENT: z.coerce.number().int().min(1).max(32).default(4),
    /** Optional operator-supplied USD rates per million tokens. Without BOTH, no cost is estimated. */
    AI_PRICE_INPUT_PER_MTOK_USD: z.coerce.number().positive().max(10_000).optional(),
    AI_PRICE_OUTPUT_PER_MTOK_USD: z.coerce.number().positive().max(10_000).optional(),
  })
  .transform((env, ctx) => {
    if (env.DATABASE_URL === undefined && env.NODE_ENV === 'production') {
      ctx.addIssue({
        code: 'custom',
        path: ['DATABASE_URL'],
        message: 'is required in production',
      });
      return z.NEVER;
    }
    return { ...env, DATABASE_URL: env.DATABASE_URL ?? DEV_DATABASE_URL };
  });

export type Env = z.infer<typeof schema>;

/** Parse and validate environment variables. Fails fast with a readable message. */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = schema.safeParse(source);
  if (!result.success) {
    const problems = result.error.issues
      .map((i) => `  - ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${problems}`);
  }
  return result.data;
}
