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

describe('App shell', () => {
  it('renders the home page with the course map and live hero sample', async () => {
    renderAt('/');
    expect(
      screen.getByRole('heading', { level: 1, name: /从一个 ELF 文件/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '十一个单元，逐层拆开' })).toBeInTheDocument();
    expect(await screen.findByTestId('hero-real-bytes')).toHaveTextContent('7f');
    expect(screen.getByText(/真实产物 · hello\/hello_pie/)).toBeInTheDocument();
  });

  it('renders a planned chapter page for later milestones', () => {
    renderAt('/ch/07');
    expect(
      screen.getByRole('heading', { level: 1, name: /动态链接：第一次调用 puts 与 SONAME 链/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/SONAME/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/规划中/).length).toBeGreaterThan(0);
  });

  it('redirects unknown routes back to home', async () => {
    renderAt('/not-a-chapter');
    expect(
      screen.getByRole('heading', { level: 1, name: /从一个 ELF 文件/ }),
    ).toBeInTheDocument();
    // Let the manifest-backed live preview settle inside act().
    expect(await screen.findByTestId('hero-real-bytes')).toHaveTextContent('7f');
    expect(await screen.findByText('29')).toBeInTheDocument();
  });
});
