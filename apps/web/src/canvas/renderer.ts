import { contrastInk, type BoardObject, type PageSpec } from '@collabspace/shared';
import { objectBounds, rectsIntersect } from './geometry';
import { canvasGradient } from './gradientPaint';
import { getImage } from './imageCache';
import { drawProjectCard } from './projectCard';
import { resolveColor, type CanvasPalette } from './palette';
import { acquireLayer, discardLayer } from './opacityLayer';
import { frameCentre, frameOf, opacityOf, rotationOf, sinCos } from './rotation';
import { fontString, LINE_HEIGHT, measureLine, wrapLines } from './text';
import { visibleWorldRect, type Size, type Viewport } from './viewport';

export interface RenderInput {
  size: Size;
  dpr: number;
  viewport: Viewport;
  objects: readonly BoardObject[];
  palette: CanvasPalette;
  /** Transient replacements drawn instead of the stored object (drags, resizes in progress). */
  overrides?: ReadonlyMap<string, BoardObject>;
  /** Objects not drawn at all (the one being edited in a text overlay). */
  hiddenIds?: ReadonlySet<string>;
  /** Extra objects drawn on top, e.g. a shape being created. Never part of the document. */
  extra?: readonly BoardObject[];
  /**
   * Onion skin: other frames drawn faintly beneath the current one. Never part of the document,
   * never selectable. Each ghost is drawn at `alpha` (0..1).
   */
  ghosts?: ReadonlyArray<{ objects: readonly BoardObject[]; alpha: number }>;
  /**
   * Designs and slides: the bounded page. It is painted with its own background, `auto` ink is
   * resolved against that background (not the app theme), and everything outside it is dimmed so
   * what will be exported is obvious.
   */
  page?: PageSpec | null;
}

export interface RenderStats {
  drawn: number;
  culled: number;
  frameMs: number;
  /**
   * Translucent objects that could not be drawn because the offscreen layer for their group
   * opacity was unavailable. They are skipped, never drawn with a different (wrong) opacity.
   * Anything that must be faithful (image and PDF export) treats a non-zero count as a failure.
   */
  groupFailures: number;
}

const GRID_BASE = 24;
const MIN_GRID_PX = 14;

/**
 * Draw one full frame. Pure with respect to its input: no module state besides a bounded text
 * wrap cache. Objects outside the viewport are skipped (culling) using cached bounds.
 */
export function renderScene(ctx: CanvasRenderingContext2D, input: RenderInput): RenderStats {
  const start = performance.now();
  const { size, dpr, viewport, objects, palette } = input;

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = palette.background;
  ctx.fillRect(0, 0, size.width * dpr, size.height * dpr);

  drawGrid(ctx, input);

  // World transform: world -> device pixels.
  const s = viewport.zoom * dpr;
  ctx.setTransform(s, 0, 0, s, -viewport.x * s, -viewport.y * s);

  const page = input.page ?? null;
  const ink = page ? contrastInk(page.background) : palette.ink;
  if (page) {
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.35)';
    ctx.shadowBlur = 24 * dpr;
    ctx.shadowOffsetY = 6 * dpr;
    ctx.fillStyle = page.background;
    ctx.fillRect(0, 0, page.width, page.height);
    ctx.restore();
    ctx.fillStyle = page.background;
    ctx.fillRect(0, 0, page.width, page.height);
  }

  const view = visibleWorldRect(viewport, size);
  let drawn = 0;
  let culled = 0;
  let groupFailures = 0;
  const { overrides, hiddenIds, extra } = input;
  const paint = (obj: BoardObject) => {
    if (!rectsIntersect(objectBounds(obj), view)) {
      culled++;
      return;
    }
    if (drawTransformed(ctx, obj, viewport, size, dpr, ink)) drawn++;
    else groupFailures++;
  };
  if (input.ghosts) {
    for (const g of input.ghosts) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, Math.max(0, g.alpha));
      for (const obj of g.objects) paint(obj);
      ctx.restore();
    }
  }
  for (const stored of objects) {
    if (hiddenIds?.has(stored.id)) continue;
    paint(overrides?.get(stored.id) ?? stored);
  }
  if (extra) for (const obj of extra) paint(obj);

  if (page) {
    // Dim what lies outside the page, then outline the page.
    ctx.save();
    ctx.globalAlpha = 0.72;
    ctx.fillStyle = palette.background;
    ctx.beginPath();
    ctx.rect(view.x - 1, view.y - 1, view.width + 2, view.height + 2);
    ctx.rect(0, 0, page.width, page.height);
    ctx.fill('evenodd');
    ctx.restore();
    ctx.strokeStyle = palette.dotMajor;
    ctx.lineWidth = 1 / viewport.zoom;
    ctx.strokeRect(0, 0, page.width, page.height);
  }

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  if (groupFailures > 0) reportGroupFailure(groupFailures);
  return { drawn, culled, frameMs: performance.now() - start, groupFailures };
}

