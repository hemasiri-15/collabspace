import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useBoardsApi } from '../api/BoardsApiContext';
import { saveEditorToken } from '../persistence/boardAccess';
import {
  TEMPLATE_CATEGORIES,
  type TemplateCategory,
  type TemplateDefinition,
} from '../templates/types';
import { TEMPLATES } from '../templates/catalog';
import { templateDocumentPayload } from '../templates/instantiate';
import { describeError, useBoards } from '../persistence/useBoards';
import { BoardCard } from './BoardCard';
import { BoardThumbnail } from './BoardThumbnail';
import { TemplatePreviewDialog } from './TemplatePreviewDialog';
import { BrandMark } from './BrandMark';
import { ThemeToggle } from './ThemeToggle';
import { icons } from './icons';

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function Dashboard() {
  const api = useBoardsApi();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const query = useDebounced(search.trim(), 250);
  const { state, reload, loadMore, rename, remove } = useBoards(query);
  const offline = state.status === 'ready' && state.source === 'cache';
  const [category, setCategory] = useState<TemplateCategory | 'all'>('all');
  const [selectedTemplate, setSelectedTemplate] = useState<TemplateDefinition | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const guarded = async (work: () => Promise<void>) => {
    setBusy(true);
    setNotice(null);
    try {
      await work();
    } catch (err) {
      setNotice(describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const createBlank = () =>
    guarded(async () => {
      const board = await api.create({});
      saveEditorToken(board.board.id, board.editorToken);
      navigate(`/board/${board.board.id}`);
    });

  /** Builds a fresh, validated copy of the template and saves it as the user's own board. */
  const createFromTemplate = (template: TemplateDefinition) =>
    guarded(async () => {
      try {
        const board = await api.create({
          title: template.name,
          document: templateDocumentPayload(template),
        });
        saveEditorToken(board.board.id, board.editorToken);
      navigate(`/board/${board.board.id}`);
      } finally {
        setSelectedTemplate(null);
      }
    });

  const shown = TEMPLATES.filter((t) => category === 'all' || t.category === category);
  const searching = query.length > 0;

  return (
    <div className="dashboard">
      <header className="dash-nav">
        <div className="brand">
          <BrandMark />
          <span className="brand-name">CollabSpace</span>
        </div>
        <div className="dash-search" role="search">
          <span className="dash-search-icon" aria-hidden="true">
            {icons.search}
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search your projects"
            aria-label="Search projects"
            maxLength={100}
          />
        </div>
        <ThemeToggle />
      </header>

      <main className="dash-main">
        <section className="hero" aria-labelledby="hero-title">
          <div>
            <h1 id="hero-title">What will you create today?</h1>
            <p className="muted">
              Start from a template or a blank canvas. Everything is saved to the server and can be
              edited together in real time.
            </p>
          </div>
          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={createBlank}
            disabled={busy || offline}
            title={offline ? 'Connect to the internet to create a design.' : undefined}
          >
            {icons.plus} Create a design
          </button>
        </section>

        {notice && (
          <div className="banner banner-error" role="alert">
            <span>{notice}</span>
            <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNotice(null)}>
              Dismiss
            </button>
          </div>
        )}

        <section aria-labelledby="templates-title" className="dash-section">
          <div className="section-head">
            <h2 id="templates-title">Start from a template</h2>
            <div className="chips" role="group" aria-label="Template category">
              <button
                type="button"
                className="chip"
                aria-pressed={category === 'all'}
                onClick={() => setCategory('all')}
              >
                All
              </button>
              {TEMPLATE_CATEGORIES.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className="chip"
                  aria-pressed={category === c.id}
                  onClick={() => setCategory(c.id)}
                >
                  {c.label}
                </button>
              ))}
            </div>
          </div>
          <ul className="template-grid">
            {shown.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  className="card card-button"
                  onClick={() => setSelectedTemplate(t)}
                  disabled={busy}
                  aria-label={`Use template ${t.name}`}
                >
                  <BoardThumbnail board={t} />
                  <span className="card-body">
                    <span className="card-title">{t.name}</span>
                    <span className="muted small">
                      {TEMPLATE_CATEGORIES.find((c) => c.id === t.category)?.label}
                      {t.page ? ` · ${t.page.label}` : ''}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="projects-title" className="dash-section">
          <div className="section-head">
            <h2 id="projects-title">{searching ? `Results for “${query}”` : 'Recent projects'}</h2>
          </div>

          {state.status === 'ready' && state.source === 'cache' && (
            <div className="banner" role="status">
              <span>Offline mode — showing boards saved on this device. You can open them, but creating, renaming and deleting requires an internet connection.</span>
            </div>
          )}

          {state.status === 'loading' && (
            <p className="muted" role="status">
              Loading boards…
            </p>
          )}

          {state.status === 'error' && (
            <div className="banner banner-error" role="alert">
              <span>Could not load your boards. {state.message}</span>
              <button type="button" className="btn btn-sm" onClick={reload}>
                Retry
              </button>
            </div>
          )}

          {state.status === 'ready' && state.items.length === 0 && !searching && (
            <div className="empty-state">
              <h3>No boards yet</h3>
              <p className="muted">
                Pick a template above or create a blank design. Templates are copied into your
                projects, so you can edit them freely.
              </p>
            </div>
          )}

          {state.status === 'ready' && state.items.length === 0 && searching && (
            <div className="empty-state">
              <h3>No projects match “{query}”</h3>
              <p className="muted">Check the spelling, or clear the search to see everything.</p>
              <button type="button" className="btn" onClick={() => setSearch('')}>
                Clear search
              </button>
            </div>
          )}

          {state.status === 'ready' && state.items.length > 0 && (
            <>
              <ul className="board-grid">
                {state.items.map((board) => (
                  <BoardCard key={board.id} board={board} offline={offline} onRename={rename} onDelete={remove} />
                ))}
              </ul>
              {state.nextCursor && (
                <div className="load-more">
                  <button
                    type="button"
                    className="btn"
                    disabled={state.loadingMore}
                    onClick={() => loadMore().catch((e) => setNotice(describeError(e)))}
                  >
                    {state.loadingMore ? 'Loading…' : 'Load more'}
                  </button>
                </div>
              )}
            </>
          )}
        </section>
      </main>

      <TemplatePreviewDialog
	template={selectedTemplate}
	busy={busy}
	offline={offline}
	onClose={() => setSelectedTemplate(null)}
	onUseTemplate={createFromTemplate}
      />
     </div>
   );
}
