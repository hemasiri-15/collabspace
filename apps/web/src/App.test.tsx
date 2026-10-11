import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import type { NewBoardObject } from '@collabspace/shared';
import { BoardsApiProvider } from './api/BoardsApiContext';
import { FakeBoardsApi } from './testing/fakeBoardsApi';
import { App } from './App';
import { SAMPLE_BOARDS } from './board/sampleBoards';
import { TOOLS } from './board/tools';
import { createStore } from './state/store';
import { toolSelected } from './state/uiSlice';
import { ThemeProvider } from './theme/ThemeContext';

const rectangle = (): NewBoardObject => ({
  type: 'rectangle',
  x: 0,
  y: 0,
  width: 50,
  height: 50,
  fill: 'transparent',
  stroke: 'auto',
  strokeWidth: 2,
});

let api: FakeBoardsApi;
beforeEach(() => {
  api = new FakeBoardsApi();
});

function renderAt(path: string) {
  const store = createStore();
  render(
    <Provider store={store}>
      <ThemeProvider>
        <BoardsApiProvider api={api}>
          <MemoryRouter initialEntries={[path]}>
            <App />
          </MemoryRouter>
        </BoardsApiProvider>
      </ThemeProvider>
    </Provider>,
  );
  return store;
}

/** Open a saved copy of the "Welcome tour" sample and wait for the editor to appear. */
async function openWelcome() {
  const board = api.seedSample(SAMPLE_BOARDS[0]!);
  const store = renderAt(`/board/${board.id}`);
  await screen.findByRole('img', { name: /board canvas/i });
  return { store, board };
}

