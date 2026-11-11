import {
  createId,
  DOCUMENT_FORMAT,
  type BoardSummary,
  type DocumentKind,
} from '@collabspace/shared';
import type { Db } from '../db/pool';
import { withTransaction } from '../db/pool';

/**
 * Storage interface for boards. Everything above this (HTTP routes now, a Socket.IO sync service
 * later) depends on the interface, never on SQL. Methods are single operations; multi-statement
 * work is atomic inside the implementation.
 */
export interface BoardRepository {
  create(input: {
    id?: string;
    title: string;
    kind: DocumentKind;
    state: Uint8Array;
    objectCount: number;
    editorTokenHash?: string;
  }): Promise<BoardSummary>;
  list(options: {
    limit: number;
    cursor?: string;
    q?: string;
  }): Promise<{ items: BoardSummary[]; nextCursor: string | null }>;
  get(id: string): Promise<StoredBoard | null>;
  rename(id: string, title: string): Promise<BoardSummary | null>;
  saveDocument(input: {
    id: string;
    baseRevision: number;
    state: Uint8Array;
    objectCount: number;
  }): Promise<SaveResult>;
  delete(id: string): Promise<boolean>;
  setEditorTokenHash(id: string, tokenHash: string): Promise<boolean>;
  claimEditorTokenHash(id: string, tokenHash: string): Promise<boolean>;
  findBoardAccess(tokenHash: string): Promise<{ boardId: string; role: 'editor' | 'viewer' } | null>;
  createViewerShare(boardId: string, tokenHash: string): Promise<boolean>;
  revokeViewerShare(boardId: string, tokenHash: string): Promise<boolean>;
}

export interface StoredBoard {
  board: BoardSummary;
  format: string;
  schemaVersion: number;
  state: Uint8Array;
}

export type SaveResult =
  | { status: 'saved'; board: BoardSummary }
  | { status: 'not_found' }
  | { status: 'conflict'; currentRevision: number };

export class InvalidCursorError extends Error {}

interface SummaryRow {
  id: string;
  title: string;
  kind: DocumentKind;
  created_at: string;
  updated_at: string;
  revision: number;
  object_count: number;
}

// Timestamps are read as ISO-8601 text with microseconds so the keyset cursor round-trips
// exactly (a JS Date would truncate to milliseconds and could skip or repeat rows).
const TS = `'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'`;
const SUMMARY_COLUMNS = `
  b.id, b.title, b.kind,
  to_char(b.created_at AT TIME ZONE 'UTC', ${TS}) AS created_at,
  to_char(b.updated_at AT TIME ZONE 'UTC', ${TS}) AS updated_at,
  d.revision, d.object_count`;

function toSummary(row: SummaryRow): BoardSummary {
  return {
    id: row.id,
    title: row.title,
    kind: row.kind,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    revision: row.revision,
    objectCount: row.object_count,
  };
}

export function encodeCursor(updatedAt: string, id: string): string {
  return Buffer.from(JSON.stringify([updatedAt, id])).toString('base64url');
}

function decodeCursor(cursor: string): [string, string] {
  try {
    const parsed: unknown = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8'));
    if (
      Array.isArray(parsed) &&
      parsed.length === 2 &&
      typeof parsed[0] === 'string' &&
      typeof parsed[1] === 'string' &&
      /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z$/.test(parsed[0])
    ) {
      return [parsed[0], parsed[1]];
    }
  } catch {
    // fall through
  }
  throw new InvalidCursorError('Invalid cursor');
}

export class PgBoardRepository implements BoardRepository {
  constructor(private readonly db: Db) {}

  async create(input: {
    id?: string;
    title: string;
    kind: DocumentKind;
    state: Uint8Array;
    objectCount: number;
    editorTokenHash?: string;
  }): Promise<BoardSummary> {
    const id = input.id ?? createId();
    // Both rows commit together or not at all: a board never exists without its document row.
    return withTransaction(this.db, async (c) => {
      await c.query(
        'INSERT INTO boards (id, title, kind, editor_token_hash) VALUES ($1, $2, $3, $4)',
        [id, input.title, input.kind, input.editorTokenHash ?? null],
      );
      await c.query(
        'INSERT INTO board_documents (board_id, format, state, object_count) VALUES ($1, $2, $3, $4)',
        [id, DOCUMENT_FORMAT, Buffer.from(input.state), input.objectCount],
      );
      const { rows } = await c.query<SummaryRow>(summarySql('WHERE b.id = $1'), [id]);
      return toSummary(rows[0]!);
    });
  }

