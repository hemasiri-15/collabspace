import { useEffect, useMemo, useRef, useState } from 'react';
import { BoardDoc } from '@collabspace/collaboration';
import { contentBounds } from '../canvas/geometry';
import { canvasPalettes } from '../canvas/palette';
import { onImageLoaded } from '../canvas/imageCache';
import { renderScene } from '../canvas/renderer';
import { fitBounds } from '../canvas/viewport';
import { useTheme } from '../theme/ThemeContext';

const WIDTH = 480;
const HEIGHT = 270;

/** A live preview: the same renderer as the editor, drawn once at a fixed size. */
export function BoardThumbnail({
  board,
  scale = 1,
}: {
  board: { build: (doc: BoardDoc) => void };
  scale?: number;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const { theme } = useTheme();
  const [imageTick, setImageTick] = useState(0);
  useEffect(() => onImageLoaded(() => setImageTick((n) => n + 1)), []);
  const doc = useMemo(() => {
    const d = new BoardDoc();
    board.build(d);
    return d;
  }, [board]);

  useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1) * scale;
    canvas.width = WIDTH * dpr;
    canvas.height = HEIGHT * dpr;
    const size = { width: WIDTH, height: HEIGHT };
    const bounds = contentBounds(doc.getObjects());
    renderScene(ctx, {
      size,
      dpr,
      viewport: bounds ? fitBounds(bounds, size, 28, 1) : { x: 0, y: 0, zoom: 1 },
      objects: doc.getObjects(),
      palette: canvasPalettes[theme],
    });
  }, [doc, theme, scale, imageTick]);

  return (
    <canvas
      ref={ref}
      className="thumb"
      aria-hidden="true"
      style={{ aspectRatio: `${WIDTH} / ${HEIGHT}` }}
    />
  );
}
