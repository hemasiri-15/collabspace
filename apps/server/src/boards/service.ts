import {
  CURRENT_SCHEMA_VERSION,
  type BoardSummary,
  type CreateBoardRequest,
  type DocumentPayload,
  type SaveDocumentRequest,
} from '@collabspace/shared';
import { HttpError } from '../errors';
import {
  decodeDocument,
  emptyState,
  mergeDocuments,
  readStoredDocument,
  toPayload,
} from './documentCodec';
import { InvalidCursorError, type BoardRepository } from './repository';

export const DEFAULT_TITLE = 'Untitled board';

/** Business rules between HTTP and storage. No Express and no SQL in here. */
/** What the REST layer needs to know about boards being edited live. */
export interface LiveBoards {
  isLive(boardId: string): boolean;
  mergeFromRest(boardId: string, update: Uint8Array): Promise<BoardSummary | null>;
  titleChanged(boardId: string, title: string): void;
  boardDeleted(boardId: string): void;
}

export class BoardService {
  constructor(
    private readonly repo: BoardRepository,
    private readonly live?: LiveBoards,
  ) {}

  async create(input: CreateBoardRequest & { title?: string }): Promise<BoardSummary> {
    const title = input.title ?? DEFAULT_TITLE;
    const kind = input.kind ?? 'whiteboard';
    // A design or presentation is meaningless without its page/slides, so it must arrive with a
    // document that has them. (An empty whiteboard needs nothing.)
    if (kind !== 'whiteboard' && !input.document) {
      throw new HttpError(
        400,
        'validation_failed',
        `A ${kind} project must be created with its document (page size and content).`,
      );
    }
    const decoded = input.document ? decodeDocument(input.document, kind) : null;
    return this.repo.create({
      title,
      kind,
      state: decoded?.state ?? emptyState(),
      objectCount: decoded?.objectCount ?? 0,
    });
  }

  async list(options: { limit: number; cursor?: string; q?: string }) {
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
    const decoded = readStoredDocument(stored.format, stored.state, stored.board.kind);
    return { board: stored.board, document: toPayload(decoded.state) };
  }

  async rename(id: string, title: string): Promise<BoardSummary> {
    const board = await this.repo.rename(id, title);
    if (!board) throw notFound();
    this.live?.titleChanged(id, board.title);
    return board;
  }

  async saveDocument(id: string, input: SaveDocumentRequest): Promise<BoardSummary> {
    const stored0 = await this.repo.get(id);
    if (!stored0) throw notFound();
    const kind = stored0.board.kind;
    const decoded = decodeDocument(input.document, kind);

    // A board somebody is editing live is owned by its room: merge into it, never replace it.
    if (this.live?.isLive(id)) {
      const board = await this.live.mergeFromRest(id, decoded.state);
      if (!board) throw notFound();
      return board;
    }

    // Otherwise merge with what is stored (a stale snapshot cannot erase newer content or
    // resurrect deleted objects), and still compare revisions so the caller learns it was stale.
    const stored = await this.repo.get(id);
    if (!stored) throw notFound();
    if (stored.board.revision !== input.baseRevision) {
      throw new HttpError(
        409,
        'revision_conflict',
        'This board was saved from somewhere else since you loaded it.',
        { currentRevision: stored.board.revision },
      );
    }
    const merged = mergeDocuments(stored.state, decoded.state, kind);
    const result = await this.repo.saveDocument({
      id,
      baseRevision: stored.board.revision,
      state: merged.state,
      objectCount: merged.objectCount,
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
    this.live?.boardDeleted(id);
  }
}

function notFound(): HttpError {
  return new HttpError(404, 'not_found', 'Board not found.');
}
