import type { BoardObject } from '@collabspace/shared';
import { geometryBounds } from './geometry';
import type { AlignmentGuide } from './snap';
import type { CanvasPalette } from './palette';
import { handlePosition, type HandleId } from './transform';
import { worldToScreen, type Rect, type Size, type Viewport } from './viewport';

export interface OverlayInput {
  size: Size;
  dpr: number;
  viewport: Viewport;
  palette: CanvasPalette;
  /** Selected objects (with any in-progress preview already applied). */
  selection: readonly BoardObject[];
  /** Bounds of the whole selection in world units, or null. */
  selectionBounds: Rect | null;
  handles: readonly HandleId[];
  marquee: Rect | null;
  guides: readonly AlignmentGuide[];
}

export const HANDLE_SIZE = 9;

/**
 * Selection chrome, drawn in screen space on top of the scene so lines stay one pixel wide and
 * handles stay the same size at every zoom level.
 */
export function drawOverlay(ctx: CanvasRenderingContext2D, input: OverlayInput): void {
  const { dpr, viewport, palette, selection, selectionBounds, handles, marquee, guides } = input;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = palette.accent;

  const toScreen = (r: Rect) => {
    const tl = worldToScreen(viewport, { x: r.x, y: r.y });
    return { x: tl.x, y: tl.y, width: r.width * viewport.zoom, height: r.height * viewport.zoom };
  };

  if (guides.length > 0) {
    ctx.save();
    ctx.strokeStyle = palette.accent;
    ctx.globalAlpha = 0.85;
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    for (const guide of guides) {
      ctx.beginPath();
      if (guide.axis === 'x') {
        const x = worldToScreen(viewport, { x: guide.position, y: 0 }).x;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, input.size.height);
      } else {
        const y = worldToScreen(viewport, { x: 0, y: guide.position }).y;
        ctx.moveTo(0, y);
        ctx.lineTo(input.size.width, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  if (selection.length > 1) {
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1;
    for (const obj of selection) {
      const r = toScreen(geometryBounds(obj));
      ctx.strokeRect(r.x - 3, r.y - 3, r.width + 6, r.height + 6);
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5;
  }

  if (selectionBounds && selection.length > 0) {
    const single = selection.length === 1 ? selection[0] : undefined;
    const isLine = single && (single.type === 'line' || single.type === 'arrow');
    const r = toScreen(selectionBounds);
    if (!isLine) {
      ctx.setLineDash(selection.length > 1 ? [5, 4] : []);
      ctx.strokeRect(r.x - 4, r.y - 4, r.width + 8, r.height + 8);
      ctx.setLineDash([]);
    } else {
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      const a = worldToScreen(viewport, { x: single.x, y: single.y });
      const e = single as Extract<BoardObject, { type: 'line' | 'arrow' }>;
      const b = worldToScreen(viewport, { x: e.x + e.dx, y: e.y + e.dy });
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    for (const handle of handles) {
      const p = worldToScreen(viewport, handlePosition(handle, selectionBounds, single));
      // Rectangular handles sit just outside the dashed box; endpoint handles sit on the ends.
      const off = handle === 'start' || handle === 'end' ? { x: 0, y: 0 } : handleOffset(handle);
      const cx = p.x + off.x;
      const cy = p.y + off.y;
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      if (handle === 'start' || handle === 'end')
        ctx.arc(cx, cy, HANDLE_SIZE / 2 + 1, 0, Math.PI * 2);
      else ctx.rect(cx - HANDLE_SIZE / 2, cy - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
      ctx.fill();
      ctx.stroke();
    }
  }

  if (marquee) {
    const r = toScreen(marquee);
    ctx.fillStyle = palette.accent;
    ctx.globalAlpha = 0.1;
    ctx.fillRect(r.x, r.y, r.width, r.height);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1;
    ctx.strokeRect(r.x, r.y, r.width, r.height);
  }
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** Screen-pixel offset that moves a rectangular handle outside the selection box. */
export function handleOffset(handle: HandleId): { x: number; y: number } {
  const x = handle.includes('w') ? -4 : handle.includes('e') ? 4 : 0;
  const y = handle.includes('n') ? -4 : handle.includes('s') ? 4 : 0;
  return { x, y };
}
