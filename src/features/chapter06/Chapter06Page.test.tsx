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
  const text = screen.getByTestId('loader-timeline').textContent ?? '';
  const match = /load_bias (0x[0-9a-f]+)/.exec(text);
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
  it('defaults to real tiny_flat, 2D fallback, and walks the execve → fetch → TLB timeline', async () => {
    renderAt('/ch/06');
    await waitForChapter();

    expect(screen.getByText('真实产物 · 程序头 / 节 / e_entry / 入口字节')).toBeInTheDocument();
    expect(screen.getByText('教学模拟 · load_bias / 栈 / 页表 / 物理帧 / TLB')).toBeInTheDocument();
    expect(screen.getByTestId('artifact-tiny_flat')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 1 / 11');
    expect(stepTitle()).toContain('execve：校验 ELF 头与程序头表');
    expect(stepCaption()).toContain('e_type=ET_EXEC');
    expect(stepCaption()).toContain('e_entry=0x400000');

    // 2D is the default; jsdom has no WebGL so the 3D toggle is disabled and explained.
    expect(screen.getByTestId('theater-2d')).toBeInTheDocument();
    expect(screen.getByTestId('theater-mode-3d')).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByTestId('theater-mode-note')).toHaveTextContent('没有可用的 WebGL'),
    );
    expect(document.querySelector('[data-testid="memory-theater"]')).toHaveAttribute('data-mode', '2d');

    // Step 2: bias.
    fireEvent.click(screen.getByTestId('step-next'));
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 2 / 11');
    expect(stepTitle()).toContain('决定装载偏置');
    expect(stepCaption()).toContain('load_bias = 0');
    expect(loadBiasChip()).toBe(0n);

    // Map steps: rows appear progressively in maps table and 2D VA column.
    fireEvent.click(screen.getByTestId('step-dot-4'));
    expect(stepTitle()).toContain('映射 LOAD[2]');
    expect(stepTitle()).toContain('rw-p');
    expect(stepCaption()).toContain('72 B');
    expect(stepCaption()).toContain('对齐同余');
    expect(stepCaption()).toContain('✓');
    expect(screen.getByTestId('map-row-load-0')).toHaveTextContent('r-xp');
    expect(screen.getByTestId('map-row-load-2')).toHaveTextContent('rw-p');
    expect(screen.getByTestId('map-row-load-2')).toHaveTextContent('0x000000402000');
    expect(screen.queryByTestId('map-row-stack')).not.toBeInTheDocument();
    expect(el('[data-2d-mapping="load-2"]')).toBeInTheDocument();

    // Stack step: stack/vdso VMA appears, registers still unset; auxv/stack is always inspectable below.
    fireEvent.click(screen.getByTestId('step-dot-5'));
    expect(stepTitle()).toContain('建立初始栈');
    expect(stepCaption()).toContain('16 字节对齐：✓');
    expect(screen.getByTestId('map-row-stack')).toHaveTextContent('rw-p');
    expect(screen.getByTestId('map-row-vdso')).toBeInTheDocument();
    expect(screen.getByTestId('registers')).toHaveTextContent('寄存器尚未设置');
    expect(screen.getByTestId('stack-frame')).toHaveTextContent('argc = 1');
    expect(el('[data-auxv="AT_ENTRY"]')).toHaveTextContent('真实 ELF');
    expect(el('[data-auxv="AT_ENTRY"]')).toHaveTextContent('0x000000400000');
    expect(el('[data-auxv="AT_BASE"]')).toHaveTextContent('0x000000000000');
    expect(el('[data-auxv="AT_PHDR"]')).toHaveTextContent('教学模拟');

    // Registers step: static program jumps straight to e_entry with rdx = 0.
    fireEvent.click(screen.getByTestId('step-dot-6'));
    expect(stepTitle()).toContain('设置寄存器，跳到入口 e_entry');
    expect(screen.getByTestId('registers')).toHaveTextContent('0x000000400000');
    expect(screen.getByTestId('registers').textContent).toContain('0（静态：无 rtld_fini）');
    expect(screen.getByTestId('registers').textContent).toContain('0x000000000000');

    // First fetch: TLB miss → page table missing → page fault.
    fireEvent.click(screen.getByTestId('step-dot-7'));
    expect(stepTitle()).toContain('第一次取指');
    expect(stepTitle()).toContain('缺页异常');
    expect(stepCaption()).toContain('#PF 缺页异常（第 1 次）');
    expect(stepCaption()).toContain('48 c7 c0 01 00 00 00');
    expect(screen.getByTestId('registers')).toHaveTextContent('缺页次数 = 1');
    expect(el('[data-2d-walk="PML4"]').textContent).toContain('不存在（P=0）');
    expect(screen.getByTestId('theater-2d').textContent).toContain('TLB 未命中');

    // Page-fault handler: tables + frame + PTE installed, but TLB still empty.
    fireEvent.click(screen.getByTestId('step-dot-8'));
    expect(stepTitle()).toContain('缺页处理');
    expect(stepCaption()).toContain('补');
    expect(stepCaption()).toContain('PML4 → PDPT → PD → PT');
    expect(el('[data-2d-walk="PT"]').textContent).toContain('→ 帧 #2');
    expect(screen.getByTestId('theater-2d').textContent).toContain('PTE 已建立');
    expect(screen.getByTestId('registers')).toHaveTextContent('物理帧 = 3');
    expect(screen.getByTestId('registers')).toHaveTextContent('TLB 条目 = 0');

    // TLB fill on retry, then same-page hit.
    fireEvent.click(screen.getByTestId('step-dot-9'));
    expect(stepTitle()).toContain('回填 TLB');
    expect(screen.getByTestId('registers')).toHaveTextContent('TLB 条目 = 1');
    expect(screen.getByTestId('theater-2d').textContent).toContain('TLB 回填');
    fireEvent.click(screen.getByTestId('step-dot-10'));
    expect(stepTitle()).toContain('后续取指');
    expect(stepTitle()).toContain('TLB 命中');
    expect(stepCaption()).toContain('根本不访问页表');
    expect(screen.getByTestId('registers')).toHaveTextContent('0x000000400007');
    expect(screen.getByTestId('registers')).toHaveTextContent('TLB 条目 = 1');
    expect(screen.getByTestId('theater-2d').textContent).toContain('TLB 命中，不访问页表');
    expect(screen.getByTestId('step-next')).toBeDisabled();

    // Keyboard navigation inside the timeline region.
    fireEvent.keyDown(screen.getByTestId('loader-timeline'), { key: 'ArrowLeft' });
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 10 / 11');
    fireEvent.keyDown(screen.getByTestId('loader-timeline'), { key: 'Home' });
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 1 / 11');
    expect(screen.getByTestId('step-prev')).toBeDisabled();
  });

  it('switches to real hello_pie / hello_nopie and keeps PIE, ASLR and interpreter addresses consistent', async () => {
    renderAt('/ch/06');
    await waitForChapter();

    fireEvent.click(screen.getByTestId('artifact-hello_pie'));
    expect(screen.getByTestId('artifact-hello_pie')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 1 / 14');
    expect(stepTitle()).toContain('execve');
    expect(stepCaption()).toContain('e_type=ET_DYN');
    expect(stepCaption()).toContain('PIE');

    // Interpreter mapping step.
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

    // Re-seeding changes PIE base and stack top together; bias caption shows both.
    fireEvent.click(screen.getByTestId('step-dot-1'));
    expect(stepTitle()).toContain('决定装载偏置');
    const stackOn = /栈顶 = (0x[0-9a-f]+)/.exec(stepCaption());
    expect(stackOn).not.toBeNull();
    const seedBefore = screen.getByTestId('seed-chip').textContent;
    fireEvent.click(screen.getByTestId('reseed-button'));
    expect(screen.getByTestId('seed-chip').textContent).not.toBe(seedBefore);
    expect(screen.getByTestId('seed-chip')).toHaveTextContent('种子 #2');
    expect(loadBiasChip()).not.toBe(biasOn);
    const stackSeed2 = /栈顶 = (0x[0-9a-f]+)/.exec(stepCaption());
    expect(stackSeed2?.[1]).not.toBe(stackOn?.[1]);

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

    // no-PIE keeps load_bias 0 and entry 0x401050 even when ASLR is on.
    fireEvent.click(screen.getByTestId('aslr-toggle'));
    fireEvent.click(screen.getByTestId('artifact-hello_nopie'));
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 1 / 14');
    expect(loadBiasChip()).toBe(0n);
    fireEvent.click(screen.getByTestId('step-dot-9'));
    expect(stepTitle()).toContain('ld.so 交接');
    expect(screen.getByTestId('registers')).toHaveTextContent('0x000000401050');
    expect(stepCaption()).toContain('0x000000401050');
    expect(loadBiasChip()).toBe(0n);

    // tiny_merge exposes one RWX LOAD (9 timeline steps).
    fireEvent.click(screen.getByTestId('artifact-tiny_merge'));
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 1 / 9');
    fireEvent.click(screen.getByTestId('step-dot-2'));
    expect(stepTitle()).toContain('映射 LOAD[0]');
    expect(stepTitle()).toContain('rwxp');
    expect(stepCaption()).toContain('RWX');
    expect(screen.getByTestId('map-row-load-0')).toHaveTextContent('rwxp');
  });

  it('links section ↔ segment ↔ mapping lens, real program headers and the PIE/ASLR comparison', async () => {
    renderAt('/ch/06');
    await waitForChapter();
    // Move to the last step so every VMA exists in the maps-style table and 2D theater.
    fireEvent.click(screen.getByTestId('step-dot-10'));

    // Program header table carries real fields; clicking PT_LOAD rows drives the lens.
    expect(el('[data-testid="ph-row-0"]')).toHaveTextContent('PT_LOAD');
    expect(el('[data-testid="ph-row-0"]')).toHaveTextContent('0x1000');
    expect(screen.getByTestId('lens-selected')).toHaveTextContent('PT_LOAD[0]');
    expect(screen.getByTestId('lens-selected')).toHaveTextContent('p_vaddr');
    expect(screen.getByTestId('lens-selected')).toHaveTextContent('0x000000400000–0x000000401000');
    expect(el('[data-testid="lens-section-.text"]')).toHaveTextContent('0x000000400000');
    expect(el('[data-testid="lens-section-.text"]')).toHaveTextContent('42');
    expect(document.querySelector('[data-testid="lens-section-.symtab"]')).toBeNull();

    // Click the data LOAD row: lens, 2D theater and maps highlight switch together.
    fireEvent.click(el('[data-testid="ph-row-2"]'));
    expect(screen.getByTestId('lens-selected')).toHaveTextContent('PT_LOAD[2]');
    expect(screen.getByTestId('lens-selected')).toHaveTextContent('rw-p');
    expect(screen.getByTestId('lens-selected')).toHaveTextContent('0x000000402000–0x000000403000');
    expect(screen.getByTestId('lens-selected')).toHaveTextContent('memsz−filesz = 72');
    expect(el('[data-testid="lens-section-.data"]')).toHaveTextContent('0x000000402000');
    expect(el('[data-testid="lens-section-.bss"]')).toHaveTextContent('NOBITS');
    expect(el('[data-testid="lens-section-.bss"]')).toHaveTextContent('0x000000402010');
    expect(el('[data-2d-mapping="load-2"]')).toHaveAttribute('aria-label', expect.stringContaining('rw-p'));

    // Clicking a section shows sh_addr → runtime VA → page detail.
    fireEvent.click(el('[data-testid="lens-section-.bss"]'));
    expect(screen.getByTestId('lens-section-detail')).toHaveTextContent('已选 .bss');
    expect(screen.getByTestId('lens-section-detail')).toHaveTextContent('sh_addr 0x402010');
    expect(screen.getByTestId('lens-section-detail')).toHaveTextContent('0x000000402010');
    expect(screen.getByTestId('lens-section-detail')).toHaveTextContent('NOBITS');

    // Non-alloc sections never enter memory; maps row click syncs the lens back.
    const nonAlloc = document.querySelector('[data-testid^="lens-nonalloc-"]');
    expect(nonAlloc).not.toBeNull();
    fireEvent.click(nonAlloc!);
    expect(screen.getByTestId('lens-section-detail')).toHaveTextContent('不属于任何 PT_LOAD');
    fireEvent.click(screen.getByTestId('map-row-load-1'));
    expect(screen.getByTestId('lens-selected')).toHaveTextContent('PT_LOAD[1]');
    expect(el('[data-testid="lens-section-.rodata"]')).toHaveTextContent('0x000000401000');

    // PIE vs no-PIE real facts + scenario table.
    expect(screen.getByTestId('real-pie-facts')).toHaveTextContent('ET_DYN');
    expect(screen.getByTestId('real-pie-facts')).toHaveTextContent('ET_EXEC');
    expect(screen.getByTestId('real-pie-facts')).toHaveTextContent('0x401050');
    expect(screen.getByTestId('scenario-nopie-aslr')).toHaveTextContent('no-PIE');
    expect(screen.getByTestId('pie-aslr-table')).toHaveTextContent('0x000000401050');
    expect(screen.getByTestId('pie-aslr-table')).toHaveTextContent('0x555555554000');
    expect(screen.getByTestId('pie-aslr-table')).toHaveTextContent('0x555555555060');
    fireEvent.click(screen.getByTestId('use-hello-nopie'));
    expect(screen.getByTestId('artifact-hello_nopie')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 1 / 14');

    // Auxv sources: AT_ENTRY follows the no-PIE real entry; AT_BASE is simulated for the interpreter.
    expect(el('[data-auxv="AT_ENTRY"]')).toHaveTextContent('0x000000401050');
    expect(el('[data-auxv="AT_ENTRY"]')).toHaveTextContent('真实 ELF');
    expect(el('[data-auxv="AT_BASE"]')).toHaveTextContent('教学模拟');
    expect(el('[data-auxv="AT_PHNUM"]')).toHaveTextContent('13');
  });

  it('runs demand paging, TLB misses/hits and protection faults in the page-table lab', async () => {
    renderAt('/ch/06');
    await waitForChapter();

    const lab = screen.getByTestId('page-lab');
    expect(within(lab).getByTestId('page-target-entry')).toHaveAttribute('aria-pressed', 'true');
    expect(within(lab).getByTestId('tlb-table')).toHaveTextContent('0x000000400000');
    expect(within(lab).getByTestId('tlb-table').querySelectorAll('tbody tr')).toHaveLength(1);
    expect(within(lab).getByTestId('frames-table')).toHaveTextContent('帧');
    expect(within(lab).getByTestId('frames-table').querySelectorAll('tbody tr')).toHaveLength(3);
    expect(within(lab).getByTestId('walk-steps').children).toHaveLength(4);

    // Entry page is already cached in the post-timeline TLB.
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('TLB 命中');
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('不访问页表');
    expect(within(lab).getByTestId('tlb-table').querySelectorAll('tbody tr')).toHaveLength(1);

    // .rodata page: TLB miss → PTE missing at PT → demand fault installs tables + frame + PTE.
    fireEvent.click(within(lab).getByTestId('page-target-rodata'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('尚未访问');
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('PTE 尚不存在');
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('缺页异常（P=0）');
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('物理地址');
    expect(within(lab).getByTestId('walk-before-summary')).toHaveTextContent('PT 处表项不存在（P=0）');
    expect(within(lab).getByTestId('walk-step-PT')).toHaveTextContent('✓ 叶表项');
    expect(within(lab).getByTestId('walk-step-PT')).toHaveTextContent('→ 帧 #3');
    expect(within(lab).getByTestId('frames-table').querySelectorAll('tbody tr')).toHaveLength(4);
    expect(within(lab).getByTestId('tlb-table').querySelectorAll('tbody tr')).toHaveLength(2);

    // Writing to the now-present read-only page → protection fault, state unchanged.
    fireEvent.click(within(lab).getByTestId('access-write'));
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('保护错误 #PF（P=1）');
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('Writable=0');
    expect(within(lab).getByTestId('frames-table').querySelectorAll('tbody tr')).toHaveLength(4);
    expect(within(lab).getByTestId('tlb-table').querySelectorAll('tbody tr')).toHaveLength(2);

    // .data page is writable but NX: write faults in, then exec is denied.
    fireEvent.click(within(lab).getByTestId('page-target-data'));
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('缺页异常（P=0）');
    expect(within(lab).getByTestId('frames-table').querySelectorAll('tbody tr')).toHaveLength(5);
    fireEvent.click(within(lab).getByTestId('access-exec'));
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('保护错误 #PF（P=1）');
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('NX');
    expect(within(lab).getByTestId('frames-table').querySelectorAll('tbody tr')).toHaveLength(5);

    // Stack page already has a PTE from execve: TLB miss without a fault, then TLB hit.
    fireEvent.click(within(lab).getByTestId('page-target-stack'));
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('TLB 未命中 · 页表命中');
    expect(within(lab).getByTestId('frames-table').querySelectorAll('tbody tr')).toHaveLength(5);
    fireEvent.click(within(lab).getByTestId('page-access-button'));
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('TLB 命中');
    expect(within(lab).getByTestId('tlb-table').querySelectorAll('tbody tr')).toHaveLength(4);

    // Reset returns to the timeline's final state.
    fireEvent.click(within(lab).getByTestId('page-lab-reset'));
    expect(within(lab).getByTestId('frames-table').querySelectorAll('tbody tr')).toHaveLength(3);
    expect(within(lab).getByTestId('tlb-table').querySelectorAll('tbody tr')).toHaveLength(1);
    expect(within(lab).getByTestId('page-lab-result')).toHaveTextContent('尚未访问');
  });

  it('respects prefers-reduced-motion by disabling autoplay and 3D', async () => {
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

    expect(screen.getByTestId('step-play')).toBeDisabled();
    expect(screen.getByTestId('theater-mode-3d')).toBeDisabled();
    await waitFor(() =>
      expect(screen.getByTestId('theater-mode-note')).toHaveTextContent('减少动效'),
    );
    expect(screen.getByTestId('theater-2d')).toBeInTheDocument();
    fireEvent.click(screen.getByTestId('step-dot-7'));
    expect(stepTitle()).toContain('第一次取指');
  });

  it('frames the chapter with overview, fixed walkthrough sync, boundary and wrap-up into chapter 7', async () => {
    renderAt('/ch/06');
    await waitForChapter();

    // 01 Overview: bridge from chapter 5, pipeline, read/write, five real ELF and tiny_flat placement.
    const overview = screen.getByTestId('load-overview');
    expect(overview).toHaveTextContent('01 · Overview');
    const bridge = within(overview).getByTestId('overview-bridge');
    expect(bridge).toHaveTextContent('承接第 5 章');
    expect(bridge).toHaveTextContent('tiny_flat');
    expect(bridge).toHaveTextContent('节头表不参与装载');
    expect(within(bridge).getByText('真实产物 · 程序头 / 节 / e_entry / 入口字节')).toBeInTheDocument();
    expect(within(bridge).getByText('教学模拟 · load_bias / 栈 / 页表 / 物理帧 / TLB')).toBeInTheDocument();
    expect(within(overview).getByTestId('overview-ch05-link')).toHaveAttribute('href', '/ch/05');
    expect(within(overview).getByTestId('overview-ch02-link')).toHaveAttribute(
      'href',
      '/ch/02?artifact=hello%2Fhello_pie',
    );

    const stages = within(overview).getByTestId('loader-stages');
    expect(stages).toHaveTextContent('校验 ELF 头与程序头表');
    expect(stages).toHaveTextContent('决定装载偏置 load_bias');
    expect(stages).toHaveTextContent('逐 PT_LOAD 建立 VMA');
    expect(stages).toHaveTextContent('PT_INTERP、初始栈与 auxv');
    expect(stages).toHaveTextContent('第一次取指：缺页与 TLB');
    expect(stages).toHaveTextContent('e_phoff');
    expect(stages).toHaveTextContent('p_memsz');
    expect(stages).toHaveTextContent('TLB');

    const read = within(overview).getByTestId('overview-read');
    expect(read).toHaveTextContent('e_phoff');
    expect(read).toHaveTextContent('PT_INTERP');
    expect(read).toHaveTextContent('不读节头表');
    expect(read).toHaveTextContent('.symtab');
    const write = within(overview).getByTestId('overview-write');
    expect(write).toHaveTextContent('AT_ENTRY');
    expect(write).toHaveTextContent('rip');
    expect(write).toHaveTextContent('rsp');
    expect(write).toHaveTextContent('rdx');
    expect(write).toHaveTextContent('页表项');

    const specs = within(overview).getByTestId('overview-specs');
    expect(specs).toHaveTextContent('tiny_flat');
    expect(specs).toHaveTextContent('tiny_merge');
    expect(specs).toHaveTextContent('hello_pie');
    expect(specs).toHaveTextContent('hello_nopie');
    expect(specs).toHaveTextContent('greet');
    expect(specs).toHaveTextContent('3 个 PT_LOAD');
    expect(specs).toHaveTextContent('1 个 PT_LOAD');
    expect(specs).toHaveTextContent('4 个 PT_LOAD');
    expect(specs).toHaveTextContent('ET_EXEC');
    expect(specs).toHaveTextContent('ET_DYN');
    expect(specs).toHaveTextContent('/lib64/ld-linux-x86-64.so.2');
    expect(specs).toHaveTextContent('0x400000');
    expect(specs).toHaveTextContent('0x1060');
    expect(specs).toHaveTextContent('0x401050');
    expect(specs).toHaveTextContent('0x10a0');
    expect(specs).toHaveTextContent('48 c7 c0 01 00 00 00');
    expect(specs).toHaveTextContent('f3 0f 1e fa');
    expect(specs).toHaveTextContent('hello from tiny');
    expect(specs).toHaveTextContent('Hello from ELF!');
    expect(specs).toHaveTextContent('Hello, ELF! (from libgreet.so.1)');
    expect(specs).toHaveTextContent('has a LOAD segment with RWX permissions');

    expect(within(overview).getByTestId('overview-output-load0')).toHaveTextContent(
      '0x000000400000–0x000000401000 r-xp',
    );
    expect(within(overview).getByTestId('overview-output-load0')).toHaveTextContent(
      'p_offset 0x1000 · filesz 0x2a / memsz 0x2a · .text 42 B',
    );
    expect(within(overview).getByTestId('overview-output-load0')).toHaveTextContent(
      '48 c7 c0 01 00 00 00（mov rax,0x1）',
    );
    expect(within(overview).getByTestId('overview-output-load1')).toHaveTextContent(
      '0x000000401000–0x000000402000 r--p',
    );
    expect(within(overview).getByTestId('overview-output-load1')).toHaveTextContent(
      'p_offset 0x2000 · filesz 0x10 / memsz 0x10 · .rodata 16 B',
    );
    expect(within(overview).getByTestId('overview-output-load2')).toHaveTextContent(
      '0x000000402000–0x000000403000 rw-p',
    );
    expect(within(overview).getByTestId('overview-output-load2')).toHaveTextContent(
      'filesz 0x8 / memsz 0x50',
    );
    expect(within(overview).getByTestId('overview-output-load2')).toHaveTextContent(
      '零填充 0x48（72 B）',
    );
    expect(within(overview).getByTestId('overview-output-load2')).toHaveTextContent(
      '.bss 0x402010 / 0x40',
    );
    expect(within(overview).getByTestId('overview-output-entry')).toHaveTextContent(
      'e_entry 0x400000（_start）',
    );
    expect(within(overview).getByTestId('overview-output-entry')).toHaveTextContent(
      'AT_ENTRY 0x000000400000 · AT_PHENT 56 · AT_PHNUM 3',
    );
    expect(within(overview).getByTestId('overview-output-entry')).toHaveTextContent('AT_PHDR 0');
    expect(within(overview).getByTestId('overview-output-entry')).toHaveTextContent('AT_BASE 0');
    expect(within(overview).getByTestId('overview-output-nonalloc')).toHaveTextContent(
      '9 个非 SHF_ALLOC 节',
    );
    expect(within(overview).getByTestId('overview-output-run')).toHaveTextContent(
      '退出码 0 · hello from tiny',
    );
    expect(overview).toHaveTextContent('load_bias + 0x1060');

    // 02 Walkthrough: six steps; each step syncs the 03 sample and timeline step.
    const walkthrough = screen.getByTestId('load-walkthrough');
    expect(walkthrough).toHaveTextContent('02 · 逐行走查');
    expect(screen.getByTestId('load-walkthrough-step')).toHaveTextContent('第 1 / 6 步');
    expect(screen.getByTestId('walkthrough-input-elf')).toHaveTextContent(
      'ET_EXEC · e_entry 0x400000',
    );
    expect(screen.getByTestId('walkthrough-input-elf')).toHaveTextContent(
      'e_phoff 0x40 · e_phnum 3 · e_phentsize 56',
    );
    expect(screen.getByTestId('walkthrough-input-phdrs')).toHaveTextContent(
      '3 个 PT_LOAD · 无 PT_INTERP',
    );
    expect(screen.getByTestId('walkthrough-input-entry')).toHaveTextContent(
      '_start · 0x400000',
    );
    expect(screen.getByTestId('walkthrough-input-entry')).toHaveTextContent(
      '48 c7 c0 01 00 00 00',
    );

    const stepGroup = within(walkthrough).getByRole('group', { name: '装载走查步骤' });
    const clickStep = (pattern: RegExp) => {
      fireEvent.click(within(stepGroup).getByRole('button', { name: pattern }));
    };

    clickStep(/^2\. 偏置$/);
    expect(screen.getByTestId('load-walkthrough-step')).toHaveTextContent('第 2 / 6 步');
    expect(screen.getByTestId('artifact-tiny_flat')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 2 / 11');
    expect(stepTitle()).toContain('决定装载偏置');
    expect(screen.getByTestId('walkthrough-bias-flat')).toHaveTextContent(
      'ET_EXEC · load_bias 0',
    );
    expect(screen.getByTestId('walkthrough-bias-pie')).toHaveTextContent('0x555555554000');

    clickStep(/^3\. 映射$/);
    expect(screen.getByTestId('load-walkthrough-step')).toHaveTextContent('第 3 / 6 步');
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 5 / 11');
    expect(stepTitle()).toContain('映射 LOAD[2]');
    expect(screen.getByTestId('walkthrough-map-load0')).toHaveTextContent(
      '0x000000400000–0x000000401000 r-xp',
    );
    expect(screen.getByTestId('walkthrough-map-load1')).toHaveTextContent(
      '0x000000401000–0x000000402000 r--p',
    );
    expect(screen.getByTestId('walkthrough-map-load2')).toHaveTextContent(
      '0x000000402000–0x000000403000 rw-p',
    );
    expect(screen.getByTestId('walkthrough-map-load2')).toHaveTextContent(
      'filesz 0x8 / memsz 0x50',
    );
    expect(screen.getByTestId('walkthrough-map-load2')).toHaveTextContent('零填充 0x48');
    expect(screen.getByTestId('walkthrough-map-align')).toHaveTextContent('3 / 3 成立');

    clickStep(/^4\. 栈与入口$/);
    expect(screen.getByTestId('load-walkthrough-step')).toHaveTextContent('第 4 / 6 步');
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 7 / 11');
    expect(stepTitle()).toContain('设置寄存器，跳到入口 e_entry');
    expect(screen.getByTestId('walkthrough-stack-rip')).toHaveTextContent('0x400000（_start）');
    expect(screen.getByTestId('walkthrough-stack-auxv')).toHaveTextContent(
      'AT_ENTRY 0x000000400000 · AT_PHENT 56 · AT_PHNUM 3',
    );
    expect(screen.getByTestId('walkthrough-stack-auxv')).toHaveTextContent('AT_PHDR 0');
    expect(screen.getByTestId('walkthrough-stack-rdx')).toHaveTextContent(
      '0（静态：无 rtld_fini）',
    );

    clickStep(/^5\. 首取指$/);
    expect(screen.getByTestId('load-walkthrough-step')).toHaveTextContent('第 5 / 6 步');
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 8 / 11');
    expect(stepTitle()).toContain('第一次取指');
    expect(screen.getByTestId('walkthrough-fetch-fault')).toHaveTextContent(
      'TLB 未命中 · PML4 缺失（P=0）',
    );
    expect(screen.getByTestId('walkthrough-fetch-instr')).toHaveTextContent(
      '48 c7 c0 01 00 00 00',
    );
    expect(screen.getByTestId('walkthrough-fetch-instr')).toHaveTextContent('文件偏移 0x1000');
    expect(screen.getByTestId('walkthrough-fetch-walk')).toHaveTextContent('4 个页表页 + 帧 #2');
    expect(screen.getByTestId('walkthrough-fetch-tlb')).toHaveTextContent(
      '0x000000400000 → 0x000000400007',
    );
    expect(screen.getByTestId('walkthrough-fetch-tlb')).toHaveTextContent('48 c7 c7 01 00 00 00');

    clickStep(/^6\. PIE$/);
    expect(screen.getByTestId('load-walkthrough-step')).toHaveTextContent('第 6 / 6 步');
    expect(screen.getByTestId('artifact-hello_pie')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByTestId('step-counter')).toHaveTextContent('步骤 10 / 14');
    expect(stepTitle()).toContain('ld.so 交接');
    expect(screen.getByTestId('walkthrough-pie-file')).toHaveTextContent(
      'ET_DYN · 4 个 PT_LOAD + PT_INTERP',
    );
    expect(screen.getByTestId('walkthrough-pie-interp')).toHaveTextContent(
      '/lib64/ld-linux-x86-64.so.2',
    );
    expect(screen.getByTestId('walkthrough-pie-instr')).toHaveTextContent(
      'f3 0f 1e fa · endbr64',
    );
    expect(screen.getByTestId('walkthrough-pie-entry')).toHaveTextContent(
      'load_bias + 0x1060',
    );
    expect(screen.getByTestId('walkthrough-pie-entry')).toHaveTextContent('0x555555555060');

    // 09 Boundary: truth, verify commands, real runs, facts table and build commands.
    const boundary = screen.getByTestId('load-boundary');
    expect(boundary).toHaveTextContent('09 · 数据与边界');
    const truth = within(boundary).getByTestId('boundary-truth');
    expect(truth).toHaveTextContent('5 个真实 ELF');
    expect(truth).toHaveTextContent('tiny_flat / tiny_merge');
    expect(truth).toHaveTextContent('hello_pie / hello_nopie');
    expect(truth).toHaveTextContent('greet');
    expect(truth).toHaveTextContent('AT_PHDR 记为 0');
    expect(truth).toHaveTextContent('PT_GNU_STACK');
    expect(truth).toHaveTextContent('tiny_lma');
    expect(truth).toHaveTextContent('第 7 章');
    expect(within(boundary).getByTestId('boundary-ch05-link')).toHaveAttribute('href', '/ch/05');
    expect(within(boundary).getByTestId('boundary-ch02-link')).toHaveAttribute(
      'href',
      '/ch/02?artifact=hello%2Fhello_pie',
    );
    const verify = within(boundary).getByTestId('boundary-verify');
    expect(verify).toHaveTextContent('readelf -lW tiny/tiny_flat');
    expect(verify).toHaveTextContent('readelf -lW hello/hello_pie');
    expect(verify).toHaveTextContent('objdump -d -M intel hello/hello_pie');
    expect(verify).toHaveTextContent('./tiny/tiny_flat');
    expect(verify).toHaveTextContent('./hello/hello_pie');
    expect(within(boundary).getByTestId('boundary-runs')).toHaveTextContent(
      '退出码 0 · hello from tiny',
    );
    expect(within(boundary).getByTestId('boundary-runs')).toHaveTextContent(
      '退出码 0 · Hello from ELF!',
    );
    expect(within(boundary).getByTestId('boundary-runs')).toHaveTextContent(
      'Hello, ELF! (from libgreet.so.1)',
    );
    expect(within(boundary).getByTestId('boundary-scenarios')).toHaveTextContent(
      'tiny_merge · 1 个 RWX PT_LOAD（p_flags=7）',
    );
    expect(within(boundary).getByTestId('boundary-scenarios')).toHaveTextContent(
      'has a LOAD segment with RWX permissions',
    );
    const factsTable = within(boundary).getByTestId('boundary-real-facts');
    expect(factsTable).toHaveTextContent('tiny_flat');
    expect(factsTable).toHaveTextContent('hello_pie');
    expect(factsTable).toHaveTextContent('0x400000（_start）');
    expect(factsTable).toHaveTextContent('0x1060（_start）');
    expect(factsTable).toHaveTextContent('48 c7 c0 01 00 00 00');
    expect(factsTable).toHaveTextContent('f3 0f 1e fa');
    const commands = within(boundary).getByTestId('build-commands');
    expect(commands.querySelectorAll('li')).toHaveLength(5);
    expect(commands).toHaveTextContent('-o public/samples/tiny/tiny_flat');
    expect(commands).toHaveTextContent('-o public/samples/hello/hello_pie');
    expect(commands).toHaveTextContent('-o public/samples/greet/greet');

    // 10 Wrap-up: chain, placement recap, checklist and chapter 7 CTA.
    const summary = screen.getByTestId('chapter-summary');
    expect(summary).toHaveTextContent('10 · Wrap-up');
    expect(summary).toHaveTextContent('tiny_flat：ET_EXEC · 3 个 PT_LOAD');
    expect(summary).toHaveTextContent('hello_pie：ET_DYN · 4 个 PT_LOAD + PT_INTERP');
    expect(summary).toHaveTextContent('缺页 1 次 → 4 个页表页 + 帧 #2');
    const placement = within(summary).getByTestId('summary-placement');
    expect(placement).toHaveTextContent('tiny_flat · 静态 ET_EXEC');
    expect(placement).toHaveTextContent('hello_pie · PIE ET_DYN');
    expect(placement).toHaveTextContent('LOAD[0] 0x400000 r-xp');
    expect(placement).toHaveTextContent('interp /lib64/ld-linux-x86-64.so.2');
    expect(placement).toHaveTextContent('tiny_merge · 单 RWX LOAD');
    expect(placement).toHaveTextContent('hello_nopie');
    expect(placement).toHaveTextContent('greet');
    expect(within(summary).getByTestId('summary-checklist')).toHaveTextContent(
      '内核装载器读什么？',
    );
    expect(within(summary).getByTestId('summary-checklist')).toHaveTextContent(
      '为什么 .bss 不占文件字节？',
    );
    expect(within(summary).getByTestId('summary-checklist')).toHaveTextContent(
      '第一次取指为什么缺页？',
    );
    const cta = screen.getByTestId('summary-to-ch07');
    expect(cta).toHaveAttribute('href', '/ch/07');
    expect(cta).toHaveTextContent('下一章：动态链接 · 第一次调用 puts 与 SONAME 链');
  });
});
