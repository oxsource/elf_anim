import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { resetSamplesCache } from '../../data/samples';
import { createSampleFetch } from '../../test/sampleFetch';

function renderAt(route: string) {
  return render(
    <MemoryRouter
      initialEntries={[route]}
      future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
    >
      <App />
    </MemoryRouter>,
  );
}

function text(testId: string): string {
  return screen.getByTestId(testId).textContent ?? '';
}

async function waitForTimeline() {
  await screen.findByTestId('life-timeline', {}, { timeout: 12000 });
  await screen.findByTestId('life-step-title');
}

beforeEach(() => {
  window.localStorage.clear();
  resetSamplesCache();
  const sampleFetch = createSampleFetch();
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => sampleFetch(input));
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetSamplesCache();
});

describe('Chapter 10 · “Hello 的一生” capstone timeline', () => {
  it('walks all 15 real-data stations with three linked panels and switchable perspective lenses', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    renderAt('/ch/10');
    await waitForTimeline();

    expect(screen.getByRole('heading', { level: 1, name: /综合实验室/ })).toBeInTheDocument();
    expect(text('capstone-overview')).toContain('15 站');
    expect(text('capstone-overview')).toContain('46 个 ELF');
    expect(text('life-step-counter')).toBe('步骤 1 / 15');
    expect(text('life-step-title')).toContain('一行 C');
    expect(screen.getByTestId('life-step-layer')).toHaveAttribute('data-layer', 'real');
    expect(text('life-step-layer')).toContain('真实 ELF 数据');
    expect(text('life-file-panel')).toContain('puts("Hello from ELF!")');
    expect(text('life-file-panel')).toContain('src/hello/hello.c');
    expect(text('life-address-panel')).toContain('地址空间 · 还没有');
    expect(text('life-address-panel')).toContain('没有 section / segment / 虚拟地址');
    expect(text('life-stack-panel')).toContain('还没有调用帧');
    expect(screen.getByTestId('life-chapter-link')).toHaveAttribute('href', '/ch/03');

    // Default lens: file panel is focused; switching lenses moves focus & note.
    expect(screen.getByTestId('life-lens-file')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('life-file-panel')).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('life-address-panel')).toHaveAttribute('data-active', 'false');
    expect(screen.getByTestId('life-stack-panel')).toHaveAttribute('data-active', 'false');
    expect(text('life-lens-note')).toContain('文件视角');

    fireEvent.click(screen.getByTestId('life-lens-loader'));
    expect(screen.getByTestId('life-lens-loader')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('life-file-panel')).toHaveAttribute('data-active', 'false');
    expect(screen.getByTestId('life-address-panel')).toHaveAttribute('data-active', 'true');
    expect(text('life-lens-note')).toContain('装载器 / 内核视角');
    expect(text('life-lens-note')).toContain('内核只认识 ELF');

    fireEvent.click(screen.getByTestId('life-lens-runtime'));
    expect(screen.getByTestId('life-stack-panel')).toHaveAttribute('data-active', 'true');
    expect(text('life-lens-note')).toContain('运行时视角');
    expect(text('life-lens-note')).toContain('没有进程');

    fireEvent.click(screen.getByTestId('life-lens-dynamic'));
    expect(screen.getByTestId('life-file-panel')).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('life-address-panel')).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('life-stack-panel')).toHaveAttribute('data-active', 'false');

    // Step 7 · load: real PT_LOAD RVAs + fixed teaching base, mixed layer.
    fireEvent.click(screen.getByTestId('life-dot-6'));
    expect(text('life-step-counter')).toBe('步骤 7 / 15');
    expect(text('life-step-title')).toContain('execve');
    expect(screen.getByTestId('life-step-layer')).toHaveAttribute('data-layer', 'mixed');
    expect(text('life-step-layer')).toContain('真实数据 + 参考 / 模拟');
    expect(text('life-step-summary')).toContain('0x555555555060');
    expect(text('life-address-panel')).toContain('0x555555554000');
    expect(text('life-address-panel')).toContain('r-xp · PT_LOAD[3]');
    expect(text('life-address-panel')).toContain('rw-p · PT_LOAD[5]');
    expect(text('life-file-panel')).toContain('PT_INTERP[1]');
    expect(text('life-file-panel')).toContain('/lib64/ld-linux-x86-64.so.2');
    expect(screen.getByTestId('life-chapter-link')).toHaveAttribute('href', '/ch/06');

    // Step 8 · dynamic: real PLT/GOT bytes and lazy-vs-NOW explanation.
    fireEvent.click(screen.getByTestId('life-dot-7'));
    expect(text('life-step-title')).toContain('ld.so');
    expect(text('life-step-summary')).toContain('0x3fd0');
    expect(text('life-step-summary')).toContain('0x1050');
    expect(text('life-step-summary')).toContain('libc.so.6');
    expect(text('life-file-panel')).toContain('f3 0f 1e fa ff 25 76 2f 00 00');
    expect(text('life-file-panel')).toContain('R_X86_64_JUMP_SLOT');
    expect(text('life-file-panel')).toContain('puts@GLIBC_2.2.5 → GOT 0x3fd0');
    expect(text('life-file-panel')).toContain('0x115b: e8 f0 fe ff ff');
    expect(text('life-address-panel')).toContain('文件初值 0x1030');
    expect(screen.getByTestId('life-chapter-link')).toHaveAttribute('href', '/ch/07');

    // Step 9 · _start; step 10 · init/fini arrays; step 11 · main output.
    fireEvent.click(screen.getByTestId('life-dot-8'));
    expect(text('life-step-title')).toContain('_start');
    expect(text('life-file-panel')).toContain('0x1149');
    expect(text('life-file-panel')).toContain('GOT 0x3fd8');
    expect(text('life-file-panel')).toContain('hlt @ 0x1085');
    expect(text('life-file-panel')).toContain('f3 0f 1e fa 31 ed 49 89 d1 5e 48 89 e2');
    expect(text('life-stack-panel')).toContain('__libc_start_main');
    expect(screen.getByTestId('life-step-layer')).toHaveAttribute('data-layer', 'mixed');

    fireEvent.click(screen.getByTestId('life-dot-9'));
    expect(text('life-step-title')).toContain('.init_array');
    expect(text('life-file-panel')).toContain('frame_dummy');
    expect(text('life-file-panel')).toContain('0x3dc0 → __do_global_dtors_aux @ 0x1100');
    expect(text('life-file-panel')).toContain('R_X86_64_RELATIVE');
    expect(text('life-file-panel')).toContain('hello_pie 没有 PT_TLS');
    expect(text('life-address-panel')).toContain('0x555555555140');

    fireEvent.click(screen.getByTestId('life-dot-10'));
    expect(text('life-step-title')).toContain('main');
    expect(screen.getByTestId('life-step-layer')).toHaveAttribute('data-layer', 'real');
    expect(text('life-new-output')).toContain('Hello from ELF!');
    expect(text('life-output')).toContain('Hello from ELF!');
    expect(text('life-file-panel')).toContain('0x115b: e8 f0 fe ff ff');
    expect(text('life-file-panel')).toContain('"Hello from ELF!"');

    fireEvent.click(screen.getByTestId('life-dot-11'));
    expect(text('life-step-title')).toContain('exit');
    expect(text('life-file-panel')).toContain('退出码');
    expect(text('life-stack-panel')).toContain('_exit / exit_group');
    expect(screen.queryByTestId('life-new-output')).toBeNull();

    fireEvent.click(screen.getByTestId('life-dot-12'));
    expect(text('life-step-title')).toContain('安全视角');
    expect(text('life-file-panel')).toContain('full RELRO + BIND_NOW');
    expect(text('life-file-panel')).toContain('CET 属性：IBT + SHSTK');
    expect(text('life-file-panel')).toContain('未检测到栈保护符号');
    expect(screen.getByTestId('life-chapter-link')).toHaveAttribute('href', '/ch/09');

    fireEvent.click(screen.getByTestId('life-dot-13'));
    expect(text('life-step-title')).toContain('调试与剥离');
    expect(text('life-file-panel')).toContain('36 项');
    expect(text('life-file-panel')).toContain('7 项');
    expect(text('life-file-panel')).toContain('.debug_info');

    fireEvent.click(screen.getByTestId('life-dot-14'));
    expect(text('life-step-title')).toContain('一生回放');
    expect(text('life-step-counter')).toBe('步骤 15 / 15');
    expect(text('life-output')).toContain('Hello from ELF!');
    expect(screen.getByTestId('life-next')).toBeDisabled();
    expect(screen.getByTestId('life-go-cheatsheet')).toBeInTheDocument();
    expect(screen.queryByTestId('life-go-explorer')).toBeNull();
    expect(screen.queryByTestId('life-go-challenge')).toBeNull();

    // Keyboard controls on the timeline.
    const timeline = screen.getByTestId('life-timeline');
    fireEvent.keyDown(timeline, { key: 'Home' });
    expect(text('life-step-counter')).toBe('步骤 1 / 15');
    fireEvent.keyDown(timeline, { key: 'End' });
    expect(text('life-step-counter')).toBe('步骤 15 / 15');
    fireEvent.keyDown(timeline, { key: 'ArrowLeft' });
    expect(text('life-step-counter')).toBe('步骤 14 / 15');
    fireEvent.keyDown(timeline, { key: 'ArrowRight' });
    expect(text('life-step-counter')).toBe('步骤 15 / 15');
    fireEvent.click(screen.getByTestId('life-prev'));
    expect(text('life-step-counter')).toBe('步骤 14 / 15');
    fireEvent.keyDown(timeline, { key: 'Home' });

    // Play/pause timer only advances while playing.
    fireEvent.click(screen.getByTestId('life-play'));
    await waitFor(() => expect(text('life-step-counter')).toBe('步骤 2 / 15'), { timeout: 4000 });
    fireEvent.click(screen.getByTestId('life-play'));
    const pausedAt = text('life-step-counter');
    await new Promise((resolve) => setTimeout(resolve, 1900));
    expect(text('life-step-counter')).toBe(pausedAt);
    fireEvent.click(screen.getByTestId('life-reset'));
    expect(text('life-step-counter')).toBe('步骤 1 / 15');

    // Stepping the timeline never writes progress to localStorage.
    expect(window.localStorage.length).toBe(0);
  });

  it('respects reduced motion by disabling autoplay while manual stepping still works', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query === '(prefers-reduced-motion: reduce)',
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    }));
    renderAt('/ch/10');
    await waitForTimeline();
    expect(screen.getByTestId('life-play')).toBeDisabled();
    fireEvent.click(screen.getByTestId('life-next'));
    expect(text('life-step-counter')).toBe('步骤 2 / 15');
    expect(text('life-step-title')).toContain('预处理与汇编');
  });
});