function drawGrid(
  ctx: CanvasRenderingContext2D,
  { size, dpr, viewport, palette }: RenderInput,
): void {
  let spacing = GRID_BASE;
  while (spacing * viewport.zoom < MIN_GRID_PX) spacing *= 5;

  const view = visibleWorldRect(viewport, size);
  const firstX = Math.floor(view.x / spacing);
  const lastX = Math.ceil((view.x + view.width) / spacing);
  const firstY = Math.floor(view.y / spacing);
  const lastY = Math.ceil((view.y + view.height) / spacing);

  const dot = Math.max(1, Math.min(2, viewport.zoom * 1.4)) * dpr;
  const half = dot / 2;
  for (const major of [false, true]) {
    ctx.fillStyle = major ? palette.dotMajor : palette.dot;
    ctx.beginPath();
    for (let gx = firstX; gx <= lastX; gx++) {
      for (let gy = firstY; gy <= lastY; gy++) {
        if ((gx % 5 === 0 && gy % 5 === 0) !== major) continue;
        const px = (gx * spacing - viewport.x) * viewport.zoom * dpr;
        const py = (gy * spacing - viewport.y) * viewport.zoom * dpr;
        ctx.rect(px - half, py - half, dot, dot);
      }
    }
    ctx.fill();
  }
}

/**
 * Draw one object with its optional rotation and opacity. An object with neither takes the plain
 * `drawObject` path, with exactly the canvas calls it always made.
 *
 * - Rotation: the object is drawn in its own coordinates under a transform that turns the world
 *   about the centre of its frame (translate, rotate, translate back), inside save/restore.
 * - Opacity 0: nothing is drawn (the object is still in the document and still selectable).
 * - Opacity below 1: objects that paint once (text, image, a shape with only a fill or only a
 *   stroke) use `globalAlpha`, which is already a group result. Objects whose operations overlap
 *   (a shape with fill AND stroke, a sticky note) are drawn into the shared offscreen layer and
 *   composited once, so the overlap does not show.
 */
function drawTransformed(
  ctx: CanvasRenderingContext2D,
  obj: BoardObject,
  viewport: Viewport,
  size: Size,
  dpr: number,
  ink: string,
): boolean {
  const deg = rotationOf(obj);
  const alpha = opacityOf(obj);
  if (deg === 0 && alpha === 1) {
    drawObject(ctx, obj, viewport.zoom, dpr, ink);
    return true;
  }
  if (alpha <= 0) return true;

  if (alpha < 1 && needsGroupLayer(obj)) {
    // Group opacity needs the offscreen layer. If it cannot be had, the object is NOT drawn with
    // per-operation alpha (that shows a darker overlap and would differ from the SVG export):
    // the failure is reported to the caller instead.
    return drawGrouped(ctx, obj, deg, alpha, viewport, size, dpr, ink);
  }
  ctx.save();
  if (deg !== 0) turnAboutCentre(ctx, obj, deg);
  if (alpha < 1) ctx.globalAlpha *= alpha;
  drawObject(ctx, obj, viewport.zoom, dpr, ink);
  ctx.restore();
  return true;
}

let reportedGroupFailure = false;
function reportGroupFailure(count: number): void {
  if (reportedGroupFailure) return;
  reportedGroupFailure = true;
  console.error(
    `CollabSpace: ${count} translucent object(s) were not drawn because the offscreen canvas for group opacity is unavailable.`,
  );
}

