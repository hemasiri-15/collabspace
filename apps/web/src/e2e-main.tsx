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
hub.role = new URLSearchParams(window.location.search).get('role') === 'viewer'
  ? 'viewer'
  : 'editor';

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
