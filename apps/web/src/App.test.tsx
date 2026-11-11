import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewBoardObject } from '@collabspace/shared';
import { BoardsApiProvider } from './api/BoardsApiContext';
import { RealtimeProvider } from './collab/RealtimeContext';
import { FakeBoardsApi } from './testing/fakeBoardsApi';
import { FakeRealtimeHub } from './testing/fakeRealtime';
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
let hub: FakeRealtimeHub;
beforeEach(() => {
  api = new FakeBoardsApi();
  hub = new FakeRealtimeHub(api);
  localStorage.clear();
});

function renderAt(path: string) {
  const store = createStore();
  render(
    <Provider store={store}>
      <ThemeProvider>
        <BoardsApiProvider api={api}>
          <RealtimeProvider createSocket={hub.createSocket}>
            <MemoryRouter initialEntries={[path]}>
              <App />
            </MemoryRouter>
          </RealtimeProvider>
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
      screen.getByRole('button', { name: `Use template ${SAMPLE_BOARDS[0]!.title}` }),
    );

    expect(await screen.findByText(SAMPLE_BOARDS[0]!.description)).toBeInTheDocument();
    expect(api.rows.size).toBe(0);

    await userEvent.click(screen.getByRole('button', { name: /use this template/i }));
    await screen.findByRole('img', { name: /board canvas/i });

    expect([...api.rows.values()].map((r) => r.summary.title)).toEqual([SAMPLE_BOARDS[0]!.title]);
    expect([...api.rows.values()][0]!.summary.objectCount).toBeGreaterThan(5);
  });

  it('previews a template before creating it as a saved project', async () => {
    renderAt('/');

    await userEvent.click(
      await screen.findByRole('button', { name: 'Use template Mind map' }),
    );

    expect(await screen.findByText('A central idea with six branches to fill in.')).toBeInTheDocument();
    expect(api.rows.size).toBe(0);

    await userEvent.click(screen.getByRole('button', { name: /use this template/i }));

    await screen.findByRole('img', { name: /board canvas/i });

    const [row] = [...api.rows.values()];
    expect(row!.summary).toMatchObject({ title: 'Mind map', kind: 'whiteboard' });
    expect(row!.summary.objectCount).toBeGreaterThan(10);
  });

  it('filters templates by category', async () => {
    renderAt('/');
    await screen.findByRole('heading', { name: /start from a template/i });
    await userEvent.click(screen.getByRole('button', { name: 'Posters & flyers' }));
    expect(screen.getByRole('button', { name: 'Use template Event poster' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Use template Mind map' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'All' }));
    expect(screen.getByRole('button', { name: 'Use template Mind map' })).toBeInTheDocument();
  });

  it('searches projects through the server and explains an empty result', async () => {
    api.seed('Quarterly roadmap');
    api.seed('Retro notes');
    renderAt('/');
    await screen.findByRole('link', { name: 'Retro notes' });
    await userEvent.type(screen.getByRole('searchbox', { name: /search projects/i }), 'road');
    expect(await screen.findByRole('link', { name: 'Quarterly roadmap' })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Retro notes' })).toBeNull());
    await userEvent.clear(screen.getByRole('searchbox', { name: /search projects/i }));
    await userEvent.type(screen.getByRole('searchbox', { name: /search projects/i }), 'zzz');
    expect(await screen.findByText(/no projects match/i)).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear search' }));
    expect(await screen.findByRole('link', { name: 'Retro notes' })).toBeInTheDocument();
  });

  it('creates a persisted blank board and navigates to it', async () => {
    api.seed('Existing');
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: /create a design/i }));
    await screen.findByRole('img', { name: /board canvas/i });
    expect(api.rows.size).toBe(2);
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument();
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

  it('shows previously opened boards when the server is offline', async () => {
    const board = api.seed('Offline roadmap');
    renderAt(`/board/${board.id}`);

    await screen.findByRole('heading', { name: 'Offline roadmap' });
    await waitFor(() => {
      expect(localStorage.getItem('collabspace.cached-boards')).not.toBeNull();
    });

    api.offline = true;
    renderAt('/');

    expect(
      await screen.findByRole('link', { name: 'Offline roadmap' }),
    ).toBeInTheDocument();
    expect(screen.getByText(/offline mode — showing boards saved on this device/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create a design/i })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Rename Offline roadmap' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete Offline roadmap' })).toBeDisabled();

    await userEvent.click(screen.getAllByRole('button', { name: /^use template/i })[0]!);
    expect(screen.getByRole('button', { name: 'Unavailable offline' })).toBeDisabled();
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));

    api.offline = false;
    window.dispatchEvent(new Event('online'));

    await waitFor(() => {
      expect(screen.queryByText(/offline mode/i)).not.toBeInTheDocument();
    });
    expect(screen.getByRole('link', { name: 'Offline roadmap' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create a design/i })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Rename Offline roadmap' })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Delete Offline roadmap' })).toBeEnabled();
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
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Saved/));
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

  it('sends an edit over the live connection and says Saved only once it is durable', async () => {
    const { board } = await openWelcome();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Saved/));
    hub.holdPersist = true; // the database is "unavailable": changes are applied but not committed
    await userEvent.keyboard('{Control>}a{/Control}{Delete}');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/saving/i));
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument();
    expect(api.docOf(board.id).size).toBeGreaterThan(0); // nothing durable yet
    hub.releasePersist();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Saved/));
    expect(api.docOf(board.id).size).toBe(0);
  });

  it('keeps edits made offline, shows them as waiting, and sends them on reconnect', async () => {
    const { board } = await openWelcome();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Saved/));
    hub.setOffline(true);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/reconnecting/i));
    await userEvent.keyboard('{Control>}a{/Control}{Delete}');
    expect(screen.getByRole('status')).toHaveTextContent(/edits waiting/i);
    expect(screen.getByRole('status')).not.toHaveTextContent(/^Saved/);
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument();
    expect(api.docOf(board.id).size).toBeGreaterThan(0);
    hub.setOffline(false);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Saved/), {
      timeout: 4000,
    });
    expect(api.docOf(board.id).size).toBe(0);
  });

  it('restores locally persisted edits after reopening a board while offline', async () => {
    const { board } = await openWelcome();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Saved/));

    hub.setOffline(true);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/reconnecting/i));

    await userEvent.keyboard('{Control>}a{/Control}{Delete}');
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/edits waiting/i);

    await new Promise((resolve) => setTimeout(resolve, 100));
    cleanup();

    api.offline = true;
    renderAt(`/board/${board.id}`);

    expect(await screen.findByRole('img', { name: /board canvas/i })).toBeInTheDocument();
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument();
  });

  it('shows a delayed state when the server cannot reach its database', async () => {
    await openWelcome();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Saved/));
    hub.holdPersist = true;
    await userEvent.keyboard('{Control>}a{/Control}{Delete}');
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/saving/i));
    expect(screen.getByRole('status')).not.toHaveTextContent(/^Saved/);
  });

  it('tells the user when the board was deleted elsewhere', async () => {
    const { board } = await openWelcome();
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent(/^Saved/));
    hub.deleteBoard(board.id);
    expect(await screen.findByText(/this board was deleted/i)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Go to boards' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/board deleted/i);
  });

  it('explains when access to the board is denied', async () => {
    hub.denyJoin = true;
    await openWelcome();
    expect(await screen.findByText(/do not have access/i)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/no access/i);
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
  it('shows a read-only interface for viewers', async () => {
    hub.role = 'viewer';
    const board = api.seedSample(SAMPLE_BOARDS[0]!);
    renderAt('/board/' + board.id);
    expect(await screen.findByText(/view-only access/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Welcome tour' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Welcome tour' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Select' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Zoom' })).toBeInTheDocument();
  });

  it('identifies the current viewer and displays their role in the inspector', async () => {
    hub.role = 'viewer';
    const board = api.seed('Viewer board');
    renderAt(`/board/${board.id}`);

    await screen.findByRole('status', { name: '' });
    await userEvent.click(await screen.findByRole('button', { name: 'People (1)' }));

    const dialog = await screen.findByRole('dialog', { name: 'Collaboration' });
    expect(within(dialog).getByText(/Guest \(you\)/)).toBeInTheDocument();
    expect(within(dialog).getByText('Viewer')).toBeInTheDocument();
    expect(within(dialog).getByText('Your session')).toBeInTheDocument();
  });

  it('shows a view-only message on an empty board for viewers', async () => {
    hub.role = 'viewer';
    const board = api.seed('Empty board');
    renderAt(`/board/${board.id}`);

    expect(
      await screen.findByText(/this board is empty\. you have view-only access/i),
    ).toBeInTheDocument();
    expect(
      screen.queryByText(/pick a tool on the left and drag to draw/i),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Select' })).not.toBeInTheDocument();
  });

  it('shows participant roles and live cursor and selection activity', async () => {
    const { board } = await openWelcome();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'People (1)' })).toBeInTheDocument(),
    );
    const peer = hub.addPeer(board.id, 'Alex', 'viewer');
    peer.cursor(120, 180);
    peer.selection(['object-1', 'object-2']);

    const peopleButton = await screen.findByRole('button', { name: /people \(2\)/i });
    await userEvent.click(peopleButton);
    const dialog = await screen.findByRole('dialog', { name: 'Collaboration' });

    expect(within(dialog).getByText('Alex')).toBeInTheDocument();
    expect(within(dialog).getByText('Viewer')).toBeInTheDocument();
    await waitFor(() => {
      expect(within(dialog).getByText(/Cursor active.*2\s+selected/)).toBeInTheDocument();
    });
  });

  it('closes the collaboration inspector with Escape and updates expanded state', async () => {
    await openWelcome();
    const button = await screen.findByRole('button', { name: 'People (1)' });

    expect(button).toHaveAttribute('aria-expanded', 'false');
    await userEvent.click(button);
    expect(await screen.findByRole('dialog', { name: 'Collaboration' })).toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'true');

    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Collaboration' })).not.toBeInTheDocument();
    expect(button).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes the collaboration inspector when clicking outside it', async () => {
    await openWelcome();
    await userEvent.click(await screen.findByRole('button', { name: 'People (1)' }));
    expect(await screen.findByRole('dialog', { name: 'Collaboration' })).toBeInTheDocument();

    await userEvent.click(screen.getByRole('heading', { name: 'Welcome tour' }));
    expect(screen.queryByRole('dialog', { name: 'Collaboration' })).not.toBeInTheDocument();
  });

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

  it('allows viewers to export the board as SVG', async () => {
    const clicked: string[] = [];
    const origCreate = URL.createObjectURL;
    const origRevoke = URL.revokeObjectURL;
    const origClick = HTMLAnchorElement.prototype.click;

    URL.createObjectURL = () => 'blob:viewer-test';
    URL.revokeObjectURL = () => {};
    HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
      clicked.push(this.download);
    };

    try {
      hub.role = 'viewer';
      const board = api.seedSample(SAMPLE_BOARDS[0]!);
      renderAt(`/board/${board.id}`);

      await screen.findByText(/view-only access/i);
      await userEvent.click(screen.getByRole('button', { name: /export/i }));
      await userEvent.click(screen.getByRole('menuitem', { name: 'Export as SVG' }));

      expect(clicked).toEqual(['welcome-tour.svg']);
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

describe('collaboration UI', () => {
  it('shows who is here and removes people when they leave', async () => {
    const { board } = await openWelcome();
    const group = await screen.findByRole('group', { name: /1 person here/i });
    expect(within(group).getByTestId('participant-count')).toHaveTextContent('1');
    const peer = hub.addPeer(board.id, 'Priya');
    const both = await screen.findByRole('group', { name: /2 people here: .*\(you\), Priya/i });
    expect(within(both).getByTestId('participant-count')).toHaveTextContent('2');
    peer.leave();
    expect(await screen.findByRole('group', { name: /1 person here/i })).toBeInTheDocument();
  });

  it("applies a peer's edit and draws their cursor, which disappears when they leave", async () => {
    const { board } = await openWelcome();
    await screen.findByRole('group', { name: /1 person here/i });
    const peer = hub.addPeer(board.id, 'Priya');
    await screen.findByRole('group', { name: /2 people here/i });
    peer.edit((d) => d.add({ ...rectangle(), x: 900, y: 900 }));
    await waitFor(() =>
      expect(
        screen.getByRole('img', { name: new RegExp(`${board.objectCount + 1} objects`) }),
      ).toBeInTheDocument(),
    );
    peer.cursor(10, 20);
    expect(await screen.findByTestId('remote-cursor')).toHaveTextContent('Priya');
    peer.leave();
    await waitFor(() => expect(screen.queryByTestId('remote-cursor')).not.toBeInTheDocument());
  });

  it('shares the real board URL and copies it', async () => {
    const { board } = await openWelcome();
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    await userEvent.click(screen.getByRole('button', { name: 'Create Viewer link' }));
    const input = screen.getByLabelText('Board link') as HTMLInputElement;
    await waitFor(() => expect(input.value).toContain(`#access=`));
    await userEvent.click(screen.getByRole('button', { name: /copy link/i }));
    expect(writeText).toHaveBeenCalledWith(input.value);
    expect(await screen.findByText('Link copied.')).toBeInTheDocument();
  });

  it('allows viewers to share and copy the board URL', async () => {
    hub.role = 'viewer';
    const board = api.seed('Viewer share board');
    const writeText = vi.fn().mockResolvedValue(undefined);

    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });

    window.location.hash = '#access=fake-viewer-token-123456789012345678901234';
    renderAt(`/board/${board.id}`);

    await screen.findByText('You have view-only access. Editing is disabled.');
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));

    const input = screen.getByLabelText('Board link') as HTMLInputElement;

    expect(input.value).toBe(`${window.location.origin}/board/${board.id}#access=fake-viewer-token-123456789012345678901234`);

    await userEvent.click(screen.getByRole('button', { name: /copy link/i }));

    expect(writeText).toHaveBeenCalledWith(input.value);
    expect(await screen.findByText('Link copied.')).toBeInTheDocument();
  });

  it('remembers the display name used in presence', async () => {
    await openWelcome();
    await userEvent.click(screen.getByRole('button', { name: 'Share' }));
    const name = screen.getByLabelText('Your name in this board');
    await userEvent.type(name, 'Hema');
    expect(localStorage.getItem('collabspace.displayName')).toBe('Hema');
  });
});
