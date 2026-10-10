import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from './App';
import { SAMPLE_BOARDS } from './board/sampleBoards';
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

describe('board page', () => {
  it('renders the editor chrome for a known board', () => {
    renderAt('/board/welcome');
    expect(screen.getByRole('heading', { name: 'Welcome tour' })).toBeInTheDocument();
    expect(screen.getByRole('img', { name: /board canvas/i })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Zoom' })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent(/local only/i);
  });

  it('shows unavailable tools as disabled and the hand tool as active', () => {
    renderAt('/board/blank');
    expect(screen.getByRole('button', { name: 'Hand (pan)' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByRole('button', { name: /rectangle, coming soon/i })).toBeDisabled();
    expect(screen.getByText(/a blank canvas/i)).toBeInTheDocument();
  });

  it('opens the shortcuts dialog with the ? key', async () => {
    const store = renderAt('/board/welcome');
    await userEvent.keyboard('?');
    expect(store.getState().ui.shortcutsOpen).toBe(true);
    expect(screen.getByText('Keyboard shortcuts')).toBeInTheDocument();
  });

  it('keeps the tool in Redux as the single source of truth', async () => {
    const store = renderAt('/board/welcome');
    store.dispatch(toolSelected('select'));
    expect(store.getState().ui.tool).toBe('select');
    await userEvent.keyboard('h');
    expect(store.getState().ui.tool).toBe('hand');
  });

  it('shows a not-found state for unknown boards', () => {
    renderAt('/board/does-not-exist');
    expect(screen.getByRole('heading', { name: /board not found/i })).toBeInTheDocument();
  });
});
