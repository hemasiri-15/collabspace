import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { CollabClient, type BoardDoc } from '@collabspace/collaboration';
import { contrastInk, type BoardObject, type BoardSummary } from '@collabspace/shared';
import { useBoardsApi } from '../api/BoardsApiContext';
import { loadDisplayName, useSocketFactory } from '../collab/RealtimeContext';
import { useCollabSnapshot } from '../collab/useCollab';
import { AiAssistant } from '../components/AiAssistant';
import { Participants, ShareMenu, SyncStatus } from '../components/CollabBar';
import { RemoteCursors } from '../components/RemoteCursors';
import { screenToWorld, visibleWorldRect } from '../canvas/viewport';
import { readImageFile } from './imageImport';
import { useBoardLoader } from '../persistence/useBoardLoader';
import { describeError } from '../persistence/useBoards';
import { EditableTitle } from '../components/EditableTitle';
import { BrandMark } from '../components/BrandMark';
import { ExportMenu, type ExportItem } from '../components/ExportMenu';
import { PageInspector } from '../components/PageInspector';
import { SlideStrip } from '../components/SlideStrip';
import { BrushPanel } from '../components/BrushPanel';
import { AnimateDock } from '../components/AnimateDock';
import { DEFAULT_ONION, ghostFrames, type OnionSettings } from '../animate/onion';
import { EDITORS, projectPath } from '../editors/registry';
import { ProjectPicker } from '../components/ProjectPicker';
import { configureProjectPreviews, refreshProjectPreviews } from '../canvas/projectPreviews';
import { createProjectLoader } from './projectPreviewLoader';
import { freeCardSpot } from './workspacePlacement';
import { usePage, useSlideIds } from '../hooks/useDeck';
import { fitTarget } from '../canvas/pageView';
import { icons } from '../components/icons';
import { Inspector } from '../components/Inspector';
import { ShortcutsDialog } from '../components/ShortcutsDialog';
import { TextEditorOverlay } from '../components/TextEditorOverlay';
import { PaletteMenu } from '../components/PaletteMenu';
import { ThemeToggle } from '../components/ThemeToggle';
import { ToolRail } from '../components/ToolRail';
import { ZoomControls } from '../components/ZoomControls';
import { EditorController } from '../canvas/editorController';
import { useEditorSession } from '../canvas/editorSession';
import { canvasPalettes } from '../canvas/palette';
import { useCanvas } from '../canvas/useCanvas';
import { ViewportStore } from '../canvas/viewportStore';
import { useBoardShortcuts } from '../hooks/useBoardShortcuts';
import { useEditorKeys } from '../hooks/useEditorKeys';
import { useClipboard } from '../hooks/useClipboard';
import { useCanRedo, useCanUndo, useDocVersion } from '../hooks/useHistory';
import { shortcutsToggled, toolSelected } from '../state/uiSlice';
import { useAppDispatch, useAppSelector } from '../state/store';
import { getPalette, paletteSwatches, styleDefaults } from '../theme/palettes';
import { useTheme } from '../theme/ThemeContext';
import { downloadBlob, downloadText } from './download';
import { exportBoardPng } from './pngExport';
import { exportDeckPdf, exportPagePng } from './pageExport';
import { LayersPanel } from '../components/LayersPanel';
import { AssetLibrary } from '../components/AssetLibrary';
import { exportBoardJson, exportBoardSvg, slugify } from './exporters';

/** Floating UI footprint: tool rail on the left, or toolbars along the bottom on small screens. */
function floatingUiInsets(slides = false) {
  const compact = typeof matchMedia === 'function' && matchMedia('(max-width: 720px)').matches;
  // A deck also has its slide list: a column on the left, or a row along the top on small screens.
  return compact
    ? { top: slides ? 120 : 0, right: 0, bottom: 140, left: 0 }
    : { top: 0, right: 0, bottom: 0, left: slides ? 76 + 196 : 76 };
}

