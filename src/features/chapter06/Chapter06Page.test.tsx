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
  await screen.findByTestId('loader-timeline', {}, { timeout: 8000 });
  expect(screen.getByTestId('theater-2d')).toBeInTheDocument();
}

function loadBiasChip(): bigint {
  const chip = Array.from(document.querySelectorAll('.mono-chip')).find((candidate) =>
    (candidate.textContent ?? '').includes('load_bias'),
  );
  const match = /load_bias (0x[0-9a-f]+)/.exec(chip?.textContent ?? '');
  if (!match) throw new Error('load_bias chip not found');
  return BigInt(match[1]);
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

describe('Chapter 06 · loading timeline and memory theater', () => {
  it('frames tiny_flat with overview, one-diagram 11-step 2D theater and 2D fallback', async () => {
    renderAt('/ch/06');
    await waitForChapter();

    expect(screen.queryByText(/hello_pie/)).not.toBeInTheDocument();

    const overview = screen.getByTestId('load-overview');
    expect(overview).toHaveTextContent('01 · Overview');
    expect(overview).toHaveTextContent('先看全貌：内核只看程序头');

    const globalFlow = within(overview).getByTestId('overview-global-flow');
    expect(globalFlow).toHaveTextContent('磁盘 ELF 文件');
    expect(globalFlow).toHaveTextContent('内存结构');
    expect(globalFlow).toHaveTextContent('CPU 执行');
    expect(globalFlow).toHaveTextContent('① execve 读程序头');
    expect(globalFlow).toHaveTextContent('② CPU 取指');
    expect(globalFlow).toHaveTextContent('0x000000400000');
    expect(globalFlow).toHaveTextContent('48 c7 c0 01 00 00 00');
    expect(globalFlow).toHaveTextContent('页表 / TLB');
    const bridge = within(overview).getByTestId('overview-bridge');
    expect(bridge).toHaveTextContent('承接第 5 章');
    expect(bridge).toHaveTextContent('tiny_flat');
    expect(bridge).toHaveTextContent('节头表不参与装载');
    expect(bridge).toHaveTextContent('一个真实 ELF');
    expect(within(overview).getByTestId('overview-ch05-link')).toHaveAttribute('href', '/ch/05');
    expect(within(overview).getByTestId('overview-ch02-link')).toHaveAttribute('href', '/ch/02');
    expect(within(overview).queryByTestId('overview-dynamic')).not.toBeInTheDocument();

    const stages = within(overview).getByTestId('loader-stages');
    expect(stages).toHaveTextContent('校验 ELF 头与程序头表');
    expect(stages).toHaveTextContent('决定装载偏置 load_bias');
    expect(stages).toHaveTextContent('逐 PT_LOAD 建立 VMA');
    expect(stages).toHaveTextContent('PT_INTERP、初始栈与 auxv');
    expect(stages).toHaveTextContent('第一次取指：缺页与 TLB');

    expect(within(overview).getByTestId('overview-read')).toHaveTextContent('不读节头表');
    expect(within(overview).getByTestId('overview-write')).toHaveTextContent('页表项');

    const flatFacts = within(overview).getByTestId('overview-flat-facts');
    expect(flatFacts).toHaveTextContent('tiny_flat 的真实落点');
    expect(within(overview).getByTestId('overview-load-0').textContent).toContain('r-xp');
    expect(within(overview).getByTestId('overview-load-1')).toHaveTextContent('0x401000');
    expect(within(overview).getByTestId('overview-load-2')).toHaveTextContent('0x50');
    expect(within(overview).getByTestId('overview-load-2')).toHaveTextContent('rw-p');
    expect(within(overview).getByTestId('overview-load-2')).toHaveTextContent(
      '0x000000402000–0x000000403000',
    );
    expect(flatFacts).toHaveTextContent('e_entry 0x400000（_start）');
    expect(flatFacts).toHaveTextContent('48 c7 c0 01 00 00 00（mov rax,0x1）');
    expect(flatFacts).toHaveTextContent('.bss 0x402010 / 0x40');
    expect(flatFacts).toHaveTextContent('零填充 0x48（72 B）');
    expect(flatFacts).toHaveTextContent('退出码 0 · hello from tiny');
    expect(screen.queryByTestId('load-boundary')).not.toBeInTheDocument();
    expect(screen.queryByTestId('load-walkthrough')).not.toBeInTheDocument();

    // One fixed sample, one static diagram: no sample switch, step controls or step card.
    expect(screen.getByTestId('aslr-controls')).toBeInTheDocument();
    expect(screen.queryByTestId('artifact-tiny_flat')).not.toBeInTheDocument();
    expect(screen.queryByTestId('artifact-hello_pie')).not.toBeInTheDocument();
    expect(screen.queryByTestId('step-next')).not.toBeInTheDocument();
    expect(screen.queryByTestId('step-prev')).not.toBeInTheDocument();
    expect(screen.queryByTestId('step-play')).not.toBeInTheDocument();
    expect(screen.queryByTestId('step-card')).not.toBeInTheDocument();
    expect(screen.queryByTestId('step-dot-0')).not.toBeInTheDocument();
    expect(screen.getByTestId('annotation-counter')).toHaveTextContent('单图总览 · 11 步');
    expect(loadBiasChip()).toBe(0n);

    // 2D overview: every column, every mapping, page tables, TLB and all 11 numbered badges.
    const theater = screen.getByTestId('theater-2d');
    expect(theater.querySelectorAll('[data-2d-step]')).toHaveLength(11);
    expect(el('[data-2d-step="1"]')).toHaveTextContent('1');
    expect(el('[data-2d-step="11"]')).toHaveTextContent('11');
    expect(theater).toHaveTextContent('ELF 头 + 程序头表');
    expect(theater).toHaveTextContent('LOAD[0] r-xp');
    expect(theater).toHaveTextContent('LOAD[2] rw-p');
    expect(theater).toHaveTextContent('load_bias = 0x000000000000');
    expect(theater).toHaveTextContent('0x000000402000–0x000000403000');
    expect(theater).toHaveTextContent('VPN 0x400 → 帧 #2');
    expect(el('[data-2d-walk="PML4"]').textContent).toContain('→ 表');
    expect(el('[data-2d-walk="PT"]').textContent).toContain('→ 帧 #2');
    expect(theater.querySelectorAll('[data-2d-frame]')).toHaveLength(3);
    expect(el('[data-2d-frame="2"]').textContent).toContain('帧 #2');

    // Static legend gives all 11 step labels at once, in order.
    const legend = screen.getByTestId('loader-step-legend');
    expect(legend.querySelectorAll('li')).toHaveLength(11);
    expect(legend).toHaveTextContent('图上编号 · 11 步装载路线');
    expect(within(legend).getByTestId('loader-step-1')).toHaveTextContent(
      '校验 ELF 头与 3 个程序头',
    );
    expect(within(legend).getByTestId('loader-step-2')).toHaveTextContent(
      '决定 load_bias = 0x000000000000',
    );
    expect(within(legend).getByTestId('loader-step-3')).toHaveTextContent(
      '映射 LOAD[0] r-xp @ 0x400000',
    );
    expect(within(legend).getByTestId('loader-step-5')).toHaveTextContent(
      '映射 LOAD[2] rw-p @ 0x402000',
    );
    expect(within(legend).getByTestId('loader-step-6')).toHaveTextContent('建立初始栈与 auxv');
    expect(within(legend).getByTestId('loader-step-7')).toHaveTextContent(
      '设置寄存器 → e_entry 0x000000400000',
    );
    expect(within(legend).getByTestId('loader-step-8')).toHaveTextContent('TLB miss');
    expect(within(legend).getByTestId('loader-step-9')).toHaveTextContent('补齐 4 级页表');
    expect(within(legend).getByTestId('loader-step-10')).toHaveTextContent('回填 TLB');
    expect(within(legend).getByTestId('loader-step-11')).toHaveTextContent('TLB 命中');

    // Final state is also shown in maps / registers; removed detail panels and sections are gone.
    expect(screen.getByTestId('map-row-load-0')).toHaveTextContent('r-xp');
    expect(screen.getByTestId('map-row-load-1')).toHaveTextContent('r--p');
    expect(screen.getByTestId('map-row-load-2')).toHaveTextContent('rw-p');
    expect(screen.getByTestId('map-row-stack')).toHaveTextContent('rw-p');
    expect(screen.getByTestId('map-row-vdso')).toBeInTheDocument();
    expect(screen.queryByTestId('map-row-interp')).not.toBeInTheDocument();
    expect(screen.getByTestId('registers')).toHaveTextContent('0x000000400007');
    expect(screen.getByTestId('registers')).toHaveTextContent('缺页次数 = 1');
    expect(screen.getByTestId('registers')).toHaveTextContent('TLB 条目 = 1');
    expect(screen.getByTestId('registers')).toHaveTextContent('物理帧 = 3');
    expect(screen.queryByTestId('loader-program-headers')).not.toBeInTheDocument();
    expect(screen.queryByTestId('loader-stack-auxv')).not.toBeInTheDocument();
    expect(screen.queryByTestId('tiny-loader-source-map')).not.toBeInTheDocument();
    expect(screen.queryByTestId('page-lab')).not.toBeInTheDocument();
    expect(screen.queryByText(/03 · Source to ELF/)).not.toBeInTheDocument();
    expect(screen.queryByText(/04 · Page table & TLB/)).not.toBeInTheDocument();

    // 2D is default; jsdom has no WebGL so 3D stays disabled with an explanation.
    expect(screen.getByTestId('theater-mode-3d')).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByTestId('theater-mode-note')).toHaveTextContent('没有可用的 WebGL'),
    );
  });

  it('keeps tiny_flat as the only sample and updates ASLR state, seed and stack addresses', async () => {
    renderAt('/ch/06');
    await waitForChapter();

    const controls = screen.getByTestId('aslr-controls');
    expect(within(controls).getByTestId('aslr-toggle')).toHaveAttribute('aria-checked', 'true');
    expect(screen.getByTestId('seed-chip')).toHaveTextContent('种子 #1');
    expect(controls).toHaveTextContent(
      'ASLR 开：ET_EXEC 的 load_bias 固定为 0，初始栈与 vDSO 地址随种子变化（教学模拟）。',
    );
    const stackBefore = screen.getByTestId('map-row-stack').textContent;

    fireEvent.click(screen.getByTestId('reseed-button'));
    expect(screen.getByTestId('seed-chip')).toHaveTextContent('种子 #2');
    expect(screen.getByTestId('map-row-stack').textContent).not.toBe(stackBefore);
    expect(loadBiasChip()).toBe(0n);

    fireEvent.click(screen.getByTestId('aslr-toggle'));
    expect(screen.getByTestId('aslr-toggle')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('reseed-button')).toBeDisabled();
    expect(controls).toHaveTextContent('ASLR 关：使用固定教学地址。');
    expect(screen.getByTestId('annotation-counter')).toHaveTextContent('单图总览 · 11 步');
    expect(screen.getByTestId('theater-2d').querySelectorAll('[data-2d-step]')).toHaveLength(11);
    expect(loadBiasChip()).toBe(0n);
  });

  it('summarizes the single tiny_flat chain, keeps boundary/verify evidence and links to chapter 7', async () => {
    renderAt('/ch/06');
    await waitForChapter();

    const summary = screen.getByTestId('chapter-summary');
    expect(summary).toHaveTextContent('03 · Wrap-up');
    expect(summary).not.toHaveTextContent('hello_pie');
    expect(within(summary).getByTestId('summary-chain')).toHaveTextContent(
      'tiny_flat：ET_EXEC · load_bias 0',
    );
    expect(within(summary).getByTestId('summary-chain')).toHaveTextContent(
      'e_phoff 0x40 · e_phnum 3 · e_phentsize 56',
    );
    expect(within(summary).getByTestId('summary-chain')).toHaveTextContent('LOAD[0] 0x400000 r-xp');
    expect(within(summary).getByTestId('summary-chain')).toHaveTextContent('零填充 0x48');
    expect(within(summary).getByTestId('summary-chain')).toHaveTextContent(
      '缺页 1 次 → 4 个页表页 + 帧 #2',
    );
    expect(within(summary).getByTestId('summary-chain')).toHaveTextContent('同页下一条');

    const boundary = within(summary).getByTestId('summary-boundary');
    expect(boundary).toHaveTextContent('真实产物 · 程序头 / 权限 / e_entry / 入口字节');
    expect(boundary).toHaveTextContent('教学模拟 · load_bias / 栈 / 页表 / 物理帧 / TLB');
    expect(boundary).toHaveTextContent('AT_PHDR 教学记 0');
    expect(boundary).toHaveTextContent('第 7 章接手');
    expect(boundary).not.toHaveTextContent('hello_pie');
    const verify = within(boundary).getByTestId('summary-verify');
    expect(verify).toHaveTextContent('readelf -lW tiny/tiny_flat');
    expect(verify).toHaveTextContent('objdump -d -M intel tiny/tiny_flat');
    expect(verify).toHaveTextContent('./tiny/tiny_flat');
    expect(verify).not.toHaveTextContent('hello_pie');
    expect(boundary).toHaveTextContent('tiny_flat：退出码 0 · hello from tiny');
    const commands = within(boundary).getByTestId('build-commands');
    expect(commands.querySelectorAll('li')).toHaveLength(1);
    expect(commands).toHaveTextContent('link_flat.ld');
    expect(commands).not.toHaveTextContent('hello/hello_pie');

    const cta = screen.getByTestId('summary-to-ch07');
    expect(cta).toHaveAttribute('href', '/ch/07');
    expect(cta).toHaveTextContent('下一章：动态链接 · 第一次调用 puts 与 SONAME 链');
  });

  it('respects prefers-reduced-motion by disabling 3D while keeping the 2D overview', async () => {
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
    renderAt('/ch/06');
    await waitForChapter();

    expect(screen.getByTestId('theater-mode-3d')).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByTestId('theater-mode-note')).toHaveTextContent('减少动效'),
    );
    expect(screen.getByTestId('theater-2d')).toBeInTheDocument();
    expect(screen.getByTestId('theater-2d').querySelectorAll('[data-2d-step]')).toHaveLength(11);
    expect(screen.getByTestId('annotation-counter')).toHaveTextContent('单图总览 · 11 步');
  });
});
