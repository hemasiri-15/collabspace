import { useSyncExternalStore } from 'react';
import type { BoardDoc } from '@collabspace/collaboration';

// Methods are wrapped (not passed bare) because BoardDoc's subscribe methods rely on `this`.

/** Increases on every document change; use it to recompute anything derived from objects. */
export function useDocVersion(doc: BoardDoc): number {
  return useSyncExternalStore(
    (l) => doc.subscribe(l),
    () => doc.getVersion(),
  );
}

export function useCanUndo(doc: BoardDoc): boolean {
  return useSyncExternalStore(
    (l) => doc.subscribeHistory(l),
    () => doc.canUndo(),
  );
}

export function useCanRedo(doc: BoardDoc): boolean {
  return useSyncExternalStore(
    (l) => doc.subscribeHistory(l),
    () => doc.canRedo(),
  );
}
