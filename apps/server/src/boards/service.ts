import {
  CURRENT_SCHEMA_VERSION,
  type BoardSummary,
  type CreateBoardRequest,
  type DocumentPayload,
  type SaveDocumentRequest,
} from '@collabspace/shared';
import { HttpError } from '../errors';
import { decodeDocument, emptyState, readStoredDocument, toPayload } from './documentCodec';
import { InvalidCursorError, type BoardRepository } from './repository';

export const DEFAULT_TITLE = 'Untitled board';

/** Business rules between HTTP and storage. No Express and no SQL in here. */
export class BoardService {
  constructor(private readonly repo: BoardRepository) {}

  async create(input: CreateBoardRequest & { title?: string }): Promise<BoardSummary> {
    const title = input.title ?? DEFAULT_TITLE;
    const kind = input.kind ?? 'whiteboard';
    const decoded = input.document ? decodeDocument(input.document) : null;
    return this.repo.create({
      title,
      kind,
      state: decoded?.state ?? emptyState(),
      objectCount: decoded?.objectCount ?? 0,
    });
  }

  async list(options: { limit: number; cursor?: string }) {
    try {
      return await this.repo.list(options);
    } catch (err) {
      if (err instanceof InvalidCursorError) {
        throw new HttpError(400, 'validation_failed', 'The pagination cursor is invalid.');
      }
      throw err;
    }
  }

  async get(id: string): Promise<{ board: BoardSummary; document: DocumentPayload }> {
    const stored = await this.repo.get(id);
    if (!stored) throw notFound();
    // Re-validate on the way out: a corrupt or future-format row yields a clear 422, not a crash
    // in the editor.
    if (stored.schemaVersion !== CURRENT_SCHEMA_VERSION) {
      throw new HttpError(
        422,
        'unsupported_document',
        `This board uses content schema version ${stored.schemaVersion}, which this server cannot read.`,
      );
    }
    const decoded = readStoredDocument(stored.format, stored.state);
    return { board: stored.board, document: toPayload(decoded.state) };
  }

  async rename(id: string, title: string): Promise<BoardSummary> {
    const board = await this.repo.rename(id, title);
    if (!board) throw notFound();
    return board;
  }

  async saveDocument(id: string, input: SaveDocumentRequest): Promise<BoardSummary> {
    const decoded = decodeDocument(input.document);
    const result = await this.repo.saveDocument({
      id,
      baseRevision: input.baseRevision,
      state: decoded.state,
      objectCount: decoded.objectCount,
    });
    if (result.status === 'not_found') throw notFound();
    if (result.status === 'conflict') {
      throw new HttpError(
        409,
        'revision_conflict',
        'This board was saved from somewhere else since you loaded it.',
        { currentRevision: result.currentRevision },
      );
    }
    return result.board;
  }

  async delete(id: string): Promise<void> {
    if (!(await this.repo.delete(id))) throw notFound();
  }
}

function notFound(): HttpError {
  return new HttpError(404, 'not_found', 'Board not found.');
}
