import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Dashboard } from './components/Dashboard';

// The editor (canvas, collaboration client, exporters) is only needed once a board is opened, so
// it is loaded on demand and the dashboard stays light.
const BoardPage = lazy(() => import('./board/BoardPage').then((m) => ({ default: m.BoardPage })));

function Loading() {
  return (
    <div className="route-loading" role="status" aria-live="polite">
      Loading editor…
    </div>
  );
}

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route
        path="/board/:boardId"
        element={
          <Suspense fallback={<Loading />}>
            <BoardPage />
          </Suspense>
        }
      />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
