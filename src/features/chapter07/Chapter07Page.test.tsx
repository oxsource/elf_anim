import { render, screen, within } from '@testing-library/react';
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

async function waitForChapter() {
  await screen.findByTestId('dyn-overview', {}, { timeout: 8000 });
  await screen.findByTestId('plt-got-flow');
  await screen.findByTestId('soname-version-panel');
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

describe('Chapter 07 · single-sample dynamic linking with greet_lazy + libgreet.so.1', () => {
  it('opens with overview, one global flow and no source map section', async () => {
    renderAt('/ch/07');
    await waitForChapter();

    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('动态链接');
    const overview = screen.getByTestId('dyn-overview');
    expect(overview).toHaveTextContent('01 · Overview');
    expect(overview).toHaveTextContent('先看全貌');
    const bridge = within(overview).getByTestId('overview-bridge');
    expect(bridge).toHaveTextContent('承接第 6 章');
    expect(bridge).toHaveTextContent('greet_lazy');
    expect(bridge).toHaveTextContent('libgreet.so.1');
    expect(bridge).toHaveTextContent('/lib64/ld-linux-x86-64.so.2');
    expect(within(overview).getByTestId('overview-ch06-link')).toHaveAttribute('href', '/ch/06');
    expect(within(overview).getByTestId('overview-ch02-link')).toHaveAttribute('href', '/ch/02');

    const globalFlow = within(overview).getByTestId('overview-global-flow');
    expect(globalFlow).toHaveTextContent('磁盘 ELF 文件');
    expect(globalFlow).toHaveTextContent('ld.so 装载与核对');
    expect(globalFlow).toHaveTextContent('CPU 执行');
    expect(globalFlow).toHaveTextContent('① execve → ld.so');
    expect(globalFlow).toHaveTextContent('② ld.so → CPU');
    expect(within(globalFlow).getByTestId('flow-disk')).toHaveTextContent(
      'DT_NEEDED[0] libgreet.so.1',
    );
    expect(within(globalFlow).getByTestId('flow-disk')).toHaveTextContent('DT_RUNPATH $ORIGIN');
    expect(within(globalFlow).getByTestId('flow-disk')).toHaveTextContent('PT_INTERP');
    expect(within(globalFlow).getByTestId('flow-memory')).toHaveTextContent('VERNEED → GREET_1.0');
    expect(within(globalFlow).getByTestId('flow-memory')).toHaveTextContent('VERDEF → GREET_1.0');
    expect(within(globalFlow).getByTestId('flow-cpu')).toHaveTextContent('call 0x11be');
    expect(within(globalFlow).getByTestId('flow-cpu')).toHaveTextContent('e8 ad fe ff ff');
    expect(within(globalFlow).getByTestId('flow-cpu')).toHaveTextContent('base + 0x1119');
    expect(within(globalFlow).getByTestId('flow-cpu')).toHaveTextContent(
      'Hello, ELF! (from libgreet.so.1)',
    );
    expect(within(globalFlow).getByTestId('flow-cpu')).toHaveTextContent('exit 0');

    expect(within(overview).getByTestId('overview-read')).toHaveTextContent('PT_DYNAMIC');
    expect(within(overview).getByTestId('overview-read')).toHaveTextContent('DT_NEEDED');
    expect(within(overview).getByTestId('overview-write')).toHaveTextContent('PT_GNU_RELRO');
    expect(within(overview).getByTestId('overview-facts')).toHaveTextContent('greet_lazy 17592 B');
    expect(within(overview).getByTestId('overview-facts')).toHaveTextContent(
      'libgreet.so.1 17192 B',
    );
    expect(within(overview).getByTestId('overview-facts')).toHaveTextContent('DT_RUNPATH');
    expect(within(overview).getByTestId('overview-facts')).toHaveTextContent('exit 0');

    // 03 Source to ELF was removed; only one case sample and no old lab controls remain.
    expect(screen.queryByTestId('greet-source-map')).not.toBeInTheDocument();
    expect(screen.queryByText(/03 · Source to ELF/)).not.toBeInTheDocument();
    expect(
      screen.queryByText(/greet_norelro|greet_nopie|greet_rpath|greet_badrunpath/),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/alt_good|alt_badver|alt_unversioned|GREET_2.0/),
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/dlopen|ifunc_demo|LD_PRELOAD 抢占/)).not.toBeInTheDocument();
    for (const oldTestId of [
      'plt-workbench',
      'plt-switchboard',
      'plt-binary-greet_lazy',
      'plt-step-next',
      'plt-step-play',
      'plt-step-counter',
      'plt-timeline',
      'soname-panel',
      'soname-scenario-normal',
      'search-lab',
      'search-binary-greet_lazy',
      'version-lab',
      'version-candidate-alt_badver',
      'dlopen-card',
      'ifunc-card',
      'ld-debug-card',
    ]) {
      expect(screen.queryByTestId(oldTestId)).not.toBeInTheDocument();
    }
  });

  it('explains PLT resolution with a chapter-2 linking-view style structure map and nine connected steps', async () => {
    renderAt('/ch/07');
    await waitForChapter();

    const flowPanel = screen.getByTestId('plt-got-flow');
    expect(flowPanel).toHaveTextContent('02 · PLT / GOT flow');
    expect(flowPanel).toHaveTextContent('解析连线');
    expect(flowPanel).toHaveTextContent('沿用第 2 章 Linking view 的内存结构视图');

    const diagram = within(flowPanel).getByTestId('plt-flow-diagram');
    const trace = within(diagram).getByTestId('plt-resolve-trace');
    const structure = within(trace).getByTestId('plt-resolve-diagram');
    const stepsPane = within(trace).getByTestId('plt-resolve-steps');

    // Chapter 2 linking-view style memory structure: real ELF tables connected by numbered arrows.
    expect(structure).toHaveTextContent('内存结构视图 · ELF 表与 GOT 连线');
    expect(within(structure).getByTestId('plt-resolve-node-main')).toHaveTextContent(
      '0x11be → 0x1070',
    );
    expect(within(structure).getByTestId('plt-resolve-node-main')).toHaveTextContent(
      'e8 ad fe ff ff',
    );
    expect(within(structure).getByTestId('plt-resolve-node-pltsec')).toHaveTextContent(
      'jmp [rip+rel32]',
    );
    expect(within(structure).getByTestId('plt-resolve-node-got')).toHaveTextContent(
      'init 0x00001030 → .plt 0x1030',
    );
    expect(within(structure).getByTestId('plt-resolve-node-push')).toHaveTextContent(
      'push 0; jmp PLT0',
    );
    expect(within(structure).getByTestId('plt-resolve-node-plt0')).toHaveTextContent(
      'push [GOT+8 = 0x3ff0]',
    );
    expect(within(structure).getByTestId('plt-resolve-node-plt0')).toHaveTextContent(
      'jmp [GOT+16 = 0x3ff8]',
    );
    expect(within(structure).getByTestId('plt-resolve-node-rela')).toHaveTextContent(
      '.rela.plt[0] → .dynsym #2',
    );
    expect(within(structure).getByTestId('plt-resolve-node-rela')).toHaveTextContent(
      'r_offset 0x4000 · sym #2',
    );
    expect(within(structure).getByTestId('plt-resolve-node-resolver')).toHaveTextContent(
      '_dl_runtime_resolve',
    );
    expect(within(structure).getByTestId('plt-resolve-node-libdynsym')).toHaveTextContent(
      'libgreet.so.1 .dynsym',
    );
    expect(within(structure).getByTestId('plt-resolve-node-libdynsym')).toHaveTextContent(
      'greet@@GREET_1.0',
    );
    expect(within(structure).getByTestId('plt-resolve-node-libdynsym')).toHaveTextContent(
      'st_value 0x1119',
    );
    expect(within(structure).getByTestId('plt-resolve-node-libtext')).toHaveTextContent(
      'base + 0x1119',
    );

    for (const arrow of [
      'call',
      'got-jump',
      'got-initial',
      'plt-push',
      'plt0-resolver',
      'resolver-rela',
      'rela-lib',
      'write-got',
      'enter-lib',
      'return-main',
    ]) {
      expect(within(structure).getByTestId(`plt-resolve-arrow-${arrow}`)).toHaveAttribute(
        'data-visible',
        'true',
      );
    }
    expect(structure.querySelectorAll('[data-testid^="plt-resolve-arrow-"]')).toHaveLength(10);
    expect(within(structure).getByTestId('plt-resolve-arrow-return-main')).toHaveTextContent(
      '返回 main',
    );
    expect(within(structure).getByTestId('plt-resolve-arrow-write-got')).toHaveTextContent(
      '回填 GOT',
    );

    // All 9 steps remain visible at once in the right-hand record; no step controls.
    expect(within(trace).getByTestId('plt-resolve-steps')).toHaveTextContent('9 步同时展示');
    expect(within(stepsPane).getAllByTestId(/^plt-flow-step-/)).toHaveLength(9);
    expect(within(stepsPane).getByTestId('plt-flow-step-call-greet')).toHaveTextContent('0x11be');
    expect(within(stepsPane).getByTestId('plt-flow-step-call-greet')).toHaveTextContent(
      'e8 ad fe ff ff',
    );
    expect(within(stepsPane).getByTestId('plt-flow-step-plt-sec')).toHaveTextContent('0x1070');
    expect(within(stepsPane).getByTestId('plt-flow-step-got-initial')).toHaveTextContent(
      'GOT 0x4000',
    );
    expect(within(stepsPane).getByTestId('plt-flow-step-plt0')).toHaveTextContent('0x1020');
    expect(within(stepsPane).getByTestId('plt-flow-step-resolve')).toHaveTextContent(
      '.rela.plt[0]',
    );
    expect(within(stepsPane).getByTestId('plt-flow-step-write-got')).toHaveTextContent(
      'GOT 0x4000',
    );
    expect(within(stepsPane).getByTestId('plt-flow-step-enter-lib')).toHaveTextContent(
      'base + 0x1119',
    );
    expect(within(stepsPane).getByTestId('plt-flow-step-return-main')).toHaveTextContent('0x11c3');

    const bytes = within(structure).getByTestId('plt-byte-evidence');
    expect(within(bytes).getByTestId('plt-byte-plt-sec')).toHaveTextContent(
      'f3 0f 1e fa ff 25 86 2f 00 00 66 0f 1f 44 00 00',
    );
    expect(within(bytes).getByTestId('plt-byte-plt-push')).toHaveTextContent(
      'f3 0f 1e fa 68 00 00 00 00 e9 e2 ff ff ff 66 90',
    );
    expect(within(bytes).getByTestId('plt-byte-plt0')).toHaveTextContent(
      'ff 35 ca 2f 00 00 ff 25 cc 2f 00 00 0f 1f 40 00',
    );
    expect(within(bytes).getByTestId('plt-byte-got')).toHaveTextContent('30 10 00 00 00 00 00 00');

    const mechanism = within(diagram).getByTestId('plt-resolve-mechanism');
    expect(
      stepsPane.compareDocumentPosition(mechanism) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(within(stepsPane).queryByTestId('plt-resolve-mechanism')).not.toBeInTheDocument();
    expect(mechanism).toHaveTextContent('PLT 解析机制（重点）');
    expect(mechanism).toHaveTextContent('r_offset=0x4000');
    expect(mechanism).toHaveTextContent('r_info→.dynsym #2');
    expect(mechanism).toHaveTextContent('greet@GREET_1.0');
    expect(mechanism).toHaveTextContent('libgreet.so.1 基址 + 0x1119');
    expect(mechanism).toHaveTextContent('partial RELRO');
    expect(mechanism).toHaveTextContent('[0x3000, 0x4000)');

    expect(within(diagram).queryByTestId('plt-flow-second-call')).not.toBeInTheDocument();
    expect(screen.queryByText(/快速路径|第二次调用/)).not.toBeInTheDocument();
    expect(diagram.querySelector('[data-testid^="plt-flow-column-"]')).toBeNull();
    expect(screen.queryByTestId('plt-step-next')).not.toBeInTheDocument();
    expect(screen.queryByTestId('plt-step-prev')).not.toBeInTheDocument();
    expect(screen.queryByTestId('plt-step-play')).not.toBeInTheDocument();
    expect(screen.queryByTestId('plt-step-dot-0')).not.toBeInTheDocument();
    expect(screen.queryByTestId('plt-call-second')).not.toBeInTheDocument();

    const got = within(flowPanel).getByTestId('plt-got-slots');
    expect(got).toHaveTextContent('GOT[0] · _DYNAMIC');
    expect(got).toHaveTextContent('GOT[3] · greet@GREET_1.0');
    expect(got).toHaveTextContent('0x00001030');
    expect(got).toHaveTextContent('rw-p');
    expect(within(got).getByTestId('got-slot-0')).toHaveTextContent('r--p');
    expect(within(got).getByTestId('got-slot-3')).toHaveTextContent('libgreet.so.1!greet');

    const relro = within(flowPanel).getByTestId('plt-relro');
    expect(relro).toHaveTextContent('0x3db0 + 0x250');
    expect(relro).toHaveTextContent('[0x3000, 0x4000) → r--p');
    expect(relro).toHaveTextContent('lazy · 无 BIND_NOW');
    expect(relro).toHaveTextContent('BIND_NOW');
    expect(relro).toHaveTextContent('printf GOT 0x3fd8');

    const relocations = within(flowPanel).getByTestId('plt-relocations');
    expect(relocations).toHaveTextContent('greet@GREET_1.0');
    expect(relocations).toHaveTextContent('R_X86_64_JUMP_SLOT');
    expect(relocations).toHaveTextContent('r_offset 0x4000');
    expect(relocations).toHaveTextContent('printf@GLIBC_2.2.5');
    expect(relocations).toHaveTextContent('greet_version@GREET_1.0');
    expect(relocations).toHaveTextContent('8 项');
    expect(within(relocations).getByTestId('plt-readelf')).toHaveTextContent('(NEEDED)');
    expect(within(relocations).getByTestId('plt-readelf')).toHaveTextContent('R_X86_64_JUMP_SLOT');
  });

  it('ties DT_NEEDED / SONAME / RUNPATH / VERNEED / VERDEF together with the real run', async () => {
    renderAt('/ch/07');
    await waitForChapter();

    const panel = screen.getByTestId('soname-version-panel');
    expect(panel).toHaveTextContent('03 · SONAME & versions');
    expect(within(panel).getByRole('heading', { level: 2 })).toHaveTextContent('DT_NEEDED');
    const buildChain = within(panel).getByTestId('soname-build-chain');
    expect(buildChain).toHaveTextContent('DT_SONAME = libgreet.so.1');
    expect(buildChain).toHaveTextContent('DT_NEEDED[0] = libgreet.so.1');
    expect(buildChain).toHaveTextContent('DT_NEEDED[1] = libc.so.6');
    expect(buildChain).toHaveTextContent('-lgreet');
    expect(buildChain.querySelectorAll('li')).toHaveLength(4);
    expect(buildChain).toHaveTextContent('ln -sf libgreet.so.1 libgreet.so');
    expect(buildChain).toHaveTextContent('greet_lazy');

    const runtime = within(panel).getByTestId('soname-runtime-chain');
    expect(runtime).toHaveTextContent('PT_INTERP /lib64/ld-linux-x86-64.so.2');
    expect(runtime).toHaveTextContent('DT_RUNPATH $ORIGIN');
    expect(runtime).toHaveTextContent('greet/libgreet.so.1');
    expect(within(runtime).getByTestId('search-step-runpath')).toHaveTextContent('当前命中');
    expect(within(runtime).getByTestId('search-step-preload')).toHaveTextContent('未设置');
    expect(within(runtime).getByTestId('search-step-ldpath')).toHaveTextContent('未设置');
    const run = within(runtime).getByTestId('search-run');
    expect(run).toHaveTextContent('./greet_lazy ELF');
    expect(run).toHaveTextContent('exit 0');
    expect(run).toHaveTextContent('Hello, ELF! (from libgreet.so.1)');
    expect(run).toHaveTextContent('greet_version=12');
    const debug = runtime.querySelector('[data-testid="ld-debug-excerpt"]');
    expect(debug?.textContent).toContain("normal symbol `greet' [GREET_1.0]");
    expect(debug?.textContent).toContain('<repo>/greet/libgreet.so.1');

    const version = within(panel).getByTestId('version-match');
    expect(version).toHaveTextContent('VERNEEDNUM 2');
    expect(version).toHaveTextContent('VERDEFNUM 2');
    expect(version).toHaveTextContent('GREET_1.0');
    expect(version).toHaveTextContent('greet@@GREET_1.0 @ 0x1119');
    expect(version).toHaveTextContent('greet_version@@GREET_1.0 @ 0x114e');
    expect(within(version).getByTestId('version-verdict')).toHaveAttribute('data-status', 'match');
    expect(within(version).getByTestId('version-verdict')).toHaveTextContent('版本匹配');
    expect(within(version).getByTestId('version-row-2')).toHaveTextContent('greet@GREET_1.0');
    expect(within(version).getByTestId('version-row-6')).toHaveTextContent(
      'greet_version@GREET_1.0',
    );
    const greetMap = within(version).getByTestId('greet-map-details');
    expect(greetMap).toHaveTextContent('GREET_1.0');
    expect(greetMap).toHaveTextContent('global:');
    expect(greetMap).toHaveTextContent('local:');

    expect(screen.queryByTestId('version-candidate-libgreet')).not.toBeInTheDocument();
    expect(screen.queryByTestId('soname-scenario-normal')).not.toBeInTheDocument();
  });

  it('keeps only the wrap-up chain and CTA, without boundary or verification blocks', async () => {
    renderAt('/ch/07');
    await waitForChapter();

    const summary = screen.getByTestId('chapter-summary');
    expect(summary).toHaveTextContent('04 · Wrap-up');
    const chain = within(summary).getByTestId('summary-chain');
    expect(chain).toHaveTextContent('main 0x11be: e8 ad fe ff ff → .plt.sec 0x1070');
    expect(chain).toHaveTextContent('GOT 0x4000 初值 0x00001030 = push 0');
    expect(chain).toHaveTextContent('libgreet.so.1 DT_SONAME = libgreet.so.1');
    expect(chain).toHaveTextContent('greet_lazy DT_NEEDED = libgreet.so.1 + libc.so.6');
    expect(chain).toHaveTextContent('DT_RUNPATH = $ORIGIN → greet/libgreet.so.1');
    expect(chain).toHaveTextContent('GREET_1.0');
    expect(chain).toHaveTextContent('greet@@GREET_1.0 @ 0x1119');

    expect(within(summary).queryByTestId('summary-boundary')).not.toBeInTheDocument();
    expect(within(summary).queryByTestId('summary-verify')).not.toBeInTheDocument();
    expect(within(summary).queryByTestId('summary-run')).not.toBeInTheDocument();
    expect(within(summary).queryByTestId('build-commands')).not.toBeInTheDocument();
    expect(summary).not.toHaveTextContent('真实产物与参考实现的边界');
    expect(summary).not.toHaveTextContent('真实运行与复验');

    const cta = screen.getByTestId('summary-to-ch08');
    expect(cta).toHaveAttribute('href', '/ch/08');
    expect(cta).toHaveTextContent('下一章：运行时接力 · 从 _start 到退出');
  });
});
