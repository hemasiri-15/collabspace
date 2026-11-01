import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AiApiProvider } from './api/AiApiContext';
import { FakeAiApi } from './testing/fakeAiApi';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewBoardObject } from '@collabspace/shared';
import { BoardsApiProvider } from './api/BoardsApiContext';
import { TemplatesApiProvider } from './api/TemplatesApiContext';
import { FakeTemplatesApi } from './testing/fakeTemplatesApi';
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

const templates = new FakeTemplatesApi();
function renderAt(path: string) {
  const store = createStore();
  render(
    <Provider store={store}>
      <ThemeProvider>
        <BoardsApiProvider api={api}>
          <TemplatesApiProvider api={templates}>
            <AiApiProvider api={FakeAiApi.disabled()}>
              <RealtimeProvider createSocket={hub.createSocket}>
                <MemoryRouter initialEntries={[path]}>
                  <App />
                </MemoryRouter>
              </RealtimeProvider>
            </AiApiProvider>
          </TemplatesApiProvider>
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

describe('dashboard sidebar', () => {
  it('collapses to an icon rail, keeps accessible names, and remembers the choice', async () => {
    renderAt('/');
    const toggle = await screen.findByRole('button', { name: 'Collapse sidebar' });
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    await userEvent.click(toggle);
    expect(screen.getByRole('button', { name: 'Expand sidebar' })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(document.querySelector('.dash-shell')).toHaveClass('side-collapsed');
    // Every nav link keeps its name (and a tooltip) while only the icon shows.
    for (const name of ['Home', 'Projects', 'Templates', 'Favorites', 'CollabAI']) {
      const link = within(screen.getByRole('navigation', { name: 'Primary' })).getByRole('button', {
        name,
      });
      expect(link).toHaveAttribute('title', name);
    }
    expect(localStorage.getItem('collabspace.sidebar.collapsed')).toBe('1');
  });

  it('starts collapsed when that was saved and expands again', async () => {
    localStorage.setItem('collabspace.sidebar.collapsed', '1');
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Expand sidebar' }));
    expect(document.querySelector('.dash-shell')).not.toHaveClass('side-collapsed');
    expect(localStorage.getItem('collabspace.sidebar.collapsed')).toBe('0');
  });
});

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

  it('shows an empty state pointing at templates when there are no boards', async () => {
    renderAt('/');
    expect(await screen.findByRole('heading', { name: /no boards yet/i })).toBeInTheDocument();
    expect(api.rows.size).toBe(0);
  });

  it('opens a preview and creates a saved project from an available template', async () => {
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Preview Mind map' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mind map' });
    expect(within(dialog).getByText('Available')).toBeInTheDocument();
    await userEvent.click(within(dialog).getByRole('button', { name: 'Use this template' }));
    await screen.findByRole('img', { name: /board canvas/i });
    const [row] = [...api.rows.values()];
    expect(api.rows.size).toBe(1);
    expect(row!.summary).toMatchObject({ title: 'Mind map', kind: 'whiteboard' });
    expect(row!.summary.objectCount).toBeGreaterThan(10);
  });

  it('closes the preview without creating anything', async () => {
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Preview Mind map' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mind map' });
    await userEvent.click(within(dialog).getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Mind map' })).toBeNull());
    expect(api.rows.size).toBe(0);
  });

  it('offers no create button for a preview-only template and says why', async () => {
    renderAt('/');
    await userEvent.click(
      await screen.findByRole('button', { name: 'Preview Landing page concept' }),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Landing page concept' });
    expect(within(dialog).getByRole('note')).toHaveTextContent(/preview only/i);
    expect(within(dialog).queryByRole('button', { name: /use this template/i })).toBeNull();
    expect(api.rows.size).toBe(0);
  });

  it('shows creation errors honestly, stays put and creates nothing', async () => {
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Preview Mind map' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mind map' });
    api.offline = true;
    await userEvent.click(within(dialog).getByRole('button', { name: 'Use this template' }));
    expect(await within(dialog).findByRole('alert')).toHaveTextContent(/cannot reach the server/i);
    expect(screen.queryByRole('img', { name: /board canvas/i })).toBeNull();
    api.offline = false;
    expect(api.rows.size).toBe(0);
    await userEvent.click(within(dialog).getByRole('button', { name: 'Use this template' }));
    await screen.findByRole('img', { name: /board canvas/i });
    expect(api.rows.size).toBe(1);
  });

  it('creates only one project when the button is clicked rapidly', async () => {
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: 'Preview Mind map' }));
    const dialog = await screen.findByRole('dialog', { name: 'Mind map' });
    const use = within(dialog).getByRole('button', { name: 'Use this template' });
    await Promise.all([userEvent.click(use), userEvent.click(use), userEvent.click(use)]);
    await screen.findByRole('img', { name: /board canvas/i });
    expect(api.rows.size).toBe(1);
  });

  it('filters templates by category tile and explains categories that are not built', async () => {
    renderAt('/');
    await screen.findByRole('heading', { name: /browse by category/i });
    await userEvent.click(screen.getByRole('button', { name: /^Posters/ }));
    expect(screen.getByRole('button', { name: 'Preview Event poster' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preview Mind map' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: /^Video(?! thumbnails)/ }));
    expect(screen.getByText(/aren’t available yet/i)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /no templates match/i })).toBeInTheDocument();
    await userEvent.click(screen.getAllByRole('button', { name: 'Clear filters' })[0]!);
    expect(screen.getByRole('button', { name: 'Preview Mind map' })).toBeInTheDocument();
  });

  it('labels each category honestly as available, preview only or coming later', async () => {
    renderAt('/');
    const tile = async (name: RegExp) =>
      (await screen.findByRole('button', { name })) as HTMLElement;
    expect(
      within(await tile(/^Whiteboards.*Available/)).getByText('Available'),
    ).toBeInTheDocument();
    // Real decks exist now, so Presentations is Available; Documents and Websites have no editor.
    expect(
      within(await tile(/^Presentations.*Available/)).getByText('Available'),
    ).toBeInTheDocument();
    expect(
      within(await tile(/^Documents.*Preview only/)).getByText('Preview only'),
    ).toBeInTheDocument();
    expect(
      within(await tile(/^Websites.*Preview only/)).getByText('Preview only'),
    ).toBeInTheDocument();
    expect(
      within(await tile(/^Video.*Coming later/)).getByText('Coming later'),
    ).toBeInTheDocument();
  });

  it('searches templates with Enter, reports empty results and clears', async () => {
    renderAt('/');
    const field = await screen.findByRole('textbox', { name: /what do you want to create/i });
    await userEvent.type(field, 'kanban{Enter}');
    expect(screen.getByRole('button', { name: 'Preview Kanban task board' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preview Mind map' })).toBeNull();
    await userEvent.clear(field);
    await userEvent.type(field, 'qqqzzz{Enter}');
    expect(screen.getByRole('heading', { name: /no templates match/i })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Clear' }));
    expect(screen.getByRole('button', { name: 'Preview Mind map' })).toBeInTheDocument();
    expect(api.rows.size).toBe(0);
  });

  it('does not pretend AI exists when the server has it off', async () => {
    renderAt('/');
    await userEvent.click(await screen.findByRole('button', { name: /Create with AI/i }));
    const dialog = await screen.findByRole('dialog', { name: 'Create with AI' });
    expect(await within(dialog).findByText(/AI isn’t available/i)).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Generate preview' })).toBeDisabled();
    expect(api.rows.size).toBe(0);
  });

  it('keeps favorites in this browser and filters by them', async () => {
    const first = renderAt('/');
    void first;
    await userEvent.click(await screen.findByRole('button', { name: 'Add Mind map to favorites' }));
    expect(screen.getByRole('button', { name: 'Remove Mind map from favorites' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(localStorage.getItem('collabspace.favoriteTemplates')).toContain('mind-map');
    await userEvent.click(screen.getByRole('checkbox', { name: /favorites only/i }));
    expect(screen.getByRole('button', { name: 'Preview Mind map' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Preview Kanban task board' })).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: 'Remove Mind map from favorites' }));
    expect(screen.getByRole('heading', { name: /no favorites yet/i })).toBeInTheDocument();
  });

  it('survives unreadable favorites storage', async () => {
    localStorage.setItem('collabspace.favoriteTemplates', '{not json');
    renderAt('/');
    expect(await screen.findByRole('button', { name: 'Add Mind map to favorites' })).toBeVisible();
  });

  it('reaches templates and preview from the keyboard', async () => {
    renderAt('/');
    const card = await screen.findByRole('button', { name: 'Preview Mind map' });
    card.focus();
    await userEvent.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Mind map' })).toBeInTheDocument();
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
    await userEvent.click(await screen.findByRole('button', { name: /new whiteboard/i }));
    await screen.findByRole('img', { name: /board canvas/i });
    expect(api.rows.size).toBe(2);
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument();
  });

  it('searches, filters and pages the template library on the server side', async () => {
    renderAt('/');
    const count = async (re: RegExp) =>
      await waitFor(() => expect(document.querySelector('.library-count')).toHaveTextContent(re));
    await count(/1,\d{3} templates/);
    expect(document.querySelectorAll('.library-grid .template-item')).toHaveLength(24);
    await userEvent.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => expect(screen.getByText(/Page 2 of \d+/)).toBeInTheDocument());
    await userEvent.type(
      screen.getByRole('searchbox', { name: 'Search the template library' }),
      'kanban',
    );
    await count(/for “kanban”/);
    await userEvent.click(
      within(screen.getByRole('group', { name: 'Template collections' })).getByRole('button', {
        name: 'Résumés',
      }),
    );
    await count(/0 templates/);
    expect(await screen.findByText('No templates match')).toBeInTheDocument();
  });

  it('opens a library template into an editable project', async () => {
    renderAt('/');
    const card = await screen.findByRole('button', { name: /^Preview .*retro/i });
    await userEvent.click(card);
    await userEvent.click(await screen.findByRole('button', { name: 'Use this template' }));
    await screen.findByRole('img', { name: /board canvas/i });
    expect(api.rows.size).toBe(1);
    expect([...api.rows.values()][0]!.summary.objectCount).toBeGreaterThan(5);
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
    const input = screen.getByLabelText('Board link') as HTMLInputElement;
    expect(input.value).toBe(`${window.location.origin}/board/${board.id}`);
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
