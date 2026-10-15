import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { BoardDoc } from '@collabspace/collaboration';
import { EditorController } from '../canvas/editorController';
import { ViewportStore } from '../canvas/viewportStore';
import { LayersPanel, layerLabel } from './LayersPanel';

function setup() {
  const doc = new BoardDoc();
  const controller = new EditorController({
    doc,
    viewport: new ViewportStore(),
    getTool: () => 'select',
    requestTool: () => {},
  });
  return { doc, controller };
}
const rect = {
  type: 'rectangle',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  fill: 'transparent',
  stroke: 'auto',
  strokeWidth: 2,
} as const;

describe('LayersPanel', () => {
  it('lists objects topmost first and selects on click', async () => {
    const { doc, controller } = setup();
    const a = doc.add(rect);
    doc.add({
      type: 'text',
      x: 0,
      y: 0,
      width: 40,
      height: 20,
      text: 'Hello world',
      fontSize: 16,
      color: 'auto',
    });
    render(<LayersPanel doc={doc} controller={controller} onClose={() => {}} />);
    const items = screen.getAllByRole('button', { pressed: false });
    expect(items[0]).toHaveTextContent('Hello world'); // added last = on top
    await userEvent.click(screen.getByRole('button', { name: /Rectangle/ }));
    expect(controller.session.selectedIds).toEqual([a.id]);
    expect(screen.getByRole('button', { name: /Rectangle/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('reflects remote changes: a deleted object disappears and is no longer selected', () => {
    const { doc, controller } = setup();
    const a = doc.add(rect);
    controller.session.select([a.id]);
    render(<LayersPanel doc={doc} controller={controller} onClose={() => {}} />);
    act(() => doc.remove([a.id]));
    expect(screen.getByText('Nothing on the board yet.')).toBeInTheDocument();
    expect(controller.session.selectedIds).toEqual([]);
  });

  it('labels text by content and truncates long content', () => {
    const long = {
      id: 't',
      z: 1,
      type: 'text',
      x: 0,
      y: 0,
      width: 1,
      height: 1,
      text: 'x'.repeat(60),
      fontSize: 16,
      color: 'auto',
    } as const;
    expect(layerLabel(long).length).toBeLessThanOrEqual(28);
    expect(layerLabel({ ...long, text: '  ' })).toBe('Text');
  });
});