export function BoardPage() {
  const { boardId = '' } = useParams();
  const { state, reload } = useBoardLoader(boardId);

  switch (state.status) {
    case 'loading':
      return (
        <div className="center-page" role="status">
          <BrandMark size={40} />
          <p className="muted">Loading board…</p>
        </div>
      );
    case 'not-found':
      return <BoardNotFound />;
    case 'unreadable':
      return (
        <BoardProblem
          title="This board can't be opened"
          message={state.message}
          onRetry={reload}
          retryLabel="Try again"
        />
      );
    case 'error':
      return (
        <BoardProblem
          title={state.offline ? 'Server unavailable' : "Couldn't load the board"}
          message={state.message}
          onRetry={reload}
          retryLabel="Retry"
        />
      );
    case 'ready':
      // Keyed so a different board (or a reload) gets a fresh camera, controller and live connection.
      return <Editor key={state.board.id} board={state.board} doc={state.doc} />;
  }
}

function Editor({ board, doc }: { board: BoardSummary; doc: BoardDoc }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dispatch = useAppDispatch();
  const api = useBoardsApi();
  const { theme, palette: paletteId } = useTheme();
  const themeRef = useRef(theme);
  themeRef.current = theme;
  const def = EDITORS[board.kind];
  const isDeck = def.structure === 'slides';
  const isWorkspace = board.kind === 'workspace';
  const navigate = useNavigate();
  const [pickerOpen, setPickerOpen] = useState(false);
  const hasPage = def.structure !== 'infinite-canvas';
  const tool = useAppSelector((s) => s.ui.tool);
  const shortcutsOpen = useAppSelector((s) => s.ui.shortcutsOpen);
  const toolRef = useRef(tool);
  toolRef.current = tool;

  // The server's title; replaced by the server's answer after every rename.
  const [title, setTitle] = useState(board.title);
  const [notice, setNotice] = useState<string | null>(null);
  const [layersOpen, setLayersOpen] = useState(false);
  const [assetsOpen, setAssetsOpen] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const animate = isDeck && searchParams.has('animate');
  const startedDrawing = useRef(false);

  useEffect(() => {
    if (startedDrawing.current || !searchParams.has('draw')) return;
    startedDrawing.current = true;
    dispatch(toolSelected('pen'));
  }, [searchParams, dispatch]);

  const [onion, setOnion] = useState<OnionSettings>({
    ...DEFAULT_ONION,
    enabled: true,
  });

  // A deck edits one slide at a time: scope the document to the first before anything reads it.
  const [activeSlide, setActiveSlide] = useState<string | null>(() => {
    if (!isDeck) return null;
    const first = doc.getSlideIds()[0] ?? null;
    doc.setActiveSlide(first);
    return first;
  });
  const lastSlideIndex = useRef(0);
  const page = usePage(doc);
  const slideIds = useSlideIds(doc);

  // The live connection is the only thing that writes the document to the server.
  const createSocket = useSocketFactory();
  const [collab] = useState(
    () =>
      new CollabClient({
        doc,
        boardId: board.id,
        socket: createSocket(),
        displayName: loadDisplayName(),
      }),
  );
  useEffect(() => {
    collab.start();
    return () => collab.stop();
  }, [collab]);
  const live = useCollabSnapshot(collab);
  useEffect(() => {
    if (live.title) setTitle(live.title); // remote renames
  }, [live.title]);

  // Warn before closing the tab while edits are not yet confirmed durable.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (collab.hasUnsavedChanges) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [collab]);

  const rename = async (next: string) => {
    setNotice(null);
    try {
      const updated = await api.rename(board.id, next);
      setTitle(updated.title);
    } catch (err) {
      setNotice(`Could not rename the board. ${describeError(err)}`);
      throw err;
    }
  };

  const [store] = useState(() => {
    const s = new ViewportStore();
    s.setInsets(floatingUiInsets(isDeck));
    return s;
  });
  const paletteRef = useRef(paletteId);
  paletteRef.current = paletteId;
  const [controller] = useState(
    () =>
      new EditorController({
        doc,
        viewport: store,
        getTool: () => toolRef.current,
        requestTool: (t) => dispatch(toolSelected(t)),
        // Read when an object is created, so a palette change affects new objects only.
        getStyle: () => styleDefaults(getPalette(paletteRef.current)),
        onOpenProject: (id) => navigate(projectPath(id)),
      }),
  );

  const palette = canvasPalettes[theme];
  const docVersion = useDocVersion(doc);
  const ghosts = useMemo(
    () => (animate ? ghostFrames(doc, slideIds, activeSlide, onion) : undefined),
    // The document version covers edits to the neighbouring frames.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [animate, doc, slideIds, activeSlide, onion, docVersion],
  );
  useCanvas({ canvasRef, doc, store, controller, palette, tool, ...(ghosts && { ghosts }) });

  const fit = useCallback(() => {
    store.setInsets(floatingUiInsets(isDeck));
    store.fit(fitTarget(doc));
  }, [store, doc, isDeck]);
  useBoardShortcuts(store, fit);
  useEditorKeys(controller);
  useClipboard(controller, setNotice);

  const version = useDocVersion(doc);
  const session = useEditorSession(controller.session);
  const canUndo = useCanUndo(doc);
  const canRedo = useCanRedo(doc);
  const selected = useMemo(
    () => session.selectedIds.map((id) => doc.getObject(id)).filter((o): o is BoardObject => !!o),
    // `version` invalidates this when a selected object's fields change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [doc, session, version],
  );

  useEffect(() => {
    const push = () => collab.setSelection(controller.session.getSnapshot().selectedIds);
    return controller.session.subscribe(push);
  }, [collab, controller]);

  const onStagePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const w = screenToWorld(store.get(), { x: e.clientX - r.left, y: e.clientY - r.top });
    collab.setCursor(isDeck && activeSlide ? { ...w, slide: activeSlide } : w);
  };

  // ---- slides (presentations only)
  const selectSlide = useCallback(
    (id: string) => {
      if (controller.session.getSnapshot().editing) controller.commitEdit();
      controller.cancelGesture();
      controller.session.clear();
      doc.setActiveSlide(id);
      setActiveSlide(id);
    },
    [controller, doc],
  );
  useEffect(() => {
    if (!isDeck || slideIds.length === 0) return;
    const at = activeSlide ? slideIds.indexOf(activeSlide) : -1;
    if (at >= 0) {
      lastSlideIndex.current = at;
      return;
    }
    // The slide we were on is gone (deleted here, undone, or removed by a collaborator).
    selectSlide(slideIds[Math.min(lastSlideIndex.current, slideIds.length - 1)]!);
  }, [isDeck, slideIds, activeSlide, selectSlide]);

  const guard = (work: () => void) => {
    setNotice(null);
    try {
      work();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'That could not be done.');
    }
  };
  /** Add a picked picture at the centre of the view, as one undo step, and select it. */
  const insertImage = async (file: File) => {
    setNotice(null);
    try {
      const img = await readImageFile(file);
      const view = visibleWorldRect(store.get(), store.getSize());
      const target = Math.min(480, Math.max(80, view.width * 0.5), Math.max(80, view.height * 0.6));
      const k = target / Math.max(img.width, img.height);
      const width = Math.round(img.width * k);
      const height = Math.round(img.height * k);
      guard(() => {
        const created = doc.add({
          type: 'image',
          x: Math.round(view.x + view.width / 2 - width / 2),
          y: Math.round(view.y + view.height / 2 - height / 2),
          width,
          height,
          src: img.src,
          alt: img.alt,
        });
        controller.session.select([created.id]);
      });
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'That picture could not be added.');
    }
  };
  /** Place a project on the workspace as a linked preview card, centred in view, one undo step. */
  const addProject = (project: BoardSummary) => {
    setPickerOpen(false);
    guard(() => {
      const view = visibleWorldRect(store.get(), store.getSize());
      const width = Math.round(Math.min(560, Math.max(240, view.width * 0.4)));
      const height = Math.round(width * 0.75);
      const spot = freeCardSpot(doc.getObjects(), {
        x: Math.round(view.x + view.width / 2 - width / 2),
        y: Math.round(view.y + view.height / 2 - height / 2),
        width,
        height,
      });
      const created = doc.add({
        type: 'projectRef',
        x: spot.x,
        y: spot.y,
        width,
        height,
        boardId: project.id,
        title: project.title,
        projectKind: project.kind,
      });
      controller.session.select([created.id]);
    });
  };
  // A workspace reads other projects through the same API as the dashboard. Linked previews only.
  useEffect(() => {
    if (!isWorkspace) return;
    configureProjectPreviews(createProjectLoader(api, () => themeRef.current));
    return () => configureProjectPreviews(null);
  }, [isWorkspace, api]);
  const slideIndex = activeSlide ? slideIds.indexOf(activeSlide) : -1;
  const addSlide = () =>
    guard(() => selectSlide(doc.addSlide(activeSlide ? { after: activeSlide } : {})));
  const duplicateSlide = () =>
    guard(() => activeSlide && selectSlide(doc.duplicateSlide(activeSlide)));
  const deleteSlide = () => guard(() => activeSlide && doc.deleteSlide(activeSlide));
  const moveSlide = (delta: -1 | 1) =>
    guard(() => activeSlide && doc.moveSlide(activeSlide, slideIndex + delta));

  const ink = page ? contrastInk(page.background) : palette.ink;
  const fileBase = slugify(title);
  const run = async (what: string, work: () => Promise<void> | void) => {
    setNotice(null);
    try {
      await work();
    } catch (err) {
      setNotice(
        `Could not export ${what}. ${err instanceof Error ? err.message : 'Unknown error.'}`,
      );
    }
  };

  const exportItems: ExportItem[] = [];
  if (!hasPage) {
    exportItems.push(
      {
        id: 'png',
        label: 'Export as PNG',
        onSelect: () =>
          void run('the image', async () => {
            const { blob } = await exportBoardPng(doc.getObjects(), {
              ink: palette.ink,
              background: palette.background,
            });
            downloadBlob(`${fileBase}.png`, blob);
          }),
      },
      {
        id: 'svg',
        label: 'Export as SVG',
        onSelect: () =>
          downloadText(
            `${fileBase}.svg`,
            'image/svg+xml',
            exportBoardSvg(doc.getObjects(), { ink: palette.ink, background: palette.background }),
          ),
      },
      {
        id: 'json',
        label: 'Export as JSON',
        onSelect: () =>
          downloadText(
            `${fileBase}.json`,
            'application/json',
            exportBoardJson(doc.getObjects(), { title }),
          ),
      },
    );
  } else if (page) {
    const pngItem = (scale: number, label: string, suffix: string): ExportItem => ({
      id: `png${scale}`,
      label,
      onSelect: () =>
        void run('the image', async () => {
          const { blob } = await exportPagePng(doc.getObjects(), page, scale);
          downloadBlob(`${fileBase}${suffix}.png`, blob);
        }),
    });
    if (isDeck) {
      exportItems.push({
        id: 'pdf',
        label: 'Export all slides as PDF',
        onSelect: () =>
          void run('the PDF', async () => {
            const blob = await exportDeckPdf(
              slideIds.map((id) => ({ objects: doc.getObjectsForSlide(id) })),
              page,
            );
            downloadBlob(`${fileBase}.pdf`, blob);
          }),
      });
    }
    exportItems.push(
      pngItem(1, isDeck ? 'Export this slide as PNG' : 'Export as PNG', ''),
      ...(isDeck ? [] : [pngItem(2, 'Export as PNG (2×)', '@2x')]),
      {
        id: 'svg',
        label: isDeck ? 'Export this slide as SVG' : 'Export as SVG',
        onSelect: () =>
          downloadText(
            `${fileBase}.svg`,
            'image/svg+xml',
            exportBoardSvg(doc.getObjects(), { ink: palette.ink, page }),
          ),
      },
      {
        id: 'json',
        label: isDeck ? 'Export deck as JSON' : 'Export as JSON',
        onSelect: () =>
          downloadText(
            `${fileBase}.json`,
            'application/json',
            isDeck
              ? exportBoardJson([], {
                  title,
                  page,
                  slides: slideIds.map((id) => ({ id, objects: doc.getObjectsForSlide(id) })),
                })
              : exportBoardJson(doc.getObjects(), { title, page }),
          ),
      },
    );
  }

  return (
    <div className="editor">
      <header className="topbar">
        <Link to="/" className="icon-btn" aria-label="Back to boards" title="Back to boards">
          {icons.back}
        </Link>
        <BrandMark size={24} />
        <EditableTitle title={title} onRename={rename} />
        <span className="kind-badge" title={def.description}>
          {def.label}
        </span>
        <SyncStatus collab={collab} />
        <div className="topbar-spacer" />
        <button
          type="button"
          className="icon-btn"
          onClick={() => controller.undo()}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo (Ctrl/⌘+Z)"
        >
          {icons.undo}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => controller.redo()}
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo (Ctrl/⌘+Shift+Z)"
        >
          {icons.redo}
        </button>
        <Participants collab={collab} />
        {isDeck && (
          <button
            type="button"
            className="btn btn-sm btn-ghost"
            aria-pressed={animate}
            onClick={() => {
              const next = new URLSearchParams(searchParams);
              if (animate) next.delete('animate');
              else next.set('animate', '');
              setSearchParams(next, { replace: true });
            }}
            title="Treat the slides as animation frames"
          >
            Animate
          </button>
        )}
        <ExportMenu
          items={exportItems}
          label={def.kind === 'whiteboard' ? 'Export board' : `Export ${def.label.toLowerCase()}`}
        />
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            setAssetsOpen((o) => !o);
            setLayersOpen(false);
          }}
          aria-label="Assets"
          aria-pressed={assetsOpen}
          title="Assets"
        >
          {icons.assets}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => {
            setLayersOpen((o) => !o);
            setAssetsOpen(false);
          }}
          aria-label="Layers"
          aria-pressed={layersOpen}
          title="Layers"
        >
          {icons.layers}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setAiOpen((o) => !o)}
          aria-label="AI assistant"
          aria-pressed={aiOpen}
          title="AI assistant"
        >
          {icons.sparkle}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => dispatch(shortcutsToggled(true))}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
        >
          {icons.keyboard}
        </button>
        <PaletteMenu />
        <ThemeToggle />
        <ShareMenu boardId={board.id} />
      </header>

      {notice && (
        <div className="banner banner-error" role="alert">
          <span>{notice}</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}
      {(live.connection === 'deleted' || live.connection === 'not-found') && (
        <div className="banner banner-error" role="alert">
          <span>
            {live.message ?? 'This board was deleted.'} You can still export your work from the
            Export menu.
          </span>
          <Link to="/" className="btn btn-sm">
            Go to boards
          </Link>
        </div>
      )}
      {live.connection === 'denied' && (
        <div className="banner banner-error" role="alert">
          <span>{live.message ?? "You don't have access to edit this board."}</span>
        </div>
      )}
      {live.connection === 'error' && (
        <div className="banner banner-error" role="alert">
          <span>{live.message ?? 'The live connection to this board failed.'}</span>
        </div>
      )}

      <main
        className={`stage${isDeck ? ' stage-deck' : ''}`}
        onPointerMove={onStagePointerMove}
        onPointerLeave={() => collab.setCursor(null)}
      >
        <canvas
          ref={canvasRef}
          className="board-canvas"
          role="img"
          aria-label={`${title} board canvas with ${doc.getObjects().length} objects${isDeck && slideIndex >= 0 ? ` (slide ${slideIndex + 1} of ${slideIds.length})` : ''}`}
        />
        <RemoteCursors collab={collab} store={store} doc={doc} />
        {aiOpen && (
          <AiAssistant
            doc={doc}
            kind={board.kind === 'workspace' ? 'whiteboard' : board.kind}
            selected={selected}
            onClose={() => setAiOpen(false)}
          />
        )}
        {layersOpen && (
          <LayersPanel doc={doc} controller={controller} onClose={() => setLayersOpen(false)} />
        )}
        {assetsOpen && (
          <AssetLibrary
            onInsert={(objects) => {
              const res = controller.insertAssets(objects);
              return res.ok
                ? { ok: true }
                : { ok: false, message: res.message ?? 'Could not add that asset.' };
            }}
            onClose={() => setAssetsOpen(false)}
          />
        )}
        {isDeck && page && (
          <SlideStrip
            doc={doc}
            page={page}
            slideIds={slideIds}
            active={activeSlide}
            onSelect={selectSlide}
            onAdd={addSlide}
            onDuplicate={duplicateSlide}
            onDelete={deleteSlide}
            onMove={moveSlide}
          />
        )}
        {animate && page && (
          <AnimateDock
            doc={doc}
            page={page}
            slideIds={slideIds}
            active={activeSlide}
            onSelect={selectSlide}
            onError={(m) => setNotice(m)}
            onion={onion}
            onOnion={setOnion}
            title={title}
          />
        )}
        {tool === 'pen' && <BrushPanel controller={controller} />}
        <ToolRail
          active={tool}
          onSelect={(t) => dispatch(toolSelected(t))}
          onInsertImage={(file) => void insertImage(file)}
          {...(isWorkspace && { onAddProject: () => setPickerOpen(true) })}
        />
        <ZoomControls store={store} onFit={fit} />
        <TextEditorOverlay controller={controller} store={store} ink={ink} />
        {!session.editing && (
          <Inspector
            objects={selected}
            onPatch={(entries) => controller.patch(entries)}
            onLock={() => controller.toggleLock()}
            onGroup={() => controller.group()}
            onUngroup={() => controller.ungroup()}
            onSliderStart={() => doc.beginGesture()}
            onSliderEnd={() => doc.endGesture()}
            onArrange={(where) => controller.arrange(where)}
            onDuplicate={() => controller.duplicateSelection()}
            onDelete={() => controller.deleteSelection()}
            onAlign={(edge) => controller.align(edge)}
            onDistribute={(axis) => controller.distribute(axis)}
            swatches={paletteSwatches(getPalette(paletteId))}
            {...(isWorkspace && {
              onOpenProject: (id: string) => navigate(projectPath(id)),
              onRefreshPreview: (id: string) => refreshProjectPreviews([id]),
            })}
          />
        )}
        {hasPage && page && !session.editing && selected.length === 0 && (
          <PageInspector
            page={page}
            sizeLocked={isDeck}
            onChange={(next) => guard(() => doc.setPage(next))}
          />
        )}
        {doc.getObjects().length === 0 && !session.editing && (
          <div className="empty-hint">
            <h2>
              {isDeck
                ? 'This slide is empty'
                : hasPage
                  ? 'An empty page'
                  : isWorkspace
                    ? 'An empty workspace'
                    : 'A blank canvas'}
            </h2>
            <p>
              {isWorkspace
                ? 'Use Add project in the toolbar to place your projects side by side. Press ? for shortcuts.'
                : 'Pick a tool on the left and drag to draw. Press ? for shortcuts.'}
            </p>
          </div>
        )}
      </main>

      {isWorkspace && (
        <ProjectPicker
          open={pickerOpen}
          excludeId={board.id}
          onPick={addProject}
          onClose={() => setPickerOpen(false)}
        />
      )}
      <ShortcutsDialog open={shortcutsOpen} onClose={() => dispatch(shortcutsToggled(false))} />
    </div>
  );
}

function BoardProblem({
  title,
  message,
  onRetry,
  retryLabel,
}: {
  title: string;
  message: string;
  onRetry: () => void;
  retryLabel: string;
}) {
  return (
    <div className="center-page" role="alert">
      <BrandMark size={40} />
      <h1>{title}</h1>
      <p className="muted">{message}</p>
      <div className="row">
        <button type="button" className="btn btn-primary" onClick={onRetry}>
          {retryLabel}
        </button>
        <Link to="/" className="btn">
          Back to boards
        </Link>
      </div>
    </div>
  );
}

function BoardNotFound() {
  return (
    <div className="center-page">
      <BrandMark size={40} />
      <h1>Board not found</h1>
      <p className="muted">That board doesn't exist or you don't have access.</p>
      <Link to="/" className="btn btn-primary">
        Back to boards
      </Link>
    </div>
  );
}
