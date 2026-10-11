import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { SAMPLE_BOARDS } from './board/sampleBoards';
import { TOOLS } from './board/tools';
import { createStore } from './state/store';
import { toolSelected } from './state/uiSlice';
import { ThemeProvider } from './theme/ThemeContext';

function renderAt(path: string) {
  const store = createStore();
  render(
    <Provider store={store}>
      <ThemeProvider>
        <MemoryRouter initialEntries={[path]}>
          <App />
        </MemoryRouter>
      </ThemeProvider>
    </Provider>,
  );
  return store;
}

describe('dashboard', () => {
  it('lists every sample board plus a blank board link', () => {
    renderAt('/');
    for (const b of SAMPLE_BOARDS)
      expect(screen.getByRole('link', { name: new RegExp(b.title) })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /new blank board/i })).toHaveAttribute(
      'href',
      '/board/blank',
    );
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

describe('board page chrome', () => {
  it('renders the editor chrome for a known board', () => {
    renderAt('/board/welcome');
    expect(screen.getByRole('heading', { name: 'Welcome tour' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /board canvas/i })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Zoom' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/local only/i);
  });

  it('offers every tool, all enabled, with Select active by default', () => {
    renderAt('/board/blank');
    for (const t of TOOLS) expect(screen.getByRole('button', { name: t.label })).toBeEnabled();
    expect(screen.getByRole('button', { name: 'Select' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument();
  });

  it('keeps the active tool in Redux and switches with letter shortcuts', async () => {
    const store = renderAt('/board/welcome');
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
    const store = renderAt('/board/welcome');
    await userEvent.keyboard('?');
    expect(store.getState().ui.shortcutsOpen).toBe(true);
    expect(screen.getByText('Keyboard shortcuts')).toBeInTheDocument();
  });

  it('shows a not-found state for unknown boards', () => {
    renderAt('/board/does-not-exist');
    expect(screen.getByRole('heading', { name: /board not found/i })).toBeInTheDocument();
  });
});

describe('editing through the keyboard (no canvas needed)', () => {
  it('select all shows the inspector; delete empties the board; undo/redo buttons track history', async () => {
    renderAt('/board/welcome');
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
    renderAt('/board/blank');
    await userEvent.keyboard('{Control>}a{/Control}');
    expect(screen.queryByRole('complementary', { name: 'Properties' })).not.toBeInTheDocument();
  });

  it('Escape returns to the select tool', async () => {
    const store = renderAt('/board/welcome');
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
      renderAt('/board/welcome');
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
    renderAt('/board/welcome');
    await userEvent.click(screen.getByRole('button', { name: /export/i }));
    await userEvent.keyboard('{Escape}');
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });
});
