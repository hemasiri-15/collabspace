import { BoardDoc } from '@collabspace/collaboration';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { EditorController } from '../canvas/editorController';
import { ViewportStore } from '../canvas/viewportStore';
import type { ToolId } from '../state/uiSlice';
import { TextEditorOverlay } from './TextEditorOverlay';

let doc: BoardDoc;
let store: ViewportStore;
let controller: EditorController;
let tool: ToolId;

beforeEach(() => {
  doc = new BoardDoc();
  store = new ViewportStore();
  store.setSize({ width: 800, height: 600 });
  store.set({ x: 0, y: 0, zoom: 2 });
  tool = 'select';
  controller = new EditorController({
    doc,
    viewport: store,
    getTool: () => tool,
    requestTool: (t) => (tool = t),
  });
});

const mount = () => render(<TextEditorOverlay controller={controller} store={store} ink="#eee" />);

describe('TextEditorOverlay', () => {
  it('renders nothing unless something is being edited', () => {
    mount();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
  });

  it('edits an existing sticky: positioned in screen space, prefilled and focused', () => {
    const s = doc.add({
      type: 'sticky',
      x: 50,
      y: 40,
      width: 170,
      height: 130,
      text: 'old',
      fontSize: 17,
      color: '#fde68a',
    });
    mount();
    act(() => controller.startEdit(s.id));
    const box = screen.getByRole('textbox', { name: 'Edit sticky note' }) as HTMLTextAreaElement;
    expect(box.value).toBe('old');
    expect(box).toHaveFocus();
    expect(box.style.left).toBe('100px'); // 50 world units at zoom 2
    expect(box.style.top).toBe('80px');
    expect(box.style.width).toBe('340px');
    expect(box.style.background).toContain('253, 230, 138');
  });

  it('typing updates the controller; blur commits one document change', () => {
    const s = doc.add({
      type: 'sticky',
      x: 0,
      y: 0,
      width: 170,
      height: 130,
      text: 'old',
      fontSize: 17,
      color: '#fde68a',
    });
    doc.clearHistory();
    mount();
    act(() => controller.startEdit(s.id));
    const box = screen.getByRole('textbox');
    fireEvent.change(box, { target: { value: 'new words' } });
    expect(doc.getObject(s.id)).toMatchObject({ text: 'old' }); // nothing written while typing
    fireEvent.blur(box);
    expect(doc.getObject(s.id)).toMatchObject({ text: 'new words' });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    doc.undo();
    expect(doc.getObject(s.id)).toMatchObject({ text: 'old' });
    expect(doc.canUndo()).toBe(false);
  });

  it('Escape discards the edit; Ctrl+Enter commits it', () => {
    const s = doc.add({
      type: 'sticky',
      x: 0,
      y: 0,
      width: 170,
      height: 130,
      text: 'keep',
      fontSize: 17,
      color: '#fde68a',
    });
    mount();
    act(() => controller.startEdit(s.id));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'discard me' } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Escape' });
    expect(doc.getObject(s.id)).toMatchObject({ text: 'keep' });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();

    act(() => controller.startEdit(s.id));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'saved' } });
    fireEvent.keyDown(screen.getByRole('textbox'), { key: 'Enter', ctrlKey: true });
    expect(doc.getObject(s.id)).toMatchObject({ text: 'saved' });
  });

  it('creates new text from the text tool and leaves nothing behind when empty', () => {
    mount();
    tool = 'text';
    act(() => {
      controller.pointerDown({ x: 200, y: 100 });
      controller.pointerUp({ x: 200, y: 100 });
    });
    const box = screen.getByRole('textbox', { name: 'Edit text' });
    expect(box).toHaveFocus();
    fireEvent.blur(box); // empty
    expect(doc.size).toBe(0);
    expect(doc.canUndo()).toBe(false);

    tool = 'text';
    act(() => {
      controller.pointerDown({ x: 200, y: 100 });
      controller.pointerUp({ x: 200, y: 100 });
    });
    fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Hello' } });
    fireEvent.blur(screen.getByRole('textbox'));
    expect(doc.getObjects()[0]).toMatchObject({ type: 'text', text: 'Hello', x: 100, y: 50 });
  });
});

describe('TextEditorOverlay with rotation', () => {
  const sticky = (extra: Record<string, unknown> = {}) =>
    doc.add({
      type: 'sticky',
      x: 50,
      y: 40,
      width: 170,
      height: 130,
      text: 'old',
      fontSize: 17,
      color: '#fde68a',
      ...extra,
    } as never);

  it('rotates the editing box about the object centre, in screen pixels', () => {
    const s = sticky({ rotation: 30 });
    mount();
    act(() => controller.startEdit(s.id));
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(box.style.transform).toBe('rotate(30deg)');
    expect(box.style.transformOrigin).toBe('170px 130px'); // half of 340 x 260 (zoom 2)
    expect(box.style.left).toBe('100px'); // the unrotated frame's own top-left
  });

  it('adds no transform for unrotated objects', () => {
    const s = sticky();
    mount();
    act(() => controller.startEdit(s.id));
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(box.style.transform).toBe('');
  });

  it('keeps typing, focus and commit-on-blur working while rotated', () => {
    const s = sticky({ rotation: -75 });
    mount();
    act(() => controller.startEdit(s.id));
    const box = screen.getByRole('textbox') as HTMLTextAreaElement;
    expect(box).toHaveFocus();
    fireEvent.change(box, { target: { value: 'new text' } });
    fireEvent.blur(box);
    expect(doc.getObject(s.id)).toMatchObject({ text: 'new text', rotation: -75 });
  });
});
