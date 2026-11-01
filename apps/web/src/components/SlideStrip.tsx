import { useEffect, useRef, useState } from 'react';
import type { BoardDoc } from '@collabspace/collaboration';
import { contrastInk, type PageSpec } from '@collabspace/shared';
import { canvasPalettes } from '../canvas/palette';
import { onImageLoaded } from '../canvas/imageCache';
import { renderScene } from '../canvas/renderer';
import { useDocVersion } from '../hooks/useHistory';
import { useTheme } from '../theme/ThemeContext';
import { icons } from './icons';

interface Props {
  doc: BoardDoc;
  page: PageSpec;
  slideIds: readonly string[];
  active: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (delta: -1 | 1) => void;
}

const THUMB_W = 160;

/** One slide, drawn by the editor's own renderer. Redrawn (coalesced) when the document changes. */
function SlideThumb({ doc, slideId, page }: { doc: BoardDoc; slideId: string; page: PageSpec }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const version = useDocVersion(doc);
  const { theme } = useTheme();
  const height = Math.round((THUMB_W * page.height) / page.width);
  const [imageTick, setImageTick] = useState(0);
  useEffect(() => onImageLoaded(() => setImageTick((n) => n + 1)), []);

  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      const canvas = ref.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      canvas.width = THUMB_W * dpr;
      canvas.height = height * dpr;
      const zoom = THUMB_W / page.width;
      renderScene(ctx, {
        size: { width: THUMB_W, height },
        dpr,
        viewport: { x: 0, y: 0, zoom },
        objects: doc.getObjectsForSlide(slideId),
        palette: {
          ...canvasPalettes[theme],
          background: page.background,
          dot: 'rgba(0,0,0,0)',
          dotMajor: 'rgba(0,0,0,0)',
          ink: contrastInk(page.background),
        },
      });
    });
    return () => cancelAnimationFrame(raf);
  }, [doc, slideId, page, version, theme, height, imageTick]);

  return (
    <canvas
      ref={ref}
      className="slide-thumb"
      aria-hidden="true"
      style={{ width: THUMB_W, aspectRatio: `${page.width} / ${page.height}` }}
    />
  );
}

/** The slide list: select, add, duplicate, delete and reorder. Every control is a real button. */
export function SlideStrip({
  doc,
  page,
  slideIds,
  active,
  onSelect,
  onAdd,
  onDuplicate,
  onDelete,
  onMove,
}: Props) {
  const index = active ? slideIds.indexOf(active) : -1;
  return (
    <nav className="slide-strip" aria-label="Slides">
      <div className="slide-tools" role="toolbar" aria-label="Slide actions">
        <button
          type="button"
          className="icon-btn"
          onClick={onAdd}
          aria-label="Add slide"
          title="Add slide"
        >
          {icons.plus}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onDuplicate}
          disabled={index < 0}
          aria-label="Duplicate slide"
          title="Duplicate slide"
        >
          {icons.duplicate}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => onMove(-1)}
          disabled={index <= 0}
          aria-label="Move slide up"
          title="Move slide up"
        >
          {icons.moveUp}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => onMove(1)}
          disabled={index < 0 || index >= slideIds.length - 1}
          aria-label="Move slide down"
          title="Move slide down"
        >
          {icons.moveDown}
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={onDelete}
          disabled={slideIds.length <= 1 || index < 0}
          aria-label="Delete slide"
          title={slideIds.length <= 1 ? 'A deck needs at least one slide' : 'Delete slide'}
        >
          {icons.trash}
        </button>
      </div>
      <ol className="slide-list">
        {slideIds.map((id, i) => (
          <li key={id}>
            <button
              type="button"
              className="slide-item"
              aria-current={id === active ? 'true' : undefined}
              aria-label={`Slide ${i + 1} of ${slideIds.length}`}
              onClick={() => onSelect(id)}
            >
              <span className="slide-num" aria-hidden="true">
                {i + 1}
              </span>
              <SlideThumb doc={doc} slideId={id} page={page} />
            </button>
          </li>
        ))}
      </ol>
    </nav>
  );
}
