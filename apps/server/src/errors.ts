import type { ApiErrorBody, ApiErrorCode } from '@collabspace/shared';

/** An error that is safe to show to the client: fixed status, code and message. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: ApiErrorCode,
    message: string,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
  }

  toBody(): ApiErrorBody {
    return {
      error: {
        code: this.code,
        message: this.message,
        ...(this.details && { details: this.details }),
      },
    };
  }
}

const CONNECTION_CODES = new Set([
  'ECONNREFUSED',
  'ECONNRESET',
  'ETIMEDOUT',
  'ENOTFOUND',
  'EAI_AGAIN',
  'EPIPE',
]);

function notMigrated(): HttpError {
  return new HttpError(
    503,
    'database_not_migrated',
    'The database schema is not up to date. Run "pnpm db:migrate".',
  );
}

/**
 * Map low-level database failures to safe, client-facing errors. SQL text, constraint names and
 * connection strings are never forwarded; the original error is only logged.
 */
export function mapDatabaseError(err: unknown): HttpError | null {
  const code = (err as { code?: unknown } | null)?.code;
  if (typeof code !== 'string') {
    const message = err instanceof Error ? err.message : '';
    if (
      /timeout exceeded when trying to connect|Connection terminated|Connection ended/i.test(
        message,
      )
    ) {
      return new HttpError(
        503,
        'database_unavailable',
        'The database is unavailable. Try again shortly.',
      );
    }
    return null;
  }
  if (code === '42P01') return notMigrated();
  // 23514 is a check violation. Only the project-kind constraint means "this database is older than
  // this build": a kind such as 'workspace' that a later migration admits. Request validation
  // rejects unknown kinds before they reach the database, so this one cannot be bad input. Every
  // other check violation is a different problem and keeps falling through to the generic 500.
  if (code === '23514' && (err as { constraint?: unknown }).constraint === 'boards_kind_check') {
    return notMigrated();
  }
  if (
    CONNECTION_CODES.has(code) ||
    code.startsWith('08') ||
    code === '57P01' ||
    code === '57P03' ||
    code === '53300'
  ) {
    return new HttpError(
      503,
      'database_unavailable',
      'The database is unavailable. Try again shortly.',
    );
  }
  if (code === '57014') {
    return new HttpError(503, 'database_unavailable', 'The database took too long to respond.');
  }
  return null;
}
