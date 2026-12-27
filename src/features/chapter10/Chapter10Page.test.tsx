import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { resetSamplesCache } from '../../data/samples';
import { createSampleFetch } from '../../test/sampleFetch';
import {
  CHALLENGE_QUESTIONS,
  CHALLENGE_STORAGE_KEY,
  CHALLENGE_TASKS,
} from './challengeModel';

const HELLO_PIE_BYTES = new Uint8Array(
  readFileSync(path.resolve(process.cwd(), 'public/samples/hello/hello_pie')),
);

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

function storedProgress(): { answers: Record<string, number>; tasks: string[] } {
  try {
    const raw = window.localStorage.getItem(CHALLENGE_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as { answers: Record<string, number>; tasks: string[] }) : { answers: {}, tasks: [] };
  } catch {
    return { answers: {}, tasks: [] };
  }
}

async function waitForTimeline() {
  await screen.findByTestId('life-timeline', {}, { timeout: 12000 });
  await screen.findByTestId('life-step-title');
}

async function waitForExplorerReady(fileName: string) {
  await waitFor(() => expect(text('explorer-file-name')).toContain(fileName), { timeout: 8000 });
  expect(screen.getByTestId('explorer-overview')).toBeInTheDocument();
}

let fetchCalls: string[] = [];