describe('dashboard', () => {
  it('shows a loading state, then the saved boards from the server', async () => {
    api.seed('Roadmap');
    api.seed('Retro notes', (d) => d.add(rectangle()));
    renderAt('/');
    expect(screen.getByRole('status')).toHaveTextContent(/loading boards/i);
    expect(await screen.findByRole('link', { name: 'Roadmap' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Retro notes' })).toBeInTheDocument();
    expect(screen.getByText(/1 object$/)).toBeInTheDocument();
    expect(screen.getByText(/0 objects/)).toBeInTheDocument();
  });

  it('opens a saved board through its link', async () => {
    const board = api.seed('Roadmap');
    renderAt('/');
    expect(await screen.findByRole('link', { name: 'Roadmap' })).toHaveAttribute(
      'href',
      `/board/${board.id}`,
    );
  });

  it('shows an empty state offering samples that are copied into real boards', async () => {
    renderAt('/');
    expect(await screen.findByRole('heading', { name: /no boards yet/i })).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: new RegExp(SAMPLE_BOARDS[0]!.title) }),
    );
    await screen.findByRole('img', { name: /board canvas/i });
    expect([...api.rows.values()].map((r) => r.summary.title)).toEqual([SAMPLE_BOARDS[0]!.title]);
    expect([...api.rows.values()][0]!.summary.objectCount).toBeGreaterThan(5);
  });

  it('creates a persisted blank board and navigates to it', async () => {
    api.seed('Existing');
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: /new board/i }));
    await screen.findByRole('img', { name: /board canvas/i });
    expect(api.rows.size).toBe(2);
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument();
  });

  it('adds all sample boards on request', async () => {
    api.seed('Existing');
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: /add sample boards/i }));
    await waitFor(() => expect(api.rows.size).toBe(1 + SAMPLE_BOARDS.length));
    expect(await screen.findByRole('link', { name: SAMPLE_BOARDS[1]!.title })).toBeInTheDocument();
  });

  it('shows an error with retry when the server is unreachable', async () => {
    api.offline = true;
    api.seed('Roadmap');
    renderAt('/');
    expect(await screen.findByRole('alert')).toHaveTextContent(/cannot reach the server/i);
    api.offline = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('link', { name: 'Roadmap' })).toBeInTheDocument();
  });

  it('renames a board and shows the server-confirmed title', async () => {
    api.seed('Old name');
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Rename Old name' }));
    const input = screen.getByRole('textbox', { name: 'Board name' });
    await userEvent.clear(input);
    await userEvent.type(input, 'New name{Enter}');
    expect(await screen.findByRole('link', { name: 'New name' })).toBeInTheDocument();
    expect([...api.rows.values()][0]!.summary.title).toBe('New name');
  });

  it('deletes a board only after confirmation', async () => {
    api.seed('Keep');
    api.seed('Remove me');
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Delete Remove me' }));
    expect(api.rows.size).toBe(2); // nothing happens until confirmed
    await userEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('link', { name: 'Remove me' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: 'Delete Remove me' }));
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Remove me' })).toBeNull());
    expect(api.rows.size).toBe(1);
  });

  it('pages through boards with Load more', async () => {
    for (let i = 0; i < 30; i++) api.seed(`Board ${i}`);
    renderAt('/');
    await screen.findByRole('link', { name: 'Board 29' });
    expect(screen.queryByRole('link', { name: 'Board 0' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Load more' }));
    expect(await screen.findByRole('link', { name: 'Board 0' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Load more' })).toBeNull();
  });

  it('toggles and persists the theme', async () => {
    renderAt('/');
    await userEvent.click(screen.getByRole('button', { name: /switch to light theme/i }));
    expect(document.documentElement.dataset.theme).toBe('light');
    expect(localStorage.getItem('collabspace.theme')).toBe('light');
    await userEvent.click(screen.getByRole('button', { name: /switch to dark theme/i }));
    expect(document.documentElement.dataset.theme).toBe('dark');
  });
});

describe('board page: loading and persistence', () => {
  it('shows loading, then the saved board with its title and status', async () => {
    const board = api.seedSample(SAMPLE_BOARDS[0]!);
    renderAt(`/board/${board.id}`);
    expect(screen.getByRole('status')).toHaveTextContent(/loading board/i);
    expect(await screen.findByRole('heading', { name: 'Welcome tour' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/saved/i);
    expect(
      screen.getByRole('img', { name: new RegExp(`${board.objectCount} objects`) }),
    ).toBeInTheDocument();
  });

  it('shows not-found for missing and malformed ids', async () => {
    renderAt('/board/does-not-exist');
    expect(await screen.findByRole('heading', { name: /board not found/i })).toBeInTheDocument();
  });

  it('shows a retryable error when the server is unreachable', async () => {
    const board = api.seed('Roadmap');
    api.offline = true;
    renderAt(`/board/${board.id}`);
    expect(await screen.findByRole('heading', { name: /server unavailable/i })).toBeInTheDocument();
    api.offline = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry' }));
    expect(await screen.findByRole('heading', { name: 'Roadmap' })).toBeInTheDocument();
  });

  it('autosaves an edit to the server and only then says Saved', async () => {
    const { board } = await openWelcome();
    await userEvent.keyboard('{Control>}a{/Control}{Delete}');
    expect(screen.getByRole('status')).toHaveTextContent(/unsaved changes|saving/i);
    expect(api.saves).toBe(0); // debounced, nothing sent yet
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Saved/), {
      timeout: 4000,
    });
    expect(api.saves).toBe(1);
    expect(api.rows.get(board.id)!.summary).toMatchObject({ revision: 1, objectCount: 0 });
    expect(api.docOf(board.id).size).toBe(0);
  });

  it('keeps edits and shows a retry state when the server goes away mid-session', async () => {
    const { board } = await openWelcome();
    api.offline = true;
    await userEvent.keyboard('{Control>}a{/Control}{Delete}');
    await waitFor(
      () => expect(screen.getByRole('status')).toHaveTextContent(/not saved · retrying/i),
      {
        timeout: 4000,
      },
    );
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument(); // the edit is still there
    api.offline = false;
    await userEvent.click(screen.getByRole('button', { name: 'Retry now' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Saved/));
    expect(api.docOf(board.id).size).toBe(0);
  });

  it('offers a choice when the board was changed elsewhere', async () => {
    const { board } = await openWelcome();
    // Someone else saves first.
    const row = api.rows.get(board.id)!;
    row.summary = { ...row.summary, revision: 5 };
    await userEvent.keyboard('{Control>}a{/Control}{Delete}');
    expect(
      await screen.findByText(/changed somewhere else/i, {}, { timeout: 4000 }),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Keep my version' }));
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Saved/));
    expect(api.rows.get(board.id)!.summary.revision).toBe(6);
  });

  it('tells the user when the board was deleted elsewhere', async () => {
    const { board } = await openWelcome();
    api.rows.delete(board.id);
    await userEvent.keyboard('{Control>}a{/Control}{Delete}');
    expect(await screen.findByText(/no longer exists/i, {}, { timeout: 4000 })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to boards' })).toBeInTheDocument();
  });

  it('renames the board from the top bar using the server answer', async () => {
    const { board } = await openWelcome();
    await userEvent.click(screen.getByRole('button', { name: 'Welcome tour' }));
    const input = screen.getByRole('textbox', { name: 'Board name' });
    await userEvent.clear(input);
    await userEvent.type(input, '  Planning  {Enter}');
    expect(await screen.findByRole('heading', { name: 'Planning' })).toBeInTheDocument();
    expect(api.rows.get(board.id)!.summary.title).toBe('Planning');
  });

  it('reports a rename failure without changing the title', async () => {
    await openWelcome();
    await userEvent.click(screen.getByRole('button', { name: 'Welcome tour' }));
    api.offline = true;
    await userEvent.keyboard('{Control>}a{/Control}Other{Enter}');
    expect(await screen.findByText(/could not rename/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Welcome tour' })).toBeInTheDocument();
  });
});

describe('board page chrome', () => {
  it('renders the editor chrome for a saved board', async () => {
    await openWelcome();
    expect(screen.getByRole('heading', { name: 'Welcome tour' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Zoom' })).toBeInTheDocument();
  });

  it('offers every tool, all enabled, with Select active by default', async () => {
    const board = api.seed('Blank');
    renderAt(`/board/${board.id}`);
    await screen.findByRole('img', { name: /board canvas/i });
    for (const t of TOOLS) expect(screen.getByRole('button', { name: t.label })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument();
  });

  it('keeps the active tool in Redux and switches with letter shortcuts', async () => {
    const { store } = await openWelcome();
    await userEvent.keyboard('r');
    expect(store.getState().ui.tool).toBe('rectangle');
    expect(screen.getByRole('button', { name: 'Rectangle' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await userEvent.keyboard('h');
    expect(store.getState().ui.tool).toBe('hand');
    store.dispatch(toolSelected('pen'));
    expect(await screen.findByRole('button', { name: 'Pen' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('opens the shortcuts dialog with ?', async () => {
    const { store } = await openWelcome();
    await userEvent.keyboard('?');
    expect(store.getState().ui.shortcutsOpen).toBe(true);
    expect(screen.getByText('Keyboard shortcuts')).toBeInTheDocument();
  });
});

describe('editing through the keyboard (no canvas needed)', () => {
  it('select all shows the inspector; delete empties the board; undo/redo buttons track history', async () => {
    await openWelcome();
    const undo = screen.getByRole('button', { name: 'Undo' });
    const redo = screen.getByRole('button', { name: 'Redo' });
    expect(undo).toBeDisabled();
    expect(screen.queryByRole('complementary', { name: 'Properties' })).not.toBeInTheDocument();

    await userEvent.keyboard('{Control>}a{/Control}');
    const inspector = await screen.findByRole('complementary', { name: 'Properties' });
    expect(within(inspector).getByText(/objects$/)).toBeInTheDocument();

    await userEvent.keyboard('{Delete}');
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Properties' })).not.toBeInTheDocument();
    expect(undo).toBeEnabled();
    expect(redo).toBeDisabled();

    await userEvent.click(undo); // the toolbar button restores everything
    expect(screen.queryByText(/a blank canvas/i)).not.toBeInTheDocument();
    expect(redo).toBeEnabled();

    await userEvent.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument();
  });

  it('select all on an empty board shows no inspector', async () => {
    const board = api.seed('Blank');
    renderAt(`/board/${board.id}`);
    await screen.findByRole('img', { name: /board canvas/i });
    await userEvent.keyboard('{Control>}a{/Control}');
    expect(screen.queryByRole('complementary', { name: 'Properties' })).not.toBeInTheDocument();
  });

  it('Escape returns to the select tool', async () => {
    const { store } = await openWelcome();
    await userEvent.keyboard('r');
    await userEvent.keyboard('{Escape}');
    expect(store.getState().ui.tool).toBe('select');
  });
});

describe('export menu', () => {
  it('lists SVG and JSON exports and downloads a real file', async () => {
    const created: Blob[] = [];
    const clicked: string[] = [];
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    URL.createObjectURL = (b: Blob | MediaSource) => {
      created.push(b as Blob);
      return 'blob:test';
    };
    URL.revokeObjectURL = () => {};
    const origClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      clicked.push(this.download);
    };
    try {
      await openWelcome();
      await userEvent.click(screen.getByRole('button', { name: /export/i }));
      expect(screen.getByRole('menuitem', { name: 'Export as SVG' })).toBeInTheDocument();
      await userEvent.click(screen.getByRole('menuitem', { name: 'Export as SVG' }));
      expect(clicked).toEqual(['welcome-tour.svg']);
      const svg = await created[0]!.text();
      expect(svg).toContain('<svg');
      expect(svg).toContain('Rectangle');

      await userEvent.click(screen.getByRole('button', { name: /export/i }));
      await userEvent.click(screen.getByRole('menuitem', { name: 'Export as JSON' }));
      expect(clicked[1]).toBe('welcome-tour.json');
      const json = JSON.parse(await created[1]!.text());
      expect(json.format).toBe('collabspace-board');
      expect(json.objects.length).toBeGreaterThan(5);
    } finally {
      URL.createObjectURL = origCreate;
      URL.revokeObjectURL = origRevoke;
      HTMLAnchorElement.prototype.click = origClick;
    }
  });

  it('closes on Escape', async () => {
    await openWelcome();
    await userEvent.click(screen.getByRole('button', { name: /export/i }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
