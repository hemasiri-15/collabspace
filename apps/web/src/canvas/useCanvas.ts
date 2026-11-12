import { useEffect, useRef, type RefObject } from 'react';
import type { BoardDoc } from '@collabspace/collaboration';
import type { ToolId } from '../state/uiSlice';
import type { EditorController } from './editorController';
import { fitTarget } from './pageView';
import type { CanvasPalette } from './palette';
import { drawOverlay } from './overlay';
import { onImageLoaded } from './imageCache';
import { onProjectPreview } from './projectPreviews';
import { renderScene, type RenderInput, type RenderStats } from './renderer';
import type { ViewportStore } from './viewportStore';
import { wheelZoomFactor, type Point } from './viewport';

export interface UseCanvasOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  doc: BoardDoc;
  store: ViewportStore;
  controller: EditorController;
  palette: CanvasPalette;
  tool: ToolId;
  /** Onion-skin frames drawn beneath the page content (see RenderInput.ghosts). */
  ghosts?: RenderInput['ghosts'];
  /** Called with the latest frame stats (for diagnostics). Not called per React render. */
  onFrame?: (stats: RenderStats) => void;
}

type Mode = 'pan' | 'tool' | null;

/**
 * Connects a <canvas> to the board document, camera and editor controller.
 *
 * - Panning/pinching is handled here; every other pointer gesture is forwarded to the controller.
 * - All high-frequency state (pointers, the animation frame handle, size, dpr) lives in refs and
 *   closure variables: moving the pointer never triggers a React render.
 * - Frames are drawn on demand: any change schedules at most one requestAnimationFrame.
 * - Every listener, observer and animation frame is released in the effect cleanup.
 */
