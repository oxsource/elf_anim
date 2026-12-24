import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { App } from './App';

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

describe('App shell', () => {
  it('renders the home page with the course map', () => {
    renderAt('/');
    expect(
      screen.getByRole('heading', { level: 1, name: /从一个 ELF 文件/ }),
    ).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '十一个单元，逐层拆开' })).toBeInTheDocument();
  });

  it('renders a planned chapter page', () => {
    renderAt('/ch/05');
    expect(
      screen.getByRole('heading', { level: 1, name: /链接控制脚本/ }),
    ).toBeInTheDocument();
    expect(screen.getAllByText(/布局沙盘/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/规划中/).length).toBeGreaterThan(0);
  });

  it('redirects unknown routes back to home', () => {
    renderAt('/not-a-chapter');
    expect(
      screen.getByRole('heading', { level: 1, name: /从一个 ELF 文件/ }),
    ).toBeInTheDocument();
  });
});
