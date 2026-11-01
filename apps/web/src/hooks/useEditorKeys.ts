import { useEffect } from 'react';
import type { EditorController } from '../canvas/editorController';

/** Editing shortcuts (delete, undo/redo, select all, duplicate, nudge, ...) routed to the controller. */
export function useEditorKeys(controller: EditorController): void {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target;
      if (
        t instanceof HTMLElement &&
        (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))
      )
        return;
      if (document.querySelector('dialog[open]')) return; // modal dialogs own the keyboard
      if (controller.handleKey(e)) e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [controller]);
}
