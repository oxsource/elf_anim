import { fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { resetSamplesCache } from '../../data/samples';
import { createSampleFetch } from '../../test/sampleFetch';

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

function text(testId: string): string {
  return screen.getByTestId(testId).textContent ?? '';
}

async function waitForChapter() {
  await screen.findByTestId('callstack-section', {}, { timeout: 8000 });
  await screen.findByTestId('chapter-summary');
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

describe('Chapter 08 · static call stack, TLS lab and overview', () => {
  it('renders an Android-Profiler-style call timeline for both samples without step controls', async () => {
    renderAt('/ch/08');
    await waitForChapter();

    expect(screen.getByRole('heading', { name: '调用堆栈' })).toBeInTheDocument();
    expect(screen.getByText('02 · Call stack')).toBeInTheDocument();
    expect(text('callstack-section')).toContain('Call Chart');
    expect(text('callstack-section')).toContain('外层调用在上、栈顶在下');
    expect(screen.queryAllByTestId(/^stack-/)).toHaveLength(0);
    expect(within(screen.getByTestId('callstack-section')).queryAllByRole('button')).toHaveLength(0);
    expect(text('callstack-legend')).toContain('真实 ELF 帧');
    expect(text('callstack-legend')).toContain('libc 参考帧');
    expect(text('callstack-legend')).toContain('外层调用在上 · 栈顶在下');
    expect(text('callstack-legend')).toContain('横轴 = 逻辑执行点（非采样耗时）');

    expect(screen.getByTestId('call-timeline-runtime')).toBeInTheDocument();
    expect(screen.getByTestId('call-timeline-runtime_order')).toBeInTheDocument();
    expect(screen.getAllByTestId(/^call-bar-runtime-/).length).toBeGreaterThan(10);
    expect(screen.getAllByTestId(/^call-bar-runtime_order-/).length).toBeGreaterThan(10);

    const runtimeChart = text('call-timeline-runtime');
    expect(runtimeChart).toContain('runtime · 从 _start 到 _exit');
    expect(runtimeChart).toContain('18 个执行点');
    expect(runtimeChart).toContain('_start');
    expect(runtimeChart).toContain('__libc_start_main');
    expect(runtimeChart).toContain('call_init');
    expect(runtimeChart).toContain('frame_dummy');
    expect(runtimeChart).toContain('before_main');
    expect(runtimeChart).toContain('main');
    expect(runtimeChart).toContain('on_exit_handler');
    expect(runtimeChart).toContain('after_main');
    expect(runtimeChart).toContain('__do_global_dtors_aux');
    expect(runtimeChart).toContain('_fini');
    expect(runtimeChart).toContain('_exit(0)');
    expect(text('call-bar-runtime-0-0')).toBe('_start');
    expect(screen.getByTestId('call-bar-runtime-0-0').getAttribute('title')).toContain('入口 e_entry');
    expect(screen.getByTestId('call-bar-runtime-0-0').getAttribute('title')).toContain('base + 0x10a0');
    expect(text('call-bar-runtime-1-3')).toBe('__libc_start_main');
    expect(text('call-bar-runtime-3-7')).toBe('before_main');
    expect(text('call-bar-runtime-4-14')).toBe('after_main');
    expect(text('call-bar-runtime-0-17')).toBe('_exit(0)');
    expect(screen.getByTestId('call-bar-runtime-0-17').getAttribute('title')).toContain('内核');

    const orderChart = text('call-timeline-runtime_order');
    expect(orderChart).toContain('runtime_order · 构造 / 析构优先级对照');
    expect(orderChart).toContain('21 个执行点 · 无 PT_TLS');
    expect(orderChart).toContain('ctor_first');
    expect(orderChart).toContain('ctor_second');
    expect(orderChart).toContain('frame_dummy');
    expect(orderChart).toContain('ctor_default');
    expect(orderChart).toContain('on_exit_second');
    expect(orderChart).toContain('on_exit_first');
    expect(orderChart).toContain('dtor_default');
    expect(orderChart).toContain('dtor_second');
    expect(orderChart).toContain('dtor_first');
    expect(text('call-bar-runtime_order-3-5')).toBe('ctor_first');
    expect(text('call-bar-runtime_order-3-13')).toBe('on_exit_second');
    expect(text('call-bar-runtime_order-4-18')).toBe('dtor_first');
    expect(text('call-bar-runtime_order-4-19')).toBe('_fini');

    for (const id of [
      'rr-relay',
      'rr-timeline',
      'rr-relay-lane',
      'rr-step-counter',
      'rr-step-prev',
      'rr-step-next',
      'rr-step-play',
      'rr-step-reset',
      'rr-step-card',
      'rr-phase-main',
      'rr-dot-0',
    ]) {
      expect(screen.queryByTestId(id)).toBeNull();
    }
  });

  it('compares two simulated threads with independent .tdata/.tbss copies and shows real IE/GD evidence', async () => {
    renderAt('/ch/08');
    await waitForChapter();

    const lab = screen.getByTestId('tls-lab');
    expect(lab.textContent).toContain('PT_TLS');
    expect(text('tls-layout')).toContain('0x3d94');
    expect(text('tls-layout')).toContain('34 12 00 00');
    expect(text('tls-layout')).toContain('fs-8');
    expect(text('tls-layout')).toContain('fs-4');
    // Memory structure: each thread column has its own TCB and the slots on the %fs axis.
    expect(text('tls-tcb-a')).toContain('TCB（线程控制块）');
    expect(text('tls-tcb-b')).toContain('TCB（线程控制块）');
    expect(text('tls-slot-a-tls_counter')).toContain('fs-8 · tls_counter');
    expect(text('tls-slot-a-tls_zero')).toContain('fs-4 · tls_zero');
    expect(text('tls-slot-a-tls_counter')).toContain('.tdata');
    expect(text('tls-slot-a-tls_zero')).toContain('.tbss');
    // "Same offset, two copies" comparison table.
    expect(text('tls-isolation')).toContain('同一个偏移，两份字节');
    expect(text('tls-isolation-table')).toContain('线程 A');
    expect(text('tls-isolation-table')).toContain('线程 B');
    expect(text('tls-isolation-table')).toContain('fs-8');
    expect(text('tls-isolation-table')).toContain('fs-4');

    expect(text('tls-ie-code')).toContain('0x11f6');
    expect(text('tls-ie-code')).toContain('64 8b 04 25 f8 ff ff ff');

    expect(text('tls-a-counter')).toBe('0x1234');
    expect(text('tls-a-zero')).toBe('0');
    expect(text('tls-b-counter')).toBe('0x1234');
    expect(text('tls-b-zero')).toBe('0');

    fireEvent.click(screen.getByTestId('tls-write-a'));
    expect(text('tls-a-counter')).toBe('0x1235');
    expect(text('tls-a-zero')).toBe('7');
    expect(text('tls-slot-a-tls_counter')).toContain('35');
    expect(text('tls-slot-a-tls_counter')).toContain('12');
    expect(text('tls-isolation-table')).toContain('0x1235');
    expect(text('tls-isolation-table')).toContain('35 12 00 00');
    expect(text('tls-b-counter')).toBe('0x1234');
    expect(text('tls-b-zero')).toBe('0');
    expect(text('tls-log')).toContain('线程 A');
    expect(text('tls-log')).toContain('线程 B 仍是 0x1234 / 0');

    fireEvent.click(screen.getByTestId('tls-write-b'));
    expect(text('tls-b-counter')).toBe('0x1235');
    expect(text('tls-b-zero')).toBe('7');
    expect(text('tls-log')).toContain('线程 B');
    fireEvent.click(screen.getByTestId('tls-reset'));
    expect(text('tls-a-counter')).toBe('0x1234');
    expect(text('tls-b-zero')).toBe('0');

    expect(text('tls-gd-info')).toContain('libtls.so.1');
    expect(text('tls-gd-info')).toContain('0x3d9c');
    expect(text('tls-gd-info')).toContain('DTPMOD64 @ 0x3fc0');
    expect(text('tls-gd-info')).toContain('DTPOFF64 @ 0x3fc8');
    expect(text('tls-gd-info')).toContain('DTPMOD64 @ 0x3fe8');
    expect(text('tls-gd-info')).toContain('DTPOFF64 @ 0x3ff0');
    expect(text('tls-gd-info')).toContain('__tls_get_addr@GLIBC_2.3');
    expect(text('tls-gd-info')).toContain('0x1050');
    expect(text('tls-gd-calls')).toContain('call @ 0x1131');
    expect(text('tls-gd-calls')).toContain('66 66 48 e8');
    expect(text('tls-gd-calls')).toContain('→ 0x3fc0');
    expect(text('tls-gd-consumer')).toContain('libtls.so.1');
    expect(text('tls-gd-consumer')).toContain('$ORIGIN');
    expect(text('tls-gd-consumer')).toContain('R_X86_64_TPOFF64 @ 0x3fe0');
    expect(text('tls-gd-consumer')).toContain('R_X86_64_TPOFF64 @ 0x3ff0');
    expect(text('tls-gd-run')).toContain('tls_read=4660');
    expect(text('tls-gd-run')).toContain('tls_counter=0x1235 tls_zero=7 tls_read=4668');
  });

  it('shows the overview, real artifact split, summary chain and CH09 CTA without vDSO or quiz panels', async () => {
    renderAt('/ch/08');
    await waitForChapter();

    expect(screen.getByRole('heading', { name: '先看全貌' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '调用堆栈' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'TLS 与线程副本' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '小结' })).toBeInTheDocument();
    expect(screen.getByText('01 · Overview')).toBeInTheDocument();
    expect(screen.getByText('02 · Call stack')).toBeInTheDocument();
    expect(screen.getByText('03 · TLS')).toBeInTheDocument();
    expect(screen.getByText('04 · Wrap-up')).toBeInTheDocument();

    const overview = text('runtime-overview');
    expect(overview).toContain('runtime / runtime_order / libtls.so.1 / runtime_tls');
    expect(overview).toContain('e_entry 0x10a0');
    expect(overview).toContain('0x3fd8');
    expect(overview).toContain('0x3d98');
    expect(overview).toContain('0x3da8');
    expect(overview).toContain('0x3d94');
    expect(overview).toContain('34 12 00 00');
    expect(overview).toContain('调用堆栈时间线');
    expect(overview).toContain('runtime_order · 顺序对照');
    expect(text('overview-global-flow')).toContain('从磁盘 ELF 到 _exit');
    expect(text('flow-disk')).toContain('runtime');
    expect(text('flow-disk')).toContain('0x10a0');
    expect(text('flow-disk')).toContain('0x3fd8');
    expect(text('flow-disk')).toContain('PT_TLS');
    expect(text('flow-libc')).toContain('__libc_start_main');
    expect(text('flow-libc')).toContain('fs-8');
    expect(text('flow-exit')).toContain('[ctor] before main');
    expect(text('flow-exit')).toContain('[dtor] after main');
    expect(text('overview-samples')).toContain('libtls.so.1');
    expect(text('overview-samples')).toContain('LIFO');
    expect(text('overview-samples')).toContain('教学模拟');
    expect(screen.getByTestId('overview-ch07-link')).toHaveAttribute('href', '/ch/07');
    expect(screen.getByTestId('overview-ch02-link')).toHaveAttribute('href', '/ch/02');

    const summary = text('chapter-summary');
    expect(summary).toContain('0x10a0');
    expect(summary).toContain('0x3fd8');
    expect(summary).toContain('0x3d98');
    expect(summary).toContain('0x3da8');
    expect(summary).toContain('runtime_order');
    expect(summary).toContain('DTPMOD64');
    expect(summary).toContain('0x3fc0');
    expect(summary).toContain('0x3fc8');
    expect(summary).toContain('0x3fe8');
    expect(summary).toContain('0x3ff0');
    expect(summary).toContain('0x3fe0');
    expect(summary).toContain('R_X86_64_TPOFF64');
    expect(summary).toContain('真实产物与参考实现的边界');
    expect(summary).toContain('5 行 stdout');
    expect(summary).toContain('9 行 stdout');
    expect(screen.getByTestId('summary-verify')).toHaveTextContent('readelf -lW runtime/runtime');
    expect(screen.getByTestId('build-commands')).toHaveTextContent('4 条');
    expect(screen.getByTestId('build-commands')).toHaveTextContent('runtime/runtime.c');
    const cta = screen.getByTestId('summary-to-ch09');
    expect(cta).toHaveAttribute('href', '/ch/09');
    expect(cta).toHaveTextContent('下一章：安全、调试与 ELF 家族');

    expect(screen.queryByTestId('vdso-card')).toBeNull();
    expect(screen.queryByTestId('runtime-quiz')).toBeNull();
    expect(screen.getByTestId('chapter08-page').textContent).not.toContain('vDSO');
    expect(screen.getByTestId('chapter08-page').textContent).not.toContain('clock_gettime');
  });
});