describe('Chapter 10 · cheat sheet and final wrap-up', () => {
  it('shows the command cheat sheet, ldd safety warning and authoritative spec links', async () => {
    renderAt('/ch/10');
    await waitForTimeline();

    expect(text('cheatsheet')).toContain('readelf -lW hello/hello_pie');
    expect(text('cheatsheet')).toContain('readelf -sW hello/hello_pie');
    expect(text('cheatsheet')).toContain('objdump -d -M intel hello/hello_pie');
    expect(text('cheatsheet')).toContain('nm -s calc/libcalc.a');
    expect(text('cheatsheet')).toContain('strace -f -e trace=execve,openat,mmap,mprotect,exit_group');
    expect(text('cheatsheet')).toContain('objcopy --add-gnu-debuglink=runtime/runtime.debug');
    expect(text('cheat-group-readelf')).toContain('readelf -h hello/hello_pie');
    expect(text('cheat-group-ldd')).toContain('LD_TRACE_LOADED_OBJECTS');
    expect(text('cheat-group-ldd')).toContain('readelf -d');
    expect(text('cheat-group-strace')).toContain('exit_group');

    const specs = screen.getByTestId('spec-links');
    expect(specs.textContent).toContain('System V Application Binary Interface (gABI) 4.1');
    expect(specs.textContent).toContain('x86-64 psABI');
    expect(specs.textContent).toContain('GNU ld — Linker Scripts');
    expect(specs.querySelectorAll('a[target="_blank"]').length).toBeGreaterThanOrEqual(8);
    expect(
      specs.querySelector('a[href="https://refspecs.linuxfoundation.org/elf/gabi4+/contents.html"]'),
    ).not.toBeNull();
    expect(screen.getByTestId('chapter10-page').textContent).toContain('第 9 章 · 安全、调试与 ELF 家族');
  });

  it('shows numbering, overview and wrap-up built from real artifacts without removed sections', async () => {
    renderAt('/ch/10');
    await waitForTimeline();

    expect(screen.getByRole('heading', { name: '先看全貌' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '“Hello 的一生”总时间线' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '命令速查与规范链接' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '小结' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: '自由探索' })).toBeNull();
    expect(screen.queryByRole('heading', { name: '挑战模式' })).toBeNull();
    expect(screen.getByText('01 · Overview')).toBeInTheDocument();
    expect(screen.getByText('02 · Life timeline')).toBeInTheDocument();
    expect(screen.getByText('03 · Cheat sheet')).toBeInTheDocument();
    expect(screen.getByText('04 · Wrap-up')).toBeInTheDocument();
    expect(screen.queryByText('03 · Free explorer')).toBeNull();
    expect(screen.queryByText('04 · Challenge mode')).toBeNull();
    expect(screen.queryByText('05 · Cheat sheet')).toBeNull();
    expect(screen.queryByText('06 · Wrap-up')).toBeNull();

    const overview = text('capstone-overview');
    expect(overview).toContain('6 个样本家族 · 52 个真实产物');
    expect(text('overview-bridge')).toContain('承接第 9 章');
    expect(screen.getByTestId('overview-ch09-link')).toHaveAttribute('href', '/ch/09');
    expect(screen.getByTestId('overview-ch08-link')).toHaveAttribute('href', '/ch/08');
    expect(text('overview-global-flow')).toContain('从源码到命令行复验的整条链路');
    expect(text('flow-source')).toContain('hello/hello_pie');
    expect(text('flow-source')).toContain('Hello from ELF!');
    expect(text('flow-timeline')).toContain('15 站 · 6 透镜');
    expect(text('flow-timeline')).toContain('execve');
    expect(text('overview-global-flow')).toContain('10 真实 ELF 数据 / 5 真实 + 参考 / 模拟');
    expect(text('flow-cheatsheet')).toContain('6 组命令');
    expect(text('flow-cheatsheet')).toContain('readelf / objdump / nm');
    expect(text('overview-read')).toContain('Hello 的一生');
    expect(text('overview-read')).toContain('命令速查');
    expect(text('overview-samples')).toContain('教学模拟');
    expect(text('overview-facts')).toContain('6 个样本家族');
    expect(text('overview-facts')).toContain('速查 6 组');
    expect(overview).not.toContain('自由探索');
    expect(overview).not.toContain('挑战模式');

    const summary = text('chapter-summary');
    expect(summary).toContain('15 站');
    expect(summary).toContain('Hello from ELF!');
    expect(summary).toContain('命令速查');
    expect(screen.getByTestId('summary-verify')).toHaveTextContent('readelf -hW hello/hello_pie');
    expect(text('summary-chain')).toContain('10 真实 ELF 数据 / 5 真实 + 参考 / 模拟');
    expect(text('summary-chain')).toContain('CHEAT SHEET');
    expect(screen.getByTestId('build-commands')).toHaveTextContent('3 条');
    expect(screen.getByTestId('build-commands')).toHaveTextContent('gcc -g -O0');
    expect(screen.getByTestId('summary-to-ch09')).toHaveAttribute('href', '/ch/09');
    expect(screen.getByTestId('summary-to-home')).toHaveAttribute('href', '/');
  });
});
