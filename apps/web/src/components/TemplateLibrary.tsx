import { useEffect, useRef, useState } from 'react';
import {
  COLLECTIONS,
  COLLECTION_LABELS,
  type CatalogEditor,
  type CollectionId,
  type TemplateSummary,
} from '@collabspace/shared';
import { useTemplateCatalog } from '../hooks/useTemplateCatalog';
import { CatalogThumb } from './CatalogThumb';
import { ratioOf } from './CollectionStrip';
import { icons } from './icons';

const PAGE_SIZE = 24;
const EDITOR_LABEL: Record<CatalogEditor, string> = {
  whiteboard: 'Whiteboard',
  design: 'Design',
  presentation: 'Presentation',
};

interface Props {
  /** Text submitted from the hero search box. */
  externalQuery: string;
  onOpen: (summary: TemplateSummary) => void;
  opening: string | null;
}

/** Server-side searchable, filterable, paginated template library. */
export function TemplateLibrary({ externalQuery, onOpen, opening }: Props) {
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [collection, setCollection] = useState<CollectionId | null>(null);
  const [editor, setEditor] = useState<CatalogEditor | null>(null);
  const [flagshipOnly, setFlagshipOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const top = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setText(externalQuery);
  }, [externalQuery]);
  useEffect(() => {
    const t = setTimeout(() => {
      setQ(text.trim());
      setPage(1);
    }, 300);
    return () => clearTimeout(t);
  }, [text]);

  const state = useTemplateCatalog(
    {
      q: q || undefined,
      collection: collection ?? undefined,
      editor: editor ?? undefined,
      flagship: flagshipOnly || undefined,
      page,
      limit: PAGE_SIZE,
    },
    retry,
  );
  const data =
    state.status === 'ready' ? state.data : state.status === 'loading' ? state.previous : null;
  const filtered = q !== '' || collection !== null || editor !== null || flagshipOnly;
  const goPage = (n: number) => {
    setPage(n);
    top.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });
  };
  const clear = () => {
    setText('');
    setQ('');
    setCollection(null);
    setEditor(null);
    setFlagshipOnly(false);
    setPage(1);
  };

  return (
    <div ref={top} className="library">
      <div className="library-toolbar">
        <div className="dash-search library-search" role="search">
          <span className="dash-search-icon" aria-hidden="true">
            {icons.search}
          </span>
          <input
            type="search"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Search templates: “retro”, “poster”, “pitch deck”"
            aria-label="Search the template library"
            maxLength={80}
          />
        </div>
        <label className="library-editor">
          <span className="small muted">Opens in</span>
          <select
            value={editor ?? ''}
            onChange={(e) => {
              setEditor((e.target.value || null) as CatalogEditor | null);
              setPage(1);
            }}
            aria-label="Filter by editor"
          >
            <option value="">Any editor</option>
            {(Object.keys(EDITOR_LABEL) as CatalogEditor[]).map((k) => (
              <option key={k} value={k}>
                {EDITOR_LABEL[k]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="chips chips-scroll" role="group" aria-label="Template collections">
        <button
          type="button"
          className="chip"
          aria-pressed={collection === null}
          onClick={() => {
            setCollection(null);
            setPage(1);
          }}
        >
          All
        </button>
        <button
          type="button"
          className="chip"
          aria-pressed={flagshipOnly}
          onClick={() => {
            setFlagshipOnly(!flagshipOnly);
            setPage(1);
          }}
        >
          Flagship only
        </button>
        {COLLECTIONS.map((c) => (
          <button
            key={c.id}
            type="button"
            className="chip"
            aria-pressed={collection === c.id}
            onClick={() => {
              setCollection(collection === c.id ? null : c.id);
              setPage(1);
            }}
          >
            {c.label}
          </button>
        ))}
      </div>

      <p className="muted small library-count" aria-live="polite">
        {state.status === 'error'
          ? 'The library could not be loaded.'
          : data
            ? `${data.total.toLocaleString()} ${data.total === 1 ? 'template' : 'templates'}${
                q ? ` for “${q}”` : ''
              }${collection ? ` in ${COLLECTION_LABELS[collection]}` : ''}`
            : 'Loading templates…'}
        {filtered && (
          <>
            {' '}
            <button type="button" className="link-btn" onClick={clear}>
              Clear filters
            </button>
          </>
        )}
      </p>

      {state.status === 'error' && (
        <div className="banner banner-error" role="alert">
          <span>Could not load the template library. {state.message}</span>
          <button type="button" className="btn btn-sm" onClick={() => setRetry((n) => n + 1)}>
            Retry
          </button>
        </div>
      )}

      {data && data.total === 0 && !filtered && (
        <div className="empty-state" role="status">
          <h3>The template library is empty</h3>
          <p className="muted">
            The database is reachable but no templates have been added. Run{' '}
            <code>pnpm db:seed-templates</code> (safe to repeat; it never deletes anything).
          </p>
        </div>
      )}
      {data && data.items.length === 0 && (filtered || data.total > 0) && (
        <div className="empty-state">
          <h3>No templates match</h3>
          <p className="muted">Try different words or another collection.</p>
          <button type="button" className="btn" onClick={clear}>
            Clear filters
          </button>
        </div>
      )}

      {data && data.items.length > 0 && (
        <ul
          className={`template-grid library-grid${state.status === 'loading' ? ' is-loading' : ''}`}
          aria-busy={state.status === 'loading'}
        >
          {data.items.map((t) => (
            <li key={t.id} className="template-item">
              <button
                type="button"
                className="card card-button"
                onClick={() => onOpen(t)}
                disabled={opening !== null}
                aria-label={`Preview ${t.title}`}
              >
                <span className="thumb-frame" style={{ aspectRatio: String(ratioOf(t)) }}>
                  <CatalogThumb thumb={t.thumb} />
                </span>
                <span className="card-body">
                  <span className="card-title">{t.title}</span>
                  <span className="muted small">
                    {COLLECTION_LABELS[t.collection]} · {EDITOR_LABEL[t.editor]}
                    {t.slideCount ? ` · ${t.slideCount} slides` : ''}
                  </span>
                  {opening === t.id && <span className="small">Opening…</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {data && data.pageCount > 1 && (
        <nav className="pager" aria-label="Template pages">
          <button
            type="button"
            className="btn btn-sm"
            disabled={data.page <= 1}
            onClick={() => goPage(data.page - 1)}
          >
            Previous
          </button>
          <span className="small muted">
            Page {data.page} of {data.pageCount}
          </span>
          <button
            type="button"
            className="btn btn-sm"
            disabled={data.page >= data.pageCount}
            onClick={() => goPage(data.page + 1)}
          >
            Next
          </button>
        </nav>
      )}
    </div>
  );
}