beforeEach(() => {
  window.localStorage.clear();
  fetchCalls = [];
  resetSamplesCache();
  const sampleFetch = createSampleFetch();
  vi.stubGlobal('fetch', async (input: RequestInfo | URL) => {
    fetchCalls.push(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    return sampleFetch(input);
  });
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

    // Step 7 · load: real PT_LOAD RVAs + fixed teaching base, mixed layer, completes the timeline task.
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
    await waitFor(() => expect(text('task-status-timeline-load')).toContain('已完成'));
    expect(storedProgress().tasks).toContain('timeline-load');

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
    expect(screen.getByTestId('life-go-explorer')).toBeInTheDocument();
    expect(screen.getByTestId('life-go-challenge')).toBeInTheDocument();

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

describe('Chapter 10 · free explorer (local-only ELF upload + lenses)', () => {
  it('explores built-in real samples through all five lenses and tracks the explorer task', async () => {
    renderAt('/ch/10');
    await waitForTimeline();

    expect(screen.getByTestId('explorer-status')).toHaveAttribute('data-status', 'idle');
    expect(text('explorer-privacy')).toContain('不上传服务器');
    expect(text('explorer-privacy')).toContain('不执行 ELF 中的任何机器码');

    fireEvent.click(screen.getByTestId('explorer-sample-greet_hardened'));
    await waitForExplorerReady('greet/greet_hardened');
    expect(text('explorer-overview')).toContain('内置真实样本');
    expect(text('explorer-overview')).toContain('ET_DYN · PIE 可执行');
    expect(text('explorer-overview')).toContain('主线程解析');
    expect(text('explorer-lens-note')).toContain('文件 / 字节视角');
    expect(text('explorer-view-file')).toContain('7f 45 4c 46 02 01 01 00');
    expect(text('explorer-view-file')).toContain('ELF 头字段');
    expect(text('explorer-view-file')).toContain('0x0000000000001130');
    expect(screen.getByTestId('explorer-lens-file')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('explorer-lens-linker'));
    expect(text('explorer-view-linker')).toContain('节头表');
    expect(text('explorer-view-linker')).toContain('.dynsym');
    expect(text('explorer-view-linker')).toContain('.symtab');
    expect(text('explorer-view-linker')).toContain('重定位表');
    expect(text('explorer-view-linker')).toContain('__stack_chk_fail@GLIBC_2.4');
    expect(text('explorer-view-linker')).not.toContain('本页只支持');
    fireEvent.change(screen.getByTestId('explorer-symbol-filter'), { target: { value: 'printf' } });
    expect(text('explorer-view-linker')).toContain('__printf_chk@GLIBC_2.3.4');
    fireEvent.change(screen.getByTestId('explorer-symbol-filter'), { target: { value: 'zzz-no-such-symbol' } });
    expect(text('explorer-view-linker')).toContain('没有匹配');

    fireEvent.click(screen.getByTestId('explorer-lens-loader'));
    expect(text('explorer-view-loader')).toContain('PT_LOAD');
    expect(text('explorer-view-loader')).toContain('PT_INTERP');
    expect(text('explorer-view-loader')).toContain('PT_GNU_RELRO');
    expect(text('explorer-view-loader')).toContain('r-x');
    expect(text('explorer-view-loader')).toContain('memsz');

    fireEvent.click(screen.getByTestId('explorer-lens-dynamic'));
    expect(text('explorer-dynamic-summary')).toContain('libgreet.so.1, libc.so.6');
    expect(text('explorer-dynamic-summary')).toContain('$ORIGIN');
    expect(text('explorer-dynamic-summary')).toContain('是 · DT_FLAGS: BIND_NOW、DT_FLAGS_1: NOW');
    expect(text('explorer-view-dynamic')).toContain('DT_FLAGS_1');
    expect(text('explorer-view-dynamic')).toContain('GLIBC_2.34');
    expect(text('explorer-versions')).toContain('libgreet.so.1');

    // Security lens completes the explorer operation task and persists it locally.
    expect(screen.getByTestId('task-status-explorer-security')).toHaveTextContent('待完成');
    fireEvent.click(screen.getByTestId('explorer-lens-security'));
    expect(text('explorer-view-security')).toContain('加固启发式');
    expect(text('explorer-view-security')).toContain('__stack_chk_fail@GLIBC_2.4');
    expect(text('explorer-view-security')).toContain('__printf_chk@GLIBC_2.3.4');
    expect(text('explorer-view-security')).toContain('IBT | SHSTK');
    expect(text('explorer-hardening-disclaimer')).toContain('不是完整安全评估');
    expect(text('explorer-view-security')).toContain('Build ID');
    expect(text('explorer-view-security')).toContain('.note.gnu.property');
    await waitFor(() => expect(text('task-status-explorer-security')).toContain('已完成'));
    expect(storedProgress().tasks).toContain('explorer-security');
  });

  it('handles ET_REL, shared library and debug-info samples with helpful warnings', async () => {
    renderAt('/ch/10');
    await waitForTimeline();

    fireEvent.click(screen.getByTestId('explorer-sample-hello.o'));
    await waitForExplorerReady('hello/hello.o');
    expect(text('explorer-overview')).toContain('ET_REL · 目标文件');
    expect(text('explorer-warnings')).toContain('ET_REL 目标文件');
    fireEvent.click(screen.getByTestId('explorer-lens-loader'));
    expect(text('explorer-view-loader')).toContain('没有程序头');
    fireEvent.click(screen.getByTestId('explorer-lens-linker'));
    expect(text('explorer-view-linker')).toContain('R_X86_64_PLT32');
    expect(text('explorer-view-linker')).toContain('puts');
    fireEvent.click(screen.getByTestId('explorer-lens-security'));
    expect(text('explorer-view-security')).toContain('加固启发式');

    fireEvent.click(screen.getByTestId('explorer-sample-libtls.so.1'));
    await waitForExplorerReady('runtime/libtls.so.1');
    expect(text('explorer-overview')).toContain('ET_DYN · 共享库');
    expect(text('explorer-lens-note')).toContain('文件 / 字节视角');
    fireEvent.click(screen.getByTestId('explorer-lens-dynamic'));
    expect(text('explorer-dynamic-summary')).toContain('libtls.so.1');
    expect(text('explorer-dynamic-summary')).toContain('ld-linux-x86-64.so.2');

    fireEvent.click(screen.getByTestId('explorer-sample-runtime.debug'));
    await waitForExplorerReady('runtime/runtime.debug');
    expect(text('explorer-overview')).toContain('ET_DYN · 调试信息文件');
    expect(text('explorer-warnings')).toContain('共享库 / 共享对象（或调试信息文件）');
    fireEvent.click(screen.getByTestId('explorer-lens-dynamic'));
    expect(text('explorer-dynamic-summary')).toContain('没有 .dynamic');

    fireEvent.click(screen.getByTestId('explorer-sample-tiny_flat'));
    await waitForExplorerReady('tiny/tiny_flat');
    expect(text('explorer-overview')).toContain('ET_EXEC · 固定地址可执行');
    expect(text('explorer-overview')).toContain('没有 .dynamic');
  });

  it('uploads a local ELF entirely in the browser, then recovers from every unsupported-file error', async () => {
    renderAt('/ch/10');
    await waitForTimeline();
    const input = screen.getByTestId('explorer-file-input');

    const callsBeforeUpload = fetchCalls.length;
    const elfFile = new File([HELLO_PIE_BYTES], 'my-hello.elf', { type: 'application/octet-stream' });
    fireEvent.change(input, { target: { files: [elfFile] } });
    await waitForExplorerReady('my-hello.elf');
    expect(text('explorer-overview')).toContain('本地上传 · 未上传服务器');
    expect(text('explorer-overview')).toContain('ET_DYN · PIE 可执行');
    expect(text('explorer-view-file')).toContain('7f 45 4c 46 02 01 01 00');
    // Uploading does not trigger any network request.
    expect(fetchCalls.length).toBe(callsBeforeUpload);
    expect(fetchCalls.every((url) => url.includes('/samples/'))).toBe(true);

    // 1) Non-ELF text.
    fireEvent.change(input, {
      target: { files: [new File(['hello world'], 'notes.txt', { type: 'text/plain' })] },
    });
    await waitFor(() => expect(screen.getByTestId('explorer-error')).toHaveAttribute('data-code', 'not-elf'));
    expect(text('explorer-error')).toContain('不是 ELF 文件');
    expect(text('explorer-error')).toContain('7f 45 4c 46');
    expect(text('explorer-error')).toContain('68 65 6c 6c');
    expect(text('explorer-error')).toContain('提示');

    // 2) ELF32.
    const elf32 = HELLO_PIE_BYTES.slice();
    elf32[4] = 1;
    fireEvent.change(input, { target: { files: [new File([elf32], 'old32.elf')] } });
    await waitFor(() => expect(screen.getByTestId('explorer-error')).toHaveAttribute('data-code', 'elf32'));
    expect(text('explorer-error')).toContain('ELF32');
    expect(text('explorer-error')).toContain('e_ident[EI_CLASS]=1');

    // 3) Big-endian.
    const bigEndian = HELLO_PIE_BYTES.slice();
    bigEndian[5] = 2;
    fireEvent.change(input, { target: { files: [new File([bigEndian], 'mips-be.elf')] } });
    await waitFor(() => expect(screen.getByTestId('explorer-error')).toHaveAttribute('data-code', 'big-endian'));
    expect(text('explorer-error')).toContain('ELFDATA2MSB');

    // 4) Other architecture (AArch64).
    const aarch64 = HELLO_PIE_BYTES.slice();
    aarch64[18] = 0xb7;
    aarch64[19] = 0x00;
    fireEvent.change(input, { target: { files: [new File([aarch64], 'arm64.elf')] } });
    await waitFor(() => expect(screen.getByTestId('explorer-error')).toHaveAttribute('data-code', 'other-arch'));
    expect(text('explorer-error')).toContain('EM_AARCH64');
    expect(text('explorer-error')).toContain('EM_X86_64=62');

    // 5) Truncated ELF64 header.
    fireEvent.change(input, { target: { files: [new File([HELLO_PIE_BYTES.subarray(0, 40)], 'cut.elf')] } });
    await waitFor(() => expect(screen.getByTestId('explorer-error')).toHaveAttribute('data-code', 'too-short'));
    expect(text('explorer-error')).toContain('截断');

    // Recover by selecting a built-in sample after the errors.
    fireEvent.click(screen.getByTestId('explorer-sample-hello_pie'));
    await waitForExplorerReady('hello/hello_pie');
    expect(screen.queryByTestId('explorer-error')).toBeNull();
    expect(text('explorer-overview')).toContain('内置真实样本');
  });
});

describe('Chapter 10 · challenge mode, persistence and cheat sheet', () => {
  it('answers questions, links back to chapters and timeline steps, persists progress and resets', async () => {
    const first = CHALLENGE_QUESTIONS[0];
    const firstView = renderAt('/ch/10');
    await waitForTimeline();

    expect(text('challenge-progress')).toBe('完成 0 / 15');
    expect(text('challenge-summary')).toBe('答对 0 / 13 · 任务 0 / 2 · 完成 0 / 15');
    expect(text('challenge-question-counter')).toBe('第 1 / 13 题');
    expect(text('challenge-question-prompt')).toBe(first.prompt);
    expect(screen.queryByTestId('challenge-feedback')).toBeNull();

    // Wrong answer → feedback, explanation, chapter link and timeline jump.
    fireEvent.click(screen.getByTestId('challenge-option-0'));
    expect(screen.getByTestId('challenge-feedback')).toHaveAttribute('data-correct', 'false');
    expect(text('challenge-feedback')).toContain('再想想：正确答案是 B');
    expect(text('challenge-feedback')).toContain('37 个节');
    expect(screen.getByTestId('challenge-chapter-link')).toHaveAttribute(
      'href',
      '/ch/02',
    );
    expect(storedProgress().answers[first.id]).toBe(0);

    fireEvent.click(screen.getByTestId('challenge-jump-step'));
    await waitFor(() => expect(text('life-step-counter')).toBe('步骤 6 / 15'));
    expect(text('life-step-title')).toContain('ELF 成品');
    // Jumped to "elf", not "load": the timeline operation task stays incomplete.
    expect(text('task-status-timeline-load')).toContain('待完成');

    // Correct the answer: first question is now correct and persisted.
    fireEvent.click(screen.getByTestId('challenge-option-1'));
    expect(screen.getByTestId('challenge-feedback')).toHaveAttribute('data-correct', 'true');
    expect(text('challenge-feedback')).toContain('回答正确');
    expect(text('challenge-progress')).toBe('完成 1 / 15');
    expect(text('challenge-summary')).toBe('答对 1 / 13 · 任务 0 / 2 · 完成 1 / 15');
    expect(screen.getByTestId('challenge-q-0')).toHaveAttribute('aria-label', '第 1 题（答对）');
    expect(storedProgress().answers[first.id]).toBe(1);

    // Next question: still unanswered, and wrong answers can be retried.
    fireEvent.click(screen.getByTestId('challenge-next-question'));
    expect(text('challenge-question-counter')).toBe('第 2 / 13 题');
    expect(text('challenge-question-prompt')).toContain('.bss');
    expect(screen.queryByTestId('challenge-feedback')).toBeNull();
    fireEvent.click(screen.getByTestId('challenge-option-0'));
    expect(screen.getByTestId('challenge-feedback')).toHaveAttribute('data-correct', 'false');
    expect(screen.getByTestId('challenge-chapter-link')).toHaveAttribute(
      'href',
      '/ch/02',
    );
    fireEvent.click(screen.getByTestId('challenge-q-12'));
    expect(text('challenge-question-counter')).toBe('第 13 / 13 题');
    expect(text('challenge-question-prompt')).toContain('strip --strip-all');
    expect(screen.getByTestId('challenge-next-question')).toBeDisabled();
    fireEvent.click(screen.getByTestId('challenge-prev'));
    expect(text('challenge-question-counter')).toBe('第 12 / 13 题');

    // Remount: answers, wrong state, task and navigator are restored from localStorage.
    firstView.unmount();
    renderAt('/ch/10');
    await waitForTimeline();
    expect(text('challenge-progress')).toBe('完成 1 / 15');
    expect(text('challenge-summary')).toBe('答对 1 / 13 · 任务 0 / 2 · 完成 1 / 15');
    expect(screen.getByTestId('challenge-q-0')).toHaveAttribute('aria-label', '第 1 题（答对）');
    expect(screen.getByTestId('challenge-q-1')).toHaveAttribute('aria-label', '第 2 题（答错）');
    fireEvent.click(screen.getByTestId('challenge-q-0'));
    expect(screen.getByTestId('challenge-feedback')).toHaveAttribute('data-correct', 'true');

    // Reset clears both UI state and storage.
    fireEvent.click(screen.getByTestId('challenge-reset'));
    expect(text('challenge-progress')).toBe('完成 0 / 15');
    expect(screen.getByTestId('challenge-q-0')).toHaveAttribute('aria-label', '第 1 题（未作答）');
    expect(screen.queryByTestId('challenge-feedback')).toBeNull();
    await waitFor(() => {
      expect(storedProgress().answers).toEqual({});
      expect(storedProgress().tasks).toEqual([]);
    });
  });

  it('completes operation tasks through real actions and shows the finished banner from stored state', async () => {
    const view = renderAt('/ch/10');
    await waitForTimeline();

    expect(text('task-status-timeline-load')).toContain('待完成');
    expect(text('task-status-explorer-security')).toContain('待完成');

    // Task 1: reach the "load" station on the timeline.
    fireEvent.click(screen.getByTestId('challenge-task-timeline-load'));
    fireEvent.click(screen.getByTestId('life-dot-6'));
    await waitFor(() => expect(text('task-status-timeline-load')).toContain('已完成'));
    expect(storedProgress().tasks).toEqual(['timeline-load']);
    expect(text('challenge-summary')).toBe('答对 0 / 13 · 任务 1 / 2 · 完成 1 / 15');

    // Task 2: analyze an ELF in the explorer and open the security lens.
    fireEvent.click(screen.getByTestId('challenge-task-explorer-security'));
    fireEvent.click(screen.getByTestId('explorer-sample-hello_pie'));
    await waitForExplorerReady('hello/hello_pie');
    // Merely loading the sample does not complete the task; opening the security lens does.
    expect(text('task-status-explorer-security')).toContain('待完成');
    fireEvent.click(screen.getByTestId('explorer-lens-security'));
    await waitFor(() => expect(text('task-status-explorer-security')).toContain('已完成'));
    expect(storedProgress().tasks).toEqual(['timeline-load', 'explorer-security']);
    expect(text('challenge-summary')).toBe('答对 0 / 13 · 任务 2 / 2 · 完成 2 / 15');

    // Seed a fully completed challenge and verify the finished state restores.
    const answers = Object.fromEntries(
      CHALLENGE_QUESTIONS.map((question) => [question.id, question.correctIndex]),
    );
    view.unmount();
    window.localStorage.setItem(
      CHALLENGE_STORAGE_KEY,
      JSON.stringify({ answers, tasks: CHALLENGE_TASKS.map((task) => task.id) }),
    );
    renderAt('/ch/10');
    expect(await screen.findByTestId('challenge-finished', {}, { timeout: 8000 })).toHaveTextContent(
      '全部完成！13 道选择题全部答对，2 个操作任务也已完成',
    );
    expect(screen.getByTestId('challenge-progress').textContent).toBe('完成 15 / 15');
  });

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

  it('shows numbering, overview and wrap-up built from real artifacts', async () => {
    renderAt('/ch/10');
    await waitForTimeline();

    expect(screen.getByRole('heading', { name: '先看全貌' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '“Hello 的一生”总时间线' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '自由探索' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '挑战模式' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '命令速查与规范链接' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '小结' })).toBeInTheDocument();
    expect(screen.getByText('01 · Overview')).toBeInTheDocument();
    expect(screen.getByText('02 · Life timeline')).toBeInTheDocument();
    expect(screen.getByText('03 · Free explorer')).toBeInTheDocument();
    expect(screen.getByText('04 · Challenge mode')).toBeInTheDocument();
    expect(screen.getByText('05 · Cheat sheet')).toBeInTheDocument();
    expect(screen.getByText('06 · Wrap-up')).toBeInTheDocument();

    const overview = text('capstone-overview');
    expect(overview).toContain('6 个样本家族 · 52 个真实产物');
    expect(text('overview-bridge')).toContain('承接第 9 章');
    expect(screen.getByTestId('overview-ch09-link')).toHaveAttribute('href', '/ch/09');
    expect(screen.getByTestId('overview-ch08-link')).toHaveAttribute('href', '/ch/08');
    expect(text('overview-global-flow')).toContain('从源码到自由探索的整条链路');
    expect(text('flow-source')).toContain('hello/hello_pie');
    expect(text('flow-source')).toContain('Hello from ELF!');
    expect(text('flow-timeline')).toContain('15 站 · 6 透镜');
    expect(text('flow-timeline')).toContain('execve');
    expect(text('overview-global-flow')).toContain('10 真实 ELF 数据 / 5 真实 + 参考 / 模拟');
    expect(text('flow-explorer')).toContain('13 道选择题 + 2 个操作任务');
    expect(text('overview-read')).toContain('Hello 的一生');
    expect(text('overview-samples')).toContain('教学模拟');
    expect(text('overview-facts')).toContain('6 个样本家族');
    expect(text('overview-facts')).toContain('挑战 13 题 + 2 任务 = 15 项');

    const summary = text('chapter-summary');
    expect(summary).toContain('15 站');
    expect(summary).toContain('Hello from ELF!');
    expect(screen.getByTestId('summary-verify')).toHaveTextContent('readelf -hW hello/hello_pie');
    expect(text('summary-chain')).toContain('10 真实 ELF 数据 / 5 真实 + 参考 / 模拟');
    expect(screen.getByTestId('build-commands')).toHaveTextContent('3 条');
    expect(screen.getByTestId('build-commands')).toHaveTextContent('gcc -g -O0');
    expect(screen.getByTestId('summary-to-ch09')).toHaveAttribute('href', '/ch/09');
    expect(screen.getByTestId('summary-to-home')).toHaveAttribute('href', '/');
  });
});
