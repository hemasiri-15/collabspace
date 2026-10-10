import { useEffect, useRef, type RefObject } from 'react';
import type { BoardDoc } from '@collabspace/collaboration';
import { contentBounds } from './geometry';
import type { CanvasPalette } from './palette';
import { renderScene, type RenderStats } from './renderer';
import type { ViewportStore } from './viewportStore';
import { wheelZoomFactor } from './viewport';

export interface UseCanvasOptions {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  doc: BoardDoc;
  store: ViewportStore;
  palette: CanvasPalette;
  /** Whether a plain primary-button drag should pan the canvas. */
  panWithPrimary: boolean;
  /** Called with the latest frame stats (for diagnostics). Not called per React render. */
  onFrame?: (stats: RenderStats) => void;
}

/**
 * Connects a <canvas> to the board document and camera.
 *
 * - All high-frequency state (pointers, the animation frame handle, size, dpr) lives in refs and
 *   closure variables: moving the pointer never triggers a React render.
 * - Frames are drawn on demand: any change schedules at most one requestAnimationFrame.
 * - Every listener, observer and animation frame is released in the effect cleanup.
 */
export function useCanvas({
  canvasRef,
  doc,
  store,
  palette,
  panWithPrimary,
  onFrame,
}: UseCanvasOptions): void {
  // Latest values for handlers that must not re-subscribe on every render.
  const paletteRef = useRef(palette);
  const panPrimaryRef = useRef(panWithPrimary);
  const onFrameRef = useRef(onFrame);
  const scheduleRef = useRef<() => void>(() => {});
  paletteRef.current = palette;
  panPrimaryRef.current = panWithPrimary;
  onFrameRef.current = onFrame;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let raf = 0;
    let dpr = window.devicePixelRatio || 1;
    let spaceHeld = false;
    const pointers = new Map<number, { x: number; y: number }>();
    let panning = false;

    const draw = () => {
      raf = 0;
      const size = store.getSize();
      if (size.width === 0 || size.height === 0) return;
      const stats = renderScene(ctx, {
        size,
        dpr,
        viewport: store.get(),
        objects: doc.getObjects(),
        palette: paletteRef.current,
      });
      onFrameRef.current?.(stats);
    };
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(draw);
    };
    scheduleRef.current = schedule;

    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      dpr = window.devicePixelRatio || 1;
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      store.setSize({ width, height });
      if (!store.hasFitted) store.fit(contentBounds(doc.getObjects()));
      schedule();
    };

    const local = (e: { clientX: number; clientY: number }) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };

    const updateCursor = () => {
      const canPan = panPrimaryRef.current || spaceHeld;
      canvas.style.cursor = panning ? 'grabbing' : canPan ? 'grab' : 'default';
    };

    const onPointerDown = (e: PointerEvent) => {
      const wantsPan = e.button === 1 || (e.button === 0 && (panPrimaryRef.current || spaceHeld));
      if (!wantsPan && pointers.size === 0) return;
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, local(e));
      panning = true;
      updateCursor();
      e.preventDefault();
    };

    const onPointerMove = (e: PointerEvent) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const next = local(e);

      if (pointers.size === 2) {
        // Two-finger gesture: pinch to zoom around the midpoint, drag to pan.
        const [a, b] = [...pointers.values()] as [
          { x: number; y: number },
          { x: number; y: number },
        ];
        const prevMid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        const prevDist = Math.hypot(a.x - b.x, a.y - b.y);
        pointers.set(e.pointerId, next);
        const [c, d] = [...pointers.values()] as [
          { x: number; y: number },
          { x: number; y: number },
        ];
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
      if (!pointers.delete(e.pointerId)) return;
      if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
      if (pointers.size === 0) panning = false;
      updateCursor();
    };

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
        updateCursor();
        e.preventDefault();
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        spaceHeld = false;
        updateCursor();
      }
    };
    const onBlur = () => {
      spaceHeld = false;
      pointers.clear();
      panning = false;
      updateCursor();
    };

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);
    window.addEventListener('resize', resize); // also fires on browser zoom (dpr change)
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerEnd);
    canvas.addEventListener('pointercancel', onPointerEnd);
    canvas.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    const unsubDoc = doc.subscribe(schedule);
    const unsubView = store.subscribe(schedule);

    updateCursor();
    resize();

    return () => {
      if (raf) cancelAnimationFrame(raf);
      observer.disconnect();
      window.removeEventListener('resize', resize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerEnd);
      canvas.removeEventListener('pointercancel', onPointerEnd);
      canvas.removeEventListener('wheel', onWheel);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      unsubDoc();
      unsubView();
      scheduleRef.current = () => {};
    };
  }, [canvasRef, doc, store]);

  // Theme or tool changes need a redraw / cursor refresh but must not tear down listeners.
  useEffect(() => {
    scheduleRef.current();
    const canvas = canvasRef.current;
    if (canvas) canvas.style.cursor = panWithPrimary ? 'grab' : 'default';
  }, [palette, panWithPrimary, canvasRef]);
}
