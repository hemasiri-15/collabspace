import { BoardDoc } from '@collabspace/collaboration';
import { createId, DOCUMENT_FORMAT, type BoardSummary } from '@collabspace/shared';
import { base64ToBytes, bytesToBase64 } from '../api/base64';
import { ApiError, NetworkError, type BoardsApi } from '../api/boardsApi';
import type { SampleBoard } from '../board/sampleBoards';
import { saveEditorToken } from '../persistence/boardAccess';

interface Row {
  summary: BoardSummary;
  state: Uint8Array;
}

/**
 * An in-memory stand-in for the server with the same revision/conflict semantics, for UI tests.
 * `offline` makes every call fail like an unreachable server.
 */
export class FakeBoardsApi implements BoardsApi {
  rows = new Map<string, Row>();
  offline = false;
  saves = 0;
  private clock = Date.parse('2026-10-10T12:00:00Z');

  private guard(): void {
    if (this.offline) throw new NetworkError();
  }
  private tick(): string {
    this.clock += 1000;
    return new Date(this.clock).toISOString();
  }

  /** Test helper: add a board directly, optionally from a sample builder. */
  seed(title: string, build?: (doc: BoardDoc) => void, id = createId()): BoardSummary {
    const doc = new BoardDoc();
    build?.(doc);
    const now = this.tick();
    const summary: BoardSummary = {
      id,
      title,
      kind: 'whiteboard',
      createdAt: now,
      updatedAt: now,
      revision: 0,
      objectCount: doc.size,
    };
    this.rows.set(id, { summary, state: doc.encodeState() });
    saveEditorToken(id, 'fake-editor-token-123456789012345678901234');
    return summary;
  }

  seedSample(sample: SampleBoard): BoardSummary {
    return this.seed(sample.title, (d) => sample.build(d));
  }

  /** The saved document as a BoardDoc, for assertions. */
  docOf(id: string): BoardDoc {
    const doc = new BoardDoc();
    doc.applyUpdate(this.rows.get(id)!.state);
    return doc;
  }

  async list(options: { limit?: number; cursor?: string; q?: string } = {}) {
    this.guard();
    const needle = options.q?.toLowerCase();
    const all = [...this.rows.values()]
      .map((r) => r.summary)
      .filter((b) => !needle || b.title.toLowerCase().includes(needle))
      .sort((a, b) =>
        a.updatedAt < b.updatedAt ? 1 : a.updatedAt > b.updatedAt ? -1 : a.id < b.id ? 1 : -1,
      );
    const start = options.cursor ? Number(options.cursor) : 0;
    const limit = options.limit ?? 24;
    const items = all.slice(start, start + limit);
    const next = start + limit < all.length ? String(start + limit) : null;
    return { items, nextCursor: next };
  }

  async create(request: { title?: string; document?: { state: string } } = {}) {
    this.guard();
    const id = createId();
    const doc = new BoardDoc();
    if (request.document) doc.applyUpdate(base64ToBytes(request.document.state));
    const now = this.tick();
    const summary: BoardSummary = {
      id,
      title: request.title?.trim() || 'Untitled board',
      kind: 'whiteboard',
      createdAt: now,
      updatedAt: now,
      revision: 0,
      objectCount: doc.size,
    };
    this.rows.set(id, { summary, state: doc.encodeState() });
    return { board: summary, editorToken: 'fake-editor-token-123456789012345678901234' };
  }

  async get(id: string) {
    this.guard();
    const row = this.rows.get(id);
    if (!row) throw new ApiError(404, 'not_found', 'Board not found.');
    return {
      board: row.summary,
      document: {
        format: DOCUMENT_FORMAT,
        schemaVersion: 1,
        state: bytesToBase64(row.state),
      },
    } as const;
  }

  async rename(id: string, title: string) {
    this.guard();
    const row = this.rows.get(id);
    if (!row) throw new ApiError(404, 'not_found', 'Board not found.');
    row.summary = { ...row.summary, title, updatedAt: this.tick() };
    return row.summary;
  }

  async saveDocument(id: string, request: { baseRevision: number; document: { state: string } }) {
    this.guard();
    const row = this.rows.get(id);
    if (!row) throw new ApiError(404, 'not_found', 'Board not found.');
    if (row.summary.revision !== request.baseRevision) {
      throw new ApiError(409, 'revision_conflict', 'stale', {
        currentRevision: row.summary.revision,
      });
    }
    const doc = new BoardDoc();
    doc.applyUpdate(base64ToBytes(request.document.state));
    this.saves++;
    row.state = doc.encodeState();
    row.summary = {
      ...row.summary,
      revision: row.summary.revision + 1,
      objectCount: doc.size,
      updatedAt: this.tick(),
    };
    return row.summary;
  }

  async createViewerShare(id: string) {
    this.guard();
    if (!this.rows.has(id)) throw new ApiError(404, 'not_found', 'Board not found.');
    return 'fake-viewer-token-123456789012345678901234';
  }

  async revokeViewerShare(id: string, _accessToken: string, viewerToken: string) {
    this.guard();
    if (!this.rows.has(id)) throw new ApiError(404, 'not_found', 'Board not found.');
    if (viewerToken !== 'fake-viewer-token-123456789012345678901234') {
      throw new ApiError(404, 'not_found', 'Viewer link not found.');
    }
  }

  async claimLegacyEditorToken(id: string) {
    this.guard();
    if (!this.rows.has(id)) throw new ApiError(404, 'not_found', 'Board not found.');
    return 'fake-editor-token-123456789012345678901234';
  }

  async remove(id: string) {
    this.guard();
    if (!this.rows.delete(id)) throw new ApiError(404, 'not_found', 'Board not found.');
  }
}
