import { useSyncExternalStore } from 'react';
import type { CollabClient } from '@collabspace/collaboration';

export function useCollabSnapshot(collab: CollabClient) {
  return useSyncExternalStore(collab.subscribe, collab.getSnapshot);
}

export function usePresence(collab: CollabClient) {
  return useSyncExternalStore(collab.subscribePresence, collab.getPresence);
}
