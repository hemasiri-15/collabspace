import { Navigate, Route, Routes } from 'react-router-dom';
import { BoardPage } from './board/BoardPage';
import { Dashboard } from './components/Dashboard';

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Dashboard />} />
      <Route path="/board/:boardId" element={<BoardPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
