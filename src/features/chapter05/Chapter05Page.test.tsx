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
  await screen.findByTestId('ch05-sim-status');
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
    expect(contrast).toHaveTextContent('-Wl,-T,link_flat.ld');
    expect(contrast).toHaveTextContent('-Wl,--version-script=greet.map');
    expect(contrast).toHaveTextContent('GREET_1.0');
    expect(contrast).toHaveTextContent('greet_version');
    expect(contrast.querySelector('a[href^="/ch/02?artifact=tiny%2Ftiny_flat"]')).not.toBeNull();
    expect(contrast.querySelector('a[href^="/ch/02?artifact=greet%2Flibgreet.so.1"]')).not.toBeNull();
  });
});
