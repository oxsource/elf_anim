import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

function el<T extends Element>(selector: string): T {
  const found = document.querySelector(selector);
  if (!found) throw new Error(`missing element: ${selector}`);
  return found as T;
}

async function waitForChapter() {
  await screen.findByTestId('plt-workbench', {}, { timeout: 8000 });
  await screen.findByTestId('plt-step-title');
  expect(screen.getByTestId('plt-switchboard')).toBeInTheDocument();
}

function text(testId: string): string {
  return screen.getByTestId(testId).textContent ?? '';
}

function counter(): string {
  return text('plt-step-counter');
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

describe('Chapter 07 · PLT/GOT switchboard and dynamic linking labs', () => {
  it('defaults to real greet_lazy and walks a lazy first call: GOT stub → .plt → PLT0 → resolve → GOT write-back', async () => {
    renderAt('/ch/07');
    await waitForChapter();

    expect(screen.getByTestId('plt-binary-greet_lazy')).toHaveAttribute('aria-pressed', 'true');
    expect(counter()).toBe('步骤 1 / 11');
    expect(text('plt-step-title')).toContain('mprotect 保护 RELRO 页面');
    expect(text('plt-step-caption')).toContain('partial RELRO');
    expect(text('plt-step-caption')).toContain('0x3db0');
    expect(el('[data-testid="plt-switchboard"]').getAttribute('data-active-node')).toBe('relro');

    // Step 2: real call instruction.
    fireEvent.click(screen.getByTestId('plt-step-next'));
    expect(counter()).toBe('步骤 2 / 11');
    expect(text('plt-step-title')).toContain('call 进入 greet@plt');
    expect(text('plt-step-caption')).toContain('e8 ad fe ff ff');
    expect(text('plt-step-caption')).toContain('0x11be');
    expect(text('plt-step-title')).not.toContain('第二次');
    expect(text('plt-bytes')).toContain('f3 0f 1e fa ff 25 86 2f 00 00');

    // Step 3: .plt.sec stub.
    fireEvent.click(screen.getByTestId('plt-step-next'));
    expect(text('plt-step-title')).toContain('.plt.sec 桩');
    expect(text('plt-step-caption')).toContain('0x4000');
    expect(el('[data-testid="plt-switchboard"]').getAttribute('data-active-node')).toBe('pltsec');

    // Step 4: GOT still points to the .plt push stub 0x1030.
    fireEvent.click(screen.getByTestId('plt-step-next'));
    expect(text('plt-step-title')).toContain('GOT 槽还没填好');
    expect(text('plt-step-caption')).toContain('0x00001030');
    expect(text('got-row-3')).toContain('0x00001030');
    expect(el('[data-testid="got-row-3"]').className).toContain('bg-dyn/10');

    // Step 5: .plt push stub.
    fireEvent.click(screen.getByTestId('plt-step-next'));
    expect(text('plt-step-title')).toContain('push 0');
    expect(text('plt-step-caption')).toContain('push 0');
    expect(text('plt-step-caption')).toContain('0x1030');

    // Step 6: PLT0.
    fireEvent.click(screen.getByTestId('plt-step-next'));
    expect(text('plt-step-title')).toContain('PLT0');
    expect(text('plt-step-caption')).toContain('link_map');
    expect(text('plt-step-caption')).toContain('0x3ff0');
    expect(text('plt-step-caption')).toContain('0x3ff8');

    // Step 7: resolver.
    fireEvent.click(screen.getByTestId('plt-step-next'));
    expect(text('plt-step-title')).toContain('_dl_runtime_resolve');
    expect(text('plt-step-caption')).toContain('.rela.plt[0]');
    expect(text('plt-step-caption')).toContain('greet@GREET_1.0');
    expect(text('plt-step-log')).toContain('st_value=0x1119');
    expect(text('plt-step-log')).toContain('R_X86_64_JUMP_SLOT');

    // Step 8: write-back to GOT, and only the greet slot changes.
    fireEvent.click(screen.getByTestId('plt-step-next'));
    expect(text('plt-step-title')).toContain('回填 GOT');
    expect(text('got-row-3')).toContain('libgreet.so.1!greet');
    expect(text('got-row-3')).toContain('base + 0x1119');
    expect(text('got-row-4')).toContain('0x00001040');
    expect(text('got-row-5')).toContain('0x00001050');

    // Step 9–10: enter library and return.
    fireEvent.click(screen.getByTestId('plt-step-next'));
    expect(text('plt-step-title')).toContain('libgreet.so.1!greet');
    fireEvent.click(screen.getByTestId('plt-step-next'));
    expect(text('plt-step-title')).toContain('返回调用点');

    // Step 11: hypothetical second call is clearly labelled 教学模拟.
    fireEvent.click(screen.getByTestId('plt-step-next'));
    expect(counter()).toBe('步骤 11 / 11');
    expect(text('plt-step-title')).toContain('第二次调用（教学假设）');
    expect(text('plt-step-caption')).toContain('教学假设');
    expect(text('plt-timeline')).toContain('教学模拟');
    expect(screen.getByTestId('plt-step-next')).toBeDisabled();

    // Keyboard controls on the workbench.
    const workbench = screen.getByTestId('plt-workbench');
    fireEvent.keyDown(workbench, { key: 'Home' });
    expect(counter()).toBe('步骤 1 / 11');
    fireEvent.keyDown(workbench, { key: 'End' });
    expect(counter()).toBe('步骤 11 / 11');
    fireEvent.keyDown(workbench, { key: 'ArrowLeft' });
    expect(counter()).toBe('步骤 10 / 11');
    fireEvent.keyDown(workbench, { key: 'ArrowRight' });
    expect(counter()).toBe('步骤 11 / 11');

    // Real RELRO / permission evidence for greet_lazy.
    const perms = text('plt-perms');
    expect(perms).toContain('PT_GNU_RELRO: 0x3db0 + 0x250');
    expect(perms).toContain('0x003000–0x004000');
    expect(perms).toContain('r--p');
    expect(perms).toContain('rw-p');
    expect(perms).toContain('partial RELRO');
    expect(perms).toContain('无 BIND_NOW');
    expect(perms).not.toContain('DT_FLAGS: BIND_NOW');
  });

  it('switches to NOW/full RELRO, no-RELRO, second-call fast path and printf flow', async () => {
    renderAt('/ch/07');
    await waitForChapter();

    // NOW + full RELRO: 7 steps, no lazy resolver.
    fireEvent.click(screen.getByTestId('plt-binary-greet'));
    expect(counter()).toBe('步骤 1 / 7');
    expect(text('plt-step-title')).toContain('BIND_NOW');
    expect(text('plt-step-caption')).toContain('DT_FLAGS: BIND_NOW');
    expect(text('plt-step-caption')).toContain('DT_FLAGS_1: NOW');
    expect(text('got-row-3')).toContain('libgreet.so.1!greet');
    expect(text('got-row-4')).toContain('libc.so.6!printf');
    expect(text('plt-perms')).toContain('DT_FLAGS: BIND_NOW');
    expect(text('plt-perms')).toContain('DT_FLAGS_1: NOW');
    expect(text('plt-perms')).toContain('PT_GNU_RELRO: 0x3d88 + 0x278');

    fireEvent.click(screen.getByTestId('plt-step-next'));
    expect(counter()).toBe('步骤 2 / 7');
    expect(text('plt-step-title')).toContain('mprotect');
    expect(text('plt-step-caption')).toContain('full RELRO');
    expect(text('plt-step-caption')).toContain('r--p');
    expect(text('got-row-3')).toContain('r--p');
    fireEvent.click(screen.getByTestId('plt-step-dot-4'));
    expect(text('plt-step-title')).toContain('GOT 已解析');
    expect(text('plt-step-title')).toContain('不经过 .plt 或解析器');

    // No RELRO: lazy again, but no mprotect step and the GOT page stays rw-p.
    fireEvent.click(screen.getByTestId('plt-binary-greet_norelro'));
    expect(counter()).toBe('步骤 1 / 10');
    expect(text('plt-step-title')).toContain('call 进入 greet@plt');
    expect(text('plt-perms')).toContain('不存在');
    expect(text('plt-perms')).toContain('无 BIND_NOW');
    expect(text('got-row-3')).toContain('rw-p');

    // Back to greet_lazy, second call fast path starts with GOT already filled.
    fireEvent.click(screen.getByTestId('plt-binary-greet_lazy'));
    fireEvent.click(screen.getByTestId('plt-call-second'));
    expect(counter()).toBe('步骤 1 / 6');
    expect(text('got-row-3')).toContain('base + 0x1119');
    fireEvent.click(screen.getByTestId('plt-step-next'));
    expect(text('plt-step-title')).toContain('第二次调用');
    expect(text('plt-step-caption')).toContain('教学假设');
    fireEvent.click(screen.getByTestId('plt-step-dot-3'));
    expect(text('plt-step-title')).toContain('GOT 已填好');
    expect(text('plt-step-caption')).toContain('全部跳过');

    // printf flow: real call site 0x11d9, symbolic libc target.
    fireEvent.click(screen.getByTestId('plt-call-first'));
    fireEvent.click(screen.getByTestId('plt-symbol-printf'));
    expect(counter()).toBe('步骤 1 / 11');
    fireEvent.click(screen.getByTestId('plt-step-dot-1'));
    expect(text('plt-step-caption')).toContain('e8 a2 fe ff ff');
    expect(text('plt-step-caption')).toContain('0x11d9');
    fireEvent.click(screen.getByTestId('plt-step-dot-6'));
    expect(text('plt-step-title')).toContain('printf@GLIBC_2.2.5');
    expect(text('plt-step-caption')).toContain('libc.so.6');
    fireEvent.click(screen.getByTestId('plt-step-dot-7'));
    expect(text('got-row-4')).toContain('libc.so.6!printf');
    expect(text('got-row-3')).toContain('0x00001030');

    // greet_version flow uses its own GOT slot and real call site 0x11c3.
    fireEvent.click(screen.getByTestId('plt-symbol-greet_version'));
    fireEvent.click(screen.getByTestId('plt-step-dot-1'));
    expect(text('plt-step-caption')).toContain('e8 c8 fe ff ff');
    expect(text('plt-step-caption')).toContain('0x11c3');
  });

  it('explains the SONAME archive chain with real dynamic tags and loader experiments', async () => {
    renderAt('/ch/07');
    await waitForChapter();
    const panel = screen.getByTestId('soname-panel');
    expect(within(panel).getByTestId('soname-chain').textContent).toContain('DT_NEEDED [0] = libgreet.so.1');
    expect(within(panel).getByTestId('soname-chain').textContent).toContain('DT_RUNPATH = $ORIGIN');
    expect(within(panel).getByTestId('soname-chain').textContent).toContain('DT_SONAME = libgreet.so.1');
    expect(text('soname-consumer-tags')).toContain('NEEDED');
    expect(text('soname-consumer-tags')).toContain('[libgreet.so.1]');
    expect(text('soname-consumer-tags')).toContain('[$ORIGIN]');
    expect(text('soname-library-tags')).toContain('[libgreet.so.1]');
    expect(text('soname-verdict')).toContain('DT_SONAME');
    expect(text('soname-exp-search_greet_lazy_default_nopreload')).toContain('greet_version=12');
    expect(text('soname-build-chain')).toContain('ln -sf libgreet.so.1 libgreet.so');

    // Without SONAME the link-time filename goes into DT_NEEDED.
    fireEvent.click(screen.getByTestId('soname-scenario-nosoname'));
    expect(text('soname-chain')).toContain('DT_NEEDED [0] = libgreet_nosoname.so');
    expect(text('soname-chain')).toContain('DT_SONAME = （未设置）');
    expect(text('soname-verdict')).toContain('没有 DT_SONAME');
    expect(text('soname-verdict')).toContain('libgreet_nosoname.so');
    expect(text('soname-exp-nosoname_run')).toContain('from libgreet_nosoname.so');

    // RPATH variant: DT_RPATH instead of DT_RUNPATH, BIND_NOW via tag 0x18.
    fireEvent.click(screen.getByTestId('soname-scenario-rpath'));
    expect(text('soname-consumer-tags')).toContain('RPATH');
    expect(text('soname-consumer-tags')).toContain('[$ORIGIN]');
    expect(text('soname-consumer-tags')).toContain('BIND_NOW');
    expect(text('soname-consumer-tags')).not.toContain('RUNPATH');
    expect(text('soname-verdict')).toContain('RPATH 先于 LD_LIBRARY_PATH');
    expect(text('soname-exp-search_greet_rpath_alt_good_nopreload')).toContain('greet_version=12');

    // Broken RUNPATH: real loader error, fixed by LD_LIBRARY_PATH=.
    fireEvent.click(screen.getByTestId('soname-scenario-badrunpath'));
    expect(text('soname-verdict')).toContain('cannot open shared object file');
    expect(text('soname-exp-search_greet_badrunpath_default_nopreload')).toContain('exit 127');
    expect(text('soname-exp-search_greet_badrunpath_default_nopreload')).toContain('libgreet.so.1: cannot open shared object file');
    expect(text('soname-exp-search_greet_badrunpath_dot_nopreload')).toContain('greet_version=12');
  });

  it('runs the real search-path matrix (RUNPATH vs RPATH, LD_LIBRARY_PATH, LD_PRELOAD, version mismatch)', async () => {
    renderAt('/ch/07');
    await waitForChapter();

    // Default: RUNPATH=$ORIGIN finds the adjacent lib.
    expect(text('search-command')).toContain('./greet_lazy ELF');
    expect(text('search-result-exit')).toContain('exit 0');
    expect(text('search-stdout')).toContain('greet_version=12');
    expect(text('search-result')).toContain('RUNPATH=$ORIGIN 命中');
    expect(text('search-verdict')).toContain('DT_RUNPATH=$ORIGIN');
    expect(el('[data-testid="search-ladder-runpath-runpath"]').getAttribute('data-state')).toBe('hit');
    expect(el('[data-testid="search-ladder-rpath-rpath"]').getAttribute('data-state')).toBe('hit');

    // RUNPATH loses to LD_LIBRARY_PATH: alt_good version 777.
    fireEvent.click(screen.getByTestId('search-ldpath-alt_good'));
    expect(text('search-command')).toContain('LD_LIBRARY_PATH=alt_good ./greet_lazy ELF');
    expect(text('search-stdout')).toContain('from alt_good/libgreet.so.1');
    expect(text('search-stdout')).toContain('greet_version=777');
    expect(text('search-result')).toContain('LD_LIBRARY_PATH 胜出');
    expect(el('[data-testid="search-ladder-runpath-ld_library_path"]').getAttribute('data-state')).toBe('hit');
    expect(el('[data-testid="search-ladder-runpath-runpath"]').getAttribute('data-state')).toBe('skip');
    expect(el('[data-testid="search-ladder-rpath-ld_library_path"]').getAttribute('data-state')).toBe('skip');

    // RPATH wins over LD_LIBRARY_PATH: the same env var now loads $ORIGIN's lib.
    fireEvent.click(screen.getByTestId('search-binary-greet_rpath'));
    expect(text('search-command')).toContain('LD_LIBRARY_PATH=alt_good ./greet_rpath ELF');
    expect(text('search-stdout')).toContain('from libgreet.so.1');
    expect(text('search-stdout')).toContain('greet_version=12');
    expect(text('search-result')).toContain('DT_RPATH 胜出');
    expect(el('[data-testid="search-ladder-rpath-rpath"]').getAttribute('data-state')).toBe('hit');
    expect(el('[data-testid="search-ladder-rpath-ld_library_path"]').getAttribute('data-state')).toBe('skip');

    // Broken RUNPATH: LD_LIBRARY_PATH options reset to default/dot.
    fireEvent.click(screen.getByTestId('search-binary-greet_badrunpath'));
    expect(text('search-result-exit')).toContain('exit 127');
    expect(text('search-stderr')).toContain('error while loading shared libraries: libgreet.so.1: cannot open shared object file');
    expect(text('search-result')).toContain('找不到共享库');
    expect(el('[data-testid="search-ladder-runpath-ld_library_path"]').getAttribute('data-state')).toBe('skip');
    expect(el('[data-testid="search-ladder-runpath-runpath"]').getAttribute('data-state')).toBe('miss');
    expect(el('[data-testid="search-ladder-runpath-cache"]').getAttribute('data-state')).toBe('miss');

    fireEvent.click(screen.getByTestId('search-ldpath-dot'));
    expect(text('search-result-exit')).toContain('exit 0');
    expect(text('search-stdout')).toContain('greet_version=12');
    expect(text('search-result')).toContain('LD_LIBRARY_PATH=. 修复');

    // LD_PRELOAD preemption (even with LD_LIBRARY_PATH=. still preempts).
    fireEvent.click(screen.getByTestId('search-preload-toggle'));
    expect(text('search-command')).toContain('LD_PRELOAD=./libgreet_preload.so');
    expect(text('search-stdout')).toContain('preempted by libgreet_preload.so');
    expect(text('search-stdout')).toContain('greet_version=99');
    expect(text('search-result')).toContain('LD_PRELOAD 抢占');
    expect(el('[data-testid="search-ladder-runpath-preload"]').getAttribute('data-state')).toBe('hit');

    // LD_PRELOAD cannot satisfy a missing DT_NEEDED file.
    fireEvent.click(screen.getByTestId('search-ldpath-default'));
    expect(text('search-result-exit')).toContain('exit 127');
    expect(text('search-result')).toContain('找不到共享库');
    expect(text('search-verdict')).toContain('LD_PRELOAD');

    // Back to greet_lazy + alt_badver: version check fails, preload does not help.
    fireEvent.click(screen.getByTestId('search-binary-greet_lazy'));
    fireEvent.click(screen.getByTestId('search-preload-toggle')); // turn preload off
    fireEvent.click(screen.getByTestId('search-ldpath-alt_badver'));
    expect(text('search-result-exit')).toContain('exit 1');
    expect(text('search-stderr')).toContain("version `GREET_1.0' not found");
    expect(text('search-result')).toContain('版本检查失败');
    expect(el('[data-testid="search-ladder-runpath-ld_library_path"]').getAttribute('data-state')).toBe('failed');
    fireEvent.click(screen.getByTestId('search-preload-toggle')); // preload on, still fails
    expect(text('search-result-exit')).toContain('exit 1');
    expect(text('search-verdict')).toContain('LD_PRELOAD 的抢占库也救不了');

    // Unversioned library: warning but succeeds.
    fireEvent.click(screen.getByTestId('search-preload-toggle'));
    fireEvent.click(screen.getByTestId('search-ldpath-alt_unversioned'));
    expect(text('search-result-exit')).toContain('exit 0');
    expect(text('search-stderr')).toContain('no version information available');
    expect(text('search-stdout')).toContain('from libgreet.so.1');
    expect(text('search-result')).toContain('无版本信息');
  });

  it('matches VERNEED against candidate VERDEF and shows real ld.so diagnostics', async () => {
    renderAt('/ch/07');
    await waitForChapter();

    expect(text('version-needs')).toContain('GREET_1.0');
    expect(text('version-needs')).toContain('GLIBC_2.2.5');
    expect(text('version-needs')).toContain('GLIBC_2.34');
    expect(text('version-symbols')).toContain('greet@GREET_1.0');
    expect(text('version-symbols')).toContain('printf@GLIBC_2.2.5');
    expect(text('version-scripts')).toContain('GREET_1.0');
    expect(text('version-scripts')).toContain('GREET_2.0');

    // Default candidate is the mismatching alt_badver library.
    expect(el('[data-testid="version-verdict"]').getAttribute('data-status')).toBe('missing');
    expect(text('version-verdict')).toContain('版本不匹配');
    expect(text('version-verdict')).toContain('GREET_2.0');
    expect(text('version-stderr')).toContain("version `GREET_1.0' not found");
    expect(text('version-stderr')).toContain('alt_badver/libgreet.so.1');
    expect(text('version-candidate-info')).toContain('GREET_2.0');

    fireEvent.click(screen.getByTestId('version-candidate-libgreet'));
    expect(el('[data-testid="version-verdict"]').getAttribute('data-status')).toBe('match');
    expect(text('version-verdict')).toContain('版本匹配');
    expect(text('version-verdict')).toContain('exit 0');
    expect(text('version-stdout')).toContain('greet_version=12');

    fireEvent.click(screen.getByTestId('version-candidate-alt_good'));
    expect(el('[data-testid="version-verdict"]').getAttribute('data-status')).toBe('match');
    expect(text('version-stdout')).toContain('from alt_good/libgreet.so.1');
    expect(text('version-stdout')).toContain('greet_version=777');

    fireEvent.click(screen.getByTestId('version-candidate-alt_unversioned'));
    expect(el('[data-testid="version-verdict"]').getAttribute('data-status')).toBe('unversioned');
    expect(text('version-verdict')).toContain('无版本信息');
    expect(text('version-verdict')).toContain('.gnu.version_d');
    expect(text('version-stderr')).toContain('no version information available');
    expect(text('version-stdout')).toContain('greet_version=12');
    expect(text('version-candidate-info')).toContain('versionDefs 为空');
  });

  it('shows the dlopen, LD_DEBUG=bindings and IFUNC extension cards from real artifacts', async () => {
    renderAt('/ch/07');
    await waitForChapter();

    const dlopen = text('dlopen-card');
    expect(dlopen).toContain('dlopen("./libgreet.so.1", RTLD_NOW | RTLD_LOCAL)');
    expect(dlopen).toContain('NEEDED = libc.so.6');
    expect(dlopen).toContain('./greet_dlopen ./libgreet.so.1');
    expect(dlopen).toContain('Hello, dlopen! (from libgreet.so.1)');
    expect(dlopen).toContain('dlopen failed: ./nowhere/libgreet.so.1: cannot open shared object file');

    const ldDebug = text('ld-debug-excerpt');
    expect(ldDebug).toContain("normal symbol `greet' [GREET_1.0]");
    expect(ldDebug).toContain("normal symbol `greet_version' [GREET_1.0]");
    expect(ldDebug).toContain('<repo>/public/samples/greet/libgreet.so.1');
    expect(ldDebug).not.toMatch(/^\s*\d+:/m);

    const ifunc = text('ifunc-card');
    expect(ifunc).toContain('STT_GNU_IFUNC');
    expect(ifunc).toContain('R_X86_64_IRELATIVE');
    expect(ifunc).toContain('ifunc_version=42');
    expect(ifunc).toContain('current_version');
    expect(ifunc).toContain('resolve_version');
    expect(ifunc).toContain('version_impl');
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
    renderAt('/ch/07');
    await waitForChapter();
    expect(screen.getByTestId('plt-step-play')).toBeDisabled();
    fireEvent.click(screen.getByTestId('plt-step-next'));
    await waitFor(() => expect(counter()).toBe('步骤 2 / 11'));
    expect(screen.getByTestId('plt-step-title').textContent).toContain('call 进入 greet@plt');
  });
});
