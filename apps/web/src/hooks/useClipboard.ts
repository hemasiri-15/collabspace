import { useEffect } from 'react';
import type { EditorController } from '../canvas/editorController';

function ownsClipboard(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
  );
}

/**
 * Copy, cut and paste of board objects through the browser's own clipboard events. Using the events
 * (rather than reading the clipboard from a key press) needs no permission prompt, works on paste
 * from another tab or board, and leaves text fields and the text editor to behave as normal.
 */
export function useClipboard(
  controller: EditorController,
  onNotice: (message: string) => void,
): void {
  useEffect(() => {
    const blocked = (e: ClipboardEvent) =>
      ownsClipboard(e.target) ||
      !!document.querySelector('dialog[open]') ||
      !!window.getSelection()?.toString() ||
      !e.clipboardData;

    const onCopy = (e: ClipboardEvent, cut: boolean) => {
      if (blocked(e) || !controller.session.selectedIds.length) return;
      const text = cut ? controller.cutSelection() : controller.copySelection();
      if (!text) {
        onNotice('That selection is too large to copy.');
        return;
      }
      e.clipboardData!.setData('text/plain', text);
      e.preventDefault();
    };
    const copy = (e: ClipboardEvent) => onCopy(e, false);
    const cut = (e: ClipboardEvent) => onCopy(e, true);
    const paste = (e: ClipboardEvent) => {
      if (ownsClipboard(e.target) || document.querySelector('dialog[open]') || !e.clipboardData)
        return;
      const text = e.clipboardData.getData('text/plain');
      if (!text) return;
      e.preventDefault();
      const result = controller.paste(text);
      if (!result.ok && result.message) onNotice(result.message);
    };
    window.addEventListener('copy', copy);
    window.addEventListener('cut', cut);
    window.addEventListener('paste', paste);
    return () => {
      window.removeEventListener('copy', copy);
      window.removeEventListener('cut', cut);
      window.removeEventListener('paste', paste);
    };
  }, [controller, onNotice]);
}
