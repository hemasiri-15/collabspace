import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  CATEGORY_IDS,
  CATEGORY_LABELS,
  DESIGN_PRESETS,
  SLIDE_PAGE,
  type CategoryId,
  type DocumentKind,
  type Template,
  type TemplateSummary,
} from '@collabspace/shared';
import { useBoardsApi } from '../api/BoardsApiContext';
import { describeError, useBoards } from '../persistence/useBoards';
import { CURRENT_CAPABILITIES, categorySummary, evaluateCompatibility } from '../templates/compat';
import { useFavorites } from '../templates/favorites';
import { EDITOR_LIST } from '../editors/registry';
import { blankAnimationRequest, blankProjectRequest, projectRequestFromTemplate } from '../templates/instantiate';
import { TEMPLATES } from '../templates/registry';
import { searchTemplates } from '../templates/search';
import { formatRelative } from '../board/formatTime';
import { BoardCard } from './BoardCard';
import { BrandMark } from './BrandMark';
import { CopilotDialog } from './CopilotDialog';
import { TemplatePreview } from './TemplatePreview';
import { TemplateLibrary } from './TemplateLibrary';
import { CollectionStrip } from './CollectionStrip';
import { useTemplatesApi } from '../api/TemplatesApiContext';
import { TemplateThumbnail } from './TemplateThumbnail';
import { ThemeToggle } from './ThemeToggle';
import { icons } from './icons';
import { useCollapsed } from './useCollapsed';

function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

const STATUS_LABEL = {
  available: 'Available',
  'preview-only': 'Preview only',
  'coming-later': 'Coming later',
} as const;

const TEMPLATE_IDS: ReadonlySet<string> = new Set(TEMPLATES.map((t) => t.id));

