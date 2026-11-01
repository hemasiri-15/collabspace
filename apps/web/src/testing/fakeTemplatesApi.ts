import {
  buildThumb,
  generateCatalog,
  objectCount,
  type ListTemplatesQuery,
  type TemplateDetail,
  type TemplatePage,
  type TemplateSummary,
} from '@collabspace/shared';
import { ApiError } from '../api/boardsApi';
import type { TemplatesApi } from '../api/templatesApi';

let cached: ReturnType<typeof generateCatalog> | null = null;

/** In-memory catalogue backed by the real generator, mirroring the server's filter and paging. */
export class FakeTemplatesApi implements TemplatesApi {
  offline = false;
  readonly calls: Array<Partial<ListTemplatesQuery>> = [];
  private readonly records = (cached ??= generateCatalog()).records;

  private summary(i: number): TemplateSummary {
    const r = this.records[i]!;
    const t = r.template;
    return {
      id: t.id,
      title: t.title,
      description: t.description,
      category: t.category,
      collection: r.collection,
      editor: t.content.editor as TemplateSummary['editor'],
      tags: t.tags,
      pageLabel: t.page?.label ?? null,
      slideCount: t.content.editor === 'presentation' ? t.content.slides.length : null,
      objectCount: objectCount(t),
      thumb: buildThumb(t),
      flagship: r.source === 'flagship',
    };
  }

  async list(query: Partial<ListTemplatesQuery>): Promise<TemplatePage> {
    this.calls.push(query);
    if (this.offline) throw new ApiError(503, 'database_unavailable', 'Cannot reach the server.');
    const words = (query.q ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const idx = this.records
      .map((r, i) => [r, i] as const)
      .filter(
        ([r]) =>
          (!query.collection || r.collection === query.collection) &&
          (!query.category || r.template.category === query.category) &&
          (!query.editor || r.template.content.editor === query.editor) &&
          (query.flagship === undefined || (r.source === 'flagship') === query.flagship) &&
          words.every((w) =>
            [r.template.title, r.template.description, ...r.template.tags]
              .join(' ')
              .toLowerCase()
              .includes(w),
          ),
      )
      .map(([, i]) => i);
    const limit = query.limit ?? 24;
    const pageCount = Math.max(1, Math.ceil(idx.length / limit));
    const page = Math.min(query.page ?? 1, pageCount);
    return {
      items: idx.slice((page - 1) * limit, page * limit).map((i) => this.summary(i)),
      total: idx.length,
      page,
      limit,
      pageCount,
    };
  }

  async get(id: string): Promise<TemplateDetail> {
    const i = this.records.findIndex((r) => r.template.id === id);
    if (i < 0) throw new ApiError(404, 'not_found', 'Template not found.');
    return { summary: this.summary(i), template: this.records[i]!.template };
  }
}
