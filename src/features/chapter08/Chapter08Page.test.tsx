import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

function counter(): string {
  return text('rr-step-counter');
}

async function waitForChapter() {
  await screen.findByTestId('rr-relay', {}, { timeout: 8000 });
  await screen.findByTestId('rr-step-title');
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

describe('Chapter 08 · runtime relay timeline and TLS lab', () => {
  it('walks the real runtime timeline from _start through TLS init, ctors, main, atexit, dtors and _exit', async () => {
    renderAt('/ch/08');
    await waitForChapter();

    expect(screen.getByTestId('rr-sample-runtime')).toHaveAttribute('aria-pressed', 'true');
    expect(counter()).toBe('步骤 1 / 18');
    expect(text('rr-step-title')).toContain('e_entry');
    expect(text('rr-step-caption')).toContain('0x10a0');
    expect(text('rr-step-caption')).toContain('_start');
    expect(text('rr-step-layer')).toContain('真实 ELF + 参考实现');
    expect(text('rr-stack')).toContain('_start');
    expect(text('rr-stack')).toContain('入口 e_entry');
    expect(text('rr-code')).toContain('f3 0f 1e fa 31 ed 49 89 d1');
    expect(text('rr-reg-rip')).toContain('base + 0x10a0');
    expect(text('rr-tls')).toContain('TLS 尚未初始化');
    expect(text('rr-step-source')).toContain('_start @ 0x10a0');

    // Step 2: real _start arguments, layer real.
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(counter()).toBe('步骤 2 / 18');
    expect(text('rr-step-title')).toContain('整理 argc / argv');
    expect(text('rr-step-layer')).toContain('真实 ELF 数据');
    expect(text('rr-code')).toContain('31 ed 49 89 d1 5e 48 89 e2');
    expect(text('rr-reg-rdx')).toContain('argv');

    // Step 3: real lea target main + GOT 0x3fd8.
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('__libc_start_main');
    expect(text('rr-step-caption')).toContain('0x3fd8');
    expect(text('rr-step-caption')).toContain('0x11d7');
    expect(text('rr-memory')).toContain('__libc_start_main@GLIBC_2.34');

    // Step 4–5: reference libc flow, then real PT_TLS setup on the main thread.
    fireEvent.click(screen.getByTestId('rr-dot-3'));
    expect(text('rr-step-layer')).toContain('参考实现');
    fireEvent.click(screen.getByTestId('rr-dot-4'));
    expect(counter()).toBe('步骤 5 / 18');
    expect(text('rr-step-title')).toContain('PT_TLS');
    expect(text('rr-step-caption')).toContain('fs-8');
    expect(text('rr-step-caption')).toContain('fs-4');
    expect(text('rr-step-caption')).toContain('0x1234');
    expect(text('rr-tls')).toContain('0x1234');
    expect(text('rr-tls')).toContain('0x0');
    expect(text('rr-memory')).toContain('34 12 00 00');
    expect(text('rr-code')).toContain('64 8b 14 25 fc ff ff ff');

    // Step 6–8: DT_INIT, frame_dummy (quiet), before_main (real output).
    fireEvent.click(screen.getByTestId('rr-dot-5'));
    expect(text('rr-step-title')).toContain('_init');
    expect(text('rr-step-caption')).toContain('DT_INIT = 0x1000');
    fireEvent.click(screen.getByTestId('rr-dot-6'));
    expect(text('rr-step-title')).toContain('frame_dummy');
    expect(screen.queryByTestId('rr-new-output')).toBeNull();
    fireEvent.click(screen.getByTestId('rr-dot-7'));
    expect(text('rr-step-title')).toContain('before_main');
    expect(text('rr-step-title')).toContain('构造函数');
    expect(text('rr-new-output')).toContain('[ctor] before main');
    expect(text('rr-stdout')).toContain('[ctor] before main');

    // main: register atexit, read TLS + printf, update TLS + printf, return 0.
    fireEvent.click(screen.getByTestId('rr-phase-main'));
    expect(text('rr-step-title')).toContain('注册 atexit 处理器');
    expect(text('rr-step-caption')).toContain('on_exit_handler');
    expect(text('rr-step-caption')).toContain('0x11e9');
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('initial-exec');
    expect(text('rr-step-caption')).toContain('tls_counter=0x1234');
    expect(text('rr-new-output')).toContain('[main] tls_counter=0x1234 tls_zero=0');
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('更新 TLS');
    expect(text('rr-step-caption')).toContain('tls_counter=0x1235');
    expect(text('rr-tls')).toContain('0x1235');
    expect(text('rr-tls')).toContain('0x7');
    expect(text('rr-new-output')).toContain('[main] updated tls_counter=0x1235 tls_zero=7');
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('return 0');
    expect(text('rr-step-layer')).toContain('真实 ELF 数据');
    expect(text('rr-reg-rax')).toContain('0');

    // exit → atexit → fini_array reverse order → _fini → _exit.
    fireEvent.click(screen.getByTestId('rr-dot-12'));
    expect(text('rr-step-title')).toContain('exit(0)');
    expect(text('rr-step-layer')).toContain('参考实现');
    fireEvent.click(screen.getByTestId('rr-phase-atexit'));
    expect(text('rr-step-title')).toContain('on_exit_handler');
    expect(text('rr-new-output')).toContain('[atexit] handler');
    fireEvent.click(screen.getByTestId('rr-phase-fini'));
    expect(text('rr-step-title')).toContain('after_main');
    expect(text('rr-new-output')).toContain('[dtor] after main');
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('__do_global_dtors_aux');
    expect(screen.queryByTestId('rr-new-output')).toBeNull();
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('_fini');
    expect(text('rr-step-caption')).toContain('DT_FINI = 0x1274');
    fireEvent.click(screen.getByTestId('rr-phase-kernel'));
    expect(counter()).toBe('步骤 18 / 18');
    expect(text('rr-step-title')).toContain('_exit(0)');
    expect(text('rr-step-caption')).toContain('共 5 行');
    expect(text('rr-stdout')).toContain('[ctor] before main');
    expect(text('rr-stdout')).toContain('[dtor] after main');
    expect(screen.getByTestId('rr-step-next')).toBeDisabled();

    // Keyboard controls on the relay workbench.
    const relay = screen.getByTestId('rr-relay');
    fireEvent.keyDown(relay, { key: 'Home' });
    expect(counter()).toBe('步骤 1 / 18');
    fireEvent.keyDown(relay, { key: 'End' });
    expect(counter()).toBe('步骤 18 / 18');
    fireEvent.keyDown(relay, { key: 'ArrowLeft' });
    expect(counter()).toBe('步骤 17 / 18');
    fireEvent.keyDown(relay, { key: 'ArrowRight' });
    expect(counter()).toBe('步骤 18 / 18');
  });

  it('switches to runtime_order and reproduces the real ctor → main → atexit LIFO → dtor order', async () => {
    renderAt('/ch/08');
    await waitForChapter();

    fireEvent.click(screen.getByTestId('rr-sample-runtime_order'));
    expect(screen.getByTestId('rr-sample-runtime_order')).toHaveAttribute('aria-pressed', 'true');
    expect(counter()).toBe('步骤 1 / 21');
    expect(text('rr-tls')).toContain('没有 PT_TLS');

    // init_array forward order: ctor_first, ctor_second, frame_dummy, ctor_default.
    fireEvent.click(screen.getByTestId('rr-dot-5'));
    expect(text('rr-step-title')).toContain('ctor_first');
    expect(text('rr-new-output')).toContain('[ctor 101] first priority');
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('ctor_second');
    expect(text('rr-new-output')).toContain('[ctor 102] second priority');
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('frame_dummy');
    expect(screen.queryByTestId('rr-new-output')).toBeNull();
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('ctor_default');
    expect(text('rr-new-output')).toContain('[ctor default] after priority ctors');
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('注册 atexit 处理器');
    expect(text('rr-step-caption')).toContain('on_exit_first');
    expect(text('rr-step-caption')).toContain('on_exit_second');
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('puts');
    expect(text('rr-new-output')).toContain('[main] registered two atexit handlers');

    // atexit runs in LIFO order: second registered runs first.
    fireEvent.click(screen.getByTestId('rr-phase-atexit'));
    expect(text('rr-step-title')).toContain('on_exit_second');
    expect(text('rr-step-title')).toContain('LIFO 第 1 个');
    expect(text('rr-new-output')).toContain('[atexit 2] second registered');
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('on_exit_first');
    expect(text('rr-step-title')).toContain('LIFO 第 2 个');
    expect(text('rr-new-output')).toContain('[atexit 1] first registered');

    // fini_array in reverse: dtor_default → __do_global_dtors_aux → dtor_second → dtor_first.
    fireEvent.click(screen.getByTestId('rr-phase-fini'));
    expect(text('rr-step-title')).toContain('dtor_default');
    expect(text('rr-new-output')).toContain('[dtor default] before priority dtors');
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('__do_global_dtors_aux');
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('dtor_second');
    expect(text('rr-new-output')).toContain('[dtor 102] second priority');
    fireEvent.click(screen.getByTestId('rr-step-next'));
    expect(text('rr-step-title')).toContain('dtor_first');
    expect(text('rr-new-output')).toContain('[dtor 101] first priority');
    fireEvent.click(screen.getByTestId('rr-dot-20'));
    expect(counter()).toBe('步骤 21 / 21');
    expect(text('rr-step-caption')).toContain('共 9 行');
    expect(text('rr-stdout')).toContain('[atexit 2] second registered');
    expect(text('rr-stdout')).toContain('[dtor 101] first priority');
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
    expect(text('tls-ie-code')).toContain('0x11f6');
    expect(text('tls-ie-code')).toContain('64 8b 04 25 f8 ff ff ff');

    // Initial copies both come from real .tdata/.tbss values.
    expect(text('tls-a-counter')).toBe('0x1234');
    expect(text('tls-a-zero')).toBe('0');
    expect(text('tls-b-counter')).toBe('0x1234');
    expect(text('tls-b-zero')).toBe('0');

    // Thread A writes: only thread A changes.
    fireEvent.click(screen.getByTestId('tls-write-a'));
    expect(text('tls-a-counter')).toBe('0x1235');
    expect(text('tls-a-zero')).toBe('7');
    expect(text('tls-b-counter')).toBe('0x1234');
    expect(text('tls-b-zero')).toBe('0');
    expect(text('tls-log')).toContain('线程 A');
    expect(text('tls-log')).toContain('线程 B 仍是 0x1234 / 0');

    // Thread B writes independently.
    fireEvent.click(screen.getByTestId('tls-write-b'));
    expect(text('tls-b-counter')).toBe('0x1235');
    expect(text('tls-b-zero')).toBe('7');
    expect(text('tls-log')).toContain('线程 B');
    fireEvent.click(screen.getByTestId('tls-reset'));
    expect(text('tls-a-counter')).toBe('0x1234');
    expect(text('tls-b-zero')).toBe('0');

    // Real global-dynamic evidence from libtls.so.1 + runtime_tls.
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

  it('toggles the vDSO fast path vs syscall slow path and answers the runtime quiz', async () => {
    renderAt('/ch/08');
    await waitForChapter();

    expect(screen.getByTestId('vdso-fast')).toHaveAttribute('aria-pressed', 'true');
    const vdso = screen.getByTestId('vdso-status');
    expect(vdso.textContent).toContain('vDSO');
    expect(vdso.textContent).toContain('AT_SYSINFO_EHDR');
    expect(vdso.textContent).toContain('没有 syscall');
    expect(text('vdso-summary')).toContain('无 syscall');

    fireEvent.click(screen.getByTestId('vdso-slow'));
    expect(screen.getByTestId('vdso-slow')).toHaveAttribute('aria-pressed', 'true');
    expect(vdso.textContent).toContain('syscall 指令');
    expect(text('vdso-step-2')).toContain('228');
    expect(text('vdso-summary')).toContain('特权级切换');

    // Quiz: wrong option then correct option.
    fireEvent.click(screen.getByTestId('quiz-option-1'));
    expect(screen.getByTestId('quiz-feedback')).toHaveAttribute('data-correct', 'false');
    expect(text('quiz-feedback')).toContain('再想想');
    fireEvent.click(screen.getByTestId('quiz-option-0'));
    expect(screen.getByTestId('quiz-feedback')).toHaveAttribute('data-correct', 'true');
    expect(text('quiz-feedback')).toContain('回答正确');
    expect(text('quiz-feedback')).toContain('__libc_start_main');

    expect(screen.getByTestId('chapter08-page').textContent).toContain('第 9 章 · 安全、调试与 ELF 家族');
  });

  it('respects reduced motion by disabling autoplay while keeping manual stepping', async () => {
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
    renderAt('/ch/08');
    await waitForChapter();
    expect(screen.getByTestId('rr-step-play')).toBeDisabled();
    fireEvent.click(screen.getByTestId('rr-step-next'));
    await waitFor(() => expect(counter()).toBe('步骤 2 / 18'));
    expect(text('rr-step-title')).toContain('整理 argc / argv');
  });
});
