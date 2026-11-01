import { BoardDoc } from '@collabspace/collaboration';
import type { BoardsApi } from '../api/boardsApi';
import { ApiError } from '../api/boardsApi';
import { base64ToBytes } from '../api/base64';
import { contentBounds } from '../canvas/geometry';
import { canvasPalettes } from '../canvas/palette';
import type { LoadedProject, ProjectLoader } from '../canvas/projectPreviews';
import { renderScene } from '../canvas/renderer';
import { fitBounds } from '../canvas/viewport';
import type { Theme } from '../theme/ThemeContext';

const MAX_SIDE = 720;

/**
 * Render a project's saved document to an offscreen canvas for a workspace card. The first page of
 * a design or the first slide of a deck is shown; other workspaces' cards are left out so a
 * workspace can never recurse into itself.
 */
export function renderProjectImage(
  doc: BoardDoc,
  theme: Theme,
): { image: HTMLCanvasElement; width: number; height: number } | null {
  if (typeof document === 'undefined') return null;
  const page = doc.getPage();
  const firstSlide = doc.getSlideIds()[0];
  const objects = (firstSlide ? doc.getObjectsForSlide(firstSlide) : doc.getObjects()).filter(
    (o) => o.type !== 'projectRef',
  );
  const content = page
    ? { x: 0, y: 0, width: page.width, height: page.height }
    : contentBounds(objects);
  // Whiteboards have no frame of their own, so leave a margin instead of cropping the strokes.
  const margin =
    page || !content ? 0 : Math.max(24, Math.max(content.width, content.height) * 0.06);
  const bounds = content && {
    x: content.x - margin,
    y: content.y - margin,
    width: content.width + margin * 2,
    height: content.height + margin * 2,
  };
  if (!bounds || bounds.width <= 0 || bounds.height <= 0) return null;
  const k = Math.min(1, MAX_SIDE / Math.max(bounds.width, bounds.height));
  const width = Math.max(1, Math.round(bounds.width * k));
  const height = Math.max(1, Math.round(bounds.height * k));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  renderScene(ctx, {
    size: { width, height },
    dpr: 1,
    viewport: fitBounds(bounds, { width, height }, 0, 1),
    objects,
    palette: canvasPalettes[theme],
    ...(page && { page }),
  });
  return { image: canvas, width, height };
}

/** The loader a workspace uses: reads the saved project through the same API as the dashboard. */
export function createProjectLoader(api: BoardsApi, getTheme: () => Theme): ProjectLoader {
  return async (boardId, signal): Promise<LoadedProject | null> => {
    let result;
    try {
      result = await api.get(boardId, signal);
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) return null;
      throw err;
    }
    const doc = new BoardDoc();
    try {
      doc.applyUpdate(base64ToBytes(result.document.state), 'storage');
      const rendered = renderProjectImage(doc, getTheme());
      return {
        title: result.board.title,
        kind: result.board.kind,
        image: rendered?.image ?? null,
        width: rendered?.width ?? 0,
        height: rendered?.height ?? 0,
      };
    } finally {
      doc.destroy();
    }
  };
}
