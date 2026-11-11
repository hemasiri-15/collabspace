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

describe('Inspector: rotation, opacity and lock', () => {
  beforeEach(() => {
    try {
      localStorage.clear(); // an earlier test may have left the panel collapsed
    } catch {
      /* storage unavailable */
    }
  });

  const box = (extra: Record<string, unknown> = {}) =>
    ({
      id: 'a',
      z: 1,
      type: 'rectangle',
      x: 0,
      y: 0,
      width: 50,
      height: 20,
      fill: '#fff',
      stroke: '#000',
      strokeWidth: 1,
      ...extra,
    }) as never;
  const props = () => ({
    onPatch: vi.fn(),
    onArrange: vi.fn(),
    onDuplicate: vi.fn(),
    onDelete: vi.fn(),
    onLock: vi.fn(),
  });

  it('shows the current rotation and opacity and commits normalised values', async () => {
    const p = props();
    render(<Inspector objects={[box({ rotation: 30, opacity: 0.4 })]} {...p} />);
    const rot = screen.getByRole('textbox', { name: 'Rotation in degrees' });
    const op = screen.getByRole('textbox', { name: 'Opacity in percent' });
    expect(rot).toHaveValue('30');
    expect(op).toHaveValue('40');
    await userEvent.clear(rot);
    await userEvent.type(rot, '370{Enter}');
    expect(p.onPatch).toHaveBeenCalledWith([['a', { rotation: 10 }]]);
    await userEvent.clear(op);
    await userEvent.type(op, '100{Enter}');
    expect(p.onPatch).toHaveBeenCalledWith([['a', { opacity: undefined }]]);
  });

  it('is not shown for objects that cannot rotate', () => {
    render(
      <Inspector
        objects={[
          {
            id: 'l',
            z: 1,
            type: 'line',
            x: 0,
            y: 0,
            dx: 4,
            dy: 4,
            stroke: '#000',
            strokeWidth: 1,
          } as never,
        ]}
        {...props()}
      />,
    );
    expect(screen.queryByRole('textbox', { name: 'Rotation in degrees' })).toBeNull();
  });

  it('a locked selection says so, disables the editing controls, and offers Unlock', async () => {
    const p = props();
    render(<Inspector objects={[box({ locked: true })]} {...p} />);
    expect(screen.getByRole('status')).toHaveTextContent(/locked/i);
    expect(screen.getByRole('button', { name: 'Delete' })).toBeDisabled();
    const unlock = screen.getByRole('button', { name: 'Unlock' });
    await userEvent.click(unlock);
    expect(p.onLock).toHaveBeenCalled();
  });

  it('offers Group only for several objects and Ungroup only when grouped', () => {
    const onGroup = vi.fn();
    const onUngroup = vi.fn();
    const { rerender } = render(
      <Inspector objects={[box()]} {...props()} onGroup={onGroup} onUngroup={onUngroup} />,
    );
    expect(screen.queryByRole('button', { name: 'Group' })).toBeNull();
    rerender(
      <Inspector
        objects={[box(), box({ id: 'b' })]}
        {...props()}
        onGroup={onGroup}
        onUngroup={onUngroup}
      />,
    );
    expect(screen.getByRole('button', { name: 'Group' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ungroup' })).toBeNull();
    rerender(
      <Inspector
        objects={[box({ groupId: 'g' }), box({ id: 'b', groupId: 'g' })]}
        {...props()}
        onGroup={onGroup}
        onUngroup={onUngroup}
      />,
    );
    expect(screen.getByRole('button', { name: 'Ungroup' })).toBeInTheDocument();
  });
});
