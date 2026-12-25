import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
import { ChapterHeader } from './ChapterHeader';
import { chapters } from './chapters';
import { resetSamplesCache } from '../data/samples';
import { createSampleFetch } from '../test/sampleFetch';

function renderAt(path: string) {
  return render(
    <MemoryRouter
      initialEntries={[path]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <App />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  window.localStorage.clear();
  resetSamplesCache();
  vi.stubGlobal('fetch', createSampleFetch());
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetSamplesCache();
});

describe('App shell', () => {
  it('renders a non-empty topic pill for every chapter header', () => {
    for (const chapter of chapters) {
      const { unmount } = render(
        <MemoryRouter
          initialEntries={[`/ch/${chapter.id}`]}
          future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
        >
          <ChapterHeader chapterId={chapter.id} />
        </MemoryRouter>,
      );
      const pill = screen.getByText(chapter.topic);
      expect(pill.tagName).toBe('SPAN');
      expect(pill.className).toContain('rounded-full');
      expect(pill.textContent?.trim()).toBe(chapter.topic);
      unmount();
    }
  });

  it('collapses the desktop course map to a narrow numbered rail and expands it again', () => {
    renderAt('/ch/01');
    const aside = screen.getByRole('complementary', { name: '课程侧栏' });
    expect(aside).toHaveClass('w-[276px]');
    expect(within(aside).getByText('编译流水线')).toBeInTheDocument();

    fireEvent.click(within(aside).getByRole('button', { name: '折叠侧栏' }));
    expect(aside).toHaveClass('w-[72px]');
    expect(within(aside).queryByText('编译流水线')).toBeNull();
    expect(within(aside).getByRole('link', { name: /第 03 章/ })).toBeInTheDocument();
    const expand = within(aside).getByRole('button', { name: '展开侧栏' });
    expect(expand).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(expand);
    expect(aside).toHaveClass('w-[276px]');
    expect(within(aside).getByText('编译流水线')).toBeInTheDocument();
  });

  it('renders the home page with the course map and live hero sample', async () => {
    renderAt('/');
    expect(
      screen.getByRole('heading', { level: 1, name: /从一个 ELF 文件/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '十一个单元，逐层拆开' })).toBeInTheDocument();
    expect(await screen.findByTestId('hero-real-bytes')).toHaveTextContent('7f');
    expect(screen.getByText(/真实产物 · hello\/hello_pie/)).toBeInTheDocument();
  });

  it('renders the interactive capstone chapter with timeline, explorer and challenge', async () => {
    renderAt('/ch/10');
    expect(await screen.findByTestId('chapter10-page', {}, { timeout: 8000 })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: /综合实验室/ }),
    ).toBeInTheDocument();
    expect(await screen.findByTestId('life-timeline', {}, { timeout: 8000 })).toBeInTheDocument();
    expect(screen.getByTestId('free-explorer')).toBeInTheDocument();
    expect(screen.getByTestId('challenge-mode')).toBeInTheDocument();
    expect(screen.getByTestId('cheatsheet')).toBeInTheDocument();
    // Internal plan codenames and development-progress status never reach the UI.
    expect(document.body.textContent).not.toMatch(
      /\bM[0-6]\b|现在可交互|已可交互|可交互|规划中|计划中|里程碑|全部上线|已上线|探索进度|已探索章节|Your route|课程地图与本地进度/,
    );
  });

  it('renders the home page as a finished guide without development-progress labels', async () => {
    renderAt('/');
    await screen.findByTestId('hero-real-bytes');
    expect(document.body.textContent).not.toMatch(
      /\bM[0-6]\b|现在可交互|已可交互|可交互|规划中|计划中|里程碑|全部上线|已上线|探索进度|已探索章节|Your route|课程地图与本地进度/,
    );
  });

  it('redirects unknown routes back to home', async () => {
    renderAt('/not-a-chapter');
    expect(
      screen.getByRole('heading', { level: 1, name: /从一个 ELF 文件/ }),
    ).toBeInTheDocument();
    // Let the manifest-backed live preview settle inside act().
    expect(await screen.findByTestId('hero-real-bytes')).toHaveTextContent('7f');
    expect((await screen.findAllByText('46')).length).toBeGreaterThan(0);
  });
});
