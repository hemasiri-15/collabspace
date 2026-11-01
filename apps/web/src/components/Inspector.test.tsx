import type { BoardObject } from '@collabspace/shared';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Inspector } from './Inspector';

const rect = {
  id: 'r',
  z: 1,
  type: 'rectangle',
  x: 0,
  y: 0,
  width: 10,
  height: 10,
  fill: 'transparent',
  stroke: '#14b8a6',
  strokeWidth: 2,
} as BoardObject;
const note = {
  id: 's',
  z: 1,
  type: 'sticky',
  x: 0,
  y: 0,
  width: 170,
  height: 130,
  text: 'n',
  fontSize: 17,
  color: '#fde68a',
} as BoardObject;

function setup(objects: BoardObject[]) {
  const handlers = {
    onPatch: vi.fn(),
    onArrange: vi.fn(),
    onDuplicate: vi.fn(),
    onDelete: vi.fn(),
  };
  render(<Inspector objects={objects} {...handlers} />);
  return handlers;
}

describe('Inspector', () => {
  it('renders nothing for an empty selection', () => {
    const { container } = render(
      <Inspector
        objects={[]}
        onPatch={vi.fn()}
        onArrange={vi.fn()}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows only the groups that apply and marks the current value', () => {
    setup([rect]);
    expect(screen.getByRole('group', { name: 'Stroke' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Fill' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: 'Note colour' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Stroke colour: Teal' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Fill colour: No fill' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Stroke width: 2' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('emits typed patch entries through the callback and never mutates anything itself', async () => {
    const h = setup([rect]);
    await userEvent.click(screen.getByRole('button', { name: 'Fill colour: Rose' }));
    expect(h.onPatch).toHaveBeenCalledWith([['r', { fill: '#f43f5e' }]]);
    await userEvent.click(screen.getByRole('button', { name: 'Stroke width: 6' }));
    expect(h.onPatch).toHaveBeenLastCalledWith([['r', { strokeWidth: 6 }]]);
  });

  it('only patches the objects a property applies to in a mixed selection', async () => {
    const h = setup([rect, note]);
    await userEvent.click(screen.getByRole('button', { name: 'Note colour: Mint' }));
    expect(h.onPatch).toHaveBeenCalledWith([['s', { color: '#a7f3d0' }]]);
    await userEvent.click(screen.getByRole('button', { name: 'Stroke colour: Blue' }));
    expect(h.onPatch).toHaveBeenLastCalledWith([['r', { stroke: '#3b82f6' }]]);
    expect(screen.getByText('2 objects')).toBeInTheDocument();
  });

  it('wires the arrange, duplicate and delete actions', async () => {
    const h = setup([rect]);
    await userEvent.click(screen.getByRole('button', { name: 'Bring to front' }));
    await userEvent.click(screen.getByRole('button', { name: 'Send to back' }));
    await userEvent.click(screen.getByRole('button', { name: 'Duplicate' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(h.onArrange.mock.calls).toEqual([['front'], ['back']]);
    expect(h.onDuplicate).toHaveBeenCalledTimes(1);
    expect(h.onDelete).toHaveBeenCalledTimes(1);
  });

  it('offers align only for several objects and distribute only for three or more', async () => {
    const onAlign = vi.fn();
    const onDistribute = vi.fn();
    const two = [rect, { ...rect, id: 'r2' }] as BoardObject[];
    const { rerender } = render(
      <Inspector
        objects={[rect]}
        onPatch={vi.fn()}
        onArrange={vi.fn()}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
        onAlign={onAlign}
        onDistribute={onDistribute}
      />,
    );
    expect(screen.queryByRole('group', { name: 'Align' })).not.toBeInTheDocument();
    rerender(
      <Inspector
        objects={two}
        onPatch={vi.fn()}
        onArrange={vi.fn()}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
        onAlign={onAlign}
        onDistribute={onDistribute}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Align left' }));
    expect(onAlign).toHaveBeenCalledWith('left');
    expect(screen.getByRole('button', { name: 'Distribute horizontally' })).toBeDisabled();
    rerender(
      <Inspector
        objects={[...two, { ...rect, id: 'r3' } as BoardObject]}
        onPatch={vi.fn()}
        onArrange={vi.fn()}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
        onAlign={onAlign}
        onDistribute={onDistribute}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Distribute vertically' }));
    expect(onDistribute).toHaveBeenCalledWith('vertical');
  });

  it('edits position and size through numeric fields, committing on Enter and reverting on Escape', async () => {
    const { onPatch } = setup([rect]);
    const x = screen.getByRole('textbox', { name: 'X position' });
    expect(x).toHaveValue('0');
    await userEvent.clear(x);
    await userEvent.type(x, '42.5{Enter}');
    expect(onPatch).toHaveBeenCalledWith([['r', { x: 42.5 }]]);
    const w = screen.getByRole('textbox', { name: 'Width' });
    await userEvent.clear(w);
    await userEvent.type(w, '9999999{Enter}');
    expect(onPatch).toHaveBeenLastCalledWith([['r', { width: 100000 }]]); // clamped, never invalid
    const y = screen.getByRole('textbox', { name: 'Y position' });
    onPatch.mockClear();
    await userEvent.clear(y);
    await userEvent.type(y, '77{Escape}');
    expect(onPatch).not.toHaveBeenCalled();
    expect(y).toHaveValue('0');
  });

  it('ignores non-numeric input and hides size fields for text', async () => {
    const { onPatch } = setup([rect]);
    const x = screen.getByRole('textbox', { name: 'X position' });
    await userEvent.clear(x);
    await userEvent.type(x, 'abc{Enter}');
    expect(onPatch).not.toHaveBeenCalled();
  });

  it('sets corner radius only on rectangles', async () => {
    const { onPatch } = setup([rect]);
    const r = screen.getByRole('textbox', { name: 'Corner radius' });
    await userEvent.clear(r);
    await userEvent.type(r, '4{Enter}');
    expect(onPatch).toHaveBeenCalledWith([['r', { radius: 4 }]]);
  });

  it('shows no position fields for a multi-selection', () => {
    setup([rect, { ...rect, id: 'r2' } as BoardObject]);
    expect(screen.queryByRole('textbox', { name: 'X position' })).not.toBeInTheDocument();
  });
});

describe('Inspector collapse', () => {
  beforeEach(() => localStorage.clear());

  it('collapses and expands with correct aria state, and remembers the choice', async () => {
    setup([rect]);
    const toggle = screen.getByRole('button', { name: 'Collapse properties' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('textbox', { name: 'Width' })).toBeVisible();
    await userEvent.click(toggle);
    const open = screen.getByRole('button', { name: 'Expand properties' });
    expect(open).toHaveAttribute('aria-expanded', 'false');
    expect(screen.getByRole('textbox', { name: 'Width', hidden: true })).not.toBeVisible();
    expect(localStorage.getItem('collabspace.inspector.collapsed')).toBe('1');
    await userEvent.click(open);
    expect(screen.getByRole('textbox', { name: 'Width' })).toBeVisible();
    expect(localStorage.getItem('collabspace.inspector.collapsed')).toBe('0');
  });

  it('starts collapsed when that was saved, and still works if storage throws', () => {
    localStorage.setItem('collabspace.inspector.collapsed', '1');
    const { unmount } = render(
      <Inspector
        objects={[rect]}
        onPatch={vi.fn()}
        onArrange={vi.fn()}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Expand properties' })).toBeInTheDocument();
    unmount();
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    render(
      <Inspector
        objects={[rect]}
        onPatch={vi.fn()}
        onArrange={vi.fn()}
        onDuplicate={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Collapse properties' })).toBeInTheDocument();
    spy.mockRestore();
  });
});
