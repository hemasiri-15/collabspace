import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { BoardDoc } from '@collabspace/collaboration';
import type { BoardObject, BoardSummary } from '@collabspace/shared';
import { useBoardsApi } from '../api/BoardsApiContext';
import { AutosaveController } from '../persistence/autosave';
import { useBoardLoader } from '../persistence/useBoardLoader';
import { describeError } from '../persistence/useBoards';
import { EditableTitle } from '../components/EditableTitle';
import { SaveStatus } from '../components/SaveStatus';
import { BrandMark } from '../components/BrandMark';
import { ExportMenu } from '../components/ExportMenu';
import { icons } from '../components/icons';
import { Inspector } from '../components/Inspector';
import { ShortcutsDialog } from '../components/ShortcutsDialog';
import { TextEditorOverlay } from '../components/TextEditorOverlay';
import { ThemeToggle } from '../components/ThemeToggle';
import { ToolRail } from '../components/ToolRail';
import { ZoomControls } from '../components/ZoomControls';
import { EditorController } from '../canvas/editorController';
import { useEditorSession } from '../canvas/editorSession';
import { contentBounds } from '../canvas/geometry';
import { canvasPalettes } from '../canvas/palette';
import { useCanvas } from '../canvas/useCanvas';
import { ViewportStore } from '../canvas/viewportStore';
import { useBoardShortcuts } from '../hooks/useBoardShortcuts';
import { useEditorKeys } from '../hooks/useEditorKeys';
import { useCanRedo, useCanUndo, useDocVersion } from '../hooks/useHistory';
import { shortcutsToggled, toolSelected } from '../state/uiSlice';
import { useAppDispatch, useAppSelector } from '../state/store';
import { useTheme } from '../theme/ThemeContext';
import { downloadText } from './download';
import { exportBoardJson, exportBoardSvg, slugify } from './exporters';

/** Floating UI footprint: tool rail on the left, or toolbars along the bottom on small screens. */
function floatingUiInsets() {
  const compact = typeof matchMedia === 'function' && matchMedia('(max-width: 720px)').matches;
  return compact
    ? { top: 0, right: 0, bottom: 140, left: 0 }
    : { top: 0, right: 0, bottom: 0, left: 76 };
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
      // Keyed so a different board (or a reload) gets a fresh camera, controller and autosave.
      return <Editor key={state.board.id} board={state.board} doc={state.doc} onReload={reload} />;
  }
}

function Editor({
  board,
  doc,
  onReload,
}: {
  board: BoardSummary;
  doc: BoardDoc;
  onReload: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dispatch = useAppDispatch();
  const api = useBoardsApi();
  const { theme } = useTheme();
  const tool = useAppSelector((s) => s.ui.tool);
  const shortcutsOpen = useAppSelector((s) => s.ui.shortcutsOpen);
  const toolRef = useRef(tool);
  toolRef.current = tool;

  // The server's title; replaced by the server's answer after every rename.
  const [title, setTitle] = useState(board.title);
  const [notice, setNotice] = useState<string | null>(null);

  // Durable state lives on the server; `doc` is its in-memory Yjs form, and the autosave
  // controller is the only thing that writes it back. Created once per loaded board.
  const [autosave] = useState(
    () => new AutosaveController({ doc, boardId: board.id, revision: board.revision, api }),
  );
  useEffect(() => {
    autosave.start();
    return () => autosave.stop(); // unsaved edits get a final best-effort save
  }, [autosave]);
  const save = useSyncExternalStore(autosave.subscribe, autosave.getSnapshot);

  // Warn before closing the tab with unconfirmed edits; flush when the tab is hidden.
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (autosave.hasUnsavedChanges) e.preventDefault();
    };
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') void autosave.flush();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [autosave]);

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
    s.setInsets(floatingUiInsets());
    return s;
  });
  const [controller] = useState(
    () =>
      new EditorController({
        doc,
        viewport: store,
        getTool: () => toolRef.current,
        requestTool: (t) => dispatch(toolSelected(t)),
      }),
  );

  const palette = canvasPalettes[theme];
  useCanvas({ canvasRef, doc, store, controller, palette, tool });

  const fit = useCallback(() => {
    store.setInsets(floatingUiInsets());
    store.fit(contentBounds(doc.getObjects()));
  }, [store, doc]);
  useBoardShortcuts(store, fit);
  useEditorKeys(controller);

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

  const exportSvg = () =>
    downloadText(
      `${slugify(title)}.svg`,
      'image/svg+xml',
      exportBoardSvg(doc.getObjects(), { ink: palette.ink, background: palette.background }),
    );
  const exportJson = () =>
    downloadText(
      `${slugify(title)}.json`,
      'application/json',
      exportBoardJson(doc.getObjects(), { title: title }),
    );

  return (
    <div className="editor">
      <header className="topbar">
        <Link to="/" className="icon-btn" aria-label="Back to boards" title="Back to boards">
          {icons.back}
        </Link>
        <BrandMark size={24} />
        <EditableTitle title={title} onRename={rename} />
        <SaveStatus controller={autosave} />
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
        <ExportMenu onExportSvg={exportSvg} onExportJson={exportJson} />
        <button
          type="button"
          className="icon-btn"
          onClick={() => dispatch(shortcutsToggled(true))}
          aria-label="Keyboard shortcuts"
          title="Keyboard shortcuts (?)"
        >
          {icons.keyboard}
        </button>
        <ThemeToggle />
      </header>

      {notice && (
        <div className="banner banner-error" role="alert">
          <span>{notice}</span>
          <button type="button" className="btn btn-sm btn-ghost" onClick={() => setNotice(null)}>
            Dismiss
          </button>
        </div>
      )}
      {save.status === 'conflict' && (
        <div className="banner banner-error" role="alert">
          <span>{save.message}</span>
          <button type="button" className="btn btn-sm" onClick={() => void autosave.keepMine()}>
            Keep my version
          </button>
          <button type="button" className="btn btn-sm" onClick={onReload}>
            Load saved version
          </button>
        </div>
      )}
      {save.status === 'deleted' && (
        <div className="banner banner-error" role="alert">
          <span>{save.message} You can still export your work from the Export menu.</span>
          <Link to="/" className="btn btn-sm">
            Go to boards
          </Link>
        </div>
      )}
      {save.status === 'failed' && (
        <div className="banner banner-error" role="alert">
          <span>The server rejected this board: {save.message}</span>
        </div>
      )}

      <main className="stage">
        <canvas
          ref={canvasRef}
          className="board-canvas"
          role="img"
          aria-label={`${title} board canvas with ${doc.size} objects`}
        />
        <ToolRail active={tool} onSelect={(t) => dispatch(toolSelected(t))} />
        <ZoomControls store={store} onFit={fit} />
        <TextEditorOverlay controller={controller} store={store} ink={palette.ink} />
        {!session.editing && (
          <Inspector
            objects={selected}
            onPatch={(entries) => doc.updateMany(entries)}
            onArrange={(where) => controller.arrange(where)}
            onDuplicate={() => controller.duplicateSelection()}
            onDelete={() => controller.deleteSelection()}
          />
        )}
        {doc.size === 0 && !session.editing && (
          <div className="empty-hint">
            <h2>A blank canvas</h2>
            <p>Pick a tool on the left and drag to draw. Press ? for shortcuts.</p>
          </div>
        )}
      </main>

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