export function Dashboard() {
  const api = useBoardsApi();
  const [sideCollapsed, toggleSide] = useCollapsed('collabspace.sidebar.collapsed');
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const query = useDebounced(search.trim(), 250);
  const { state, reload, loadMore, rename, remove } = useBoards(query);

  // Template discovery. `prompt` is what is typed; `templateText` is what was submitted.
  const [prompt, setPrompt] = useState('');
  const [templateText, setTemplateText] = useState('');
  const [category, setCategory] = useState<CategoryId | null>(null);
  const [availableOnly, setAvailableOnly] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const { favorites, toggle: toggleFavorite } = useFavorites(TEMPLATE_IDS);
  const [previewId, setPreviewId] = useState<string | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const templatesApi = useTemplatesApi();
  const [catalogTemplate, setCatalogTemplate] = useState<Template | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const libraryRef = useRef<HTMLElement>(null);
  const [copilotOpen, setCopilotOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const creating = useRef(false); // synchronous guard: state updates are too late for rapid clicks
  const [notice, setNotice] = useState<string | null>(null);
  const templatesRef = useRef<HTMLElement>(null);
  const recentRef = useRef<HTMLElement>(null);

  const categories = useMemo(() => categorySummary(TEMPLATES, CURRENT_CAPABILITIES), []);
  const results = useMemo(
    () =>
      searchTemplates(
        TEMPLATES,
        {
          text: templateText,
          category,
          availableOnly,
          ids: favoritesOnly ? favorites : null,
        },
        CURRENT_CAPABILITIES,
      ),
    [templateText, category, availableOnly, favoritesOnly, favorites],
  );
  const previewTemplate = catalogTemplate ?? TEMPLATES.find((t) => t.id === previewId) ?? null;
  const filtered = templateText !== '' || category !== null || availableOnly || favoritesOnly;
  const selectedCategory = category ? categories.find((c) => c.id === category) : undefined;

  const scrollTo = (el: HTMLElement | null) =>
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' });

  const clearFilters = () => {
    setPrompt('');
    setTemplateText('');
    setCategory(null);
    setAvailableOnly(false);
    setFavoritesOnly(false);
  };

  const submitPrompt = (e: FormEvent) => {
    e.preventDefault();
    setTemplateText(prompt.trim());
    scrollTo(templatesRef.current);
  };

  /** Runs one creation at a time. A second click while one is in flight is ignored. */
  const guarded = async (work: () => Promise<void>, onError: (m: string) => void) => {
    if (creating.current) return;
    creating.current = true;
    setBusy(true);
    setNotice(null);
    setPreviewError(null);
    try {
      await work();
      // Success navigates away. Stay "busy" until then so a late click can't create a second project.
    } catch (err) {
      creating.current = false;
      setBusy(false);
      onError(describeError(err));
    }
  };

  const [presetId, setPresetId] = useState(DESIGN_PRESETS[0]!.id);
  /** A new, empty project of the chosen kind. Designs start from the selected size preset. */
  const createBlank = (kind: DocumentKind) =>
    guarded(async () => {
      const preset = DESIGN_PRESETS.find((p) => p.id === presetId) ?? DESIGN_PRESETS[0]!;
      const request =
        kind === 'whiteboard'
          ? blankProjectRequest('whiteboard')
          : kind === 'design'
            ? blankProjectRequest('design', {
                title: 'Untitled design',
                page: {
                  width: preset.width,
                  height: preset.height,
                  background: '#ffffff',
                  label: preset.label,
                },
              })
            : kind === 'workspace'
              ? blankProjectRequest('workspace', { title: 'Untitled workspace' })
              : blankProjectRequest('presentation', {
                  title: 'Untitled presentation',
                  page: SLIDE_PAGE,
                });
      const board = await api.create(request);
      navigate(`/board/${board.id}`);
    }, setNotice);

  /** A new square drawing: a design with the pen tool and brush panel ready. */
  const createDrawing = () =>
    guarded(async () => {
      const board = await api.create(
        blankProjectRequest('design', {
          title: 'Untitled drawing',
          page: { width: 1080, height: 1080, background: '#ffffff', label: 'Drawing 1080 × 1080' },
        }),
      );
      navigate(`/board/${board.id}?draw`);
    }, setNotice);

  /** A new animation: a presentation whose slides are frames. Opens with the timeline showing. */
  const createAnimation = () =>
    guarded(async () => {
      const board = await api.create(blankAnimationRequest());
      navigate(`/board/${board.id}?animate`);
    }, setNotice);

  /** Builds a fresh, validated copy and saves it as the user's own board. Navigates only on success. */
  const createFromTemplate = (template: Template) =>
    guarded(async () => {
      const board = await api.create(projectRequestFromTemplate(template, CURRENT_CAPABILITIES));
      navigate(`/board/${board.id}`);
    }, setPreviewError);

  /** Fetches the full template for a library card (the list only carries summaries). */
  const openCatalog = async (summary: TemplateSummary) => {
    setOpening(summary.id);
    setNotice(null);
    try {
      const detail = await templatesApi.get(summary.id);
      setPreviewError(null);
      setPreviewId(null);
      setCatalogTemplate(detail.template);
    } catch (err) {
      setNotice(`Could not open “${summary.title}”. ${describeError(err)}`);
    } finally {
      setOpening(null);
    }
  };

  const openPreview = (id: string) => {
    setCatalogTemplate(null);
    setPreviewError(null);
    setPreviewId(id);
  };

  const searching = query.length > 0;
  // The most recently edited saved project, from the same list as Recent projects: no invented data.
  const resume =
    state.status === 'ready' && !searching && state.items.length > 0 ? state.items[0]! : null;

  return (
    <div className={`dashboard dash-shell${sideCollapsed ? ' side-collapsed' : ''}`} id="top">
      <aside className="dash-side" aria-label="Workspace">
        <div className="brand">
          <BrandMark />
          <span className="brand-name">CollabSpace</span>
        </div>
        <button
          type="button"
          className="side-toggle"
          aria-expanded={!sideCollapsed}
          aria-controls="side-nav"
          aria-label={sideCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={sideCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={toggleSide}
        >
          {icons.panelLeft}
          <span className="side-label">{sideCollapsed ? 'Expand' : 'Collapse'}</span>
        </button>
        <nav className="side-nav" id="side-nav" aria-label="Primary">
          <button
            type="button"
            className="side-link"
            title={sideCollapsed ? 'Home' : undefined}
            onClick={() => {
              clearFilters();
              window.scrollTo?.({ top: 0, behavior: 'smooth' });
            }}
          >
            {icons.home} <span className="side-label">Home</span>
          </button>
          <button
            type="button"
            className="side-link"
            title={sideCollapsed ? 'Projects' : undefined}
            onClick={() => scrollTo(recentRef.current)}
          >
            {icons.folder} <span className="side-label">Projects</span>
          </button>
          <button
            type="button"
            className="side-link"
            title={sideCollapsed ? 'Templates' : undefined}
            onClick={() => scrollTo(libraryRef.current)}
          >
            {icons.grid} <span className="side-label">Templates</span>
          </button>
          <button
            type="button"
            className="side-link"
            title={sideCollapsed ? 'Favorites' : undefined}
            onClick={() => {
              setFavoritesOnly(true);
              scrollTo(templatesRef.current);
            }}
          >
            {icons.star} <span className="side-label">Favorites</span>
          </button>
          <button
            type="button"
            className="side-link"
            title={sideCollapsed ? 'CollabAI' : undefined}
            onClick={() => setCopilotOpen(true)}
          >
            {icons.sparkle} <span className="side-label">CollabAI</span>
          </button>
          <button type="button" className="side-link" title={sideCollapsed ? 'Play' : undefined} onClick={() => navigate('/play')}>
            <span aria-hidden="true">🎮</span> <span className="side-label">Play</span>
          </button>
          <button type="button" className="side-link" title={sideCollapsed ? 'Animate' : undefined} onClick={() => void createAnimation()}>
            <span aria-hidden="true">🎞️</span> <span className="side-label">Animate</span>
          </button>
          <button type="button" className="side-link" title={sideCollapsed ? 'Learn' : undefined} onClick={() => navigate('/learn')}>
            <span aria-hidden="true">📚</span> <span className="side-label">Learn</span>
          </button>
          <button type="button" className="side-link" title={sideCollapsed ? 'Draw & Paint' : undefined} onClick={() => void createDrawing()}>
            <span aria-hidden="true">🎨</span> <span className="side-label">Draw & Paint</span>
          </button>
          <button type="button" className="side-link" title={sideCollapsed ? 'Video' : undefined} onClick={() => navigate('/video')}>
            <span aria-hidden="true">🎬</span> <span className="side-label">Open Video Studio</span>
          </button>
        </nav>
        <div className="side-foot">
          <ThemeToggle />
        </div>
      </aside>
      <div className="dash-body">
        <header className="dash-nav">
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
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => void createBlank('whiteboard')}
            disabled={busy}
          >
            {icons.plus} Blank whiteboard
          </button>
        </header>

        <main className="dash-main">
          <section className="hero" aria-labelledby="hero-title">
            <div className="hero-copy">
              <p className="eyebrow">Design · Present · Think together</p>
              <h1 id="hero-title">What will we create together?</h1>
              <form
                className="prompt"
                role="search"
                aria-label="Find a template"
                onSubmit={(e) => {
                  submitPrompt(e);
                  scrollTo(libraryRef.current);
                }}
              >
                <span className="dash-search-icon" aria-hidden="true">
                  {icons.search}
                </span>
                <input
                  type="text"
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="Try “retro”, “poster”, “pitch deck” or “roadmap”"
                  aria-label="What do you want to create?"
                  aria-describedby="prompt-help"
                  maxLength={100}
                />
                {prompt && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      setPrompt('');
                      setTemplateText('');
                    }}
                  >
                    Clear
                  </button>
                )}
                <button type="submit" className="btn btn-primary">
                  Find templates
                </button>
              </form>
              <p id="prompt-help" className="muted small">
                Searches the template library by name, topic and category. To have AI draft a
                project from a description instead, use Create with AI: you always see a preview
                first.
              </p>
              <div className="hero-actions">
                <button type="button" className="btn" onClick={() => setCopilotOpen(true)}>
                  {icons.sparkle} Create with AI
                </button>
                {resume && (
                  <Link to={`/board/${resume.id}`} className="btn btn-primary hero-resume">
                    Continue “{resume.title}”
                    <span className="hero-resume-when">
                      edited {formatRelative(resume.updatedAt) || 'recently'}
                    </span>
                  </Link>
                )}
              </div>
            </div>
          </section>

          {notice && (
            <div className="banner banner-error" role="alert">
              <span>{notice}</span>
              <button
                type="button"
                className="btn btn-sm btn-ghost"
                onClick={() => setNotice(null)}
              >
                Dismiss
              </button>
            </div>
          )}

          <section aria-labelledby="new-title" className="dash-section">
            <div className="section-head">
              <h2 id="new-title">Start creating</h2>
            </div>
            <ul className="new-grid">
              {EDITOR_LIST.map((editor) => (
                <li key={editor.kind} className="new-card">
                  <h3>{editor.label}</h3>
                  <p className="muted small">{editor.description}</p>
                  {editor.kind === 'design' && (
                    <label className="new-size">
                      <span className="small muted">Size</span>
                      <select
                        value={presetId}
                        onChange={(e) => setPresetId(e.target.value)}
                        aria-label="Design size"
                      >
                        {DESIGN_PRESETS.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.label} · {p.width} × {p.height}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button
                    type="button"
                    className="btn"
                    onClick={() => void createBlank(editor.kind)}
                    disabled={busy}
                  >
                    {icons.plus} New {editor.label.toLowerCase()}
                  </button>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="studios-title" className="dash-section">
            <div className="section-head">
              <h2 id="studios-title">Creative Studios</h2>
              <p className="muted small">Explore, create, animate, collaborate and learn.</p>
            </div>
            <ul className="new-grid">
              <li className="new-card">
                <h3>Play</h3>
                <p className="muted small">Create and play together in real time.</p>
                <button type="button" className="btn" onClick={() => navigate('/play')}>
                  Open Play
                </button>
              </li>
              <li className="new-card">
                <h3>Animate</h3>
                <p className="muted small">Bring your ideas to life with animation tools.</p>
                <button type="button" className="btn" onClick={() => void createAnimation()} disabled={busy}>
                  Create animation
                </button>
              </li>
              <li className="new-card">
                <h3>Learn</h3>
                <p className="muted small">Explore guided creative lessons and activities.</p>
                <button type="button" className="btn" onClick={() => navigate('/learn')}>
                  Start learning
                </button>
              </li>
              <li className="new-card">
                <h3>Draw &amp; Paint</h3>
                <p className="muted small">Sketch, paint and experiment with brushes.</p>
                <button type="button" className="btn" onClick={() => void createDrawing()} disabled={busy}>
                  Start drawing
                </button>
              </li>
              <li className="new-card">
                <h3>Video</h3>
                <p className="muted small">Create and arrange clips in your video workspace.</p>
                <button type="button" className="btn" onClick={() => navigate('/video')}>
                  Open Video
                </button>
              </li>
            </ul>
          </section>

          <section aria-labelledby="projects-title" className="dash-section" ref={recentRef}>
            <div className="section-head">
              <h2 id="projects-title">
                {searching ? `Results for “${query}”` : 'Recent projects'}
              </h2>
            </div>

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
                  Pick a template above or start a new whiteboard, design or presentation. Templates
                  are copied into your projects, so you can edit them freely.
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
                    <BoardCard key={board.id} board={board} onRename={rename} onDelete={remove} />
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
          <section aria-labelledby="library-title" className="dash-section" ref={libraryRef}>
            <div className="section-head">
              <h2 id="library-title">Template library</h2>
            </div>
            <CollectionStrip
              flagship
              title="Flagship templates"
              blurb="Our most polished starting points: gradients, artwork and real hierarchy, all editable."
              onOpen={(t) => void openCatalog(t)}
              opening={opening}
            />
            <CollectionStrip
              collection="cinematic-poster"
              blurb="Atmospheric film posters, built from editable shapes and text."
              onOpen={(t) => void openCatalog(t)}
              opening={opening}
            />
            <CollectionStrip
              collection="magazine-cover"
              blurb="Editorial covers with real hierarchy."
              onOpen={(t) => void openCatalog(t)}
              opening={opening}
            />
            <CollectionStrip
              collection="pitch-deck"
              blurb="Multi-slide decks you can reorder and rewrite."
              onOpen={(t) => void openCatalog(t)}
              opening={opening}
            />
            <TemplateLibrary
              externalQuery={templateText}
              onOpen={(t) => void openCatalog(t)}
              opening={opening}
            />
          </section>

          <section aria-labelledby="categories-title" className="dash-section">
            <div className="section-head">
              <h2 id="categories-title">Featured: browse by category</h2>
            </div>
            <ul className="category-grid">
              {CATEGORY_IDS.map((id) => {
                const info = categories.find((c) => c.id === id);
                const status = info?.status ?? 'coming-later';
                return (
                  <li key={id}>
                    <button
                      type="button"
                      className="category-tile"
                      aria-pressed={category === id}
                      onClick={() => {
                        setFavoritesOnly(false);
                        setCategory(category === id ? null : id);
                        scrollTo(templatesRef.current);
                      }}
                    >
                      <span className="category-name">{CATEGORY_LABELS[id]}</span>
                      <span className={`badge badge-${status}`}>{STATUS_LABEL[status]}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="templates-title" className="dash-section" ref={templatesRef}>
            <div className="section-head">
              <h2 id="templates-title">
                {favoritesOnly ? 'Favorite templates' : 'Featured templates'}
                <span className="muted small count" aria-live="polite">
                  {' '}
                  {results.length} {results.length === 1 ? 'template' : 'templates'}
                </span>
              </h2>
              <div className="filters">
                <label className="check">
                  <input
                    type="checkbox"
                    checked={availableOnly}
                    onChange={(e) => setAvailableOnly(e.target.checked)}
                  />
                  Ready to create
                </label>
                <label className="check">
                  <input
                    type="checkbox"
                    checked={favoritesOnly}
                    onChange={(e) => setFavoritesOnly(e.target.checked)}
                  />
                  Favorites only
                </label>
                {filtered && (
                  <button type="button" className="btn btn-sm" onClick={clearFilters}>
                    Clear filters
                  </button>
                )}
              </div>
            </div>
            {filtered && (
              <p className="muted small" role="status">
                Showing
                {templateText && <> results for “{templateText}”</>}
                {category && <> in {CATEGORY_LABELS[category]}</>}
                {availableOnly && <>, ready to create</>}
                {favoritesOnly && <>, favorites only</>}.
              </p>
            )}
            {selectedCategory && selectedCategory.status !== 'available' && (
              <p className="preview-note" role="note">
                {selectedCategory.status === 'coming-later'
                  ? `${CATEGORY_LABELS[selectedCategory.id]} aren’t available yet and there are no templates for them. They need an editor CollabSpace doesn’t have yet.`
                  : `${CATEGORY_LABELS[selectedCategory.id]} are preview only for now: you can look at the designs, but creating projects needs an editor that isn’t built yet.`}
              </p>
            )}

            {results.length === 0 ? (
              <div className="empty-state">
                <h3>
                  {favoritesOnly && favorites.size === 0 && !templateText && !category
                    ? 'No favorites yet'
                    : 'No templates match'}
                </h3>
                <p className="muted">
                  {favoritesOnly && favorites.size === 0
                    ? 'Star a template to keep it here. Favorites are saved in this browser only.'
                    : 'Try different words, another category, or clear the filters.'}
                </p>
                {filtered && (
                  <button type="button" className="btn" onClick={clearFilters}>
                    Clear filters
                  </button>
                )}
              </div>
            ) : (
              <ul className="template-grid">
                {results.map((t) => {
                  const compat = evaluateCompatibility(t, CURRENT_CAPABILITIES);
                  const fav = favorites.has(t.id);
                  return (
                    <li key={t.id} className="template-item">
                      <button
                        type="button"
                        className="card card-button"
                        onClick={() => openPreview(t.id)}
                        aria-label={`Preview ${t.title}`}
                      >
                        <TemplateThumbnail template={t} />
                        <span className="card-body">
                          <span className="card-title">{t.title}</span>
                          <span className="muted small">
                            {CATEGORY_LABELS[t.category]}
                            {t.page ? ` · ${t.page.label}` : ''}
                          </span>
                          <span className={`badge badge-${compat.status}`}>
                            {compat.status === 'available' ? 'Available' : 'Preview only'}
                          </span>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="fav-btn"
                        aria-pressed={fav}
                        aria-label={`${fav ? 'Remove' : 'Add'} ${t.title} ${fav ? 'from' : 'to'} favorites`}
                        onClick={() => toggleFavorite(t.id)}
                      >
                        {fav ? icons.starFilled : icons.star}
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </main>
      </div>

      <CopilotDialog open={copilotOpen} onClose={() => setCopilotOpen(false)} />
      <TemplatePreview
        template={previewTemplate}
        favorite={previewTemplate ? favorites.has(previewTemplate.id) : false}
        busy={busy}
        error={previewError}
        onClose={() => {
          setPreviewId(null);
          setCatalogTemplate(null);
          setPreviewError(null);
        }}
        onUse={(t) => void createFromTemplate(t)}
        onToggleFavorite={catalogTemplate ? undefined : toggleFavorite}
      />
    </div>
  );
}
