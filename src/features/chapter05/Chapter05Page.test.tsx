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
  expect(screen.getByTestId('ch05-lanes')).toBeInTheDocument();
  expect(screen.getByTestId('sections-table')).toBeInTheDocument();
  expect(screen.getByTestId('segments-table')).toBeInTheDocument();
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

describe('Chapter 05 · linker-script layout sandbox', () => {
  it('matches real tiny_flat readelf facts and renders sections, segments and lanes', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    expect(screen.getByText('真实产物 · tiny 家族')).toBeInTheDocument();
    expect(screen.getByText('教学模拟 · 布局沙盘')).toBeInTheDocument();
    expect(screen.getByTestId('ch05-real-check')).toHaveTextContent(
      '✓ 与真实 tiny/tiny_flat 的 readelf -S -l 一致：37 / 37 项字段全部相等',
    );
    expect(screen.getByTestId('script-viewer')).toHaveTextContent('link_flat.ld');
    expect(screen.getByTestId('script-viewer')).toHaveTextContent('MEMORY');
    expect(screen.getByTestId('script-viewer')).toHaveTextContent('PHDRS');

    // Sections: VMA / LMA / size / file offset.
    const textRow = el('[data-section-row=".text"]');
    expect(textRow).toHaveTextContent('0x00400000');
    expect(textRow).toHaveTextContent('0x2a');
    const dataRow = el('[data-section-row=".data"]');
    expect(dataRow).toHaveTextContent('0x00402000');
    expect(dataRow).toHaveTextContent('0x00003000');
    const bssRow = el('[data-section-row=".bss"]');
    expect(bssRow).toHaveTextContent('0x00402010');
    expect(bssRow).toHaveTextContent('NOBITS');

    // 3 LOAD segments, page aligned, congruent file offsets.
    expect(document.querySelectorAll('[data-segment-index]')).toHaveLength(3);
    expect(segmentRow(0)).toHaveTextContent('R-E');
    expect(segmentRow(0)).toHaveTextContent('0x001000');
    expect(segmentRow(0)).toHaveTextContent('0x00400000');
    expect(segmentRow(2)).toHaveTextContent('RW-');
    expect(segmentRow(2)).toHaveTextContent('0x003000');
    expect(segmentRow(2)).toHaveTextContent('0x00402000');
    expect(segmentRow(2)).toHaveTextContent('0x000008');
    expect(segmentRow(2)).toHaveTextContent('0x000050');

    // Lanes show .text/.rodata in ROM and .data/.bss in RAM.
    const romLane = screen.getByTestId('lane-ROM');
    expect(romLane.querySelector('[data-lane-block=".text"]')).toHaveTextContent('0x00400000');
    expect(romLane.querySelector('[data-lane-block=".rodata"]')).toHaveTextContent('0x00401000');
    const ramLane = screen.getByTestId('lane-RAM');
    expect(ramLane.querySelector('[data-lane-block=".data"]')).toHaveTextContent('0x00402000');
    expect(ramLane.querySelector('[data-lane-block=".bss"]')).toHaveTextContent('0x00402010');
    expect(screen.queryByTestId('ch05-sim-warning')).not.toBeInTheDocument();
  });

  it('separates VMA and LMA with AT> ROM and matches tiny_lma readelf facts', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    fireEvent.click(screen.getByTestId('preset-lma'));
    expect(screen.getByTestId('ch05-real-check')).toHaveTextContent(
      '✓ 与真实 tiny/tiny_lma 的 readelf -S -l 一致：45 / 45 项字段全部相等',
    );
    expect(document.querySelectorAll('[data-segment-index]')).toHaveLength(4);

    const dataRow = el('[data-section-row=".data"]');
    expect(dataRow).toHaveTextContent('0x00410000');
    expect(dataRow).toHaveTextContent('0x00401010');
    expect(dataRow).toHaveTextContent('LMA');

    expect(segmentRow(2)).toHaveTextContent('0x00410000');
    expect(segmentRow(2)).toHaveTextContent('0x00401010');
    expect(segmentRow(2)).toHaveTextContent('0x000008');
    expect(segmentRow(3)).toHaveTextContent('0x00410010');
    expect(segmentRow(3)).toHaveTextContent('0x00401018');
    expect(segmentRow(3)).toHaveTextContent('0x000040');
    expect(segmentRow(3)).toHaveTextContent('.bss');

    // ROM lane shows .data's LMA load image; RAM lane shows VMA .data/.bss.
    const romLane = screen.getByTestId('lane-ROM');
    expect(romLane.querySelector('[data-lane-block=".data 加载镜像"]')).toHaveTextContent('0x00401010');
    const ramLane = screen.getByTestId('lane-RAM');
    expect(ramLane.querySelector('[data-lane-block=".data"]')).toHaveTextContent('0x00410000');
    expect(ramLane).toHaveTextContent('VMA 在 RAM，LMA 在 ROM 0x401010');
  });

  it('merges everything into one RWX LOAD for link_merge.ld and shows the real ld warning', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    fireEvent.click(screen.getByTestId('preset-merge'));
    expect(screen.getByTestId('ch05-real-check')).toHaveTextContent(
      '✓ 与真实 tiny/tiny_merge 的 readelf -S -l 一致：29 / 29 项字段全部相等',
    );
    expect(screen.getByTestId('ch05-sim-warning')).toHaveTextContent('RWX permissions');
    expect(screen.getByTestId('ch05-real-warning')).toHaveTextContent(
      'has a LOAD segment with RWX permissions',
    );
    expect(document.querySelectorAll('[data-segment-index]')).toHaveLength(2);
    expect(segmentRow(0)).toHaveTextContent('RWE');
    expect(segmentRow(0)).toHaveTextContent('0x000048');
    expect(segmentRow(0)).toHaveTextContent('0x000090');
    expect(segmentRow(0)).toHaveTextContent('.text');
    expect(segmentRow(0)).toHaveTextContent('.bss');
    expect(segmentRow(1)).toHaveTextContent('GNU_STACK');
    expect(el('[data-section-row=".rodata"]')).toHaveTextContent('0x0040002a');
    expect(el('[data-section-row=".data"]')).toHaveTextContent('0x00400040');
  });

  it('predicts the ROM overflow and matches the real ld diagnostic', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    fireEvent.click(screen.getByTestId('preset-overflow'));
    const simError = screen.getByTestId('ch05-sim-error');
    expect(simError).toHaveTextContent("section `.text' will not fit in region `ROM'");
    expect(simError).toHaveTextContent("region `ROM' overflowed by 112 bytes");
    expect(simError).toHaveTextContent('0x00400000 – 0x00400020');
    expect(screen.getByTestId('ch05-ld-stderr')).toHaveTextContent('overflowed by 112 bytes');
    expect(screen.getByTestId('ch05-ld-stderr')).toHaveTextContent('collect2: error: ld returned 1 exit status');
    expect(screen.getByTestId('ch05-real-check')).toHaveTextContent(
      "✓ 与真实 ld 诊断一致：section `.text' will not fit in region `ROM'，region `ROM' overflowed by 112 bytes",
    );
    expect(screen.queryByTestId('segments-table')).not.toBeInTheDocument();
    expect(screen.queryByTestId('comparison-details')).not.toBeInTheDocument();
  });

  it('compares the default script layout and allows custom toggles', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    // Default GNU ld script: 4 LOAD + GNU_STACK, headers segment, .data at 0x403010.
    fireEvent.click(screen.getByTestId('preset-default'));
    expect(screen.getByTestId('ch05-real-check')).toHaveTextContent(
      '✓ 与真实 tiny/tiny_default 的 readelf -S -l 一致：53 / 53 项字段全部相等',
    );
    expect(document.querySelectorAll('[data-segment-index]')).toHaveLength(5);
    expect(segmentRow(0)).toHaveTextContent('0x000158');
    expect(segmentRow(3)).toHaveTextContent('0x00403010');
    expect(segmentRow(3)).toHaveTextContent('0x000050');
    expect(segmentRow(4)).toHaveTextContent('GNU_STACK');
    expect(el('[data-section-row=".data"]')).toHaveTextContent('0x00403010');
    expect(el('[data-section-row=".bss"]')).toHaveTextContent('0x00403020');
    expect(screen.getByTestId('sandbox-controls')).toHaveTextContent('默认脚本不可编辑');
    expect(screen.getByTestId('toggle-separate-pages')).toBeDisabled();
    expect(screen.getByTestId('rom-length-normal')).toBeDisabled();

    // Flat + explicit PHDRS off → custom paged layout with auto-synthesized GNU_STACK.
    fireEvent.click(screen.getByTestId('preset-flat'));
    fireEvent.click(screen.getByTestId('toggle-explicit-phdrs'));
    expect(screen.getByTestId('ch05-custom-note')).toHaveTextContent('自定义配置');
    expect(screen.queryByTestId('ch05-real-check')).not.toBeInTheDocument();
    expect(screen.queryByTestId('comparison-details')).not.toBeInTheDocument();
    expect(document.querySelectorAll('[data-segment-index]')).toHaveLength(4);
    expect(segmentRow(3)).toHaveTextContent('GNU_STACK');
    expect(el('[data-section-row=".data"]')).toHaveTextContent('0x00402000');
    expect(screen.getByTestId('script-viewer')).toHaveTextContent('教学模拟脚本片段');
    expect(screen.getByTestId('script-viewer')).toHaveTextContent('自动合成 LOAD');

    // Flat + small ROM → custom prediction of 4080-byte overflow, without a real artifact.
    fireEvent.click(screen.getByTestId('preset-flat'));
    fireEvent.click(screen.getByTestId('rom-length-small'));
    expect(screen.getByTestId('ch05-sim-error')).toHaveTextContent('overflowed by 4080 bytes');
    expect(screen.getByTestId('ch05-custom-error-note')).toHaveTextContent('link_overflow.ld');
    expect(screen.queryByTestId('ch05-real-check')).not.toBeInTheDocument();

    // Toggling AT> from flat equals the lma preset and restores the real comparison.
    fireEvent.click(screen.getByTestId('preset-flat'));
    fireEvent.click(screen.getByTestId('toggle-at-rom'));
    expect(screen.getByTestId('ch05-real-check')).toHaveTextContent('tiny/tiny_lma');
    expect(screen.getByTestId('toggle-at-rom')).toBeChecked();
    expect(screen.getByTestId('toggle-explicit-phdrs')).toBeDisabled();
  });

  it('contrasts linker control scripts with version scripts using real files', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    const contrast = screen.getByRole('heading', {
      name: /链接控制脚本 ≠ 版本脚本/,
    }).closest('section');
    if (!contrast) throw new Error('missing contrast section');
    expect(within(contrast).getByText('Linker control script')).toBeInTheDocument();
    expect(within(contrast).getByText('Version script')).toBeInTheDocument();
    expect(contrast).toHaveTextContent('-Wl,-T,src/tiny/link_flat.ld');
    expect(contrast).toHaveTextContent('-Wl,--version-script=greet.map');
    expect(contrast).toHaveTextContent('GREET_1.0');
    expect(contrast).toHaveTextContent('greet_version');
    expect(contrast.querySelector('a[href^="/ch/02?artifact=tiny%2Ftiny_flat"]')).not.toBeNull();
    expect(contrast.querySelector('a[href^="/ch/02?artifact=greet%2Flibgreet.so.1"]')).not.toBeNull();
  });

  it('frames the chapter with overview, walkthrough sync, boundary and wrap-up into chapter 6', async () => {
    renderAt('/ch/05');
    await waitForSandbox();

    // 01 Overview: bridge from chapter 4, script controls, five real layouts and tiny_flat placement.
    const overview = screen.getByTestId('layout-overview');
    expect(overview).toHaveTextContent('01 · Overview');
    const bridge = within(overview).getByTestId('overview-bridge');
    expect(bridge).toHaveTextContent('承接第 4 章');
    expect(bridge).toHaveTextContent('0x403010');
    expect(bridge).toHaveTextContent('不是第 4 章的');
    expect(bridge).toHaveTextContent('tiny.o');
    expect(within(bridge).getByText('真实产物 · tiny 家族')).toBeInTheDocument();
    expect(within(bridge).getByText('教学模拟 · 布局沙盘')).toBeInTheDocument();
    expect(within(overview).getByTestId('overview-ch04-link')).toHaveAttribute('href', '/ch/04');
    expect(within(overview).getByTestId('overview-ch02-link')).toHaveAttribute(
      'href',
      '/ch/02?artifact=tiny%2Ftiny_flat',
    );

    const controls = within(overview).getByTestId('script-controls');
    expect(controls).toHaveTextContent('MEMORY');
    expect(controls).toHaveTextContent('SECTIONS');
    expect(controls).toHaveTextContent('PHDRS');
    expect(controls).toHaveTextContent('AT>');
    expect(controls).toHaveTextContent('ORIGIN = 0x400000, LENGTH = 0x2000');
    expect(controls).toHaveTextContent('PT_LOAD FLAGS(5)');
    expect(controls).toHaveTextContent('p_vaddr 与 p_paddr');
    expect(controls).toHaveTextContent('0x00410000 / LMA 0x00401010');

    expect(within(overview).getByTestId('overview-overflow')).toHaveTextContent('0x20');
    expect(within(overview).getByTestId('overview-overflow')).toHaveTextContent('0x90');
    expect(within(overview).getByTestId('overview-overflow')).toHaveTextContent(
      'overflowed by 112 bytes',
    );
    expect(within(overview).getByTestId('overview-overflow')).toHaveTextContent('退出码 1');

    const presets = within(overview).getByTestId('overview-presets');
    expect(presets).toHaveTextContent('tiny_default · 9880 B');
    expect(presets).toHaveTextContent('tiny_flat · 13864 B');
    expect(presets).toHaveTextContent('tiny_lma · 13864 B');
    expect(presets).toHaveTextContent('tiny_merge · 5736 B');
    expect(presets).toHaveTextContent('无输出文件 · 退出码 1');
    expect(presets).toHaveTextContent('.data VMA 0x00410000 / LMA 0x00401010');
    expect(presets).toHaveTextContent('.bss VMA 0x00410010 / LMA 0x00401018');
    expect(presets).toHaveTextContent('LOAD segment with RWX permissions');
    expect(presets).toHaveTextContent('overflowed by 112 bytes');

    const read = within(overview).getByTestId('overview-read');
    expect(read).toHaveTextContent('.rela.text');
    expect(read).toHaveTextContent('R_X86_64_PC32 .rodata − 0x4 @ 0x11');
    expect(read).toHaveTextContent('-Wl,-T,src/tiny/link_flat.ld');
    const write = within(overview).getByTestId('overview-write');
    expect(write).toHaveTextContent('p_paddr');
    expect(write).toHaveTextContent('e_entry');
    expect(write).toHaveTextContent('/DISCARD/');

    expect(within(overview).getByTestId('overview-output-text')).toHaveTextContent(
      '0x00400000 · 0x2a（42 B）',
    );
    expect(within(overview).getByTestId('overview-output-text')).toHaveTextContent(
      'sh_offset 0x1000 · LOAD[0] R-E · flags 5',
    );
    expect(within(overview).getByTestId('overview-output-rodata')).toHaveTextContent(
      '0x00401000 · 0x10（16 B）',
    );
    expect(within(overview).getByTestId('overview-output-rodata')).toHaveTextContent(
      'sh_offset 0x2000 · LOAD[1] R-- · ALIGN(0x1000)',
    );
    expect(within(overview).getByTestId('overview-output-data')).toHaveTextContent(
      '0x00402000 · 0x8（8 B）',
    );
    expect(within(overview).getByTestId('overview-output-data')).toHaveTextContent(
      'magic = 0x1122334455667788',
    );
    expect(within(overview).getByTestId('overview-output-bss')).toHaveTextContent(
      '0x00402010 · 0x40（64 B，NOBITS）',
    );
    expect(within(overview).getByTestId('overview-output-bss')).toHaveTextContent('memsz 0x50');
    expect(within(overview).getByTestId('overview-output-phdrs')).toHaveTextContent('3 个 PT_LOAD');
    expect(within(overview).getByTestId('overview-output-phdrs')).toHaveTextContent(
      '#0 flags 5 · offset 0x1000 · vaddr 0x00400000',
    );
    expect(within(overview).getByTestId('overview-output-run')).toHaveTextContent(
      'e_entry 0x00400000（_start）',
    );
    expect(within(overview).getByTestId('overview-output-run')).toHaveTextContent(
      '真实运行 stdout "hello from tiny" · 退出码 0',
    );
    expect(within(overview).getByTestId('overview-reloc-note')).toHaveTextContent('eb 0f 00 00');
    expect(within(overview).getByTestId('overview-reloc-note')).toHaveTextContent('15 00 00 00');
    expect(within(overview).getByTestId('overview-reloc-note')).toHaveTextContent('0x0040002a');

    // 02 Walkthrough: six real steps; clicking a step switches the 03 sandbox preset.
    const walkthrough = screen.getByTestId('layout-walkthrough');
    expect(walkthrough).toHaveTextContent('02 · 逐行走查');
    expect(screen.getByTestId('layout-walkthrough-step')).toHaveTextContent('第 1 / 6 步');
    expect(screen.getByTestId('walkthrough-input-sections')).toHaveTextContent('.text 0x2a · .rodata 0x10');
    expect(screen.getByTestId('walkthrough-input-sections')).toHaveTextContent('无程序头');
    expect(screen.getByTestId('walkthrough-input-reloc')).toHaveTextContent(
      'R_X86_64_PC32 .rodata − 0x4',
    );
    expect(screen.getByTestId('walkthrough-input-reloc')).toHaveTextContent('@ 0x11');
    expect(screen.getByTestId('walkthrough-input-output')).toHaveTextContent(
      '13864 B · 3 个 PT_LOAD',
    );
    expect(screen.getByTestId('walkthrough-input-output')).toHaveTextContent('37 / 37');

    const stepGroup = within(walkthrough).getByRole('group', { name: '链接脚本走查步骤' });
    const clickStep = (pattern: RegExp) => {
      fireEvent.click(within(stepGroup).getByRole('button', { name: pattern }));
    };

    clickStep(/^2\. 默认脚本$/);
    expect(screen.getByTestId('layout-walkthrough-step')).toHaveTextContent('第 2 / 6 步');
    expect(screen.getByTestId('preset-default')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('ch05-real-check')).toHaveTextContent('53 / 53');
    expect(screen.getByTestId('walkthrough-default-file')).toHaveTextContent(
      '9880 B · 4 个 PT_LOAD + GNU_STACK',
    );
    expect(screen.getByTestId('walkthrough-default-file')).toHaveTextContent('53 / 53');
    expect(screen.getByTestId('walkthrough-default-text')).toHaveTextContent(
      '0x00401000 / 0x00402000',
    );
    expect(screen.getByTestId('walkthrough-default-data')).toHaveTextContent(
      '0x00403010 / 0x00403020',
    );
    expect(screen.getByTestId('walkthrough-default-data')).toHaveTextContent(
      'filesz 0x8 · memsz 0x50',
    );
    expect(screen.getByTestId('walkthrough-default-run')).toHaveTextContent('退出码 0');
    expect(screen.getByTestId('walkthrough-default-run')).toHaveTextContent('hello from tiny');

    clickStep(/^3\. 区域与对齐$/);
    expect(screen.getByTestId('layout-walkthrough-step')).toHaveTextContent('第 3 / 6 步');
    expect(screen.getByTestId('preset-flat')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('walkthrough-memory-rom')).toHaveTextContent(
      'ORIGIN 0x00400000 · LENGTH 0x2000',
    );
    expect(screen.getByTestId('walkthrough-memory-ram')).toHaveTextContent(
      'ORIGIN 0x00402000 · LENGTH 0x2000',
    );
    expect(screen.getByTestId('walkthrough-memory-sections')).toHaveTextContent(
      '.text 0x00400000 → .rodata 0x00401000',
    );
    expect(screen.getByTestId('walkthrough-memory-output')).toHaveTextContent(
      '13864 B · 37 / 37 项一致',
    );

    clickStep(/^4\. 段与权限$/);
    expect(screen.getByTestId('layout-walkthrough-step')).toHaveTextContent('第 4 / 6 步');
    expect(screen.getByTestId('preset-merge')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('ch05-sim-warning')).toHaveTextContent('RWX permissions');
    expect(screen.getByTestId('ch05-real-warning')).toHaveTextContent(
      'has a LOAD segment with RWX permissions',
    );
    expect(screen.getByTestId('walkthrough-phdrs-flat')).toHaveTextContent('3 个 PT_LOAD');
    expect(screen.getByTestId('walkthrough-phdrs-rw')).toHaveTextContent(
      'filesz 0x8 · memsz 0x50',
    );
    expect(screen.getByTestId('walkthrough-phdrs-merge')).toHaveTextContent(
      '5736 B · 1 个 RWE LOAD',
    );
    expect(screen.getByTestId('walkthrough-phdrs-merge')).toHaveTextContent(
      'filesz 0x48 · memsz 0x90',
    );
    expect(screen.getByTestId('walkthrough-phdrs-warning')).toHaveTextContent('29 / 29');

    clickStep(/^5\. VMA\/LMA$/);
    expect(screen.getByTestId('layout-walkthrough-step')).toHaveTextContent('第 5 / 6 步');
    expect(screen.getByTestId('preset-lma')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('ch05-real-check')).toHaveTextContent('45 / 45');
    expect(screen.getByTestId('walkthrough-lma-data')).toHaveTextContent(
      '0x00410000 / 0x00401010',
    );
    expect(screen.getByTestId('walkthrough-lma-bss')).toHaveTextContent(
      '0x00410010 / 0x00401018',
    );
    expect(screen.getByTestId('walkthrough-lma-bss')).toHaveTextContent(
      'filesz 0x0 / memsz 0x40',
    );
    expect(screen.getByTestId('walkthrough-lma-run')).toHaveTextContent('不在 Linux 上运行');

    clickStep(/^6\. 溢出$/);
    expect(screen.getByTestId('layout-walkthrough-step')).toHaveTextContent('第 6 / 6 步');
    expect(screen.getByTestId('preset-overflow')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('ch05-sim-error')).toHaveTextContent('overflowed by 112 bytes');
    expect(screen.getByTestId('walkthrough-overflow-need')).toHaveTextContent('0x90 B');
    expect(screen.getByTestId('walkthrough-overflow-rom')).toHaveTextContent('0x20 B');
    expect(screen.getByTestId('walkthrough-overflow-diagnostic')).toHaveTextContent(
      'overflowed by 112 bytes',
    );
    expect(screen.getByTestId('walkthrough-overflow-diagnostic')).toHaveTextContent(
      'section .text · 退出码 1',
    );
    expect(screen.getByTestId('walkthrough-overflow-run')).toHaveTextContent(
      'tiny_flat → hello from tiny',
    );
    expect(screen.getByTestId('walkthrough-overflow-run')).toHaveTextContent('退出码 0');

    // 05 Boundary: real vs teaching, verify commands, scenarios and build commands.
    const boundary = screen.getByTestId('layout-boundary');
    expect(boundary).toHaveTextContent('05 · 数据与边界');
    const truth = within(boundary).getByTestId('boundary-truth');
    expect(truth).toHaveTextContent('tiny/tiny.o');
    expect(truth).toHaveTextContent('tiny_default');
    expect(truth).toHaveTextContent('link_overflow.ld');
    expect(truth).toHaveTextContent('default 53 / 53 · flat 37 / 37 · lma 45 / 45 · merge 29 / 29');
    expect(truth).toHaveTextContent('参考节选');
    expect(truth).toHaveTextContent('不在 Linux 上运行');
    expect(within(boundary).getByTestId('boundary-ch02-link')).toHaveAttribute(
      'href',
      '/ch/02?artifact=tiny%2Ftiny_flat',
    );
    const verify = within(boundary).getByTestId('boundary-verify');
    expect(verify).toHaveTextContent('readelf -lW tiny/tiny_lma');
    expect(verify).toHaveTextContent('objdump -dr -M intel tiny/tiny.o');
    expect(verify).toHaveTextContent('./tiny/tiny_flat');
    expect(within(boundary).getByTestId('boundary-runs')).toHaveTextContent(
      'tiny_default → 退出码 0',
    );
    expect(within(boundary).getByTestId('boundary-runs')).toHaveTextContent(
      'tiny_merge → 退出码 0',
    );
    expect(within(boundary).getByTestId('boundary-runs')).toHaveTextContent('hello from tiny');
    expect(within(boundary).getByTestId('boundary-scenarios')).toHaveTextContent(
      'has a LOAD segment with RWX permissions',
    );
    expect(within(boundary).getByTestId('boundary-scenarios')).toHaveTextContent(
      'overflowed by 112 bytes',
    );
    expect(within(boundary).getByTestId('boundary-scenarios')).toHaveTextContent(
      'collect2: error: ld returned 1 exit status',
    );
    const commands = within(boundary).getByTestId('build-commands');
    expect(commands.querySelectorAll('li')).toHaveLength(6);
    expect(commands).toHaveTextContent('gcc -c -g -O0 -fno-pie -fno-pic');
    expect(commands).toHaveTextContent('-Wl,-T,public/samples/src/tiny/link_flat.ld');
    expect(commands).toHaveTextContent('-Wl,-T,public/samples/src/tiny/link_overflow.ld');

    // 06 Wrap-up: chain, placement recap, checklist and chapter 6 CTA.
    const summary = screen.getByTestId('chapter-summary');
    expect(summary).toHaveTextContent('06 · Wrap-up');
    expect(summary).toHaveTextContent('tiny_flat 13864 B');
    expect(summary).toHaveTextContent('VMA 0x00410000 / LMA 0x00401010');
    expect(summary).toHaveTextContent('overflowed by 112 bytes');
    const placement = within(summary).getByTestId('summary-placement');
    expect(placement).toHaveTextContent('tiny_default');
    expect(placement).toHaveTextContent('9880 B · 4 个 PT_LOAD + GNU_STACK');
    expect(placement).toHaveTextContent('e_entry 0x00401000（_start）');
    expect(placement).toHaveTextContent('13864 B · 3 个 PT_LOAD · e_entry 0x00400000（_start）');
    expect(placement).toHaveTextContent('0x0040002a');
    expect(placement).toHaveTextContent('eb 0f 00 00');
    expect(placement).toHaveTextContent('15 00 00 00');
    expect(within(summary).getByTestId('summary-checklist')).toHaveTextContent(
      '为什么 .data 在 0x403010？',
    );
    expect(within(summary).getByTestId('summary-checklist')).toHaveTextContent('0x2010');
    const cta = screen.getByTestId('summary-to-ch06');
    expect(cta).toHaveAttribute('href', '/ch/06');
    expect(cta).toHaveTextContent('下一章：装载 · 从文件到进程');
  });
});
