import { BoardDoc } from '@collabspace/collaboration';
import { fireEvent, render } from '@testing-library/react';
import { useEffect, useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ToolId } from '../state/uiSlice';
import { EditorController } from './editorController';
import { canvasPalettes } from './palette';
import { useCanvas } from './useCanvas';
import { ViewportStore } from './viewportStore';

// A recording stand-in for CanvasRenderingContext2D: any method is a no-op, text measures 10px/char.
function fakeContext() {
  const calls: string[] = [];
  const ctx = new Proxy({} as Record<string, unknown>, {
    get(target, prop: string) {
      if (prop in target) return target[prop];
      if (prop === 'measureText') return (t: string) => ({ width: t.length * 10 });
      return (...args: unknown[]) => void calls.push(`${prop}(${args.length})`);
    },
    set(target, prop: string, value) {
      target[prop] = value;
      return true;
    },
  });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

let doc: BoardDoc;
let store: ViewportStore;
let controller: EditorController;
let tool: ToolId;
let rendered: ReturnType<typeof fakeContext>;

function Harness() {
  const ref = useRef<HTMLCanvasElement>(null);
  const [, force] = useState(0);
  useCanvas({ canvasRef: ref, doc, store, controller, palette: canvasPalettes.dark, tool });
  useEffect(() => void force(1), []);
  return <canvas ref={ref} data-testid="canvas" />;
}

const down = (el: Element, x: number, y: number, init: object = {}) =>
  fireEvent.pointerDown(el, { clientX: x, clientY: y, pointerId: 1, button: 0, ...init });
const move = (el: Element, x: number, y: number, init: object = {}) =>
  fireEvent.pointerMove(el, { clientX: x, clientY: y, pointerId: 1, ...init });
const up = (el: Element, x: number, y: number) =>
  fireEvent.pointerUp(el, { clientX: x, clientY: y, pointerId: 1, button: 0 });

beforeEach(() => {
  doc = new BoardDoc();
  store = new ViewportStore();
  tool = 'select';
  controller = new EditorController({
    doc,
    viewport: store,
    getTool: () => tool,
    requestTool: (t) => (tool = t),
  });
  rendered = fakeContext();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(() => rendered.ctx);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    left: 0,
    top: 0,
    width: 800,
    height: 600,
    right: 800,
    bottom: 600,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });
  HTMLElement.prototype.setPointerCapture = vi.fn();
  HTMLElement.prototype.releasePointerCapture = vi.fn();
  HTMLElement.prototype.hasPointerCapture = vi.fn(() => false);
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    },
  );
  store.setInsets({ top: 0, right: 0, bottom: 0, left: 0 });
});
afterEach(() => vi.unstubAllGlobals());

describe('useCanvas pointer wiring', () => {
  it('sizes the camera from the canvas and draws frames', async () => {
    render(<Harness />);
    expect(store.getSize()).toEqual({ width: 800, height: 600 });
    await vi.waitFor(() => expect(rendered.calls.length).toBeGreaterThan(0));
  });

  it('forwards a drag with the rectangle tool to the controller, creating one undoable rectangle', () => {
    tool = 'rectangle';
    store.set({ x: 0, y: 0, zoom: 1 });
    const { getByTestId } = render(<Harness />);
    const canvas = getByTestId('canvas');
    store.set({ x: 0, y: 0, zoom: 1 }); // after the initial fit
    down(canvas, 100, 100);
    move(canvas, 200, 160);
    up(canvas, 200, 160);
    expect(doc.getObjects()).toHaveLength(1);
    expect(doc.getObjects()[0]).toMatchObject({
      type: 'rectangle',
      x: 100,
      y: 100,
      width: 100,
      height: 60,
    });
    doc.undo();
    expect(doc.size).toBe(0);
  });

  it('pans with the hand tool instead of editing', () => {
    tool = 'hand';
    const { getByTestId } = render(<Harness />);
    const canvas = getByTestId('canvas');
    store.set({ x: 0, y: 0, zoom: 1 });
    down(canvas, 300, 300);
    move(canvas, 350, 320);
    up(canvas, 350, 320);
    expect(store.get()).toMatchObject({ x: -50, y: -20 });
    expect(doc.size).toBe(0);
  });

  it('pans with the middle button even while a drawing tool is active', () => {
    tool = 'rectangle';
    const { getByTestId } = render(<Harness />);
    const canvas = getByTestId('canvas');
    store.set({ x: 0, y: 0, zoom: 1 });
    fireEvent.pointerDown(canvas, { clientX: 300, clientY: 300, pointerId: 1, button: 1 });
    move(canvas, 330, 300);
    up(canvas, 330, 300);
    expect(store.get().x).toBe(-30);
    expect(doc.size).toBe(0);
  });

  it('a second finger cancels an in-progress tool gesture (pinch takes over)', () => {
    tool = 'rectangle';
    const { getByTestId } = render(<Harness />);
    const canvas = getByTestId('canvas');
    store.set({ x: 0, y: 0, zoom: 1 });
    down(canvas, 100, 100);
    move(canvas, 200, 200);
    fireEvent.pointerDown(canvas, { clientX: 400, clientY: 400, pointerId: 2, button: 0 });
    up(canvas, 200, 200);
    fireEvent.pointerUp(canvas, { clientX: 400, clientY: 400, pointerId: 2, button: 0 });
    expect(doc.size).toBe(0);
    expect(controller.isGesturing).toBe(false);
  });

  it('allows viewers to pan and zoom using the wheel', () => {
    controller.setReadOnly(true);
    const { getByTestId } = render(<Harness />);
    const canvas = getByTestId('canvas');
    store.set({ x: 0, y: 0, zoom: 1 });

    fireEvent.wheel(canvas, { deltaX: 0, deltaY: 40, clientX: 10, clientY: 10 });
    expect(store.get().y).toBe(40);

    fireEvent.wheel(canvas, { deltaY: -100, ctrlKey: true, clientX: 400, clientY: 300 });
    expect(store.get().zoom).toBeGreaterThan(1);
    expect(doc.size).toBe(0);
  });

  it('wheel pans and ctrl+wheel zooms; double-click edits a sticky note', () => {
    const sticky = doc.add({
      type: 'sticky',
      x: 100,
      y: 100,
      width: 170,
      height: 130,
      text: 'hi',
      fontSize: 17,
      color: '#ff0',
    });
    const { getByTestId } = render(<Harness />);
    const canvas = getByTestId('canvas');
    store.set({ x: 0, y: 0, zoom: 1 });
    fireEvent.wheel(canvas, { deltaX: 0, deltaY: 40, clientX: 10, clientY: 10 });
    expect(store.get().y).toBe(40);
    store.set({ x: 0, y: 0, zoom: 1 });
    fireEvent.wheel(canvas, { deltaY: -100, ctrlKey: true, clientX: 400, clientY: 300 });
    expect(store.get().zoom).toBeGreaterThan(1);
    store.set({ x: 0, y: 0, zoom: 1 });
    fireEvent.doubleClick(canvas, { clientX: 150, clientY: 150 });
    expect(controller.session.getSnapshot().editing).toEqual({ id: sticky.id, isNew: false });
  });

  it('removes its listeners on unmount', () => {
    tool = 'rectangle';
    const { getByTestId, unmount } = render(<Harness />);
    const canvas = getByTestId('canvas');
    store.set({ x: 0, y: 0, zoom: 1 });
    unmount();
    down(canvas, 100, 100);
    move(canvas, 200, 200);
    up(canvas, 200, 200);
    expect(doc.size).toBe(0);
  });
});
