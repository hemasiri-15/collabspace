import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NewBoardObject } from '@collabspace/shared';
import { App } from '../App';
import { AiApiProvider } from '../api/AiApiContext';
import { BoardsApiProvider } from '../api/BoardsApiContext';
import { RealtimeProvider } from '../collab/RealtimeContext';
import { createStore } from '../state/store';
import { FakeAiApi } from '../testing/fakeAiApi';
import { FakeBoardsApi } from '../testing/fakeBoardsApi';
import { FakeRealtimeHub } from '../testing/fakeRealtime';
import { ThemeProvider } from './ThemeContext';

let api: FakeBoardsApi;
let hub: FakeRealtimeHub;
beforeEach(() => {
  api = new FakeBoardsApi();
  hub = new FakeRealtimeHub(api);
  localStorage.clear();
  document.documentElement.dataset.theme = 'dark';
});
afterEach(cleanup);

function renderAt(path: string) {
  render(
    <Provider store={createStore()}>
      <ThemeProvider>
        <BoardsApiProvider api={api}>
          <AiApiProvider api={FakeAiApi.disabled()}>
            <RealtimeProvider createSocket={hub.createSocket}>
              <MemoryRouter initialEntries={[path]}>
                <App />
              </MemoryRouter>
            </RealtimeProvider>
          </AiApiProvider>
        </BoardsApiProvider>
      </ThemeProvider>
    </Provider>,
  );
}

const rect: NewBoardObject = {
  type: 'rectangle',
  x: 10,
  y: 10,
  width: 100,
  height: 80,
  fill: '#336699',
  stroke: '#ff8800',
  strokeWidth: 2,
};
const note: NewBoardObject = {
  type: 'sticky',
  x: 200,
  y: 10,
  width: 170,
  height: 130,
  text: 'Keep me',
  fontSize: 17,
  color: '#fde68a',
};

async function openBoardAndSelectRect() {
  const board = api.seed('Colours', (d) => {
    d.add(rect);
    d.add(note);
  });
  renderAt(`/board/${board.id}`);
  await screen.findByRole('img', { name: /board canvas/i });
  await userEvent.click(screen.getByRole('button', { name: 'Layers' }));
  const layers = document.querySelector('.layers') as HTMLElement;
  await userEvent.click(within(layers).getAllByRole('button', { name: /^Rectangle/ })[0]!);
  return board;
}

const snapshot = (id: string) => JSON.stringify(api.docOf(id).getObjects());

describe('theme and palette on a live board', () => {
  it('switching light/dark keeps the board, the selection and an unsaved-looking edit', async () => {
    const board = await openBoardAndSelectRect();
    const x = screen.getByRole('textbox', { name: 'X position' });
    await userEvent.clear(x);
    await userEvent.type(x, '123{Enter}');
    await waitFor(() =>
      expect(
        api
          .docOf(board.id)
          .getObjects()
          .some((o) => o.type === 'rectangle' && o.x === 123),
      ).toBe(true),
    );
    const before = snapshot(board.id);

    await userEvent.click(screen.getByRole('button', { name: /switch to light theme/i }));
    expect(document.documentElement.dataset.theme).toBe('light');
    // same board, same selection, same edit; nothing was reloaded or lost
    expect(screen.getByRole('img', { name: /board canvas/i })).toBeInTheDocument();
    expect(screen.getByRole('complementary', { name: 'Properties' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'X position' })).toHaveValue('123');
    await userEvent.click(screen.getByRole('button', { name: /switch to dark theme/i }));
    expect(snapshot(board.id)).toBe(before);
  });

  it('changing the palette never rewrites existing objects, and the selection survives', async () => {
    const board = await openBoardAndSelectRect();
    const before = snapshot(board.id);

    await userEvent.click(screen.getByRole('button', { name: /colour palette/i }));
    await userEvent.click(screen.getByRole('radio', { name: /blush pink/i }));
    await userEvent.click(screen.getByRole('radio', { name: /warm neutral/i }));
    await userEvent.click(screen.getByRole('button', { name: /switch to light theme/i }));

    expect(snapshot(board.id)).toBe(before);
    expect(screen.getByRole('complementary', { name: 'Properties' })).toBeInTheDocument();
    // the stored colours are exactly what they were
    const rectNow = api
      .docOf(board.id)
      .getObjects()
      .find((o) => o.type === 'rectangle')!;
    expect(rectNow).toMatchObject({ fill: '#336699', stroke: '#ff8800' });
  });

  it('the inspector offers the active palette’s colours, and picking one recolours only the selection', async () => {
    const board = await openBoardAndSelectRect();
    expect(screen.getByRole('button', { name: 'Fill colour: Teal' })).toBeInTheDocument(); // classic row

    await userEvent.click(screen.getByRole('button', { name: /colour palette/i }));
    await userEvent.click(screen.getByRole('radio', { name: /lavender/i }));
    await userEvent.keyboard('{Escape}');

    expect(screen.queryByRole('button', { name: 'Fill colour: Teal' })).toBeNull();
    const pick = screen.getByRole('button', { name: 'Fill colour: Orchid fill' });
    await userEvent.click(pick);
    await waitFor(() =>
      expect(
        api
          .docOf(board.id)
          .getObjects()
          .find((o) => o.type === 'rectangle'),
      ).toMatchObject({
        fill: '#f0d4f7',
        stroke: '#ff8800',
      }),
    );
    // the other object is untouched
    expect(
      api
        .docOf(board.id)
        .getObjects()
        .find((o) => o.type === 'sticky'),
    ).toMatchObject({
      color: '#fde68a',
      text: 'Keep me',
    });
  });

  it('shows which palette is active in the top bar', async () => {
    await openBoardAndSelectRect();
    expect(screen.getByRole('button', { name: 'Colour palette: Classic' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: /colour palette/i }));
    await userEvent.click(screen.getByRole('radio', { name: /peach/i }));
    expect(screen.getByRole('button', { name: 'Colour palette: Peach' })).toBeInTheDocument();
    expect(localStorage.getItem('collabspace.palette')).toBe('peach');
  });
});
