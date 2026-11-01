import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { beforeEach, describe, expect, it } from 'vitest';
import type { NewBoardObject } from '@collabspace/shared';
import { App } from '../App';
import { AiApiProvider } from '../api/AiApiContext';
import { BoardsApiProvider } from '../api/BoardsApiContext';
import { TemplatesApiProvider } from '../api/TemplatesApiContext';
import { RealtimeProvider } from '../collab/RealtimeContext';
import { createStore } from '../state/store';
import { FakeAiApi } from '../testing/fakeAiApi';
import { FakeBoardsApi } from '../testing/fakeBoardsApi';
import { FakeRealtimeHub } from '../testing/fakeRealtime';
import { FakeTemplatesApi } from '../testing/fakeTemplatesApi';
import { ThemeProvider } from '../theme/ThemeContext';

let api: FakeBoardsApi;
let hub: FakeRealtimeHub;
beforeEach(() => {
  api = new FakeBoardsApi();
  hub = new FakeRealtimeHub(api);
  localStorage.clear();
});

const templates = new FakeTemplatesApi();
function renderAt(path: string) {
  render(
    <Provider store={createStore()}>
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
}

const rect: NewBoardObject = {
  type: 'rectangle',
  x: 0,
  y: 0,
  width: 80,
  height: 60,
  fill: '#336699',
  stroke: 'auto',
  strokeWidth: 2,
};
const canvas = () => screen.findByRole('img', { name: /board canvas/i });

async function newWorkspace() {
  renderAt('/');
  await userEvent.click(await screen.findByRole('button', { name: /new workspace/i }));
  await canvas();
  const row = [...api.rows.entries()].find(([, r]) => r.summary.kind === 'workspace')!;
  return row[0];
}

describe('workspace', () => {
  it('is offered on the dashboard and creates a workspace project', async () => {
    const id = await newWorkspace();
    expect(api.rows.get(id)!.summary.kind).toBe('workspace');
    expect(screen.getByText('An empty workspace')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add project' })).toBeInTheDocument();
  });

  it('offers Add project only on a workspace', async () => {
    const wb = api.seed('Plain board', (d) => d.add(rect));
    renderAt(`/board/${wb.id}`);
    await canvas();
    expect(screen.queryByRole('button', { name: 'Add project' })).toBeNull();
  });

  it('places a chosen project as a stable reference, saves it, and never lists itself', async () => {
    const target = api.seed('Quarterly roadmap', (d) => d.add(rect));
    api.seed('Retro notes');
    const id = await newWorkspace();
    await userEvent.click(screen.getByRole('button', { name: 'Add project' }));
    const dialog = await screen.findByRole('dialog', { name: /add a project/i });
    expect(await within(dialog).findByRole('button', { name: /Quarterly roadmap/ })).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: /Untitled workspace/ })).toBeNull();

    // Search narrows the list on the server.
    await userEvent.type(within(dialog).getByRole('searchbox'), 'retro');
    await waitFor(() =>
      expect(within(dialog).queryByRole('button', { name: /Quarterly roadmap/ })).toBeNull(),
    );
    await userEvent.clear(within(dialog).getByRole('searchbox'));
    await userEvent.click(await within(dialog).findByRole('button', { name: /Quarterly roadmap/ }));

    // The card is selected and its project actions are offered.
    expect(await screen.findByRole('group', { name: 'Linked project' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Open project' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Refresh preview' })).toBeInTheDocument();
    expect(screen.queryByText('An empty workspace')).toBeNull();

    // Autosave stores a reference (id, frame, cached title), not a copy of the project.
    await waitFor(() => {
      const saved = api.docOf(id).getObjects();
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({
        type: 'projectRef',
        boardId: target.id,
        title: 'Quarterly roadmap',
        projectKind: 'whiteboard',
      });
    });
  });

  it('opens the referenced project from the card', async () => {
    const target = api.seed('Quarterly roadmap', (d) => d.add(rect));
    const id = await newWorkspace();
    await userEvent.click(screen.getByRole('button', { name: 'Add project' }));
    const dialog = await screen.findByRole('dialog', { name: /add a project/i });
    await userEvent.click(await within(dialog).findByRole('button', { name: /Quarterly roadmap/ }));
    await userEvent.click(await screen.findByRole('button', { name: 'Open project' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Add project' })).toBeNull());
    // The target project's own editor is now showing (its title is in the header).
    expect(await screen.findByRole('heading', { name: 'Quarterly roadmap' })).toBeInTheDocument();
    // The workspace itself is untouched and still points at the project.
    await waitFor(() =>
      expect(api.docOf(id).getObjects()[0]).toMatchObject({ boardId: target.id }),
    );
  });

  it('explains when there is nothing to add', async () => {
    await newWorkspace();
    await userEvent.click(screen.getByRole('button', { name: 'Add project' }));
    const dialog = await screen.findByRole('dialog', { name: /add a project/i });
    expect(await within(dialog).findByText(/no other projects yet/i)).toBeInTheDocument();
  });
});
