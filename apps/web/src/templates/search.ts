import { evaluateCompatibility, type Capabilities } from './compat';
import { CATEGORY_LABELS, type CategoryId, type Template } from '@collabspace/shared';

export interface TemplateQuery {
  text?: string;
  category?: CategoryId | null;
  /** Only templates that can be created today. */
  availableOnly?: boolean;
  /** Restrict to these ids (e.g. favourites). */
  ids?: ReadonlySet<string> | null;
}

const norm = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '');

/** Score a template against search words: title > tags > category > description. 0 = no match. */
function score(t: Template, words: string[]): number {
  const title = norm(t.title);
  const desc = norm(t.description);
  const tags = t.tags.map(norm);
  const cat = norm(`${CATEGORY_LABELS[t.category]} ${t.category}`);
  let total = 0;
  for (const w of words) {
    let s = 0;
    if (title.includes(w)) s += title.startsWith(w) ? 12 : 8;
    if (tags.some((x) => x === w)) s += 7;
    else if (tags.some((x) => x.includes(w))) s += 4;
    if (cat.includes(w)) s += 3;
    if (desc.includes(w)) s += 2;
    if (s === 0) return 0; // every word must match somewhere
    total += s;
  }
  return total;
}

/**
 * Pure and deterministic: filter, then order by relevance (when searching) with title and id as
 * tie-breakers. Operates on the whole library, never on what happens to be rendered.
 */
export function searchTemplates(
  all: readonly Template[],
  query: TemplateQuery = {},
  caps?: Capabilities,
): Template[] {
  const words = norm(query.text ?? '')
    .split(/\s+/)
    .filter(Boolean);
  const scored: Array<{ t: Template; s: number }> = [];
  for (const t of all) {
    if (query.category && t.category !== query.category) continue;
    if (query.ids && !query.ids.has(t.id)) continue;
    if (query.availableOnly && evaluateCompatibility(t, caps).status !== 'available') continue;
    const s = words.length ? score(t, words) : 1;
    if (s > 0) scored.push({ t, s });
  }
  scored.sort(
    (a, b) =>
      b.s - a.s ||
      a.t.title.localeCompare(b.t.title, 'en') ||
      (a.t.id < b.t.id ? -1 : a.t.id > b.t.id ? 1 : 0),
  );
  return scored.map((x) => x.t);
}