/** Compose the object's own rotation onto the current transform (about the centre of its frame). */
function turnAboutCentre(ctx: CanvasRenderingContext2D, obj: BoardObject, deg: number): void {
  const c = frameCentre(frameOf(obj)!);
  const { sin, cos } = sinCos(deg);
  ctx.translate(c.x, c.y);
  ctx.transform(cos, sin, -sin, cos, 0, 0);
  ctx.translate(-c.x, -c.y);
}

const isHollowFill = (fill: string) => fill === '' || fill === 'transparent' || fill === 'none';

/** Does drawing this object put more than one overlapping operation on the canvas? */
function needsGroupLayer(obj: BoardObject): boolean {
  switch (obj.type) {
    case 'rectangle':
    case 'ellipse':
      return (
        (!isHollowFill(obj.fill) || !!obj.fillGradient) &&
        obj.strokeWidth > 0 &&
        obj.stroke !== 'transparent'
      );
    case 'sticky':
      return true; // shadow + paper + text
    default:
      return false;
  }
}

/** Extra device pixels around an object for what it paints beyond its bounds (shadow, smoothing). */
function layerPadding(obj: BoardObject, zoom: number, dpr: number): number {
  const shadow = obj.type === 'sticky' && zoom >= 0.25 ? (14 * 2 + 5) * zoom * dpr : 0;
  return Math.ceil(shadow + 2);
}

/**
 * Draw `obj` into the shared layer and composite it onto `ctx` at `alpha`. Returns false when no
 * layer could be made. The layer covers only the object's device-space box (clamped to the canvas),
 * so a large page costs no more than the object itself.
 */
function drawGrouped(
  ctx: CanvasRenderingContext2D,
  obj: BoardObject,
  deg: number,
  alpha: number,
  viewport: Viewport,
  size: Size,
  dpr: number,
  ink: string,
): boolean {
  const s = viewport.zoom * dpr;
  const b = objectBounds(obj);
  const pad = layerPadding(obj, viewport.zoom, dpr);
  const x0 = Math.max(0, Math.floor((b.x - viewport.x) * s - pad));
  const y0 = Math.max(0, Math.floor((b.y - viewport.y) * s - pad));
  const x1 = Math.min(
    Math.ceil(size.width * dpr),
    Math.ceil((b.x + b.width - viewport.x) * s + pad),
  );
  const y1 = Math.min(
    Math.ceil(size.height * dpr),
    Math.ceil((b.y + b.height - viewport.y) * s + pad),
  );
  const w = x1 - x0;
  const h = y1 - y0;
  if (w <= 0 || h <= 0) return true; // wholly off the canvas: nothing to show

  let layer;
  try {
    layer = acquireLayer(w, h);
  } catch {
    layer = null;
  }
  if (!layer) return false;
  const lc = layer.ctx;
  try {
    lc.save();
    try {
      // Confine everything to the area in use (clip in device space, before any transform is set).
      lc.beginPath();
      lc.rect(0, 0, w, h);
      lc.clip();
      // The same world transform as the visible canvas, shifted so the layer's origin is (x0, y0).
      lc.setTransform(s, 0, 0, s, -viewport.x * s - x0, -viewport.y * s - y0);
      if (deg !== 0) turnAboutCentre(lc, obj, deg);
      drawObject(lc, obj, viewport.zoom, dpr, ink);
    } finally {
      lc.restore();
    }
    // Composite once, at device resolution and on whole pixels, so nothing is resampled.
    ctx.save();
    try {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalAlpha *= alpha;
      ctx.drawImage(layer.canvas, 0, 0, w, h, x0, y0, w, h);
    } finally {
      ctx.restore();
    }
    return true;
  } catch {
    // The layer may be in an unknown state (lost context, out of memory): start afresh next time.
    discardLayer();
    return false;
  }
}