  async list({ limit, cursor, q }: { limit: number; cursor?: string; q?: string }) {
    const params: unknown[] = [];
    const conditions: string[] = [];
    if (cursor) {
      const [ts, id] = decodeCursor(cursor);
      params.push(ts, id);
      conditions.push(
        `(b.updated_at, b.id) < ($${params.length - 1}::timestamptz, $${params.length})`,
      );
    }
    if (q) {
      // Escape LIKE wildcards so user text is matched literally; the value is still parameterised.
      params.push(`%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
      conditions.push(`b.title ILIKE $${params.length}`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
    params.push(limit + 1);
    // Fetch one extra row to learn whether another page exists. The bytea column is never selected.
    const { rows } = await this.db.query<SummaryRow>(
      `${summarySql(where)} ORDER BY b.updated_at DESC, b.id DESC LIMIT $${params.length}`,
      params,
    );
    const page = rows.slice(0, limit);
    const last = page.at(-1);
    const nextCursor = rows.length > limit && last ? encodeCursor(last.updated_at, last.id) : null;
    return { items: page.map(toSummary), nextCursor };
  }

  async get(id: string): Promise<StoredBoard | null> {
    const { rows } = await this.db.query<
      SummaryRow & { format: string; schema_version: number; state: Buffer }
    >(
      `SELECT ${SUMMARY_COLUMNS}, d.format, d.schema_version, d.state
         FROM boards b JOIN board_documents d ON d.board_id = b.id
        WHERE b.id = $1`,
      [id],
    );
    const row = rows[0];
    if (!row) return null;
    return {
      board: toSummary(row),
      format: row.format,
      schemaVersion: row.schema_version,
      state: new Uint8Array(row.state),
    };
  }

  async rename(id: string, title: string): Promise<BoardSummary | null> {
    const { rowCount } = await this.db.query(
      'UPDATE boards SET title = $2, updated_at = now() WHERE id = $1',
      [id, title],
    );
    if (!rowCount) return null;
    const { rows } = await this.db.query<SummaryRow>(summarySql('WHERE b.id = $1'), [id]);
    return rows[0] ? toSummary(rows[0]) : null;
  }

  async saveDocument(input: {
    id: string;
    baseRevision: number;
    state: Uint8Array;
    objectCount: number;
  }): Promise<SaveResult> {
    return withTransaction(this.db, async (c): Promise<SaveResult> => {
      // Compare-and-set: the row only changes if nobody saved since the client's baseRevision.
      const updated = await c.query(
        `UPDATE board_documents
            SET state = $3, object_count = $4, format = $5, revision = revision + 1, updated_at = now()
          WHERE board_id = $1 AND revision = $2`,
        [
          input.id,
          input.baseRevision,
          Buffer.from(input.state),
          input.objectCount,
          DOCUMENT_FORMAT,
        ],
      );
      if (!updated.rowCount) {
        const { rows } = await c.query<{ revision: number }>(
          'SELECT revision FROM board_documents WHERE board_id = $1',
          [input.id],
        );
        return rows[0]
          ? { status: 'conflict', currentRevision: rows[0].revision }
          : { status: 'not_found' };
      }
      await c.query('UPDATE boards SET updated_at = now() WHERE id = $1', [input.id]);
      const { rows } = await c.query<SummaryRow>(summarySql('WHERE b.id = $1'), [input.id]);
      return { status: 'saved', board: toSummary(rows[0]!) };
    });
  }

  async delete(id: string): Promise<boolean> {
    // board_documents rows go with it via ON DELETE CASCADE.
    const { rowCount } = await this.db.query('DELETE FROM boards WHERE id = $1', [id]);
    return (rowCount ?? 0) > 0;
  }

  async setEditorTokenHash(id: string, tokenHash: string): Promise<boolean> {
    const { rowCount } = await this.db.query(
      'UPDATE boards SET editor_token_hash = $2 WHERE id = $1',
      [id, tokenHash],
    );
    return (rowCount ?? 0) > 0;
  }

  async claimEditorTokenHash(id: string, tokenHash: string): Promise<boolean> {
    const { rowCount } = await this.db.query(
      'UPDATE boards SET editor_token_hash = $2 WHERE id = $1 AND editor_token_hash IS NULL',
      [id, tokenHash],
    );
    return (rowCount ?? 0) > 0;
  }

  async findBoardAccess(
    tokenHash: string,
  ): Promise<{ boardId: string; role: 'editor' | 'viewer' } | null> {
    const { rows } = await this.db.query<{ board_id: string; role: 'editor' | 'viewer' }>(
      `SELECT id AS board_id, 'editor' AS role
         FROM boards WHERE editor_token_hash = $1
       UNION ALL
       SELECT board_id, role
         FROM board_shares
        WHERE token_hash = $1 AND revoked_at IS NULL
       LIMIT 1`,
      [tokenHash],
    );
    return rows[0] ? { boardId: rows[0].board_id, role: rows[0].role } : null;
  }

  async createViewerShare(boardId: string, tokenHash: string): Promise<boolean> {
    const { rowCount } = await this.db.query(
      `INSERT INTO board_shares (board_id, token_hash)
       SELECT id, $2 FROM boards WHERE id = $1`,
      [boardId, tokenHash],
    );
    return (rowCount ?? 0) > 0;
  }

  async revokeViewerShare(boardId: string, tokenHash: string): Promise<boolean> {
    const { rowCount } = await this.db.query(
      `UPDATE board_shares SET revoked_at = now()
        WHERE board_id = $1 AND token_hash = $2 AND revoked_at IS NULL`,
      [boardId, tokenHash],
    );
    return (rowCount ?? 0) > 0;
  }
}

function summarySql(where: string): string {
  return `SELECT ${SUMMARY_COLUMNS} FROM boards b JOIN board_documents d ON d.board_id = b.id ${where}`;
}
