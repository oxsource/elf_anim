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

function el<T extends Element>(selector: string): T {
  const found = document.querySelector(selector);
  if (!found) throw new Error(`missing element: ${selector}`);
  return found as T;
}

function segmentRow(index: number): HTMLElement {
  return el(`[data-segment-index="${index}"]`);
}

async function waitForSandbox() {
  await screen.findByTestId('ch05-sim-status', {}, { timeout: 8000 });
  expect(screen.getByTestId('layout-flow-player')).toBeInTheDocument();
  expect(screen.getByTestId('sections-table')).toBeInTheDocument();
  expect(screen.getByTestId('segments-table')).toBeInTheDocument();
  expect(screen.getByTestId('tiny-source-map')).toBeInTheDocument();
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

describe('Chapter 05 · single linker script and source-to-ELF mapping', () => {
  it('matches real tiny_flat readelf facts and renders sections, segments and flow lanes', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    expect(screen.getByText('真实产物 · tiny 家族')).toBeInTheDocument();
    expect(screen.getByText('教学模拟 · 布局沙盘')).toBeInTheDocument();
    expect(screen.getByTestId('ch05-real-check')).toHaveTextContent(
      '✓ 与真实 tiny/tiny_flat 的 readelf -S -l 一致：37 / 37 项字段全部相等',
    );
    expect(screen.getByTestId('script-explorer')).toHaveTextContent('link_flat.ld');
    expect(screen.getByTestId('script-explorer')).toHaveTextContent('MEMORY');
    expect(screen.getByTestId('script-explorer')).toHaveTextContent('PHDRS');
    expect(screen.queryByTestId('preset-lma')).not.toBeInTheDocument();
    expect(screen.queryByTestId('preset-merge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pairwise-compare')).not.toBeInTheDocument();
    expect(screen.queryByTestId('sandbox-controls')).not.toBeInTheDocument();

    const textRow = el('[data-section-row=".text"]');
    expect(textRow).toHaveTextContent('0x00400000');
    expect(textRow).toHaveTextContent('0x2a');
    const dataRow = el('[data-section-row=".data"]');
    expect(dataRow).toHaveTextContent('0x00402000');
    expect(dataRow).toHaveTextContent('0x00003000');
    const bssRow = el('[data-section-row=".bss"]');
    expect(bssRow).toHaveTextContent('0x00402010');
    expect(bssRow).toHaveTextContent('NOBITS');

    expect(document.querySelectorAll('[data-segment-index]')).toHaveLength(3);
    expect(segmentRow(0)).toHaveTextContent('R-E');
    expect(segmentRow(0)).toHaveTextContent('0x001000');
    expect(segmentRow(0)).toHaveTextContent('0x00400000');
    expect(segmentRow(2)).toHaveTextContent('RW-');
    expect(segmentRow(2)).toHaveTextContent('0x003000');
    expect(segmentRow(2)).toHaveTextContent('0x000008');
    expect(segmentRow(2)).toHaveTextContent('0x000050');

    const romLane = screen.getByTestId('lane-ROM');
    expect(romLane.querySelector('[data-lane-block=".text"]')).toHaveTextContent('0x00400000');
    expect(romLane.querySelector('[data-lane-block=".rodata"]')).toHaveTextContent('0x00401000');
    const ramLane = screen.getByTestId('lane-RAM');
    expect(ramLane.querySelector('[data-lane-block=".data"]')).toHaveTextContent('0x00402000');
    expect(ramLane.querySelector('[data-lane-block=".bss"]')).toHaveTextContent('0x00402010');
    expect(screen.getByTestId('sandbox-command')).toHaveTextContent('-Wl,-T,src/tiny/link_flat.ld');
  });

  it('shows real tiny.S source with clickable line ↔ section / segment mapping', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    const map = screen.getByTestId('tiny-source-map');
    expect(map).toHaveTextContent('src/tiny/tiny.S');
    expect(map).toHaveTextContent('.section .rodata');
    expect(map).toHaveTextContent('message:');
    expect(map).toHaveTextContent('.ascii "hello from tiny\\n"');
    expect(map).toHaveTextContent('_start:');
    expect(within(map).getByTestId('tiny-source-map-code').querySelectorAll('[data-source-line]')).toHaveLength(26);

    expect(within(map).getByTestId('tiny-source-map-item-message')).toHaveTextContent(
      '.rodata 0x00401000 · 0x10（16 B）',
    );
    expect(within(map).getByTestId('tiny-source-map-item-message')).toHaveTextContent(
      'PT_LOAD[1] R-- · 文件偏移 0x2000',
    );
    expect(within(map).getByTestId('tiny-source-map-item-magic')).toHaveTextContent(
      '.data 0x00402000 · 0x8（8 B）',
    );
    expect(within(map).getByTestId('tiny-source-map-item-scratch')).toHaveTextContent(
      '.bss 0x00402010 · 0x40（64 B，NOBITS）',
    );
    expect(within(map).getByTestId('tiny-source-map-item-scratch')).toHaveTextContent(
      'filesz 0x8 / memsz 0x50',
    );
    expect(within(map).getByTestId('tiny-source-map-item-start')).toHaveTextContent(
      '.text 0x00400000 · 0x2a（42 B）· e_entry',
    );
    expect(within(map).getByTestId('tiny-source-map-item-start')).toHaveTextContent(
      'PT_LOAD[0] R-E · 文件偏移 0x1000 · 入口 0x00400000',
    );
    expect(within(map).getByTestId('tiny-source-map-detail')).toHaveTextContent('R_X86_64_PC32');

    // Clicking a mapping card highlights its source lines and updates the detail.
    fireEvent.click(within(map).getByTestId('tiny-source-map-item-magic'));
    expect(el('[data-source-line="11"]')).toHaveAttribute('data-source-item', 'magic');
    expect(el('[data-source-line="11"]')).toHaveAttribute('aria-pressed', 'true');
    expect(within(map).getByTestId('tiny-source-map-detail')).toHaveTextContent('88 77 66 55 44 33 22 11');

    // Clicking a source line selects the corresponding mapping card.
    fireEvent.click(el('[data-source-line="22"]'));
    expect(within(map).getByTestId('tiny-source-map-item-start')).toHaveAttribute('aria-pressed', 'true');
    expect(within(map).getByTestId('tiny-source-map-detail')).toHaveTextContent('write');
    expect(within(map).getByTestId('tiny-source-map-detail')).toHaveTextContent('exit');
  });

  it('annotates the single real link_flat.ld script and syncs feature highlight with the walkthrough', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    const explorer = screen.getByTestId('script-explorer');
    expect(explorer).toHaveTextContent('变量 `.` 与 MEMORY 区域');
    expect(explorer).toHaveTextContent('SECTIONS 与 ALIGN(0x1000)');
    expect(explorer).toHaveTextContent('.data 与 .bss (NOLOAD)');
    expect(explorer).toHaveTextContent('PHDRS 段与权限');
    expect(explorer).toHaveTextContent('ENTRY 与 /DISCARD/');
    expect(screen.getByTestId('script-feature-layout-vars')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('script-feature-detail')).toHaveTextContent('MEMORY');
    expect(screen.getByTestId('script-feature-detail')).toHaveTextContent('37 / 37');
    expect(explorer).toHaveTextContent('ENTRY(_start)');
    expect(explorer).toHaveTextContent('/DISCARD/');

    fireEvent.click(screen.getByTestId('script-feature-sections-align'));
    expect(screen.getByTestId('script-feature-sections-align')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('script-feature-detail')).toHaveTextContent('.rodata 0x00401000');
    expect(el('[data-script-line="32"]')).toHaveAttribute('aria-pressed', 'true');
    expect(el('[data-script-line="27"]')).toHaveAttribute('aria-pressed', 'false');

    const walkthrough = screen.getByTestId('layout-walkthrough');
    const stepGroup = within(walkthrough).getByRole('group', { name: '链接脚本走查步骤' });
    const clickStep = (pattern: RegExp) => {
      fireEvent.click(within(stepGroup).getByRole('button', { name: pattern }));
    };

    expect(screen.getByTestId('layout-walkthrough-step')).toHaveTextContent('第 1 / 6 步');
    expect(screen.getByTestId('walkthrough-input-visual')).toHaveTextContent('tiny.S → tiny.o');
    expect(screen.getByTestId('walkthrough-input-sections')).toHaveTextContent('.text 0x2a · .rodata 0x10');
    expect(screen.getByTestId('walkthrough-input-reloc')).toHaveTextContent(
      'R_X86_64_PC32 .rodata − 0x4',
    );
    expect(screen.getByTestId('walkthrough-input-output')).toHaveTextContent('13864 B · 3 个 PT_LOAD');

    clickStep(/^2\. 变量\/区域$/);
    expect(screen.getByTestId('layout-walkthrough-step')).toHaveTextContent('第 2 / 6 步');
    expect(screen.getByTestId('script-feature-layout-vars')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('walkthrough-memory-rom')).toHaveTextContent(
      'ORIGIN 0x00400000 · LENGTH 0x2000',
    );
    expect(screen.getByTestId('walkthrough-memory-ram')).toHaveTextContent(
      'ORIGIN 0x00402000 · LENGTH 0x2000',
    );
    expect(screen.getByTestId('walkthrough-variable-dot')).toHaveTextContent(
      '. = 0x400000 → . = 0x402000',
    );
    expect(
      screen.getByTestId('walkthrough-lane-ROM').querySelector('[data-lane-block=".text"]'),
    ).toHaveAttribute('data-revealed', 'false');

    clickStep(/^3\. 节\/对齐$/);
    expect(screen.getByTestId('layout-walkthrough-step')).toHaveTextContent('第 3 / 6 步');
    expect(screen.getByTestId('script-feature-sections-align')).toHaveAttribute('aria-pressed', 'true');
    expect(el('[data-script-line="32"]')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('walkthrough-text')).toHaveTextContent('0x00400000 · 0x2a（42 B）');
    expect(screen.getByTestId('walkthrough-rodata')).toHaveTextContent('0x00401000 · 0x10（16 B）');
    expect(screen.getByTestId('walkthrough-sections-output')).toHaveTextContent('37 / 37 项一致');
    const stepRom = screen.getByTestId('walkthrough-lane-ROM');
    expect(stepRom.querySelector('[data-lane-block=".text"]')).toHaveAttribute('data-revealed', 'true');
    expect(stepRom.querySelector('[data-lane-block=".rodata"]')).toHaveAttribute('data-revealed', 'true');
    expect(
      screen.getByTestId('walkthrough-lane-RAM').querySelector('[data-lane-block=".data"]'),
    ).toHaveAttribute('data-revealed', 'false');

    clickStep(/^4\. 数据\/\.bss$/);
    expect(screen.getByTestId('layout-walkthrough-step')).toHaveTextContent('第 4 / 6 步');
    expect(screen.getByTestId('script-feature-data-bss')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('walkthrough-data')).toHaveTextContent('0x00402000 · 0x8（8 B）');
    expect(screen.getByTestId('walkthrough-bss')).toHaveTextContent('0x00402010 · 0x40（64 B）');
    expect(screen.getByTestId('walkthrough-rw-load')).toHaveTextContent('filesz 0x8 / memsz 0x50');
    expect(screen.getByTestId('walkthrough-rw-load')).toHaveTextContent('零填充 0x48');

    clickStep(/^5\. PHDRS$/);
    expect(screen.getByTestId('layout-walkthrough-step')).toHaveTextContent('第 5 / 6 步');
    expect(screen.getByTestId('script-feature-phdrs')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('walkthrough-phdrs')).toHaveTextContent('3 个 PT_LOAD');
    expect(screen.getByTestId('walkthrough-phdrs-rw')).toHaveTextContent('filesz 0x8 · memsz 0x50');
    expect(screen.getByTestId('walkthrough-phdrs-check')).toHaveTextContent('37 / 37 项一致');

    clickStep(/^6\. 入口\/丢弃$/);
    expect(screen.getByTestId('layout-walkthrough-step')).toHaveTextContent('第 6 / 6 步');
    expect(screen.getByTestId('script-feature-entry-discard')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('walkthrough-entry')).toHaveTextContent('e_entry 0x00400000');
    expect(screen.getByTestId('walkthrough-discard')).toHaveTextContent('.note.GNU-stack');
    expect(screen.getByTestId('walkthrough-run')).toHaveTextContent('hello from tiny · 退出码 0');
    expect(screen.getByTestId('walkthrough-run')).toHaveTextContent('eb 0f 00 00');
  });

  it('steps through the animated layout flow and respects reduced-motion for autoplay', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    expect(screen.getByTestId('layout-flow-step')).toHaveTextContent('第 1 / 6 步');
    expect(screen.getByTestId('layout-flow-script')).toHaveTextContent('. = 0x400000');
    expect(screen.getByTestId('lane-ROM').querySelector('[data-lane-block=".text"]')).toHaveAttribute(
      'data-revealed',
      'false',
    );

    fireEvent.click(screen.getByTestId('layout-flow-next'));
    expect(screen.getByTestId('layout-flow-step')).toHaveTextContent('第 2 / 6 步');
    expect(screen.getByTestId('layout-flow-script')).toHaveTextContent('.text :');
    expect(screen.getByTestId('lane-ROM').querySelector('[data-lane-block=".text"]')).toHaveAttribute(
      'data-revealed',
      'true',
    );
    expect(screen.getByTestId('lane-ROM').querySelector('[data-lane-block=".rodata"]')).toHaveAttribute(
      'data-revealed',
      'false',
    );

    fireEvent.click(screen.getByTestId('layout-flow-dot-4'));
    expect(screen.getByTestId('layout-flow-step')).toHaveTextContent('第 5 / 6 步');
    expect(screen.getByTestId('layout-flow-note')).toHaveTextContent('.bss (NOLOAD)');
    fireEvent.click(screen.getByTestId('layout-flow-play'));
    expect(screen.getByTestId('layout-flow-play')).toHaveTextContent('暂停');
    fireEvent.click(screen.getByTestId('layout-flow-play'));
  });

  it('respects prefers-reduced-motion by disabling autoplay while keeping manual steps', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }));
    renderAt('/ch/05');
    await waitForSandbox();

    expect(screen.getByTestId('script-flow-play')).toBeDisabled();
    expect(screen.getByTestId('script-flow-reduced')).toHaveTextContent('减少动效');
    expect(screen.getByTestId('layout-flow-play')).toBeDisabled();
    expect(screen.getByTestId('layout-flow-reduced')).toHaveTextContent('减少动效');

    fireEvent.click(screen.getByTestId('script-flow-stage-1'));
    expect(screen.getByTestId('script-flow-detail')).toHaveTextContent('链接开始');
    fireEvent.click(screen.getByTestId('layout-flow-next'));
    expect(screen.getByTestId('layout-flow-step')).toHaveTextContent('第 2 / 6 步');
    expect(screen.getByTestId('lane-ROM').querySelector('[data-lane-block=".text"]')).toHaveAttribute(
      'data-revealed',
      'true',
    );
  });

  it('contrasts linker control scripts with version scripts in a comparison table', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    const contrast = screen.getByRole('heading', {
      name: /链接控制脚本 ≠ 版本脚本/,
    }).closest('section');
    if (!contrast) throw new Error('missing contrast section');
    const table = within(contrast).getByTestId('version-script-table');
    expect(table).toBeInTheDocument();
    expect(table).toHaveTextContent('对比维度');
    expect(table).toHaveTextContent('Linker control script');
    expect(table).toHaveTextContent('Version script');
    expect(table).toHaveTextContent('-Wl,-T,src/tiny/link_flat.ld');
    expect(table).toHaveTextContent('-Wl,--version-script=greet.map');
    expect(table).toHaveTextContent('GREET_1.0');
    expect(table).toHaveTextContent('greet_version');
    expect(table).toHaveTextContent('.gnu.version_d / .gnu.version_r');
    expect(table).toHaveTextContent('src/greet/greet.map');
    expect(contrast.querySelector('a[href^="/ch/02?artifact=tiny%2Ftiny_flat"]')).not.toBeNull();
    expect(contrast.querySelector('a[href^="/ch/02?artifact=greet%2Flibgreet.so.1"]')).not.toBeNull();
    const source = within(contrast).getByTestId('version-script-source');
    expect(source).toHaveTextContent('GREET_1.0 {');
    expect(source).toHaveTextContent('greet_version;');
    expect(source).toHaveTextContent('local:');
  });

  it('frames the chapter with overview flow, source map, single-script walkthrough, boundary and wrap-up', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    const overview = screen.getByTestId('layout-overview');
    expect(overview).toHaveTextContent('01 · Overview');
    const bridge = within(overview).getByTestId('overview-bridge');
    expect(bridge).toHaveTextContent('承接第 4 章');
    expect(bridge).toHaveTextContent('0x403010');
    expect(bridge).toHaveTextContent('tiny.S');
    expect(bridge).toHaveTextContent('link_flat.ld');
    expect(bridge).toHaveTextContent('不是');
    expect(within(bridge).getByText('真实产物 · tiny 家族')).toBeInTheDocument();
    expect(within(bridge).getByText('教学模拟 · 布局沙盘')).toBeInTheDocument();
    expect(within(overview).getByTestId('overview-ch04-link')).toHaveAttribute('href', '/ch/04');
    expect(within(overview).getByTestId('overview-ch02-link')).toHaveAttribute(
      'href',
      '/ch/02?artifact=tiny%2Ftiny_flat',
    );

    const flow = within(overview).getByTestId('script-flow-demo');
    expect(flow).toHaveTextContent('脚本不参与这一步');
    expect(within(flow).getByTestId('script-flow-detail')).toHaveTextContent('编译：tiny.S → tiny.o');
    expect(within(flow).getByTestId('script-flow-detail')).toHaveTextContent('脚本不改编译结果');
    fireEvent.click(within(flow).getByTestId('script-flow-stage-1'));
    expect(within(flow).getByTestId('script-flow-detail')).toHaveTextContent('链接开始：tiny.o + link_flat.ld');
    expect(within(flow).getByTestId('script-flow-detail')).toHaveTextContent('-Wl,-T,src/tiny/link_flat.ld');
    fireEvent.click(within(flow).getByTestId('script-flow-stage-2'));
    expect(within(flow).getByTestId('script-flow-detail')).toHaveTextContent('位置计数器逐节前移');
    expect(within(flow).getByTestId('script-flow-detail')).toHaveTextContent('.text 0x00400000');
    fireEvent.click(within(flow).getByTestId('script-flow-stage-3'));
    expect(within(flow).getByTestId('script-flow-detail')).toHaveTextContent('tiny_flat 13864 B');
    expect(within(flow).getByTestId('script-flow-detail')).toHaveTextContent('重定位补丁 eb 0f 00 00');
    fireEvent.click(within(flow).getByTestId('script-flow-play'));
    expect(within(flow).getByTestId('script-flow-play')).toHaveTextContent('暂停');
    fireEvent.click(within(flow).getByTestId('script-flow-play'));

    const read = within(overview).getByTestId('overview-read');
    expect(read).toHaveTextContent('R_X86_64_PC32 .rodata − 0x4 @ 0x11');
    expect(read).toHaveTextContent('-Wl,-T,src/tiny/link_flat.ld');
    expect(read).toHaveTextContent('不读源码');
    const write = within(overview).getByTestId('overview-write');
    expect(write).toHaveTextContent('p_paddr');
    expect(write).toHaveTextContent('e_entry');
    expect(write).toHaveTextContent('/DISCARD/');
    expect(write).toHaveTextContent('eb 0f 00 00');
    const flatFacts = within(overview).getByTestId('overview-flat-facts');
    expect(flatFacts).toHaveTextContent('.text 0x00400000');
    expect(flatFacts).toHaveTextContent('R-E LOAD[0]');
    expect(flatFacts).toHaveTextContent('3 个 PT_LOAD');
    expect(flatFacts).toHaveTextContent('重定位 eb 0f 00 00');
    expect(flatFacts).toHaveTextContent('hello from tiny');
    expect(flatFacts).toHaveTextContent('退出码 0');

    const boundary = screen.getByTestId('layout-boundary');
    expect(boundary).toHaveTextContent('05 · 数据与边界');
    const truth = within(boundary).getByTestId('boundary-truth');
    expect(truth).toHaveTextContent('tiny/tiny.o');
    expect(truth).toHaveTextContent('src/tiny/link_flat.ld');
    expect(truth).toHaveTextContent('tiny/tiny_flat');
    expect(truth).toHaveTextContent('37 / 37');
    expect(truth).toHaveTextContent('不在浏览器里运行 GNU ld');
    expect(truth).toHaveTextContent('link_overflow.ld');
    expect(within(boundary).getByTestId('boundary-ch02-link')).toHaveAttribute(
      'href',
      '/ch/02?artifact=tiny%2Ftiny_flat',
    );
    const verify = within(boundary).getByTestId('boundary-verify');
    expect(verify).toHaveTextContent('readelf -SW tiny/tiny.o');
    expect(verify).toHaveTextContent('readelf -lW tiny/tiny_flat');
    expect(verify).toHaveTextContent('objdump -dr -M intel tiny/tiny.o');
    expect(verify).toHaveTextContent('./tiny/tiny_flat');
    expect(within(boundary).getByTestId('boundary-runs')).toHaveTextContent('tiny_flat → 退出码 0');
    expect(within(boundary).getByTestId('boundary-runs')).toHaveTextContent('hello from tiny');
    const scenarios = within(boundary).getByTestId('boundary-scenarios');
    expect(scenarios).toHaveTextContent('has a LOAD segment with RWX permissions');
    expect(scenarios).toHaveTextContent('overflowed by 112 bytes');
    expect(scenarios).toHaveTextContent('collect2: error: ld returned 1 exit status');
    const commands = within(boundary).getByTestId('build-commands');
    expect(commands.querySelectorAll('li')).toHaveLength(2);
    expect(commands).toHaveTextContent('-o public/samples/tiny/tiny.o');
    expect(commands).toHaveTextContent('-Wl,-T,public/samples/src/tiny/link_flat.ld');

    const summary = screen.getByTestId('chapter-summary');
    expect(summary).toHaveTextContent('06 · Wrap-up');
    expect(summary).toHaveTextContent('tiny.S 的四段源码变成四个输入节');
    expect(summary).toHaveTextContent('变量 .、MEMORY、ALIGN 与 PHDRS 写定布局');
    expect(summary).toHaveTextContent('13864 B · 3 个 PT_LOAD · e_entry 0x00400000');
    expect(summary).toHaveTextContent('eb 0f 00 00');
    const placement = within(summary).getByTestId('summary-placement');
    expect(placement).toHaveTextContent('源码 → 脚本 → ELF');
    expect(placement).toHaveTextContent('message → .rodata');
    expect(placement).toHaveTextContent('scratch → .bss（NOBITS）');
    expect(placement).toHaveTextContent('MEMORY → ROM / RAM 区域');
    expect(placement).toHaveTextContent('.text 0x00400000 / .rodata 0x00401000');
    const checklist = within(summary).getByTestId('summary-checklist');
    expect(checklist).toHaveTextContent('源码去了哪里？');
    expect(checklist).toHaveTextContent('链接脚本改什么？');
    expect(checklist).toHaveTextContent('为什么 .data 在 0x402000？');
    expect(checklist).toHaveTextContent('0x403010');
    const cta = screen.getByTestId('summary-to-ch06');
    expect(cta).toHaveAttribute('href', '/ch/06');
    expect(cta).toHaveTextContent('下一章：装载 · 从文件到进程');
  });

  it('provides standard specification downloads in the site footer', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    const footer = screen.getByTestId('footer-spec-downloads');
    expect(footer).toHaveTextContent('教程用于帮助理解入门');
    expect(footer).toHaveTextContent('完整字段与规则以标准规范为准');
    for (const id of ['gabi41', 'x86-64-psabi', 'elf-1.2']) {
      const link = screen.getByTestId(`footer-spec-${id}`);
      expect(link.getAttribute('href')).toContain('./downloads/specs/');
      expect(link.getAttribute('download')).toMatch(/\.pdf$/);
    }
  });
});
