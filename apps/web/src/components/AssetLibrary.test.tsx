import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AssetLibrary } from './AssetLibrary';

beforeEach(() => localStorage.clear());

const setup = (onInsert = vi.fn(() => ({ ok: true }))) => {
  render(<AssetLibrary onInsert={onInsert} onClose={() => {}} />);
  return onInsert;
};

describe('AssetLibrary', () => {
  it('inserts the clicked asset and lists it under Recent', async () => {
    const user = userEvent.setup();
    const onInsert = setup();
    await user.click(screen.getByRole('button', { name: 'Add New' }));
    expect(onInsert).toHaveBeenCalledTimes(1);
    expect((onInsert.mock.calls[0] as unknown[][])[0]!.length).toBe(3);
    await user.click(screen.getByRole('tab', { name: 'Recent' }));
    expect(screen.getByRole('button', { name: 'Add New' })).toBeInTheDocument();
  });

  it('searches and shows an honest empty state', async () => {
    const user = userEvent.setup();
    setup();
    await user.type(screen.getByRole('searchbox', { name: 'Search assets' }), 'polaroid');
    expect(screen.getByRole('button', { name: 'Add Photo frame' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add New' })).toBeNull();
    await user.clear(screen.getByRole('searchbox'));
    await user.type(screen.getByRole('searchbox'), 'qqqq');
    expect(screen.getByText(/No assets match/)).toBeInTheDocument();
  });

  it('favourites persist to the Favourites tab', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole('button', { name: 'Favourite Ribbon' }));
    await user.click(screen.getByRole('tab', { name: 'Favourites' }));
    const grid = screen.getByRole('list');
    expect(within(grid).getAllByRole('listitem')).toHaveLength(1);
    expect(screen.getByRole('button', { name: 'Unfavourite Ribbon' })).toBeInTheDocument();
  });

  it('shows the refusal message when the board cannot take the asset', async () => {
    const user = userEvent.setup();
    setup(vi.fn(() => ({ ok: false, message: 'This board is full.' }) as never));
    await user.click(screen.getByRole('button', { name: 'Add New' }));
    expect(screen.getByRole('alert')).toHaveTextContent('This board is full.');
    await user.click(screen.getByRole('tab', { name: 'Recent' }));
    expect(screen.queryByRole('button', { name: 'Add New' })).toBeNull();
  });

  it('states the licence honestly', () => {
    setup();
    expect(screen.getByText(/original, generated in code/)).toBeInTheDocument();
  });
});
