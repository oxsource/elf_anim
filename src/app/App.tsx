import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell';
import { ChapterPage } from './ChapterPage';
import { HomePage } from './HomePage';

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="ch/:chapterId" element={<ChapterPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
