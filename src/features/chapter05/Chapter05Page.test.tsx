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

async function waitForChapter() {
  await screen.findByTestId('script-link-flow', {}, { timeout: 8000 });
  expect(screen.getByTestId('script-link-check')).toHaveTextContent('37 / 37');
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

describe('Chapter 05 · one real link_flat.ld script driving tiny_flat segments', () => {
  it('renders the single-script overview, flow and real ELF facts without duplicate experiments', async () => {
    renderAt('/ch/05');
    await waitForChapter();

    const overview = screen.getByTestId('layout-overview');
    expect(overview).toHaveTextContent('01 · Overview');
    const bridge = within(overview).getByTestId('overview-bridge');
    expect(bridge).toHaveTextContent('承接第 4 章');
    expect(bridge).toHaveTextContent('calc');
    expect(bridge).toHaveTextContent('0x403010');
    expect(bridge).toHaveTextContent('tiny.S');
    expect(bridge).toHaveTextContent('link_flat.ld');
    expect(bridge).toHaveTextContent('不是');
    expect(within(bridge).getByText('真实产物 · tiny 家族')).toBeInTheDocument();
    expect(within(bridge).getByText('教学模拟 · 布局动画')).toBeInTheDocument();
    expect(within(overview).getByTestId('overview-ch04-link')).toHaveAttribute('href', '/ch/04');
    expect(within(overview).getByTestId('overview-ch02-link')).toHaveAttribute('href', '/ch/02');
    expect(within(overview).queryByTestId('script-flow-demo')).toBeNull();
    expect(within(overview).queryByTestId('tiny-source-map')).toBeNull();

    const read = within(overview).getByTestId('overview-read');
    expect(read).toHaveTextContent('R_X86_64_PC32 .rodata − 0x4 @ 0x11');
    expect(read).toHaveTextContent('-Wl,-T,src/tiny/link_flat.ld');
    expect(read).toHaveTextContent('不读源码');
    const write = within(overview).getByTestId('overview-write');
    expect(write).toHaveTextContent('p_paddr');
    expect(write).toHaveTextContent('e_entry');
    expect(write).toHaveTextContent('/DISCARD/');
    expect(write).toHaveTextContent('eb 0f 00 00');
    const facts = within(overview).getByTestId('overview-flat-facts');
    expect(facts).toHaveTextContent('.text 0x00400000');
    expect(facts).toHaveTextContent('R-E LOAD[0]');
    expect(facts).toHaveTextContent('3 个 PT_LOAD');
    expect(facts).toHaveTextContent('重定位 eb 0f 00 00');
    expect(facts).toHaveTextContent('hello from tiny');
    expect(facts).toHaveTextContent('退出码 0');

    expect(screen.queryByTestId('layout-walkthrough')).toBeNull();
    expect(screen.queryByTestId('layout-sandbox')).toBeNull();
    expect(screen.queryByTestId('script-explorer')).toBeNull();
    expect(screen.getByTestId('script-contrast')).toBeInTheDocument();
    expect(screen.getByTestId('version-script-source')).toBeInTheDocument();
    expect(screen.queryByTestId('preset-lma')).toBeNull();
    expect(screen.queryByTestId('preset-merge')).toBeNull();
    expect(document.body).not.toHaveTextContent('link_merge.ld');
    expect(document.body).not.toHaveTextContent('link_lma.ld');
    expect(document.body).not.toHaveTextContent('link_overflow.ld');
    expect(screen.queryByTestId('layout-boundary')).toBeNull();
  });

  it('links script lines, step tabs, lane reveal and real tiny_flat section / PT_LOAD rows', async () => {
    renderAt('/ch/05');
    await waitForChapter();

    const flow = screen.getByTestId('script-link-flow');
    expect(flow).toHaveTextContent('步骤 1 / 6 · 起点 / MEMORY');
    expect(screen.getByTestId('script-link-title')).toHaveTextContent(
      '起点与区域：`. = 0x400000`，MEMORY 划出 ROM / RAM',
    );
    expect(screen.getByTestId('script-link-note')).toHaveTextContent('MEMORY');
    expect(screen.getByTestId('script-link-note')).toHaveTextContent('位置计数器');
    expect(screen.getByTestId('script-link-rail')).toHaveTextContent('link_flat.ld 语句');
    expect(screen.getByTestId('script-link-rail')).toHaveTextContent('tiny_flat 节 / PT_LOAD');
    expect(screen.getByTestId('script-link-tab-regions')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('script-link-tab-text')).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByTestId('script-link-script')).toHaveTextContent('MEMORY');
    expect(document.querySelectorAll('[data-script-line]')).toHaveLength(52);
    expect(document.querySelectorAll('[data-active="true"]').length).toBeGreaterThan(0);
    expect(document.querySelector('[data-script-line="14"]')).toHaveAttribute(
      'data-active',
      'true',
    );
    expect(document.querySelector('[data-script-line="28"]')).not.toHaveAttribute('data-active');

    const romLane = screen.getByTestId('script-link-lane-ROM');
    const ramLane = screen.getByTestId('script-link-lane-RAM');
    expect(romLane.querySelector('[data-lane-block=".text"]')).toHaveAttribute(
      'data-revealed',
      'false',
    );
    expect(ramLane.querySelector('[data-lane-block=".data"]')).toHaveAttribute(
      'data-revealed',
      'false',
    );
    expect(screen.getByTestId('script-link-elf-text')).toHaveAttribute('data-revealed', 'false');
    expect(screen.getByTestId('script-link-load-0')).toHaveAttribute('data-revealed', 'false');
    expect(screen.getByTestId('script-link-entry')).toHaveAttribute('data-revealed', 'false');

    // Click a script line -> its step, lane, ELF row and PT_LOAD reveal together.
    fireEvent.click(document.querySelector('[data-script-line="29"]')!);
    expect(flow).toHaveTextContent('步骤 2 / 6 · .text');
    expect(screen.getByTestId('script-link-tab-text')).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('[data-script-line="29"]')).toHaveAttribute(
      'data-active',
      'true',
    );
    expect(romLane.querySelector('[data-lane-block=".text"]')).toHaveAttribute(
      'data-revealed',
      'true',
    );
    expect(romLane.querySelector('[data-lane-block=".text"]')).toHaveAttribute(
      'data-lane-id',
      'ROM',
    );
    expect(romLane.querySelector('[data-lane-block=".rodata"]')).toHaveAttribute(
      'data-revealed',
      'false',
    );
    expect(screen.getByTestId('script-link-elf-text')).toHaveAttribute('data-revealed', 'true');
    expect(screen.getByTestId('script-link-elf-text')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('script-link-elf-text')).toHaveTextContent('0x00400000');
    expect(screen.getByTestId('script-link-elf-text')).toHaveTextContent('PT_LOAD[0] R-E');
    expect(screen.getByTestId('script-link-load-0')).toHaveAttribute('data-revealed', 'true');
    expect(screen.getByTestId('script-link-load-1')).toHaveAttribute('data-revealed', 'false');

    // Step tab syncs back to the corresponding script lines.
    fireEvent.click(screen.getByTestId('script-link-tab-rodata'));
    expect(flow).toHaveTextContent('步骤 3 / 6 · .rodata ALIGN');
    expect(document.querySelector('[data-script-line="32"]')).toHaveAttribute(
      'data-active',
      'true',
    );
    expect(screen.getByTestId('script-link-elf-rodata')).toHaveTextContent('0x00401000');
    expect(screen.getByTestId('script-link-elf-rodata')).toHaveTextContent('PT_LOAD[1] R--');
    expect(romLane.querySelector('[data-lane-block=".rodata"]')).toHaveAttribute(
      'data-revealed',
      'true',
    );
    expect(screen.getByTestId('script-link-load-1')).toHaveAttribute('data-revealed', 'true');
    expect(screen.getByTestId('script-link-load-1')).toHaveTextContent('filesz 0x10 / memsz 0x10');

    // Click the output rows in both directions.
    fireEvent.click(screen.getByTestId('script-link-elf-bss'));
    expect(flow).toHaveTextContent('步骤 4 / 6 · .data / .bss');
    expect(screen.getByTestId('script-link-tab-data-bss')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('script-link-elf-bss')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('script-link-elf-bss')).toHaveTextContent('0x00402010');
    expect(screen.getByTestId('script-link-elf-bss')).toHaveTextContent('NOBITS');
    expect(screen.getByTestId('script-link-load-2')).toHaveAttribute('data-revealed', 'true');
    expect(screen.getByTestId('script-link-load-2')).toHaveTextContent('filesz 0x8 / memsz 0x50');
    expect(screen.getByTestId('script-link-effect')).toHaveTextContent('filesz 0x8 / memsz 0x50');

    fireEvent.click(screen.getByTestId('script-link-load-1'));
    expect(flow).toHaveTextContent('步骤 5 / 6 · PHDRS');
    expect(screen.getByTestId('script-link-title')).toHaveTextContent('显式写定 3 个 PT_LOAD');
    expect(screen.getByTestId('script-link-load-0')).toHaveTextContent('R-E');
    expect(screen.getByTestId('script-link-load-1')).toHaveTextContent('R--');
    expect(screen.getByTestId('script-link-load-2')).toHaveTextContent('RW-');
    expect(screen.getByTestId('script-link-tab-phdrs')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByTestId('script-link-entry'));
    expect(flow).toHaveTextContent('步骤 6 / 6 · ENTRY / DISCARD');
    expect(screen.getByTestId('script-link-entry')).toHaveAttribute('data-revealed', 'true');
    expect(screen.getByTestId('script-link-entry')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('script-link-entry')).toHaveTextContent('e_entry');
    expect(screen.getByTestId('script-link-entry')).toHaveTextContent('eb 0f 00 00');
    expect(screen.getByTestId('script-link-entry')).toHaveTextContent('hello from tiny');
    expect(screen.getByTestId('script-link-effect')).toHaveTextContent('readelf 37 / 37');
  });

  it('steps with manual controls, play/pause and reduced-motion behavior', async () => {
    renderAt('/ch/05');
    await waitForChapter();

    fireEvent.click(screen.getByTestId('script-link-next'));
    expect(screen.getByTestId('script-link-step')).toHaveTextContent('步骤 2 / 6');
    expect(screen.getByTestId('script-link-prev')).toBeEnabled();
    fireEvent.click(screen.getByTestId('script-link-prev'));
    expect(screen.getByTestId('script-link-step')).toHaveTextContent('步骤 1 / 6');
    expect(screen.getByTestId('script-link-prev')).toBeDisabled();

    fireEvent.click(screen.getByTestId('script-link-play'));
    expect(screen.getByTestId('script-link-play')).toHaveTextContent('暂停');
    fireEvent.click(screen.getByTestId('script-link-play'));
    expect(screen.getByTestId('script-link-play')).toHaveTextContent('播放');
    fireEvent.click(screen.getByTestId('script-link-tab-entry-discard'));
    expect(screen.getByTestId('script-link-step')).toHaveTextContent('步骤 6 / 6');
    fireEvent.click(screen.getByTestId('script-link-reset'));
    expect(screen.getByTestId('script-link-step')).toHaveTextContent('步骤 1 / 6');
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
    await waitForChapter();

    expect(screen.getByTestId('script-link-play')).toBeDisabled();
    expect(screen.getByTestId('script-link-reduced')).toHaveTextContent('减少动效');
    fireEvent.click(screen.getByTestId('script-link-tab-rodata'));
    expect(screen.getByTestId('script-link-step')).toHaveTextContent('步骤 3 / 6');
    expect(
      screen.getByTestId('script-link-lane-ROM').querySelector('[data-lane-block=".rodata"]'),
    ).toHaveAttribute('data-revealed', 'true');
    expect(screen.getByTestId('script-link-elf-rodata')).toHaveAttribute('data-revealed', 'true');
  });

  it('maps real tiny.S source lines and cards to tiny_flat sections and segments', async () => {
    renderAt('/ch/05');
    await waitForChapter();

    const map = screen.getByTestId('tiny-source-map');
    expect(map).toHaveTextContent('03 · Source to ELF');
    expect(map).toHaveTextContent('src/tiny/tiny.S');
    expect(map).toHaveTextContent('.section .rodata');
    expect(map).toHaveTextContent('message:');
    expect(map).toHaveTextContent('.ascii "hello from tiny\\n"');
    expect(map).toHaveTextContent('_start:');
    expect(
      within(map).getByTestId('tiny-source-map-code').querySelectorAll('[data-source-line]'),
    ).toHaveLength(26);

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
    expect(within(map).getByTestId('tiny-source-map-item-start')).toHaveTextContent(
      '.text 0x00400000 · 0x2a（42 B）· e_entry',
    );
    expect(within(map).getByTestId('tiny-source-map-detail')).toHaveTextContent('R_X86_64_PC32');

    fireEvent.click(within(map).getByTestId('tiny-source-map-item-magic'));
    expect(document.querySelector('[data-source-line="11"]')).toHaveAttribute(
      'data-source-item',
      'magic',
    );
    expect(document.querySelector('[data-source-line="11"]')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(map).getByTestId('tiny-source-map-detail')).toHaveTextContent(
      '88 77 66 55 44 33 22 11',
    );

    fireEvent.click(document.querySelector('[data-source-line="22"]')!);
    expect(within(map).getByTestId('tiny-source-map-item-start')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(map).getByTestId('tiny-source-map-detail')).toHaveTextContent('write');
    expect(within(map).getByTestId('tiny-source-map-detail')).toHaveTextContent('exit');
  });

  it('contrasts linker control scripts with version scripts using real files', async () => {
    renderAt('/ch/05');
    await waitForChapter();

    const contrast = screen.getByTestId('script-contrast');
    expect(contrast).toHaveTextContent('04 · Linker script vs version script');
    expect(contrast).toHaveTextContent('链接脚本 ≠ 版本脚本');
    expect(within(contrast).getByRole('heading', { level: 2 })).toHaveTextContent(
      '链接脚本 ≠ 版本脚本',
    );
    expect(contrast).not.toHaveTextContent('一个管布局，一个管符号导出');
    expect(screen.queryByTestId('layout-boundary')).toBeNull();

    const linkCard = within(contrast).getByTestId('script-contrast-link');
    expect(linkCard).toHaveTextContent('Linker control script');
    expect(linkCard).toHaveTextContent('-Wl,-T,src/tiny/link_flat.ld');
    expect(linkCard).toHaveTextContent('3 个 PT_LOAD');
    expect(linkCard).toHaveTextContent('不改：tiny.o 的节内容');
    const versionCard = within(contrast).getByTestId('script-contrast-version');
    expect(versionCard).toHaveTextContent('Version script');
    expect(versionCard).toHaveTextContent('-Wl,--version-script=greet.map');
    expect(versionCard).toHaveTextContent('GREET_1.0');
    expect(versionCard).toHaveTextContent('greet_version');
    expect(versionCard).toHaveTextContent('不改：节地址、PT_LOAD');

    const table = within(contrast).getByTestId('script-contrast-table');
    expect(table).toHaveTextContent('对比维度');
    expect(table).toHaveTextContent('命令行选项');
    expect(table).toHaveTextContent('-Wl,-T,src/tiny/link_flat.ld');
    expect(table).toHaveTextContent('-Wl,--version-script=greet.map');
    expect(table).toHaveTextContent('MEMORY');
    expect(table).toHaveTextContent('GREET_1.0');
    expect(table).toHaveTextContent('.gnu.version_d / .gnu.version_r');
    expect(table).toHaveTextContent('src/tiny/link_flat.ld → tiny/tiny_flat');
    expect(table).toHaveTextContent('src/greet/greet.map → greet/libgreet.so.1');
    expect(contrast.querySelector('a[href="/ch/02"]')).not.toBeNull();
    expect(contrast.querySelector('a[href="/ch/07"]')).not.toBeNull();

    const source = within(contrast).getByTestId('version-script-source');
    expect(source).toHaveTextContent('GREET_1.0 {');
    expect(source).toHaveTextContent('greet_version;');
    expect(source).toHaveTextContent('local:');
    expect(source).toHaveTextContent('*;');
  });

  it('wraps up with a compact summary and next-chapter CTA', async () => {
    renderAt('/ch/05');
    await waitForChapter();

    const summary = screen.getByTestId('chapter-summary');
    expect(summary).toHaveTextContent('05 · Wrap-up');
    expect(summary).toHaveTextContent('tiny.S 的四段 → tiny.o 的四个输入节');
    expect(summary).toHaveTextContent('一份 link_flat.ld 写定代码如何分段');
    expect(summary).toHaveTextContent('tiny_flat：节头、程序头与运行都可复验');
    expect(summary).toHaveTextContent('13864 B');
    expect(summary).toHaveTextContent('3 个 PT_LOAD');
    expect(summary).toHaveTextContent('eb 0f 00 00');
    expect(summary).toHaveTextContent('37 / 37');
    expect(within(summary).queryByTestId('summary-placement')).toBeNull();
    expect(within(summary).queryByTestId('summary-checklist')).toBeNull();
    const cta = screen.getByTestId('summary-to-ch06');
    expect(cta).toHaveAttribute('href', '/ch/06');
    expect(cta).toHaveTextContent('下一章：装载 · 从文件到进程');
  });

  it('does not repeat specification downloads in the site footer', async () => {
    renderAt('/ch/05');
    await waitForChapter();

    expect(screen.queryByTestId('footer-spec-downloads')).not.toBeInTheDocument();
    expect(screen.queryByTestId('footer-spec-gabi41')).not.toBeInTheDocument();
  });
});
