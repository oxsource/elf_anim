import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from './App';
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

describe('Prologue · one map, multiple lenses', () => {
  it('shows the roadmap journey, lens matrix, sample families and downloads without progress tracking', async () => {
    const { container } = renderAt('/ch/00');
    expect(
      screen.getByRole('heading', { level: 1, name: /一张地图，多重视角/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: /一行 C 代码的一生/ })).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /同一个 ELF，五种读者各看哪张表/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: /六组真实示例：每一章都从真实字节出发/ }),
    ).toBeInTheDocument();

    // Fixed sample-project directory and downloads: chapter 3 uses pipeline.c,
    // chapter 10 uses hello.c; the roadmap shows both paths explicitly.
    expect(
      screen.getByRole('heading', { name: /示例工程目录、下载包与 ELF 规范附件/ }),
    ).toBeInTheDocument();
    const journeySection = screen
      .getByRole('heading', { name: /一行 C 代码的一生/ })
      .closest('section');
    expect(journeySection).toHaveTextContent('src/pipeline/pipeline.c');
    expect(journeySection).toHaveTextContent('src/hello/hello.c');

    // Lens matrix: the reader badge and entry link are fixed-size blocks in
    // fixed-width columns so all five rows stay visually aligned.
    const lensTable = screen.getByTestId('lens-matrix');
    expect(lensTable).toHaveClass('table-fixed');
    const lensRows = lensTable.querySelectorAll('tbody tr');
    expect(lensRows).toHaveLength(5);
    for (const row of lensRows) {
      expect(row.querySelector('td:first-child > span')).toHaveClass('h-9', 'w-full');
      expect(row.querySelector('td:last-child > a')).toHaveClass('h-10', 'w-full');
    }

    // The journey is a 4-phase roadmap with all ten stations as links.
    const roadmap = screen.getByTestId('journey-roadmap');
    expect(roadmap).toBeInTheDocument();
    expect(screen.getAllByTestId(/^journey-phase-/)).toHaveLength(4);
    for (const phaseId of ['generate', 'link', 'run', 'observe']) {
      expect(screen.getByTestId(`journey-phase-${phaseId}`)).toBeInTheDocument();
    }
    for (const stopId of [
      'source',
      'compile',
      'object',
      'layout',
      'elf',
      'load',
      'dynamic',
      'runtime',
      'security',
      'capstone',
    ]) {
      const stop = screen.getByTestId(`journey-stop-${stopId}`);
      expect(stop).toHaveAttribute('href');
      expect(stop.getAttribute('href')).toMatch(/^\/ch\/\d{2}/);
    }
    expect(journeySection).toHaveTextContent('Phase I');
    expect(journeySection).toHaveTextContent('Phase IV');
    expect(journeySection).toHaveTextContent('START · C 源码');
    expect(journeySection).toHaveTextContent('END · 读懂 ELF');
    const downloads = screen.getByTestId('downloads-section');
    expect(downloads).toHaveTextContent('elf-anim-samples/');
    expect(downloads).toHaveTextContent('src/<family>/');
    const packageLink = screen.getByTestId('download-samples-package');
    expect(packageLink).toHaveAttribute('href', './downloads/elf-anim-samples.zip');
    expect(packageLink).toHaveAttribute('download', 'elf-anim-samples.zip');
    expect(packageLink).toHaveTextContent('下载示例包');
    for (const specId of ['gabi41', 'x86-64-psabi', 'elf-1.2']) {
      const specLink = screen.getByTestId(`download-spec-${specId}`);
      expect(specLink.getAttribute('href')).toContain('./downloads/specs/');
      expect(specLink.getAttribute('download')).toMatch(/\.pdf$/);
    }

    // All 11 chapters are reachable; no development-progress badges remain.
    for (const id of ['00', '01', '02', '03', '04', '05', '06', '07', '08', '09', '10']) {
      expect(container.querySelector(`a[href="/ch/${id}"]`)).not.toBeNull();
    }
    expect(container.textContent).not.toMatch(
      /\bM[0-6]\b|现在可交互|已可交互|可交互|规划中|计划中|下一里程碑|里程碑|全部上线|已上线/,
    );

    // Real sample families come from manifest.json.
    expect(await screen.findByText('Hello, ELF!')).toBeInTheDocument();
    expect(screen.getByText('静态链接的拼图')).toBeInTheDocument();
    expect(screen.getByText('greet 与 SONAME 链')).toBeInTheDocument();
    expect(screen.getAllByText(/6 家族/).length).toBeGreaterThan(0);

    // Every sample family card has the same two link groups: ELF artifacts
    // (opened in chapter 2) and related chapters derived from manifest.chapters.
    const expectedRelated: Record<string, string[]> = {
      hello: ['01', '02', '06', '09'],
      pipeline: ['03'],
      calc: ['04'],
      tiny: ['05', '06', '09'],
      greet: ['02', '06', '07', '09'],
      runtime: ['08', '09'],
    };
    const cards = screen.getAllByTestId(/^sample-family-/);
    expect(cards).toHaveLength(6);
    for (const card of cards) {
      expect(card.querySelectorAll('a[href^="/ch/02?artifact="]').length).toBe(0);
      expect(card).toHaveTextContent('ELF 产物 · 示例包节选');
    }
    for (const [familyId, chapterIds] of Object.entries(expectedRelated)) {
      const related = screen.getByTestId(`sample-related-${familyId}`);
      expect(related).toHaveTextContent('关联章节');
      const hrefs = Array.from(related.querySelectorAll('a')).map((link) =>
        link.getAttribute('href'),
      );
      expect(hrefs).toEqual(chapterIds.map((id) => `/ch/${id}`));
    }
    // No one-off link on a single family card.
    expect(container.textContent).not.toContain('用第 1 章字节显微镜看 hello_pie');

    // No "Your route" section, no visited-chapter progress, and no localStorage writes.
    expect(screen.queryByRole('heading', { name: /课程地图与本地进度/ })).toBeNull();
    expect(container.textContent).not.toMatch(/Your route|探索进度|已探索章节|课程地图与本地进度/);
    expect(window.localStorage.getItem('elf-anim:progress:v1')).toBeNull();
  });
});
