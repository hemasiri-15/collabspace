import { useEffect } from 'react';
import { toolForKey } from '../board/tools';
import type { ViewportStore } from '../canvas/viewportStore';
import { toolSelected, shortcutsToggled } from '../state/uiSlice';
import { useAppDispatch } from '../state/store';

/** View and tool shortcuts. Ignored while typing and when modifier keys are held. */
export function useBoardShortcuts(store: ViewportStore, fit: () => void): void {
  const dispatch = useAppDispatch();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
      )
        return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      switch (e.key) {
        case '+':
        case '=':
          store.zoomAtCenter(1.25);
          break;
        case '-':
        case '_':
          store.zoomAtCenter(1 / 1.25);
          break;
        case '0':
          store.resetZoom();
          break;
        case '1':
          fit();
          break;
        case '?':
          dispatch(shortcutsToggled(undefined));
          break;
        default: {
          const tool = toolForKey(e.key);
          if (!tool) return;
          dispatch(toolSelected(tool.id));
        }
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [store, fit, dispatch]);
}
