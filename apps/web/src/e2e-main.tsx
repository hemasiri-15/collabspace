import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { MemoryRouter } from 'react-router-dom';
import { App } from './App';
import { BoardsApiProvider } from './api/BoardsApiContext';
import { FakeBoardsApi } from './testing/fakeBoardsApi';
import { FakeRealtimeHub } from './testing/fakeRealtime';
import { RealtimeProvider } from './collab/RealtimeContext';
import { ThemeProvider } from './theme/ThemeContext';
import { createStore } from './state/store';
import './styles/global.css';

const api = new FakeBoardsApi();
const boardId = 'e2e-board';
api.seed('E2E Collaboration Board', undefined, boardId);

const hub = new FakeRealtimeHub(api);
const testRole = new URLSearchParams(window.location.search).get('role');
hub.role = testRole === 'viewer' ? 'viewer' : 'editor';

if (testRole === 'viewer') {
  localStorage.setItem(
    'collabspace:board:e2e-board:editorToken',
    'fake-viewer-token-123456789012345678901234',
  );
}

declare global {
  interface Window {
    __e2e?: {
      addPeer: (name: string, role?: 'editor' | 'viewer') => string;
      cursor: (id: string, x: number, y: number) => void;
      selection: (id: string, ids: string[]) => void;
      edit: (id: string) => void;
      leave: (id: string) => void;
    };
  }
}

const peers = new Map<string, ReturnType<typeof hub.addPeer>>();

window.__e2e = {
  addPeer: (name, role) => {
    const id = crypto.randomUUID();
    peers.set(id, hub.addPeer(boardId, name, role));
    return id;
  },
  cursor: (id, x, y) => peers.get(id)?.cursor(x, y),
  selection: (id, ids) => peers.get(id)?.selection(ids),
  edit: (id) => peers.get(id)?.edit((doc) => {
    doc.add({
      type: 'rectangle',
      x: 900,
      y: 900,
      width: 50,
      height: 50,
      fill: 'transparent',
      stroke: 'auto',
      strokeWidth: 2,
    });
  }),
  leave: (id) => {
    peers.get(id)?.leave();
    peers.delete(id);
  },
};

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Provider store={createStore()}>
      <ThemeProvider>
        <BoardsApiProvider api={api}>
          <RealtimeProvider createSocket={hub.createSocket}>
            <MemoryRouter initialEntries={[`/board/${boardId}`]}>
              <App />
            </MemoryRouter>
          </RealtimeProvider>
        </BoardsApiProvider>
      </ThemeProvider>
    </Provider>
  </StrictMode>,
);
