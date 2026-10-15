import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { CollabClient, type BoardDoc } from '@collabspace/collaboration';
import type { BoardObject, BoardSummary } from '@collabspace/shared';
import { useBoardsApi } from '../api/BoardsApiContext';
import { loadDisplayName, useSocketFactory } from '../collab/RealtimeContext';
import { useCollabSnapshot } from '../collab/useCollab';
import { Participants, ShareMenu, SyncStatus } from '../components/CollabBar';
import { RemoteCursors } from '../components/RemoteCursors';
import { screenToWorld } from '../canvas/viewport';
import { useBoardLoader } from '../persistence/useBoardLoader';
import { describeError } from '../persistence/useBoards';
import { EditableTitle } from '../components/EditableTitle';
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
import { downloadBlob, downloadText } from './download';
import { exportBoardPng } from './pngExport';
import { LayersPanel } from '../components/LayersPanel';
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
      // Keyed so a different board (or a reload) gets a fresh camera, controller and live connection.
      return <Editor key={state.board.id} board={state.board} doc={state.doc} />;
  }
}

function Editor({ board, doc }: { board: BoardSummary; doc: BoardDoc }) {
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
  const [layersOpen, setLayersOpen] = useState(false);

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

  useEffect(() => {
    const push = () => collab.setSelection(controller.session.getSnapshot().selectedIds);
    return controller.session.subscribe(push);
  }, [collab, controller]);

  const onStagePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const w = screenToWorld(store.get(), { x: e.clientX - r.left, y: e.clientY - r.top });
    collab.setCursor(w);
  };

  const exportPng = async () => {
    setNotice(null);

    try {
      const { blob } = await exportBoardPng(doc.getObjects(), {
        ink: palette.ink,
        background: palette.background,
      });

      downloadBlob(`${slugify(title)}.png`, blob);
    } catch (err) {
      setNotice(
        `Could not export the image. ${err instanceof Error ? err.message : 'Unknown error.'}`,
      );
    }
  };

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

        <ExportMenu
          onExportSvg={exportSvg}
          onExportJson={exportJson}
          onExportPng={() => void exportPng()}
        />

        <button
          type="button"
          className="icon-btn"
          onClick={() => setLayersOpen((o) => !o)}
          aria-label="Layers"
          aria-pressed={layersOpen}
          title="Layers"
        >
          {icons.layers}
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
        className="stage"
        onPointerMove={onStagePointerMove}
        onPointerLeave={() => collab.setCursor(null)}
      >
        <canvas
          ref={canvasRef}
          className="board-canvas"
          role="img"
          aria-label={`${title} board canvas with ${doc.size} objects`}
        />

        <RemoteCursors collab={collab} store={store} doc={doc} />
        {layersOpen && (
          <LayersPanel doc={doc} controller={controller} onClose={() => setLayersOpen(false)} />
        )}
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
            onAlign={(edge) => controller.align(edge)}
            onDistribute={(axis) => controller.distribute(axis)}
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
