import { generateCatalog } from '@collabspace/shared';
import type { Db } from '../db/pool';
import { TemplateRepository } from './repository';

/** Generate, validate and upsert the built-in catalogue. Safe to run any number of times. */
export async function seedTemplates(db: Db) {
  const catalog = generateCatalog();
  if (catalog.rejected.length > 0)
    throw new Error(
      `Refusing to seed: ${catalog.rejected.length} generated templates are invalid.`,
    );
  const result = await new TemplateRepository(db).upsertMany(catalog.records);
  return { ...result, total: catalog.records.length };
}
