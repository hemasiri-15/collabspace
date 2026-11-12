import type { BoardObject } from '@collabspace/shared';
import { geometryBounds } from './geometry';
import { frameOf, frameCentre, isTransformable, rotatePoint, rotationOf } from './rotation';
import type { CanvasPalette } from './palette';
import { handlePosition, type HandleId } from './transform';
import { worldToScreen, type Point, type Rect, type Size, type Viewport } from './viewport';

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
  /** Symmetry guide lines in world units (drawn dashed, never part of the document). */
  guides?: ReadonlyArray<readonly [Point, Point]>;
}

export const HANDLE_SIZE = 9;
/** Distance in screen pixels from the top edge of the selection box to the rotate handle. */
export const ROTATE_HANDLE_GAP = 26;

/**
 * Where the rotate handle of a single object is, in screen pixels: straight out from the middle
 * of its top edge, turned with the object. Null for objects that cannot rotate.
 */
export function rotateHandleScreen(viewport: Viewport, obj: BoardObject): Point | null {
  if (!isTransformable(obj)) return null;
  const f = frameOf(obj)!;
  const tl = worldToScreen(viewport, { x: f.x, y: f.y });
  const w = f.width * viewport.zoom;
  const h = f.height * viewport.zoom;
  const centre = { x: tl.x + w / 2, y: tl.y + h / 2 };
  const up = rotatePoint({ x: 0, y: -1 }, { x: 0, y: 0 }, rotationOf(obj));
  const d = h / 2 + ROTATE_HANDLE_GAP;
  return { x: centre.x + up.x * d, y: centre.y + up.y * d };
}

/** A small padlock, centred on (cx, cy), drawn with the current stroke and fill styles. */
function drawLock(ctx: CanvasRenderingContext2D, cx: number, cy: number, fill: string): void {
  ctx.save();
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(cx, cy, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(cx, cy - 2, 3.2, Math.PI, 0); // the shackle
  ctx.stroke();
  ctx.fillStyle = ctx.strokeStyle;
  ctx.fillRect(cx - 4.5, cy - 2, 9, 6.5); // the body
  ctx.restore();
}

/**
 * Selection chrome, drawn in screen space on top of the scene so lines stay one pixel wide and
 * handles stay the same size at every zoom level.
 */
export function drawOverlay(ctx: CanvasRenderingContext2D, input: OverlayInput): void {
  const { dpr, viewport, palette, selection, selectionBounds, handles, marquee } = input;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = palette.accent;

  if (input.guides && input.guides.length) {
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.globalAlpha = 0.7;
    ctx.beginPath();
    for (const [a, b] of input.guides) {
      const sa = worldToScreen(viewport, a);
      const sb = worldToScreen(viewport, b);
      ctx.moveTo(sa.x, sa.y);
      ctx.lineTo(sb.x, sb.y);
    }
    ctx.stroke();
    ctx.restore();
  }

  const toScreen = (r: Rect) => {
    const tl = worldToScreen(viewport, { x: r.x, y: r.y });
    return { x: tl.x, y: tl.y, width: r.width * viewport.zoom, height: r.height * viewport.zoom };
  };

  /** Outline of an object's own frame, outset by `pad` px, turned with the object when rotated. */
  const outline = (obj: BoardObject, pad: number) => {
    const deg = rotationOf(obj);
    if (deg === 0) {
      const r = toScreen(geometryBounds(obj));
      ctx.strokeRect(r.x - pad, r.y - pad, r.width + pad * 2, r.height + pad * 2);
      return;
    }
    const f = toScreen(frameOf(obj)!);
    const c = frameCentre(f);
    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.rotate((deg * Math.PI) / 180);
    ctx.strokeRect(-f.width / 2 - pad, -f.height / 2 - pad, f.width + pad * 2, f.height + pad * 2);
    ctx.restore();
  };

  if (selection.length > 1) {
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1;
    for (const obj of selection) outline(obj, 3);
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.5;
  }

  if (selectionBounds && selection.length > 0) {
    const single = selection.length === 1 ? selection[0] : undefined;
    const isLine = single && (single.type === 'line' || single.type === 'arrow');
    const r = toScreen(selectionBounds);
    if (!isLine) {
      ctx.setLineDash(selection.length > 1 ? [5, 4] : []);
      if (single && rotationOf(single) !== 0) outline(single, 4);
      else ctx.strokeRect(r.x - 4, r.y - 4, r.width + 8, r.height + 8);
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

    if (selection.every((o) => o.locked === true)) {
      // Locked: no handles. A padlock at the top-right corner says why nothing can be dragged.
      drawLock(ctx, r.x + r.width + 4, r.y - 4, '#ffffff');
    } else if (single && handles.length > 0) {
      const rh = rotateHandleScreen(viewport, single);
      if (rh) {
        const f = toScreen(frameOf(single)!);
        const c = frameCentre(f);
        const up = rotatePoint({ x: 0, y: -1 }, { x: 0, y: 0 }, rotationOf(single));
        const edge = { x: c.x + up.x * (f.height / 2 + 4), y: c.y + up.y * (f.height / 2 + 4) };
        ctx.beginPath();
        ctx.moveTo(edge.x, edge.y);
        ctx.lineTo(rh.x, rh.y);
        ctx.stroke();
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(rh.x, rh.y, HANDLE_SIZE / 2 + 1.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        // A small turning arrow inside the handle.
        ctx.beginPath();
        ctx.arc(rh.x, rh.y, 2.6, -Math.PI * 0.8, Math.PI * 0.55);
        ctx.stroke();
      }
    }

    for (const handle of handles) {
      const p = worldToScreen(viewport, handlePosition(handle, selectionBounds, single));
      // Rectangular handles sit just outside the dashed box; endpoint handles sit on the ends.
      const off =
        handle === 'start' || handle === 'end'
          ? { x: 0, y: 0 }
          : handleOffset(handle, single ? rotationOf(single) : 0);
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
export function handleOffset(handle: HandleId, rotation = 0): { x: number; y: number } {
  const x = handle.includes('w') ? -4 : handle.includes('e') ? 4 : 0;
  const y = handle.includes('n') ? -4 : handle.includes('s') ? 4 : 0;
  // The outward direction turns with a rotated object (screen and world axes agree).
  return rotation === 0 ? { x, y } : rotatePoint({ x, y }, { x: 0, y: 0 }, rotation);
}
