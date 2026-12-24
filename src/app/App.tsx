import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell';
import { ChapterPage } from './ChapterPage';
import { HomePage } from './HomePage';
import { ProloguePage } from './ProloguePage';
import { Chapter01Page } from '../features/chapter01/Chapter01Page';
import { Chapter02Page } from '../features/chapter02/Chapter02Page';

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="ch/00" element={<ProloguePage />} />
        <Route path="ch/01" element={<Chapter01Page />} />
        <Route path="ch/02" element={<Chapter02Page />} />
        <Route path="ch/:chapterId" element={<ChapterPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
