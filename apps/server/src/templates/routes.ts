import { Router } from 'express';
import { listTemplatesQuerySchema, templateSchema } from '@collabspace/shared';
import { HttpError, mapDatabaseError } from '../errors';
import type { TemplateRepository } from './repository';

/**
 * A missing `templates` table means migration 0004 has not been applied to THIS database. Say so
 * precisely (and name the seed step too) instead of the generic schema message.
 */
function explain(err: unknown): never {
  const mapped = mapDatabaseError(err);
  if (mapped?.code === 'database_not_migrated')
    throw new HttpError(
      503,
      'database_not_migrated',
      'The template library is not set up in this database. Run "pnpm db:migrate", then "pnpm db:seed-templates".',
    );
  throw err;
}

export function createTemplatesRouter(repo: TemplateRepository): Router {
  const router = Router();

  router.get('/', async (req, res) => {
    const parsed = listTemplatesQuerySchema.safeParse(req.query);
    if (!parsed.success) {
      const issues = parsed.error.issues
        .slice(0, 10)
        .map((i) => ({ path: i.path.join('.'), message: i.message }));
      throw new HttpError(400, 'validation_failed', 'The request is not valid.', { issues });
    }
    res.set('Cache-Control', 'public, max-age=60');
    res.json(await repo.list(parsed.data).catch(explain));
  });

  router.get('/:id', async (req, res) => {
    const id = String(req.params.id);
    if (!/^[a-z0-9][a-z0-9-]{1,63}$/.test(id))
      throw new HttpError(404, 'not_found', 'Template not found.');
    const row = await repo.get(id).catch(explain);
    if (!row) throw new HttpError(404, 'not_found', 'Template not found.');
    // Re-validate on the way out: a bad row must never reach an editor.
    const parsed = templateSchema.safeParse(row.content);
    if (!parsed.success)
      throw new HttpError(500, 'invalid_document', 'This template cannot be opened.');
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ summary: row.summary, template: parsed.data });
  });

  return router;
}
