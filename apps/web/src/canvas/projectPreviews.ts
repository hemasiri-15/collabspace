/**
 * Linked previews for `projectRef` objects.
 *
 * A workspace card shows a read-only render of another project's LAST SAVED state. That is a
 * deliberate, documented choice (see docs/V4_ARCHITECTURE.md): the card is not an embedded editor
 * and it does not receive the project's live keystrokes. It is refreshed when the card first
 * appears, when it is older than `STALE_MS` and the card is drawn again, and on demand.
 *
 * This module only stores state and notifies; how a project is fetched and rendered is injected,
 * so it has no dependency on the renderer (which draws the cards) and is easy to test.
 */

export type PreviewStatus = 'loading' | 'ready' | 'missing' | 'error';

export interface PreviewEntry {
  status: PreviewStatus;
  /** Rendered preview, when ready. */
  image: CanvasImageSource | null;
  /** The project's current title and kind as read from the server. */
  title: string | null;
  kind: string | null;
  /** Pixel size of `image`. */
  width: number;
  height: number;
  loadedAt: number;
}

export interface LoadedProject {
  title: string;
  kind: string;
  image: CanvasImageSource | null;
  width: number;
  height: number;
}

/** Resolves a project, or `null` when it does not exist (deleted or never shared). */
export type ProjectLoader = (boardId: string, signal: AbortSignal) => Promise<LoadedProject | null>;

export const STALE_MS = 30_000;
const MAX_ENTRIES = 200;

let loader: ProjectLoader | null = null;
const entries = new Map<string, PreviewEntry>();
const inflight = new Map<string, AbortController>();
const listeners = new Set<() => void>();

const emit = () => {
  for (const fn of [...listeners]) fn();
};

export function configureProjectPreviews(next: ProjectLoader | null): void {
  loader = next;
  for (const c of inflight.values()) c.abort();
  inflight.clear();
  entries.clear();
}

export function onProjectPreview(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function load(boardId: string): void {
  if (!loader || inflight.has(boardId)) return;
  const controller = new AbortController();
  inflight.set(boardId, controller);
  const previous = entries.get(boardId);
  // Keep showing the old picture while a refresh runs; only a first load shows "loading".
  if (!previous) {
    if (entries.size >= MAX_ENTRIES) {
      const oldest = entries.keys().next().value;
      if (oldest !== undefined) entries.delete(oldest);
    }
    entries.set(boardId, {
      status: 'loading',
      image: null,
      title: null,
      kind: null,
      width: 0,
      height: 0,
      loadedAt: Date.now(),
    });
  }
  loader(boardId, controller.signal)
    .then((project) => {
      if (controller.signal.aborted) return;
      entries.set(
        boardId,
        project
          ? {
              status: 'ready',
              image: project.image,
              title: project.title,
              kind: project.kind,
              width: project.width,
              height: project.height,
              loadedAt: Date.now(),
            }
          : {
              status: 'missing',
              image: null,
              title: null,
              kind: null,
              width: 0,
              height: 0,
              loadedAt: Date.now(),
            },
      );
    })
    .catch(() => {
      if (controller.signal.aborted) return;
      const prev = entries.get(boardId);
      // A failed refresh keeps the last good picture.
      entries.set(
        boardId,
        prev && prev.status === 'ready'
          ? { ...prev, loadedAt: Date.now() }
          : { ...(prev as PreviewEntry), status: 'error', image: null, loadedAt: Date.now() },
      );
    })
    .finally(() => {
      if (inflight.get(boardId) === controller) inflight.delete(boardId);
      if (!controller.signal.aborted) emit();
    });
}

/** The current preview state for a project. Starts a load on first use and refreshes stale ones. */
export function getProjectPreview(boardId: string): PreviewEntry | null {
  if (!loader) return null;
  const entry = entries.get(boardId);
  if (!entry) {
    load(boardId);
    return entries.get(boardId) ?? null;
  }
  if (entry.status !== 'loading' && Date.now() - entry.loadedAt > STALE_MS) load(boardId);
  return entry;
}

/** Re-read these projects now (all known ones when no ids are given). */
export function refreshProjectPreviews(boardIds?: readonly string[]): void {
  for (const id of boardIds ?? [...entries.keys()]) load(id);
}

export function clearProjectPreviews(): void {
  for (const c of inflight.values()) c.abort();
  inflight.clear();
  entries.clear();
}
