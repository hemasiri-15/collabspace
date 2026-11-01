import { describe, expect, it } from 'vitest';
import { HttpError, mapDatabaseError } from './errors';

/** What node-postgres throws: an Error with the SQLSTATE in `code` and the violated name in `constraint`. */
function pgError(code: string, constraint?: string): Error {
  return Object.assign(new Error('database error'), { code, constraint });
}

describe('mapDatabaseError', () => {
  it('maps a violation of boards_kind_check to a safe "not migrated" 503', () => {
    const mapped = mapDatabaseError(pgError('23514', 'boards_kind_check'));
    expect(mapped).toBeInstanceOf(HttpError);
    expect(mapped).toMatchObject({ status: 503, code: 'database_not_migrated' });
    expect(mapped?.message).toContain('pnpm db:migrate');
  });

  it('does not map other check violations, which stay generic 500s', () => {
    expect(mapDatabaseError(pgError('23514', 'boards_title_check'))).toBeNull();
    expect(mapDatabaseError(pgError('23514', 'boards_id_check'))).toBeNull();
    expect(mapDatabaseError(pgError('23514'))).toBeNull();
  });

  it('does not map the same constraint name under a different error code', () => {
    expect(mapDatabaseError(pgError('23505', 'boards_kind_check'))).toBeNull();
  });

  it('does not leak the constraint name or SQL text to the client', () => {
    const body = JSON.stringify(mapDatabaseError(pgError('23514', 'boards_kind_check'))?.toBody());
    expect(body).not.toMatch(/boards_kind_check|violates|INSERT/i);
  });

  it('keeps the existing mappings', () => {
    expect(mapDatabaseError(pgError('42P01'))).toMatchObject({
      status: 503,
      code: 'database_not_migrated',
    });
    expect(mapDatabaseError(pgError('ECONNREFUSED'))).toMatchObject({
      status: 503,
      code: 'database_unavailable',
    });
    expect(mapDatabaseError(pgError('57014'))).toMatchObject({ status: 503 });
    expect(mapDatabaseError(new Error('boom'))).toBeNull();
    expect(mapDatabaseError(null)).toBeNull();
  });
});
