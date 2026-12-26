import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../../app/App';
import { resetSamplesCache } from '../../data/samples';
import { createSampleFetch } from '../../test/sampleFetch';
import { hexPad } from '../../lib/format';
import { PIE_FIXED_BASE, STACK_FIXED_TOP } from './loaderModel';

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

function stepTitle(): string {
  return screen.getByTestId('step-title').textContent ?? '';
}

function stepCaption(): string {
  return screen.getByTestId('step-caption').textContent ?? '';
}

function loadBiasChip(): bigint {
  const match = /load_bias (0x[0-9a-f]+)/.exec(
    screen.getByTestId('loader-timeline').textContent ?? '',
  );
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
  it('frames tiny_flat with overview, 11-step timeline, 2D default, maps, program headers and stack/auxv', async () => {
    renderAt('/ch/06');
    await waitForChapter();

    // Overview: bridge, pipeline, read/write and real tiny_flat program headers.
    const overview = screen.getByTestId('load-overview');
    expect(overview).toHaveTextContent('01 · Overview');
    const bridge = within(overview).getByTestId('overview-bridge');
    expect(bridge).toHaveTextContent('承接第 5 章');
    expect(bridge).toHaveTextContent('tiny_flat');
    expect(bridge).toHaveTextContent('PT_INTERP');
    expect(bridge).toHaveTextContent('节头表不参与装载');
    expect(bridge).toHaveTextContent('2 个真实 ELF');
    expect(within(overview).getByTestId('overview-ch05-link')).toHaveAttribute('href', '/ch/05');
    expect(within(overview).getByTestId('overview-ch02-link')).toHaveAttribute('href', '/ch/02');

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
    expect(within(overview).getByTestId('overview-flat-loads')).toHaveTextContent('0x1000');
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

    const dynamic = within(overview).getByTestId('overview-dynamic');
    expect(dynamic).toHaveTextContent('hello_pie');
    expect(dynamic).toHaveTextContent('PT_INTERP /lib64/ld-linux-x86-64.so.2');
    expect(dynamic).toHaveTextContent('e_entry 0x1060（_start）');
    expect(dynamic).toHaveTextContent('f3 0f 1e fa（endbr64）');
    expect(dynamic).toHaveTextContent('退出码 0 · Hello from ELF!');
    expect(within(overview).getByTestId('overview-hello-link')).toHaveAttribute(
      'href',
      '/ch/02?artifact=hello%2Fhello_pie',
    );
    expect(screen.queryByTestId('load-boundary')).not.toBeInTheDocument();
    expect(screen.queryByTestId('load-walkthrough')).not.toBeInTheDocument();

    // Default timeline sample and 2D fallback (jsdom has no WebGL).
    expect(screen.getByTestId('artifact-tiny_flat')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('artifact-hello_pie')).toBeInTheDocument();
    expect(screen.queryByTestId('artifact-tiny_merge')).not.toBeInTheDocument();
    expect(screen.queryByTestId('artifact-hello_nopie')).not.toBeInTheDocument();
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 1 / 11');
    expect(stepTitle()).toContain('execve：校验 ELF 头与程序头表');
    expect(stepCaption()).toContain('e_type=ET_EXEC');
    expect(stepCaption()).toContain('e_entry=0x400000');
    expect(screen.getByTestId('step-play')).toBeEnabled();
    expect(screen.getByTestId('theater-mode-3d')).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByTestId('theater-mode-note')).toHaveTextContent('没有可用的 WebGL'),
    );

    // Step 2 bias stays fixed for ET_EXEC.
    fireEvent.click(screen.getByTestId('step-next'));
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 2 / 11');
    expect(stepTitle()).toContain('决定装载偏置');
    expect(stepCaption()).toContain('load_bias = 0');
    expect(loadBiasChip()).toBe(0n);

    // Map steps appear progressively in maps table and 2D theater.
    fireEvent.click(screen.getByTestId('step-dot-4'));
    expect(stepTitle()).toContain('映射 LOAD[2]');
    expect(stepCaption()).toContain('72 B');
    expect(screen.getByTestId('map-row-load-0')).toHaveTextContent('r-xp');
    expect(screen.getByTestId('map-row-load-2')).toHaveTextContent('0x000000402000');
    expect(screen.queryByTestId('map-row-stack')).not.toBeInTheDocument();
    expect(el('[data-2d-mapping="load-2"]')).toBeInTheDocument();

    // Stack step + auxv evidence.
    fireEvent.click(screen.getByTestId('step-dot-5'));
    expect(stepTitle()).toContain('建立初始栈');
    expect(stepCaption()).toContain('16 字节对齐：✓');
    expect(screen.getByTestId('map-row-stack')).toHaveTextContent('rw-p');
    expect(screen.getByTestId('registers')).toHaveTextContent('寄存器尚未设置');
    expect(screen.getByTestId('stack-frame')).toHaveTextContent('argc = 1');
    expect(el('[data-auxv="AT_ENTRY"]')).toHaveTextContent('真实 ELF');
    expect(el('[data-auxv="AT_ENTRY"]')).toHaveTextContent('0x000000400000');
    expect(el('[data-auxv="AT_BASE"]')).toHaveTextContent('0x000000000000');
    expect(el('[data-auxv="AT_PHDR"]')).toHaveTextContent('教学模拟');

    // Program headers details keep real readelf fields.
    const headers = screen.getByTestId('loader-program-headers');
    expect(headers).toHaveTextContent('3 项');
    expect(el('[data-testid="loader-ph-row-0"]')).toHaveTextContent('PT_LOAD');
    expect(el('[data-testid="loader-ph-row-0"]')).toHaveTextContent('0x1000');
    expect(el('[data-testid="loader-ph-row-0"]')).toHaveTextContent('r-xp');

    // Registers step jumps straight to e_entry with rdx = 0.
    fireEvent.click(screen.getByTestId('step-dot-6'));
    expect(stepTitle()).toContain('设置寄存器，跳到入口 e_entry');
    expect(screen.getByTestId('registers')).toHaveTextContent('0x000000400000');
    expect(screen.getByTestId('registers').textContent).toContain('0（静态：无 rtld_fini）');

    // First fetch: TLB miss and missing PML4 entry.
    fireEvent.click(screen.getByTestId('step-dot-7'));
    expect(stepTitle()).toContain('第一次取指');
    expect(stepCaption()).toContain('48 c7 c0 01 00 00 00');
    expect(screen.getByTestId('registers')).toHaveTextContent('缺页次数 = 1');
    expect(el('[data-2d-walk="PML4"]').textContent).toContain('不存在（P=0）');
    expect(screen.getByTestId('theater-2d').textContent).toContain('TLB 未命中');

    // Page-fault handler: tables + frame + PTE installed, TLB still empty.
    fireEvent.click(screen.getByTestId('step-dot-8'));
    expect(stepTitle()).toContain('缺页处理');
    expect(el('[data-2d-walk="PT"]').textContent).toContain('→ 帧 #2');
    expect(screen.getByTestId('registers')).toHaveTextContent('物理帧 = 3');
    expect(screen.getByTestId('registers')).toHaveTextContent('TLB 条目 = 0');

    // TLB fill on retry, then same-page hit.
    fireEvent.click(screen.getByTestId('step-dot-9'));
    expect(stepTitle()).toContain('回填 TLB');
    expect(screen.getByTestId('registers')).toHaveTextContent('TLB 条目 = 1');
    fireEvent.click(screen.getByTestId('step-dot-10'));
    expect(stepTitle()).toContain('后续取指');
    expect(stepTitle()).toContain('TLB 命中');
    expect(stepCaption()).toContain('根本不访问页表');
    expect(screen.getByTestId('registers')).toHaveTextContent('0x000000400007');
    expect(screen.getByTestId('step-next')).toBeDisabled();

    // Keyboard navigation inside the timeline region.
    fireEvent.keyDown(screen.getByTestId('loader-timeline'), { key: 'ArrowLeft' });
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 10 / 11');
    fireEvent.keyDown(screen.getByTestId('loader-timeline'), { key: 'Home' });
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 1 / 11');
    expect(screen.getByTestId('step-prev')).toBeDisabled();
  });

  it('switches to real hello_pie and updates PIE, ASLR, interpreter handoff and program headers', async () => {
    renderAt('/ch/06');
    await waitForChapter();

    fireEvent.click(screen.getByTestId('artifact-hello_pie'));
    expect(screen.getByTestId('artifact-hello_pie')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 1 / 14');
    expect(stepTitle()).toContain('execve');
    expect(stepCaption()).toContain('e_type=ET_DYN');
    expect(stepCaption()).toContain('PIE');
    expect(screen.getByTestId('loader-program-headers')).toHaveTextContent('13 项');

    // PT_INTERP mapping step.
    fireEvent.click(screen.getByTestId('step-dot-6'));
    expect(stepTitle()).toContain('PT_INTERP');
    expect(stepTitle()).toContain('/lib64/ld-linux-x86-64.so.2');
    expect(stepCaption()).toContain('AT_BASE');
    expect(screen.getByTestId('map-row-interp')).toHaveTextContent('r-xp');
    expect(screen.getByTestId('map-row-load-3')).toHaveTextContent('r-xp');
    expect(screen.getByTestId('map-row-load-5')).toHaveTextContent('rw-p');

    // Registers step starts at the simulated interpreter entry; handoff goes to main e_entry.
    fireEvent.click(screen.getByTestId('step-dot-8'));
    expect(stepTitle()).toContain('先跳到解释器入口');
    const interpRipMatch = /rip = AT_BASE \+ 0x2a000 = (0x[0-9a-f]+)/.exec(stepCaption());
    expect(interpRipMatch).not.toBeNull();
    const interpEntry = BigInt(interpRipMatch![1]);
    expect(screen.getByTestId('registers')).toHaveTextContent(hexPad(interpEntry, 12));
    expect(screen.getByTestId('registers').textContent).toContain('rtld_fini');

    fireEvent.click(screen.getByTestId('step-dot-9'));
    expect(stepTitle()).toContain('ld.so 交接');
    const biasOn = loadBiasChip();
    expect(biasOn).not.toBe(0n);
    expect(biasOn).not.toBe(PIE_FIXED_BASE);
    expect(stepCaption()).toContain(hexPad(biasOn + 0x1060n, 12));
    expect(screen.getByTestId('registers')).toHaveTextContent(hexPad(biasOn + 0x1060n, 12));

    // Re-seeding changes PIE base and stack top together.
    fireEvent.click(screen.getByTestId('step-dot-1'));
    expect(stepTitle()).toContain('决定装载偏置');
    const stackOn = /栈顶 = (0x[0-9a-f]+)/.exec(stepCaption());
    expect(stackOn).not.toBeNull();
    const seedBefore = screen.getByTestId('seed-chip').textContent;
    fireEvent.click(screen.getByTestId('reseed-button'));
    expect(screen.getByTestId('seed-chip').textContent).not.toBe(seedBefore);
    expect(screen.getByTestId('seed-chip')).toHaveTextContent('种子 #2');
    expect(loadBiasChip()).not.toBe(biasOn);
    expect(/栈顶 = (0x[0-9a-f]+)/.exec(stepCaption())?.[1]).not.toBe(stackOn?.[1]);

    // Turning ASLR off pins PIE base and stack top to fixed teaching constants.
    fireEvent.click(screen.getByTestId('aslr-toggle'));
    expect(screen.getByTestId('aslr-toggle')).toHaveAttribute('aria-checked', 'false');
    expect(screen.getByTestId('reseed-button')).toBeDisabled();
    expect(loadBiasChip()).toBe(PIE_FIXED_BASE);
    expect(stepCaption()).toContain(`栈顶 = ${hexPad(STACK_FIXED_TOP, 12)}`);
    fireEvent.click(screen.getByTestId('step-dot-10'));
    expect(stepTitle()).toContain('第一次取指');
    expect(stepCaption()).toContain(`rip = ${hexPad(PIE_FIXED_BASE + 0x1060n, 12)}`);
    expect(stepCaption()).toContain('f3 0f 1e fa');
    expect(stepCaption()).toContain('endbr64');

    // Back to tiny_flat: load_bias returns to 0 even with ASLR on.
    fireEvent.click(screen.getByTestId('aslr-toggle'));
    fireEvent.click(screen.getByTestId('artifact-tiny_flat'));
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 1 / 11');
    expect(loadBiasChip()).toBe(0n);
  });

  it('maps real tiny.S source lines and cards to tiny_flat sections, PT_LOADs and runtime VAs', async () => {
    renderAt('/ch/06');
    await waitForChapter();

    const map = screen.getByTestId('tiny-loader-source-map');
    expect(map).toHaveTextContent('03 · Source to ELF');
    expect(map).toHaveTextContent('src/tiny/tiny.S');
    const textItem = within(map).getByTestId('tiny-loader-source-map-item-text-start');
    expect(textItem).toHaveTextContent('.text 0x400000 · 0x2a（42 B）');
    expect(textItem).toHaveTextContent(
      'PT_LOAD[0] r-xp · 文件偏移 0x1000 · 运行时 VA 0x000000400000',
    );
    const bssItem = within(map).getByTestId('tiny-loader-source-map-item-bss-scratch');
    expect(bssItem).toHaveTextContent('NOBITS（不占文件字节）');
    expect(within(map).getByTestId('tiny-loader-source-map-item-note-stack')).toHaveTextContent(
      '不进入 tiny_flat · 不占任何 PT_LOAD',
    );

    // Click a source line in .rodata and verify the matching card and detail sync.
    fireEvent.click(el('[data-source-line="3"]'));
    expect(screen.getByTestId('tiny-loader-source-map-item-rodata-message')).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(screen.getByTestId('tiny-loader-source-map-detail')).toHaveTextContent('0x000000401000');
    expect(screen.getByTestId('tiny-loader-source-map-detail')).toHaveTextContent(
      'hello from tiny',
    );

    // Click the .data card and verify its source lines highlight.
    fireEvent.click(screen.getByTestId('tiny-loader-source-map-item-data-magic'));
    expect(screen.getByTestId('tiny-loader-source-map-detail')).toHaveTextContent('0x000000402000');
    expect(screen.getByTestId('tiny-loader-source-map-detail')).toHaveTextContent('0x11223344');
    expect(el('[data-source-line="11"]')).toHaveAttribute('data-source-item', 'data-magic');
  });

  it('runs demand paging, TLB misses/hits and protection faults in the page-table lab', async () => {
    renderAt('/ch/06');
    await waitForChapter();

    const lab = screen.getByTestId('page-lab');
    expect(lab).toHaveTextContent('04 · Page table & TLB');
    expect(within(lab).getByTestId('page-target-entry')).toHaveAttribute('aria-pressed', 'true');
    expect(within(lab).getByTestId('tlb-table')).toHaveTextContent('0x000000400000');
    expect(within(lab).getByTestId('tlb-table').querySelectorAll('tbody tr')).toHaveLength(1);
    expect(within(lab).getByTestId('frames-table').querySelectorAll('tbody tr')).toHaveLength(3);
    expect(within(lab).getByTestId('walk-steps').children).toHaveLength(4);

    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('TLB 命中');
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('不访问页表');

    fireEvent.click(within(lab).getByTestId('page-target-rodata'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('PTE 尚不存在');
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('缺页异常（P=0）');
    expect(within(lab).getByTestId('walk-step-PT')).toHaveTextContent('→ 帧 #3');
    expect(within(lab).getByTestId('frames-table').querySelectorAll('tbody tr')).toHaveLength(4);
    expect(within(lab).getByTestId('tlb-table').querySelectorAll('tbody tr')).toHaveLength(2);

    // Writing to a now-present read-only page → protection fault.
    fireEvent.click(within(lab).getByTestId('access-write'));
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('保护错误 #PF（P=1）');
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('Writable=0');

    // .data page is writable but NX.
    fireEvent.click(within(lab).getByTestId('page-target-data'));
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('缺页异常（P=0）');
    fireEvent.click(within(lab).getByTestId('access-exec'));
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('NX');

    // Stack page has a PTE already: TLB miss without a fault, then hit.
    fireEvent.click(within(lab).getByTestId('page-target-stack'));
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('TLB 未命中 · 页表命中');
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('TLB 命中');

    fireEvent.click(within(lab).getByTestId('page-lab-reset'));
    expect(within(lab).getByTestId('frames-table').querySelectorAll('tbody tr')).toHaveLength(3);
    expect(within(lab).getByTestId('tlb-table').querySelectorAll('tbody tr')).toHaveLength(1);
  });

  it('summarizes the chain, keeps boundary/verify evidence and links to chapter 7', async () => {
    renderAt('/ch/06');
    await waitForChapter();

    const summary = screen.getByTestId('chapter-summary');
    expect(summary).toHaveTextContent('05 · Wrap-up');
    expect(within(summary).getByTestId('summary-chain')).toHaveTextContent(
      'tiny_flat：ET_EXEC · load_bias 0',
    );
    expect(within(summary).getByTestId('summary-chain')).toHaveTextContent(
      'hello_pie：ET_DYN · DF_1_PIE',
    );
    expect(within(summary).getByTestId('summary-chain')).toHaveTextContent('零填充 0x48');
    expect(within(summary).getByTestId('summary-chain')).toHaveTextContent(
      '缺页 1 次 → 4 个页表页 + 帧 #2',
    );

    const boundary = within(summary).getByTestId('summary-boundary');
    expect(boundary).toHaveTextContent('真实产物 · 程序头 / 权限 / e_entry / 入口字节');
    expect(boundary).toHaveTextContent('教学模拟 · load_bias / 栈 / 页表 / 物理帧 / TLB');
    expect(boundary).toHaveTextContent('AT_PHDR 教学记 0');
    expect(boundary).toHaveTextContent('PT_GNU_RELRO');
    expect(boundary).toHaveTextContent('第 7 章接手');
    const verify = within(boundary).getByTestId('summary-verify');
    expect(verify).toHaveTextContent('readelf -lW tiny/tiny_flat');
    expect(verify).toHaveTextContent('readelf -lW hello/hello_pie');
    expect(verify).toHaveTextContent('objdump -d -M intel hello/hello_pie');
    expect(verify).toHaveTextContent('./tiny/tiny_flat');
    expect(verify).toHaveTextContent('./hello/hello_pie');
    expect(boundary).toHaveTextContent('tiny_flat：退出码 0 · hello from tiny');
    expect(boundary).toHaveTextContent('hello_pie：退出码 0 · Hello from ELF!');
    const commands = within(boundary).getByTestId('build-commands');
    expect(commands.querySelectorAll('li')).toHaveLength(2);
    expect(commands).toHaveTextContent('link_flat.ld');
    expect(commands).toHaveTextContent('-o public/samples/hello/hello_pie');

    const cta = screen.getByTestId('summary-to-ch07');
    expect(cta).toHaveAttribute('href', '/ch/07');
    expect(cta).toHaveTextContent('下一章：动态链接 · 第一次调用 puts 与 SONAME 链');
  });

  it('respects prefers-reduced-motion by disabling autoplay and 3D', async () => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('prefers-reduced-motion'),
      media: query,
      onChange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    }));
    renderAt('/ch/06');
    await waitForChapter();

    expect(screen.getByTestId('step-play')).toBeDisabled();
    expect(screen.getByTestId('theater-mode-3d')).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByTestId('theater-mode-note')).toHaveTextContent('减少动效'),
    );
    expect(screen.getByTestId('theater-2d')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('step-dot-7'));
    expect(stepTitle()).toContain('第一次取指');
  });
});
