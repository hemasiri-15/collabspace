import express, { Router, type Request } from 'express';
import type { z } from 'zod';
import {
  API_LIMITS,
  boardIdSchema,
  createBoardRequestSchema,
  listBoardsQuerySchema,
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

export function createBoardsRouter(service: BoardService): Router {
  const router = Router();
  router.use(express.json({ limit: BOARD_BODY_LIMIT }));

  router.post('/', async (req, res) => {
    const body = parse(createBoardRequestSchema, req.body ?? {});
    const board = await service.create(body);
    res.status(201).location(`/api/v1/boards/${board.id}`).json({ board });
  });

  router.get('/', async (req, res) => {
    const query = parse(listBoardsQuerySchema, req.query);
    res.json(await service.list(query));
  });

  router.get('/:boardId', async (req, res) => {
    res.json(await service.get(boardId(req)));
  });

  router.patch('/:boardId', async (req, res) => {
    const body = parse(updateBoardRequestSchema, req.body);
    res.json({ board: await service.rename(boardId(req), body.title) });
  });

  router.put('/:boardId/document', async (req, res) => {
    const id = boardId(req);
    const body = parse(saveDocumentRequestSchema, req.body);
    res.json({ board: await service.saveDocument(id, body) });
  });

  router.delete('/:boardId', async (req, res) => {
    await service.delete(boardId(req));
    res.status(204).end();
  });

  return router;
}