export function useCanvas({
  canvasRef,
  doc,
  store,
  controller,
  palette,
  tool,
  ghosts,
  onFrame,
}: UseCanvasOptions): void {
  // Latest values for handlers that must not re-subscribe on every render.
  const paletteRef = useRef(palette);
  const toolRef = useRef(tool);
  const onFrameRef = useRef(onFrame);
  const ghostsRef = useRef(ghosts);
  const scheduleRef = useRef<() => void>(() => {});
  const resetCursorRef = useRef<() => void>(() => {});
  paletteRef.current = palette;
  toolRef.current = tool;
  onFrameRef.current = onFrame;
  ghostsRef.current = ghosts;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let hoverRaf = 0;
    let hoverPoint: Point | null = null;
    let hoverCursor: string | null = null;
    let dpr = window.devicePixelRatio || 1;
    let spaceHeld = false;
    let mode: Mode = null;
    let panning = false;
    const pointers = new Map<number, Point>();

    const draw = () => {
      raf = 0;
      const size = store.getSize();
      if (size.width === 0 || size.height === 0) return;
      const viewport = store.get();
      const palette = paletteRef.current;
      const rs = controller.getRenderState();
      const stats = renderScene(ctx, {
        size,
        dpr,
        viewport,
        objects: doc.getObjects(),
        palette,
        overrides: rs.overrides,
        hiddenIds: rs.hiddenIds,
        extra: rs.extra,
        page: doc.getPage(),
        ...(ghostsRef.current && { ghosts: ghostsRef.current }),
      });
      drawOverlay(ctx, {
        size,
        dpr,
        viewport,
        palette,
        selection: rs.selection,
        selectionBounds: rs.selectionBounds,
        handles: rs.handles,
        marquee: rs.marquee,
        guides: rs.guides,
      });
      onFrameRef.current?.(stats);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    scheduleRef.current = schedule;
    const offImages = onImageLoaded(schedule);
    const offPreviews = onProjectPreview(schedule);

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      store.setSize({ width, height });
      if (!store.hasFitted) store.fit(fitTarget(doc));
      schedule();
    };

    const local = (e: { clientX: number; clientY: number }): Point => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const applyCursor = () => {
      const t = toolRef.current;
      canvas.style.cursor = panning
        ? 'grabbing'
        : spaceHeld || t === 'hand'
          ? 'grab'
          : (hoverCursor ?? controller.cursorAt({ x: -1e9, y: -1e9 }));
    };
    resetCursorRef.current = () => {
      hoverCursor = null;
      applyCursor();
    };

    // Hover hit-testing walks every object, so coalesce it to once per frame.
    const scheduleHover = (p: Point) => {
      hoverPoint = p;
      if (hoverRaf) return;
      hoverRaf = requestAnimationFrame(() => {
        hoverRaf = 0;
        if (hoverPoint && mode === null && toolRef.current === 'select') {
          hoverCursor = controller.cursorAt(hoverPoint);
          applyCursor();
        }
      });
    };

    const onPointerDown = (e: PointerEvent) => {
      const p = local(e);
      const t = toolRef.current;
      const wantsPan = e.button === 1 || (e.button === 0 && (t === 'hand' || spaceHeld));
      if (pointers.size > 0) {
        // A second finger turns whatever was happening into a pinch/pan gesture.
        if (mode === 'tool') controller.cancelGesture();
        mode = 'pan';
      } else if (wantsPan) {
        mode = 'pan';
      } else if (e.button === 0) {
        mode = 'tool';
      } else {
        return;
      }
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, p);
      if (mode === 'tool') controller.pointerDown({ ...p, shiftKey: e.shiftKey, altKey: e.altKey });
      else panning = true;
      hoverCursor = null;
      applyCursor();
      e.preventDefault();
    };

    const onPointerMove = (e: PointerEvent) => {
      const next = local(e);
      const prev = pointers.get(e.pointerId);
      if (!prev) {
        if (mode === null) scheduleHover(next);
        return;
      }

      if (mode === 'tool') {
        pointers.set(e.pointerId, next);
        controller.pointerMove({ ...next, shiftKey: e.shiftKey, altKey: e.altKey });
        return;
      }

      if (pointers.size === 2) {
        // Two-finger gesture: pinch to zoom around the midpoint, drag to pan.
        const [a, b] = [...pointers.values()] as [Point, Point];
        const prevMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const prevDist = Math.hypot(a.x - b.x, a.y - b.y);
        pointers.set(e.pointerId, next);
        const [c, d] = [...pointers.values()] as [Point, Point];
        const mid = { x: (c.x + d.x) / 2, y: (c.y + d.y) / 2 };
        const dist = Math.hypot(c.x - d.x, c.y - d.y);
        store.panBy(mid.x - prevMid.x, mid.y - prevMid.y);
        if (prevDist > 0 && dist > 0) store.zoomAt(mid, store.get().zoom * (dist / prevDist));
        return;
      }

      pointers.set(e.pointerId, next);
      store.panBy(next.x - prev.x, next.y - prev.y);
    };

    const onPointerEnd = (e: PointerEvent) => {
      if (!pointers.has(e.pointerId)) return;
      const p = local(e);
      pointers.delete(e.pointerId);
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      if (mode === 'tool') {
        if (e.type === 'pointercancel') controller.cancelGesture();
        else controller.pointerUp({ ...p, shiftKey: e.shiftKey, altKey: e.altKey });
      }
      if (pointers.size === 0) {
        mode = null;
        panning = false;
      }
      applyCursor();
    };

    const onDoubleClick = (e: MouseEvent) => controller.doubleClick(local(e));

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1;
      if (e.ctrlKey || e.metaKey) {
        // Ctrl/Cmd + wheel, and trackpad pinch (which browsers report as ctrl + wheel): zoom.
        const factor = wheelZoomFactor(e.deltaY * unit, e.ctrlKey);
        store.zoomAt(local(e), store.get().zoom * factor);
      } else {
        store.panBy(-e.deltaX * unit, -e.deltaY * unit);
      }
    };

    const isTyping = (t: EventTarget | null) =>
      t instanceof HTMLElement &&
      (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !isTyping(e.target) && !spaceHeld) {
        spaceHeld = true;
        applyCursor();
        e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeld = false;
        applyCursor();
      }
    };
    const onBlur = () => {
      spaceHeld = false;
      pointers.clear();
      panning = false;
      mode = null;
      controller.cancelGesture();
      applyCursor();
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener('resize', resize); // also fires on browser zoom (dpr change)
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerEnd);
    canvas.addEventListener('pointercancel', onPointerEnd);
    canvas.addEventListener('dblclick', onDoubleClick);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    const unsubscribers = [
      doc.subscribe(schedule),
      store.subscribe(schedule),
      controller.subscribe(schedule),
    ];

    applyCursor();
    resize();

    return () => {
      offImages();
      offPreviews();
      if (raf) cancelAnimationFrame(raf);
      if (hoverRaf) cancelAnimationFrame(hoverRaf);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('dblclick', onDoubleClick);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      unsubscribers.forEach((u) => u());
      scheduleRef.current = () => {};
      resetCursorRef.current = () => {};
    };
  }, [canvasRef, doc, store, controller]);

  // Theme or tool changes need a redraw / cursor refresh but must not tear down listeners.
  useEffect(() => {
    scheduleRef.current();
    resetCursorRef.current();
  }, [palette, tool, ghosts]);
}
