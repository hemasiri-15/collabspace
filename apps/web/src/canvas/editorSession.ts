import { useSyncExternalStore } from 'react';

export interface EditingState {
  id: string;
  /** True while the object only exists as a pending draft and is not yet in the document. */
  isNew: boolean;
}

export interface SessionSnapshot {
  readonly selectedIds: readonly string[];
  readonly editing: EditingState | null;
}

const EMPTY: SessionSnapshot = { selectedIds: [], editing: null };

/**
 * Local, ephemeral editor state: what this user has selected and which object is being edited in
 * the text overlay. It is deliberately NOT part of the shared document. (Later stages publish the
 * selection through presence so collaborators can see it.)
 *
 * Snapshots are immutable and replaced on change, so `useSyncExternalStore` can compare by
 * identity.
 */
export class EditorSession {
  private snapshot: SessionSnapshot = EMPTY;
  private readonly listeners = new Set<() => void>();

  getSnapshot = (): SessionSnapshot => this.snapshot;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  get selectedIds(): readonly string[] {
    return this.snapshot.selectedIds;
  }

  isSelected(id: string): boolean {
    return this.snapshot.selectedIds.includes(id);
  }

  select(ids: readonly string[]): void {
    const unique = [...new Set(ids)];
    const cur = this.snapshot.selectedIds;
    if (unique.length === cur.length && unique.every((id, i) => id === cur[i])) return;
    this.set({ ...this.snapshot, selectedIds: unique });
  }

  toggle(id: string): void {
    this.select(
      this.isSelected(id) ? this.selectedIds.filter((x) => x !== id) : [...this.selectedIds, id],
    );
  }

  clear(): void {
    this.select([]);
  }

  setEditing(editing: EditingState | null): void {
    const cur = this.snapshot.editing;
    if (cur?.id === editing?.id && cur?.isNew === editing?.isNew) return;
    this.set({ ...this.snapshot, editing });
  }

  /** Drop selected ids that no longer exist (deleted locally or remotely, or removed by undo). */
  prune(exists: (id: string) => boolean): void {
    const kept = this.snapshot.selectedIds.filter(exists);
    if (kept.length !== this.snapshot.selectedIds.length) this.select(kept);
    const editing = this.snapshot.editing;
    if (editing && !editing.isNew && !exists(editing.id)) this.setEditing(null);
  }

  private set(next: SessionSnapshot): void {
    this.snapshot = next;
    this.listeners.forEach((l) => l());
  }
}

export function useEditorSession(session: EditorSession): SessionSnapshot {
  return useSyncExternalStore(session.subscribe, session.getSnapshot);
}
