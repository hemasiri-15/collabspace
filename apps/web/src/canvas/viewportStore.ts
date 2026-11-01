import { useSyncExternalStore } from 'react';
import {
  DEFAULT_VIEWPORT,
  fitBounds,
  NO_INSETS,
  panBy,
  zoomAt,
  type Insets,
  type Point,
  type Rect,
  type Size,
  type Viewport,
} from './viewport';

/**
 * Holds the camera outside React. Pointer and wheel handlers update it many times per second and
 * the renderer reads it directly, so React never re-renders per pointer event. Components that
 * show camera-derived values (like the zoom label) subscribe through `useZoom`.
 */
export class ViewportStore {
  private viewport: Viewport = DEFAULT_VIEWPORT;
  private size: Size = { width: 0, height: 0 };
  private fitted = false;
  private insets: Insets = NO_INSETS;
  private readonly listeners = new Set<() => void>();

  get(): Viewport {
    return this.viewport;
  }

  getSize(): Size {
    return this.size;
  }

  get hasFitted(): boolean {
    return this.fitted;
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  set(next: Viewport): void {
    if (
      next.x === this.viewport.x &&
      next.y === this.viewport.y &&
      next.zoom === this.viewport.zoom
    )
      return;
    this.viewport = next;
    this.listeners.forEach((l) => l());
  }

  setSize(size: Size): void {
    if (size.width === this.size.width && size.height === this.size.height) return;
    this.size = size;
    this.listeners.forEach((l) => l());
  }

  panBy(dx: number, dy: number): void {
    this.set(panBy(this.viewport, dx, dy));
  }

  zoomAt(anchor: Point, nextZoom: number): void {
    this.set(zoomAt(this.viewport, anchor, nextZoom));
  }

  zoomAtCenter(factor: number): void {
    const anchor = { x: this.size.width / 2, y: this.size.height / 2 };
    this.zoomAt(anchor, this.viewport.zoom * factor);
  }

  resetZoom(): void {
    this.zoomAt({ x: this.size.width / 2, y: this.size.height / 2 }, 1);
  }

  /** Screen areas covered by floating UI; "fit" keeps content clear of them. */
  setInsets(insets: Insets): void {
    this.insets = insets;
  }

  fit(bounds: Rect | null): void {
    this.fitted = true;
    this.set(bounds ? fitBounds(bounds, this.size, 56, 1.5, this.insets) : DEFAULT_VIEWPORT);
  }
}

export function useZoom(store: ViewportStore): number {
  return useSyncExternalStore(store.subscribe, () => store.get().zoom);
}

/** The whole camera, for overlays that must track it (e.g. the text editor). Re-renders on every camera change. */
export function useViewport(store: ViewportStore): Viewport {
  return useSyncExternalStore(store.subscribe, () => store.get());
}
