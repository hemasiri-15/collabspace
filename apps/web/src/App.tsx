import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { Dashboard } from './components/Dashboard';
import { LearnHome, LearnLesson, LearnTrace } from './learn/Learn';
import { VideoWorkspace } from './video/VideoWorkspace';
import { PlayHome } from './play/PlayHome';
import { PlayRoom } from './play/PlayRoom';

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
      <Route path="/learn" element={<LearnHome />} />
      <Route path="/learn/trace" element={<LearnTrace />} />
      <Route path="/learn/:lessonId" element={<LearnLesson />} />
      <Route path="/video" element={<VideoWorkspace />} />
      <Route path="/play" element={<PlayHome />} />
      <Route path="/play/:code" element={<PlayRoom />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
