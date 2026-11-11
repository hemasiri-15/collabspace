// Bundled for the browser by browserRender.mjs. Not part of the app build.
import { BoardDoc } from '@collabspace/collaboration';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { EditorController } from '../src/canvas/editorController';
import { ViewportStore } from '../src/canvas/viewportStore';
import css from '../src/styles/global.css?inline';
import { TextEditorOverlay } from '../src/components/TextEditorOverlay';

/** Mounts the real overlay over a board holding one sticky note or text box, and starts editing it. */
const style = document.createElement('style');
style.textContent = css; // the app's real stylesheet: the overlay is positioned by its CSS class
document.head.appendChild(style);

function mountEditor(kind: 'sticky' | 'text', rotation: number | undefined, zoom: number) {
  const doc = new BoardDoc();
  const store = new ViewportStore();
  store.setSize({ width: 800, height: 600 });
  store.set({ x: 0, y: 0, zoom });
  const controller = new EditorController({
    doc,
    viewport: store,
    getTool: () => 'select',
    requestTool: () => {},
  });
  const base = {
    x: 100,
    y: 80,
    width: 170,
    height: 110,
    text: 'hello world',
    color: '#fde68a',
    ...(rotation === undefined ? {} : { rotation }),
  };
  const obj =
    kind === 'sticky'
      ? doc.add({ type: 'sticky', fontSize: 17, ...base } as never)
      : doc.add({
          type: 'text',
          fontSize: 20,
          ...base,
          color: '#222222',
          width: 120,
          height: 30,
        } as never);
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:0;top:0;width:800px;height:600px';
  document.body.appendChild(host);
  createRoot(host).render(createElement(TextEditorOverlay, { controller, store, ink: '#000' }));
  return { doc, controller, obj };
}
(window as unknown as { E: unknown }).E = { mountEditor };
