import type { Db } from '../db/pool';
import {
  buildThumb,
  objectCount,
  type CatalogRecord,
  type ListTemplatesQuery,
  type Template,
  type TemplatePage,
  type TemplateSummary,
} from '@collabspace/shared';

interface SummaryRow {
  id: string;
  title: string;
  description: string;
  category: TemplateSummary['category'];
  collection: TemplateSummary['collection'];
  editor: TemplateSummary['editor'];
  tags: string[];
  page_label: string | null;
  slide_count: number | null;
  object_count: number;
  thumb: TemplateSummary['thumb'];
  source: string;
}

const SUMMARY_COLS =
  'id, title, description, category, collection, editor, tags, page_label, slide_count, object_count, thumb, source';

const toSummary = (r: SummaryRow): TemplateSummary => ({
  id: r.id,
  title: r.title,
  description: r.description,
  category: r.category,
  collection: r.collection,
  editor: r.editor,
  tags: r.tags,
  pageLabel: r.page_label,
  slideCount: r.slide_count,
  objectCount: r.object_count,
  thumb: r.thumb,
  flagship: r.source === 'flagship',
});

/** Turn free text into a safe prefix tsquery ("mobile lau" -> "mobile:* & lau:*"), or null. */
export function toTsQuery(q: string | undefined): string | null {
  const words = (q ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean)
    .slice(0, 8);
  return words.length ? words.map((w) => `${w}:*`).join(' & ') : null;
}

export class TemplateRepository {
  constructor(private readonly db: Db) {}

  /**
   * Order is stable but deliberately mixed (md5 of the id, then the id): sorted by id, a page would
   * be six variants of one topic. Pagination stays deterministic, so no row repeats or is skipped.
   */
  async list(query: ListTemplatesQuery): Promise<TemplatePage> {
    const where: string[] = [];
    const params: unknown[] = [];
    const add = (sql: string, v: unknown) => {
      params.push(v);
      where.push(sql.replace('?', `$${params.length}`));
    };
    if (query.collection) add('collection = ?', query.collection);
    if (query.category) add('category = ?', query.category);
    if (query.editor) add('editor = ?', query.editor);
    if (query.flagship !== undefined) {
      add(query.flagship ? 'source = ?' : 'source <> ?', 'flagship');
    }
    const ts = toTsQuery(query.q);
    if (ts) add("search @@ to_tsquery('simple', ?)", ts);
    const clause = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = Number(
      (await this.db.query<{ n: string }>(`SELECT count(*) AS n FROM templates ${clause}`, params))
        .rows[0]!.n,
    );
    const limit = query.limit;
    const pageCount = Math.max(1, Math.ceil(total / limit));
    const page = Math.min(query.page, pageCount);
    const rows = await this.db.query<SummaryRow>(
      `SELECT ${SUMMARY_COLS} FROM templates ${clause}
       ORDER BY ${ts ? `ts_rank(search, to_tsquery('simple', $${params.length})) DESC,` : ''} md5(id), id
       LIMIT ${limit} OFFSET ${(page - 1) * limit}`,
      params.slice(0, ts ? params.length : params.length),
    );
    return { items: rows.rows.map(toSummary), total, page, limit, pageCount };
  }

  async get(id: string): Promise<{ summary: TemplateSummary; content: Template } | null> {
    const { rows } = await this.db.query<SummaryRow & { content: Template }>(
      `SELECT ${SUMMARY_COLS}, content FROM templates WHERE id = $1`,
      [id],
    );
    const r = rows[0];
    return r ? { summary: toSummary(r), content: r.content } : null;
  }

  async count(): Promise<number> {
    return Number(
      (await this.db.query<{ n: string }>('SELECT count(*) AS n FROM templates')).rows[0]!.n,
    );
  }

  /**
   * Idempotent upsert. Only rows whose content hash changed are rewritten, and rows that are not
   * in the catalogue (a future hand-added source) are never touched or deleted.
   */
  async upsertMany(
    records: readonly CatalogRecord[],
  ): Promise<{ inserted: number; updated: number; unchanged: number }> {
    const existing = new Map(
      (
        await this.db.query<{ id: string; content_hash: string }>(
          'SELECT id, content_hash FROM templates',
        )
      ).rows.map((r) => [r.id, r.content_hash]),
    );
    let inserted = 0,
      updated = 0,
      unchanged = 0;
    const client = await this.db.connect();
    try {
      await client.query('BEGIN');
      for (const rec of records) {
        const t = rec.template;
        const prev = existing.get(t.id);
        if (prev === rec.contentHash) {
          unchanged++;
          continue;
        }
        const editor = t.content.editor as TemplateSummary['editor'];
        const slides = t.content.editor === 'presentation' ? t.content.slides.length : null;
        const searchText = [t.title, t.description, rec.collection, t.category, ...t.tags].join(
          ' ',
        );
        await client.query(
          `INSERT INTO templates (id, title, description, category, collection, editor, tags, page_label,
             slide_count, object_count, thumb, content, content_hash, search_text, source)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)
           ON CONFLICT (id) DO UPDATE SET title=$2, description=$3, category=$4, collection=$5, editor=$6,
             tags=$7, page_label=$8, slide_count=$9, object_count=$10, thumb=$11, content=$12,
             content_hash=$13, search_text=$14, source=$15, updated_at=now()`,
          [
            t.id,
            t.title,
            t.description,
            t.category,
            rec.collection,
            editor,
            t.tags,
            t.page?.label ?? null,
            slides,
            objectCount(t),
            JSON.stringify(buildThumb(t)),
            JSON.stringify(t),
            rec.contentHash,
            searchText,
            rec.source,
          ],
        );
        if (prev === undefined) inserted++;
        else updated++;
      }
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK').catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    return { inserted, updated, unchanged };
  }
}
