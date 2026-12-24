import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell';
import { ChapterPage } from './ChapterPage';
import { HomePage } from './HomePage';
import { ProloguePage } from './ProloguePage';
import { Chapter01Page } from '../features/chapter01/Chapter01Page';
import { Chapter02Page } from '../features/chapter02/Chapter02Page';
import { Chapter03Page } from '../features/chapter03/Chapter03Page';
import { Chapter04Page } from '../features/chapter04/Chapter04Page';
import { Chapter05Page } from '../features/chapter05/Chapter05Page';

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="ch/00" element={<ProloguePage />} />
        <Route path="ch/01" element={<Chapter01Page />} />
        <Route path="ch/02" element={<Chapter02Page />} />
        <Route path="ch/03" element={<Chapter03Page />} />
        <Route path="ch/04" element={<Chapter04Page />} />
        <Route path="ch/05" element={<Chapter05Page />} />
        <Route path="ch/:chapterId" element={<ChapterPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
