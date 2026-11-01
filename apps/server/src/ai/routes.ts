import express, { Router, type Request } from 'express';
import type { z } from 'zod';
import {
  boardActionRequestSchema,
  designRequestSchema,
  generateRequestSchema,
  writingRequestSchema,
} from '@collabspace/shared';
import { HttpError } from '../errors';
import type { AiService, CallContext } from './service';

/** AI requests are small prompts, never documents. */
export const AI_BODY_LIMIT = '64kb';

function parse<S extends z.ZodType>(schema: S, value: unknown): z.output<S> {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  const issues = result.error.issues.slice(0, 10).map((i) => ({
    path: i.path.join('.'),
    message: i.message,
  }));
  throw new HttpError(400, 'validation_failed', 'The request is not valid.', { issues });
}

/** A cancelled browser request cancels the upstream provider call too. */
function context(req: Request, res: express.Response): CallContext {
  const controller = new AbortController();
  res.on('close', () => {
    if (!res.writableFinished) controller.abort();
  });
  return { clientKey: req.ip ?? req.socket.remoteAddress ?? 'unknown', signal: controller.signal };
}

export function createAiRouter(service: AiService): Router {
  const router = Router();
  router.use(express.json({ limit: AI_BODY_LIMIT }));
  router.use((_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    next();
  });

  router.get('/status', (_req, res) => {
    res.json(service.status());
  });
  router.get('/usage', (_req, res) => {
    res.json(service.usage());
  });
  router.post('/generate', async (req, res) => {
    const body = parse(generateRequestSchema, req.body ?? {});
    res.json(await service.generate(body, context(req, res)));
  });
  router.post('/writing', async (req, res) => {
    const body = parse(writingRequestSchema, req.body ?? {});
    res.json(await service.writing(body, context(req, res)));
  });
  router.post('/board-action', async (req, res) => {
    const body = parse(boardActionRequestSchema, req.body ?? {});
    res.json(await service.boardAction(body, context(req, res)));
  });
  router.post('/design', async (req, res) => {
    const body = parse(designRequestSchema, req.body ?? {});
    res.json(await service.design(body, context(req, res)));
  });
  return router;
}
