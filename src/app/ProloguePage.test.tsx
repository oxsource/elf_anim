import { render, screen, waitFor } from '@testing-library/react';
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
  it('shows the journey, lens matrix, real sample families and stores progress locally', async () => {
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

    // Visiting the prologue records progress in localStorage (and shows it).
    await waitFor(() => {
      expect(JSON.parse(window.localStorage.getItem('elf-anim:progress:v1') ?? '[]')).toContain(
        '00',
      );
    });
    expect(screen.getAllByText('1 / 11').length).toBeGreaterThan(0);
  });
});
