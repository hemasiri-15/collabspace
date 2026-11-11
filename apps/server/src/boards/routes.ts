import express, { Router, type Request } from 'express';
import type { z } from 'zod';
import {
  API_LIMITS,
  boardIdSchema,
  createBoardRequestSchema,
  listBoardsQuerySchema,
  revokeViewerShareRequestSchema,
  saveDocumentRequestSchema,
  updateBoardRequestSchema,
} from '@collabspace/shared';
import { HttpError } from '../errors';
import type { BoardService } from './service';

/** JSON body limit for board routes: base64 inflates the document by 4/3, plus envelope slack. */
export const BOARD_BODY_LIMIT = Math.ceil((API_LIMITS.maxDocumentBytes * 4) / 3) + 64 * 1024;

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  // Report where and why, never the submitted values.
  const issues = result.error.issues.slice(0, 10).map((i) => ({
    path: i.path.join('.'),
    message: i.message,
  }));
  throw new HttpError(400, 'validation_failed', 'The request is not valid.', { issues });
}

function boardId(req: Request): string {
  return parse(boardIdSchema, req.params.boardId);
}

function bearerToken(req: Request): string {
  const header = req.header('authorization');
  const match = header?.match(/^Bearer ([A-Za-z0-9_-]{40,128})$/);
  if (!match) {
    throw new HttpError(403, 'forbidden', 'A valid board access token is required.');
  }
  return match[1]!;
}

export function createBoardsRouter(service: BoardService, options: { allowLegacyClaim?: boolean } = {}): Router {
  const router = Router();
  router.use(express.json({ limit: BOARD_BODY_LIMIT }));

  router.post('/', async (req, res) => {
    const body = parse(createBoardRequestSchema, req.body ?? {});
    const result = await service.create(body);
    res.status(201)
      .location(`/api/v1/boards/${result.board.id}`)
      .json(result);
  });

  router.delete('/:boardId/shares', async (req, res) => {
    const id = boardId(req);
    const token = bearerToken(req);
    const body = parse(revokeViewerShareRequestSchema, req.body);
    await service.revokeViewerShare(id, token, body.viewerToken);
    res.status(204).end();
  });

  if (options.allowLegacyClaim) {
    router.post('/:boardId/claim-editor', async (req, res) => {
      const id = boardId(req);
      const editorToken = await service.claimLegacyBoard(id);
      res.status(201).json({ editorToken });
    });
  }

  router.get('/', async (req, res) => {
    const query = parse(listBoardsQuerySchema, req.query);
    res.json(await service.list(query));
  });

  async function requireAccess(req: Request, id: string): Promise<'editor' | 'viewer'> {
    return service.authorize(id, bearerToken(req));
  }

  router.get('/:boardId', async (req, res) => {
    const id = boardId(req);
    await requireAccess(req, id);
    res.json(await service.get(id));
  });

  router.post('/:boardId/shares', async (req, res) => {
    const id = boardId(req);
    const token = bearerToken(req);
    const viewerToken = await service.createViewerShare(id, token);
    res.status(201).json({ viewerToken });
  });

  router.patch('/:boardId', async (req, res) => {
    const id = boardId(req);
    if (await requireAccess(req, id) !== 'editor') {
      throw new HttpError(403, 'forbidden', 'Viewer access is read-only.');
    }
    const body = parse(updateBoardRequestSchema, req.body);
    res.json({ board: await service.rename(id, body.title) });
  });

  router.put('/:boardId/document', async (req, res) => {
    const id = boardId(req);
    if (await requireAccess(req, id) !== 'editor') {
      throw new HttpError(403, 'forbidden', 'Viewer access is read-only.');
    }
    const body = parse(saveDocumentRequestSchema, req.body);
    res.json({ board: await service.saveDocument(id, body) });
  });

  router.delete('/:boardId', async (req, res) => {
    const id = boardId(req);
    if (await requireAccess(req, id) !== 'editor') {
      throw new HttpError(403, 'forbidden', 'Viewer access is read-only.');
    }
    await service.delete(id);
    res.status(204).end();
  });

  return router;
}
