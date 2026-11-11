import { createHash, randomBytes } from 'node:crypto';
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

  async create(input: CreateBoardRequest & { title?: string }): Promise<{
    board: BoardSummary;
    editorToken: string;
  }> {
    const title = input.title ?? DEFAULT_TITLE;
    const kind = input.kind ?? 'whiteboard';
    const decoded = input.document ? decodeDocument(input.document) : null;
    const editorToken = randomBytes(32).toString('base64url');
    const editorTokenHash = hashAccessToken(editorToken);
    const board = await this.repo.create({
      title,
      kind,
      state: decoded?.state ?? emptyState(),
      objectCount: decoded?.objectCount ?? 0,
      editorTokenHash,
    });
    return { board, editorToken };
  }

  async claimLegacyBoard(id: string): Promise<string> {
    const token = randomBytes(32).toString('base64url');
    const claimed = await this.repo.claimEditorTokenHash(id, hashAccessToken(token));
    if (!claimed) {
      throw new HttpError(409, 'conflict', 'This board already has an access token or does not exist.');
    }
    return token;
  }

  async authorize(id: string, token: string): Promise<'editor' | 'viewer'> {
    const board = await this.repo.get(id);
    if (!board) throw notFound();

    const access = await this.repo.findBoardAccess(hashAccessToken(token));
    if (!access || access.boardId !== id) {
      throw new HttpError(403, 'forbidden', 'You do not have access to this board.');
    }
    return access.role;
  }

  async createViewerShare(id: string, editorToken: string): Promise<string> {
    const role = await this.authorize(id, editorToken);
    if (role !== 'editor') {
      throw new HttpError(403, 'forbidden', 'Only an editor can create viewer links.');
    }
    const viewerToken = randomBytes(32).toString('base64url');
    const created = await this.repo.createViewerShare(id, hashAccessToken(viewerToken));
    if (!created) throw notFound();
    return viewerToken;
  }

  async revokeViewerShare(
    id: string,
    editorToken: string,
    viewerToken: string,
  ): Promise<void> {
    const role = await this.authorize(id, editorToken);
    if (role !== 'editor') {
      throw new HttpError(403, 'forbidden', 'Only an editor can revoke viewer links.');
    }

    const revoked = await this.repo.revokeViewerShare(
      id,
      hashAccessToken(viewerToken),
    );
    if (!revoked) throw notFound();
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
    const decoded = readStoredDocument(stored.format, stored.state);
    return { board: stored.board, document: toPayload(decoded.state) };
  }

  async rename(id: string, title: string): Promise<BoardSummary> {
    const board = await this.repo.rename(id, title);
    if (!board) throw notFound();
    this.live?.titleChanged(id, board.title);
    return board;
  }

  async saveDocument(id: string, input: SaveDocumentRequest): Promise<BoardSummary> {
    const decoded = decodeDocument(input.document);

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
    const merged = mergeDocuments(stored.state, decoded.state);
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


export function hashAccessToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