function drawObject(
  ctx: CanvasRenderingContext2D,
  obj: BoardObject,
  zoom: number,
  dpr: number,
  ink: string,
): void {
  switch (obj.type) {
    case 'rectangle': {
      ctx.beginPath();
      if (obj.radius) ctx.roundRect(obj.x, obj.y, obj.width, obj.height, obj.radius);
      else ctx.rect(obj.x, obj.y, obj.width, obj.height);
      paint(
        ctx,
        canvasGradient(ctx, obj.fillGradient, obj.x, obj.y, obj.width, obj.height) ?? obj.fill,
        resolveColor(obj.stroke, ink),
        obj.strokeWidth,
      );
      return;
    }
    case 'ellipse': {
      ctx.beginPath();
      ctx.ellipse(
        obj.x + obj.width / 2,
        obj.y + obj.height / 2,
        obj.width / 2,
        obj.height / 2,
        0,
        0,
        Math.PI * 2,
      );
      paint(
        ctx,
        canvasGradient(ctx, obj.fillGradient, obj.x, obj.y, obj.width, obj.height) ?? obj.fill,
        resolveColor(obj.stroke, ink),
        obj.strokeWidth,
      );
      return;
    }
    case 'line':
    case 'arrow': {
      ctx.beginPath();
      ctx.moveTo(obj.x, obj.y);
      ctx.lineTo(obj.x + obj.dx, obj.y + obj.dy);
      const stroke = resolveColor(obj.stroke, ink);
      strokeRound(ctx, stroke, obj.strokeWidth);
      if (obj.type === 'arrow')
        drawArrowHead(ctx, obj.x, obj.y, obj.dx, obj.dy, stroke, obj.strokeWidth);
      return;
    }
    case 'freehand': {
      const p = obj.points;
      if (p.length < 2) return;
      ctx.beginPath();
      if (p.length === 2) {
        ctx.arc(obj.x + p[0]!, obj.y + p[1]!, obj.strokeWidth / 2, 0, Math.PI * 2);
        ctx.fillStyle = resolveColor(obj.stroke, ink);
        ctx.fill();
        return;
      }
      // Quadratic curves through segment midpoints give smooth strokes from sparse samples.
      ctx.moveTo(obj.x + p[0]!, obj.y + p[1]!);
      for (let i = 2; i + 3 < p.length; i += 2) {
        const mx = (p[i]! + p[i + 2]!) / 2;
        const my = (p[i + 1]! + p[i + 3]!) / 2;
        ctx.quadraticCurveTo(obj.x + p[i]!, obj.y + p[i + 1]!, obj.x + mx, obj.y + my);
      }
      ctx.lineTo(obj.x + p[p.length - 2]!, obj.y + p[p.length - 1]!);
      strokeRound(ctx, resolveColor(obj.stroke, ink), obj.strokeWidth);
      return;
    }
    case 'text': {
      if (obj.fontSize * zoom < 3) return; // illegible: skip the (expensive) text pass
      drawLines(
        ctx,
        obj.text.split('\n'),
        obj.x,
        obj.y,
        obj.fontSize,
        resolveColor(obj.color, ink),
        500,
      );
      return;
    }
    case 'sticky': {
      drawSticky(ctx, obj, zoom, dpr);
      return;
    }
    case 'image': {
      drawImageObject(ctx, obj);
      return;
    }
    case 'projectRef': {
      drawProjectCard(ctx, obj, ink);
      return;
    }
  }
}

function drawImageObject(
  ctx: CanvasRenderingContext2D,
  obj: Extract<BoardObject, { type: 'image' }>,
): void {
  if (obj.width <= 0 || obj.height <= 0) return;
  const img = getImage(obj);
  ctx.save();
  ctx.beginPath();
  if (obj.radius) ctx.roundRect(obj.x, obj.y, obj.width, obj.height, obj.radius);
  else ctx.rect(obj.x, obj.y, obj.width, obj.height);
  ctx.clip();
  if (!img) {
    // Still decoding (or failed): a neutral placeholder keeps the frame readable.
    ctx.fillStyle = 'rgba(128,128,150,0.22)';
    ctx.fillRect(obj.x, obj.y, obj.width, obj.height);
    ctx.restore();
    return;
  }
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  if (!iw || !ih) {
    ctx.restore();
    return;
  }
  const frame = obj.width / obj.height;
  const source = iw / ih;
  const art = obj.src.startsWith('art:');
  if (art || (obj.fit ?? 'cover') === 'cover') {
    // Cover: crop the picture to the frame. Built-in art is generated at the frame's own shape.
    let sw = iw;
    let sh = ih;
    if (!art) {
      if (source > frame) sw = ih * frame;
      else sh = iw / frame;
    }
    ctx.drawImage(img, (iw - sw) / 2, (ih - sh) / 2, sw, sh, obj.x, obj.y, obj.width, obj.height);
  } else {
    let dw = obj.width;
    let dh = obj.height;
    if (source > frame) dh = obj.width / source;
    else dw = obj.height * source;
    ctx.drawImage(img, obj.x + (obj.width - dw) / 2, obj.y + (obj.height - dh) / 2, dw, dh);
  }
  ctx.restore();
}

