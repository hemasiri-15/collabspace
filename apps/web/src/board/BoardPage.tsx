import { useCallback, useMemo, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BoardDoc } from '@collabspace/collaboration';
import type { BoardObject } from '@collabspace/shared';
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
import { findBoard, type SampleBoard } from './sampleBoards';

/** Floating UI footprint: tool rail on the left, or toolbars along the bottom on small screens. */
function floatingUiInsets() {
  const compact = typeof matchMedia === 'function' && matchMedia('(max-width: 720px)').matches;
  return compact
    ? { top: 0, right: 0, bottom: 140, left: 0 }
    : { top: 0, right: 0, bottom: 0, left: 76 };
}

export function BoardPage() {
  const { boardId = '' } = useParams();
  const sample = findBoard(boardId);
  if (!sample) return <BoardNotFound />;
  // Keyed so switching boards creates a fresh document, camera and controller.
  return <Editor key={sample.id} sample={sample} />;
}

function Editor({ sample }: { sample: SampleBoard }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const dispatch = useAppDispatch();
  const { theme } = useTheme();
  const tool = useAppSelector((s) => s.ui.tool);
  const shortcutsOpen = useAppSelector((s) => s.ui.shortcutsOpen);
  const toolRef = useRef(tool);
  toolRef.current = tool;

  // The editor owns the document, camera and controller; children receive them as props (state
  // lifted here). Not destroyed on unmount: StrictMode re-runs effects, and nothing here holds
  // timers or sockets.
  const [doc] = useState(() => {
    const d = new BoardDoc();
    sample.build(d);
    d.clearHistory();
    return d;
  });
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
      `${slugify(sample.title)}.svg`,
      'image/svg+xml',
      exportBoardSvg(doc.getObjects(), { ink: palette.ink, background: palette.background }),
    );
  const exportJson = () =>
    downloadText(
      `${slugify(sample.title)}.json`,
      'application/json',
      exportBoardJson(doc.getObjects(), { title: sample.title }),
    );

  return (
    <div className="editor">
      <header className="topbar">
        <Link to="/" className="icon-btn" aria-label="Back to boards" title="Back to boards">
          {icons.back}
        </Link>
        <BrandMark size={24} />
        <h1 className="board-title">{sample.title}</h1>
        <span
          className="status-badge"
          role="status"
          title="Collaboration and saving arrive in later stages"
        >
          <span className="status-dot" aria-hidden="true" />
          Local only · not saved
        </span>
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

      <main className="stage">
        <canvas
          ref={canvasRef}
          className="board-canvas"
          role="img"
          aria-label={`${sample.title} board canvas with ${doc.size} objects`}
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
