import { Suspense, lazy, type ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './AppShell';
import { ChapterPage } from './ChapterPage';
import { HomePage } from './HomePage';
import { ProloguePage } from './ProloguePage';
import { LoadingPanel } from '../components/Feedback';
import { Chapter01Page } from '../features/chapter01/Chapter01Page';
import { Chapter02Page } from '../features/chapter02/Chapter02Page';

// Heavy interactive chapters are route-level code-split so they stay out of the first-screen bundle.
const Chapter03Page = lazy(() =>
  import('../features/chapter03/Chapter03Page').then((module) => ({
    default: module.Chapter03Page,
  })),
);
const Chapter04Page = lazy(() =>
  import('../features/chapter04/Chapter04Page').then((module) => ({
    default: module.Chapter04Page,
  })),
);
const Chapter05Page = lazy(() =>
  import('../features/chapter05/Chapter05Page').then((module) => ({
    default: module.Chapter05Page,
  })),
);
const Chapter06Page = lazy(() =>
  import('../features/chapter06/Chapter06Page').then((module) => ({
    default: module.Chapter06Page,
  })),
);
const Chapter07Page = lazy(() =>
  import('../features/chapter07/Chapter07Page').then((module) => ({
    default: module.Chapter07Page,
  })),
);
const Chapter08Page = lazy(() =>
  import('../features/chapter08/Chapter08Page').then((module) => ({
    default: module.Chapter08Page,
  })),
);
const Chapter09Page = lazy(() =>
  import('../features/chapter09/Chapter09Page').then((module) => ({
    default: module.Chapter09Page,
  })),
);
const Chapter10Page = lazy(() =>
  import('../features/chapter10/Chapter10Page').then((module) => ({
    default: module.Chapter10Page,
  })),
);

function LazyChapter({ children }: { children: ReactNode }) {
  return <Suspense fallback={<LoadingPanel message="正在加载章节交互…" />}>{children}</Suspense>;
}

export function App() {
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<HomePage />} />
        <Route path="ch/00" element={<ProloguePage />} />
        <Route path="ch/01" element={<Chapter01Page />} />
        <Route path="ch/02" element={<Chapter02Page />} />
        <Route
          path="ch/03"
          element={
            <LazyChapter>
              <Chapter03Page />
            </LazyChapter>
          }
        />
        <Route
          path="ch/04"
          element={
            <LazyChapter>
              <Chapter04Page />
            </LazyChapter>
          }
        />
        <Route
          path="ch/05"
          element={
            <LazyChapter>
              <Chapter05Page />
            </LazyChapter>
          }
        />
        <Route
          path="ch/06"
          element={
            <LazyChapter>
              <Chapter06Page />
            </LazyChapter>
          }
        />
        <Route
          path="ch/07"
          element={
            <LazyChapter>
              <Chapter07Page />
            </LazyChapter>
          }
        />
        <Route
          path="ch/08"
          element={
            <LazyChapter>
              <Chapter08Page />
            </LazyChapter>
          }
        />
        <Route
          path="ch/09"
          element={
            <LazyChapter>
              <Chapter09Page />
            </LazyChapter>
          }
        />
        <Route
          path="ch/10"
          element={
            <LazyChapter>
              <Chapter10Page />
            </LazyChapter>
          }
        />
        <Route path="ch/:chapterId" element={<ChapterPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