function paint(
  ctx: CanvasRenderingContext2D,
  fill: string | CanvasGradient,
  stroke: string,
  strokeWidth: number,
): void {
  if (fill && fill !== 'transparent' && fill !== 'none') {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (strokeWidth > 0 && stroke && stroke !== 'transparent') {
    ctx.lineJoin = 'round';
    ctx.lineWidth = strokeWidth;
    ctx.strokeStyle = stroke;
    ctx.stroke();
  }
}

function strokeRound(ctx: CanvasRenderingContext2D, stroke: string, width: number): void {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = width;
  ctx.strokeStyle = stroke;
  ctx.stroke();
}

function drawArrowHead(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  dx: number,
  dy: number,
  color: string,
  width: number,
): void {
  if (dx === 0 && dy === 0) return;
  const angle = Math.atan2(dy, dx);
  const len = Math.max(10, width * 4.5);
  const tipX = x + dx;
  const tipY = y + dy;
  ctx.beginPath();
  ctx.moveTo(tipX - len * Math.cos(angle - 0.45), tipY - len * Math.sin(angle - 0.45));
  ctx.lineTo(tipX, tipY);
  ctx.lineTo(tipX - len * Math.cos(angle + 0.45), tipY - len * Math.sin(angle + 0.45));
  strokeRound(ctx, color, width);
}

function drawSticky(
  ctx: CanvasRenderingContext2D,
  obj: Extract<BoardObject, { type: 'sticky' }>,
  zoom: number,
  dpr: number,
): void {
  ctx.save();
  if (zoom >= 0.25) {
    // Shadow offsets are in device pixels and ignore the transform, so scale them by hand.
    ctx.shadowColor = 'rgba(0,0,0,0.28)';
    ctx.shadowBlur = 14 * zoom * dpr;
    ctx.shadowOffsetY = 5 * zoom * dpr;
  }
  ctx.beginPath();
  ctx.roundRect(obj.x, obj.y, obj.width, obj.height, 6);
  ctx.fillStyle = obj.color;
  ctx.fill();
  ctx.restore();

  if (obj.fontSize * zoom < 3) return;
  const pad = 14;
  const maxWidth = Math.max(10, obj.width - pad * 2);
  const lines = cachedWrap(obj.text, obj.fontSize, maxWidth);
  const maxLines = Math.max(1, Math.floor((obj.height - pad * 2) / (obj.fontSize * LINE_HEIGHT)));
  drawLines(ctx, lines.slice(0, maxLines), obj.x + pad, obj.y + pad, obj.fontSize, '#1f2430', 500);
}

function drawLines(
  ctx: CanvasRenderingContext2D,
  lines: readonly string[],
  x: number,
  y: number,
  fontSize: number,
  color: string,
  weight: number,
): void {
  ctx.font = fontString(fontSize, weight);
  ctx.textBaseline = 'top';
  ctx.textAlign = 'left';
  ctx.fillStyle = color;
  const step = fontSize * LINE_HEIGHT;
  for (let i = 0; i < lines.length; i++) ctx.fillText(lines[i]!, x, y + i * step);
}

// Bounded cache: wrapping measures text repeatedly, so remember results per (text, size, width).
const wrapCache = new Map<string, string[]>();
function cachedWrap(text: string, fontSize: number, maxWidth: number): string[] {
  const key = `${fontSize}|${Math.round(maxWidth)}|${text}`;
  let lines = wrapCache.get(key);
  if (!lines) {
    lines = wrapLines((s) => measureLine(s, fontSize), text, maxWidth);
    if (wrapCache.size > 500) wrapCache.clear();
    wrapCache.set(key, lines);
  }
  return lines;
}
