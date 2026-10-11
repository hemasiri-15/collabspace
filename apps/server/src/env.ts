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
