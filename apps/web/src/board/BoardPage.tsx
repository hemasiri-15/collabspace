import { useCallback, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BoardDoc } from '@collabspace/collaboration';
import { BrandMark } from '../components/BrandMark';
import { icons } from '../components/icons';
import { ShortcutsDialog } from '../components/ShortcutsDialog';
import { ThemeToggle } from '../components/ThemeToggle';
import { ToolRail } from '../components/ToolRail';
import { ZoomControls } from '../components/ZoomControls';
import { contentBounds } from '../canvas/geometry';
import { canvasPalettes } from '../canvas/palette';
import { useCanvas } from '../canvas/useCanvas';
import { ViewportStore } from '../canvas/viewportStore';
import { useBoardShortcuts } from '../hooks/useBoardShortcuts';
import { shortcutsToggled, toolSelected } from '../state/uiSlice';
import { useAppDispatch, useAppSelector } from '../state/store';
import { useTheme } from '../theme/ThemeContext';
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
  // Keyed so switching boards creates a fresh document and camera.
  return <Editor key={sample.id} sample={sample} />;
}

function Editor({ sample }: { sample: SampleBoard }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  // The editor owns the document and camera; children receive them as props (state lifted here).
  // Not destroyed on unmount: StrictMode re-runs effects, and nothing here holds timers or sockets.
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

  const { theme } = useTheme();
  const dispatch = useAppDispatch();
  const tool = useAppSelector((s) => s.ui.tool);
  const shortcutsOpen = useAppSelector((s) => s.ui.shortcutsOpen);

  useCanvas({
    canvasRef,
    doc,
    store,
    palette: canvasPalettes[theme],
    panWithPrimary: tool === 'hand',
  });

  const fit = useCallback(() => {
    store.setInsets(floatingUiInsets());
    store.fit(contentBounds(doc.getObjects()));
  }, [store, doc]);
  useBoardShortcuts(store, fit);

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
        {doc.size === 0 && (
          <div className="empty-hint">
            <h2>A blank canvas</h2>
            <p>Drawing tools arrive in the next stage. Pan and zoom already work.</p>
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
