import { useSyncExternalStore } from 'react';
import type { BoardDoc } from '@collabspace/collaboration';
import type { PageSpec } from '@collabspace/shared';

// Methods are wrapped because BoardDoc's subscribe relies on `this`. The getters return cached,
// identity-stable values until the underlying structure changes.

/** The page of a design or deck (null for a whiteboard). */
export function usePage(doc: BoardDoc): PageSpec | null {
  return useSyncExternalStore(
    (l) => doc.subscribe(l),
    () => doc.getPage(),
  );
}

/** Slide ids in order (empty outside presentations). */
export function useSlideIds(doc: BoardDoc): readonly string[] {
  return useSyncExternalStore(
    (l) => doc.subscribe(l),
    () => doc.getSlideIds(),
  );
}
