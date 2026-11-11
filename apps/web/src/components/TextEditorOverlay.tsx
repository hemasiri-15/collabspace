import { useLayoutEffect, useRef } from 'react';
import type { BoardObject } from '@collabspace/shared';
import type { EditorController } from '../canvas/editorController';
import { useEditorSession } from '../canvas/editorSession';
import { resolveColor } from '../canvas/palette';
import { rotationOf } from '../canvas/rotation';
import { LINE_HEIGHT, measureText, FONT_FAMILY } from '../canvas/text';
import { useViewport, type ViewportStore } from '../canvas/viewportStore';
import { LIMITS } from '@collabspace/shared';

interface Props {
  controller: EditorController;
  store: ViewportStore;
  /** Concrete colour that `auto` resolves to in the current theme. */
  ink: string;
}

/**
 * A native <textarea> positioned over the object being edited, so typing, IME, selection and
 * spell-check all behave natively. The text lives in the controller and is written to the
 * document once, on commit (blur or Ctrl/Cmd+Enter); Escape discards.
 */
export function TextEditorOverlay({ controller, store, ink }: Props) {
  const { editing } = useEditorSession(controller.session);
  const viewport = useViewport(store);
  const obj = editing ? controller.getEditingObject() : null;
  if (!editing || !obj || (obj.type !== 'text' && obj.type !== 'sticky')) return null;
  return (
    <EditorBox
      key={editing.id}
      controller={controller}
      obj={obj}
      zoom={viewport.zoom}
      x={(obj.x - viewport.x) * viewport.zoom}
      y={(obj.y - viewport.y) * viewport.zoom}
      ink={ink}
      isNew={editing.isNew}
    />
  );
}

interface BoxProps {
  controller: EditorController;
  obj: Extract<BoardObject, { type: 'text' | 'sticky' }>;
  zoom: number;
  x: number;
  y: number;
  ink: string;
  isNew: boolean;
}

function EditorBox({ controller, obj, zoom, x, y, ink, isNew }: BoxProps) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const fontPx = obj.fontSize * zoom;
  const isSticky = obj.type === 'sticky';
  const rotation = rotationOf(obj);

  // Text boxes grow with their content; sticky notes keep their size.
  const fit = () => {
    const ta = ref.current;
    if (!ta || isSticky) return;
    const m = measureText(ta.value || ' ', obj.fontSize);
    ta.style.width = `${Math.max(60, m.width + obj.fontSize) * zoom}px`;
    ta.style.height = `${m.height * zoom + 6}px`;
  };

  useLayoutEffect(() => {
    const ta = ref.current;
    if (!ta) return;
    ta.value = controller.getEditText();
    fit();
    ta.focus();
    if (isNew) ta.setSelectionRange(ta.value.length, ta.value.length);
    else ta.select();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(fit); // re-fit when the zoom changes

  const pad = isSticky ? 14 * zoom : 0;
  return (
    <textarea
      ref={ref}
      className={isSticky ? 'text-editor text-editor-sticky' : 'text-editor'}
      aria-label={isSticky ? 'Edit sticky note' : 'Edit text'}
      maxLength={LIMITS.maxTextLength}
      spellCheck
      style={{
        left: x,
        top: y,
        ...(isSticky
          ? {
              width: obj.width * zoom,
              height: obj.height * zoom,
              background: obj.color,
              borderRadius: 6 * zoom,
            }
          : {}),
        // A rotated object is edited rotated about ITS centre (the textarea's top-left sits on the
        // frame's top-left), so the text stays where it is drawn. The browser keeps caret,
        // selection and keyboard behaviour inside a transformed element.
        ...(rotation !== 0
          ? {
              transform: `rotate(${rotation}deg)`,
              transformOrigin: `${(obj.width * zoom) / 2}px ${(obj.height * zoom) / 2}px`,
            }
          : {}),
        padding: pad,
        fontSize: fontPx,
        lineHeight: LINE_HEIGHT,
        fontFamily: FONT_FAMILY,
        color: isSticky ? '#1f2430' : resolveColor(obj.color, ink),
      }}
      onChange={(e) => {
        controller.setEditText(e.target.value);
        fit();
      }}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') {
          e.preventDefault();
          controller.cancelEdit();
        } else if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          controller.commitEdit();
        }
      }}
      onBlur={() => controller.commitEdit()}
    />
  );
}
