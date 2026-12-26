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

async function waitForLab() {
  await screen.findByTestId('module-puzzle', {}, { timeout: 5000 });
  expect(screen.getByTestId('symbol-resolution-flow')).toBeInTheDocument();
  expect(screen.getByTestId('relocation-flow')).toBeInTheDocument();
  expect(screen.getByTestId('patch-summary')).toBeInTheDocument();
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

describe('Chapter 04 · static link workbench', () => {
  it('shows three parallel strong/weak resolution flows with animated pipelined output', async () => {
    renderAt('/ch/04');
    await waitForLab();

    const section = screen.getByTestId('symbol-resolution');
    expect(section).toHaveTextContent('04 · Symbol resolution');
    expect(section).toHaveTextContent('符号决议：强定义、弱定义与重复定义');
    expect(screen.queryByTestId('symbol-resolution-table')).toBeNull();
    expect(screen.queryByTestId('sym-weak_only')).toBeNull();
    expect(screen.queryByTestId('sym-override')).toBeNull();
    expect(screen.queryByTestId('sym-duplicate')).toBeNull();
    const flow = screen.getByTestId('symbol-resolution-flow');
    expect(flow.children).toHaveLength(3);

    // Weak-only: weak.o is the sole candidate, final output calc_weak keeps WEAK and exits 11.
    const weak = screen.getByTestId('symbol-flow-weak_only');
    expect(weak).toHaveTextContent('只有弱定义');
    expect(weak).toHaveTextContent('start.o → pick_main.o → weak.o');
    expect(within(weak).getByTestId('symbol-flow-input-weak_only')).toHaveTextContent(
      'weak.o · calc_pick = WEAK',
    );
    expect(within(weak).getByTestId('symbol-flow-decision-weak_only')).toHaveTextContent(
      '弱定义被选中（无强定义）',
    );
    expect(within(weak).getByTestId('symbol-flow-output-weak_only')).toHaveTextContent(
      'calc_weak · WEAK · 退出码 11',
    );
    expect(within(weak).getByTestId('symbol-flow-check-weak_only')).toHaveTextContent(
      '✓ 决议结果与真实 calc_weak 一致',
    );

    // Strong overrides weak: strong.o wins, final output calc_strong is GLOBAL and exits 22.
    const override = screen.getByTestId('symbol-flow-override');
    expect(override).toHaveTextContent('强定义覆盖弱定义');
    expect(within(override).getByTestId('symbol-flow-input-override')).toHaveTextContent(
      'weak.o · calc_pick = WEAK',
    );
    expect(within(override).getByTestId('symbol-flow-input-override')).toHaveTextContent(
      'strong.o · calc_pick = GLOBAL',
    );
    expect(within(override).getByTestId('symbol-flow-decision-override')).toHaveTextContent(
      '强定义获胜',
    );
    expect(within(override).getByTestId('symbol-flow-decision-override')).toHaveTextContent(
      '胜出：strong.o（GLOBAL）',
    );
    expect(within(override).getByTestId('symbol-flow-output-override')).toHaveTextContent(
      'calc_strong · GLOBAL · 退出码 22',
    );
    expect(within(override).getByTestId('symbol-flow-check-override')).toHaveTextContent(
      '✓ 决议结果与真实 calc_strong 一致',
    );

    // Two strong definitions: linker fails; real ld stderr is shown in the same flow card.
    const duplicate = screen.getByTestId('symbol-flow-duplicate');
    expect(duplicate).toHaveTextContent('两个强定义');
    expect(within(duplicate).getByTestId('symbol-flow-input-duplicate')).toHaveTextContent(
      'strong.o · calc_pick = GLOBAL',
    );
    expect(within(duplicate).getByTestId('symbol-flow-input-duplicate')).toHaveTextContent(
      'strong2.o · calc_pick = GLOBAL',
    );
    expect(within(duplicate).getByTestId('symbol-flow-decision-duplicate')).toHaveTextContent(
      '多个强定义冲突',
    );
    expect(within(duplicate).getByTestId('symbol-flow-output-duplicate')).toHaveTextContent(
      '未生成可执行文件 · 退出码 1',
    );
    expect(within(duplicate).getByTestId('symbol-flow-output-duplicate')).toHaveTextContent(
      "multiple definition of `calc_pick'",
    );
    expect(within(duplicate).getByTestId('symbol-flow-check-duplicate')).toHaveTextContent(
      '✓ 与真实 ld 错误一致：multiple definition of `calc_pick`',
    );
  });

  it('demonstrates three classic relocation types as compact linked flow columns with real calc bytes', async () => {
    renderAt('/ch/04');
    await waitForLab();

    const section = screen.getByTestId('patch-section');
    expect(section).toHaveTextContent('05 · Relocation');
    expect(section).toHaveTextContent('重定位的过程：三种经典类型怎样写入字节');
    expect(section).not.toHaveTextContent('教学');
    expect(section).not.toHaveTextContent('教学决议');
    expect(screen.getByTestId('patch-summary')).toHaveTextContent('真实 calc 字节校验：8 / 8');
    expect(screen.getByTestId('relocation-flow').children).toHaveLength(3);

    // PLT32: entry cell contains only the related assembly rows; target line is highlighted.
    const plt32 = screen.getByTestId('relocation-plt32');
    expect(plt32).toHaveTextContent('R_X86_64_PLT32');
    expect(plt32).toHaveTextContent('4 B');
    const plt32Entry = within(plt32).getByTestId('relocation-entry-plt32');
    expect(plt32Entry).not.toHaveTextContent('链接前占位');
    expect(plt32Entry).toHaveTextContent('汇编片段');
    expect(plt32Entry).not.toHaveTextContent('附近汇编');
    expect(plt32Entry).not.toHaveTextContent('S 0x');
    expect(plt32Entry).toHaveTextContent('call 0x0040100f <main>');
    expect(plt32Entry).toHaveTextContent('mov edi,eax');
    expect(plt32Entry).toHaveTextContent('mov eax,0x3c');
    expect(plt32Entry).toHaveTextContent('syscall');
    const plt32Target = within(plt32).getByTestId('relocation-instruction-plt32-0');
    expect(plt32Target).toHaveAttribute('data-target', 'true');
    expect(plt32Target).toHaveClass('bg-code/10');
    expect(plt32Target.querySelectorAll('[data-target-byte="true"]')).toHaveLength(4);
    expect(plt32Target.querySelector('[data-target-byte="true"]')?.className).not.toContain('dyn');
    const plt32Formula = within(plt32).getByTestId('relocation-formula-plt32');
    expect(plt32Formula).toHaveTextContent('S + A − P');
    expect(plt32Formula).toHaveTextContent('0x0040100f + (−0x4) − 0x00401001 = 0x0000000a');
    expect(plt32Formula.querySelector('[data-part]')).toBeNull();
    expect(within(plt32).getByTestId('relocation-result-plt32')).toHaveClass('text-rodata');
    expect(within(plt32).getByTestId('relocation-result-plt32')).toHaveTextContent('0x0000000a');

    // PC32: entry lines around main.o calc_accumulator; target instruction in the middle.
    const pc32 = screen.getByTestId('relocation-pc32');
    expect(pc32).toHaveTextContent('R_X86_64_PC32');
    const pc32Entry = within(pc32).getByTestId('relocation-entry-pc32');
    expect(pc32Entry).toHaveTextContent('mov eax,DWORD PTR [rbp-0x8]');
    expect(pc32Entry).toHaveTextContent('mov DWORD PTR [rip+0x1fe0],eax');
    expect(pc32Entry).toHaveTextContent('calc_accumulator');
    expect(pc32Entry).toHaveTextContent('mov rax,QWORD PTR [rip+0x1fc9]');
    expect(pc32Entry).toHaveTextContent('movzx eax,BYTE PTR [rax]');
    const pc32Target = within(pc32).getByTestId('relocation-instruction-pc32-1');
    expect(pc32Target).toHaveAttribute('data-target', 'true');
    expect(pc32Target).toHaveClass('bg-code/10');
    expect(pc32Target.querySelectorAll('[data-target-byte="true"]')).toHaveLength(4);
    const pc32Formula = within(pc32).getByTestId('relocation-formula-pc32');
    expect(pc32Formula).toHaveTextContent('S + A − P');
    expect(pc32Formula).toHaveTextContent('0x00403028 + (−0x4) − 0x00401044 = 0x00001fe0');
    expect(pc32Formula.querySelector('[data-part]')).toBeNull();
    expect(within(pc32).getByTestId('relocation-result-pc32')).toHaveClass('text-rodata');

    // R_X86_64_64: .data .quad slots, first slot highlighted, 8-byte absolute write.
    const abs64 = screen.getByTestId('relocation-abs64');
    expect(abs64).toHaveTextContent('R_X86_64_64');
    const abs64Entry = within(abs64).getByTestId('relocation-entry-abs64');
    expect(abs64Entry).toHaveTextContent('.quad 0x00402000');
    expect(abs64Entry).toHaveTextContent('.quad 0x00402005');
    expect(abs64Entry).toHaveTextContent('.quad 0x00402009');
    const abs64Target = within(abs64).getByTestId('relocation-instruction-abs64-0');
    expect(abs64Target).toHaveAttribute('data-target', 'true');
    expect(abs64Target).toHaveClass('bg-data/10');
    expect(abs64Target.querySelectorAll('[data-target-byte="true"]')).toHaveLength(8);
    expect(abs64Target.querySelector('[data-target-byte="true"]')?.className).not.toContain('dyn');
    const abs64Formula = within(abs64).getByTestId('relocation-formula-abs64');
    expect(abs64Formula).toHaveTextContent('S + A');
    expect(abs64Formula).toHaveTextContent('0x00402000 + +0x0 = 0x00402000');
    expect(abs64Formula.querySelector('[data-part]')).toBeNull();
    expect(within(abs64).getByTestId('relocation-result-abs64')).toHaveClass('text-rodata');

    // Output block is removed; only 汇编片段 + 代入公式 remain, both inside bordered panels.
    expect(screen.queryByTestId('relocation-output-plt32')).toBeNull();
    expect(screen.queryByTestId('relocation-bytes-plt32')).toBeNull();
    expect(plt32Entry).toHaveClass('border');
    expect(plt32Formula).toHaveClass('border');

    // Old interactive patch bench and extra description boxes are gone.
    expect(screen.queryByTestId('patch-detail')).toBeNull();
    expect(screen.queryByTestId('apply-patch')).toBeNull();
    expect(screen.queryByTestId('apply-all-patches')).toBeNull();
    expect(screen.queryByTestId('relocation-placeholder-plt32')).toBeNull();
    expect(screen.queryByTestId('relocation-context-plt32')).toBeNull();
  });

  it('frames the chapter with overview, module puzzle, source-to-ELF, symbol flows, patches and wrap-up into chapter 5', async () => {
    renderAt('/ch/04');
    await waitForLab();

    // 01 Overview: bridge from chapter 3 + real calc pipeline + output ELF placements.
    const overview = screen.getByTestId('link-overview');
    expect(overview).toHaveTextContent('01 · Overview');
    const bridge = within(overview).getByTestId('overview-bridge');
    expect(bridge).toHaveTextContent('承接第 3 章');
    expect(bridge).toHaveTextContent('不是重新链接第 3 章的');
    expect(bridge).toHaveTextContent('pipeline.o');
    expect(within(overview).getByTestId('overview-ch03-link')).toHaveAttribute('href', '/ch/03');
    expect(within(overview).getByTestId('overview-ch02-link')).toHaveAttribute('href', '/ch/02');

    const calcFacts = within(overview).getByTestId('overview-calc-facts');
    expect(calcFacts).toHaveTextContent('12136 B');
    expect(calcFacts).toHaveTextContent('ET_EXEC');
    expect(calcFacts).toHaveTextContent('0x00401000');
    expect(calcFacts).toHaveTextContent('4 个 PT_LOAD');
    expect(calcFacts).toHaveTextContent('运行退出码 126');
    expect(calcFacts).toHaveTextContent('filesz 0x18');
    expect(calcFacts).toHaveTextContent('memsz 0x20');
    expect(within(overview).getByTestId('overview-read')).toHaveTextContent('.rela.*');
    expect(within(overview).getByTestId('overview-write')).toHaveTextContent('e_entry');

    expect(within(overview).queryByTestId('overview-output-sections')).toBeNull();
    expect(overview).not.toHaveTextContent('输出 ELF 里的落点');
    expect(overview).not.toHaveTextContent('教学布局：4 个符号地址一致');

    // 02 模块拼图：一张静态拼接流程，覆盖模块、决议、合并节与输出，不分步演示。
    expect(screen.queryByTestId('archive-result')).toBeNull();
    expect(screen.queryByText('输入顺序与 libcalc.a：链接器只看“此刻谁还没定义”')).toBeNull();
    const puzzle = screen.getByTestId('module-puzzle');
    expect(puzzle).toHaveTextContent('02 · Module puzzle');
    expect(puzzle).toHaveTextContent('一张拼接流程：多个 .o / .a 怎样变成可执行 calc');
    expect(puzzle).not.toHaveTextContent('第 1 / 4 步');
    expect(puzzle.querySelector('[data-testid^="link-puzzle-step-"]')).toBeNull();
    expect(screen.queryByTestId('link-walkthrough-play')).toBeNull();
    expect(screen.queryByTestId('link-walkthrough-reset')).toBeNull();

    expect(within(puzzle).getByTestId('puzzle-module-start-o')).toHaveTextContent('_start');
    expect(
      within(puzzle)
        .getByTestId('puzzle-module-start-o')
        .querySelector('[data-testid="module-piece-start-text"]'),
    ).toBeInTheDocument();
    expect(within(puzzle).getByTestId('puzzle-module-main-o')).toHaveTextContent('main');
    expect(
      within(puzzle)
        .getByTestId('puzzle-module-main-o')
        .querySelector('[data-testid="module-piece-main-rodata"]'),
    ).toBeInTheDocument();
    expect(
      within(puzzle)
        .getByTestId('puzzle-module-main-o')
        .querySelector('[data-testid="module-piece-main-data"]'),
    ).toBeInTheDocument();
    expect(
      within(puzzle)
        .getByTestId('puzzle-module-main-o')
        .querySelector('[data-testid="module-piece-main-bss"]'),
    ).toBeInTheDocument();
    expect(within(puzzle).getByTestId('puzzle-module-add-o')).toHaveTextContent('calc_add');
    expect(
      within(puzzle)
        .getByTestId('puzzle-module-add-o')
        .querySelector('[data-testid="module-piece-add-text"]'),
    ).toBeInTheDocument();
    expect(within(puzzle).getByTestId('puzzle-module-libcalc-a')).toHaveTextContent('libcalc.a');
    expect(within(puzzle).getByTestId('puzzle-module-mul-o')).toHaveAttribute(
      'data-extracted',
      'true',
    );
    expect(
      within(puzzle)
        .getByTestId('puzzle-module-mul-o')
        .querySelector('[data-testid="module-piece-mul-text"]'),
    ).toBeInTheDocument();
    expect(within(puzzle).getByTestId('puzzle-module-log-o')).toHaveAttribute(
      'data-skipped',
      'true',
    );
    expect(within(puzzle).getByTestId('puzzle-module-log-o')).toHaveTextContent('未进入输出 calc');

    const resolution = screen.getByTestId('puzzle-resolution');
    expect(resolution).toHaveTextContent('_start ← start.o');
    expect(resolution).toHaveTextContent('main ← main.o');
    expect(resolution).toHaveTextContent('calc_add ← add.o');
    expect(resolution).toHaveTextContent('calc_mul ← mul.o');
    expect(resolution).toHaveTextContent('calc_accumulator ← main.o');

    expect(screen.getByTestId('puzzle-merge-text')).toHaveTextContent('0x00401000 · 0xaf');
    expect(screen.getByTestId('puzzle-merge-text')).toHaveTextContent('start.o · _start');
    expect(screen.getByTestId('puzzle-merge-text')).toHaveTextContent('add.o · calc_add');
    expect(screen.getByTestId('puzzle-merge-text')).toHaveTextContent('mul.o · calc_mul');
    expect(screen.getByTestId('puzzle-merge-data')).toHaveTextContent('0x00403010 · 0x18');
    expect(screen.getByTestId('puzzle-relocations')).toHaveTextContent('8 条可写重定位');
    expect(screen.getByTestId('puzzle-relocations')).toHaveTextContent('真实字节 8 / 8 一致');
    expect(screen.getByTestId('puzzle-relocations')).toHaveTextContent('教学布局 6 / 8 一致');
    expect(screen.getByTestId('puzzle-relocations')).toHaveTextContent('0a 00 00 00');
    expect(screen.getByTestId('puzzle-relocations')).toHaveTextContent('e0 1f 00 00');

    expect(
      within(screen.getByTestId('puzzle-slot-text')).getByTestId('puzzle-piece-start-text'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('puzzle-slot-text')).getByTestId('puzzle-piece-main-text'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('puzzle-slot-text')).getByTestId('puzzle-piece-add-text'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('puzzle-slot-text')).getByTestId('puzzle-piece-mul-text'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('puzzle-slot-rodata')).getByTestId('puzzle-piece-main-rodata'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('puzzle-slot-data')).getByTestId('puzzle-piece-main-data'),
    ).toBeInTheDocument();
    expect(
      within(screen.getByTestId('puzzle-slot-bss')).getByTestId('puzzle-piece-main-bss'),
    ).toBeInTheDocument();
    const puzzleFinal = screen.getByTestId('puzzle-output-final');
    expect(puzzleFinal).toHaveTextContent('calc 12136 B');
    expect(puzzleFinal).toHaveTextContent('e_entry 0x00401000');
    expect(screen.getByTestId('puzzle-output')).toHaveTextContent('4 个 PT_LOAD');
    expect(puzzleFinal).toHaveTextContent('退出码 126');
    expect(screen.getByTestId('module-puzzle-note')).toHaveTextContent('03 · Source to ELF');

    // 03 源码到 ELF: four-column detail follows the module puzzle.
    const lineageSection = screen.getByTestId('calc-lineage-section');
    expect(lineageSection).toHaveTextContent('03 · Source to ELF');
    expect(lineageSection).toHaveTextContent('源码到 ELF：calc 静态链接四栏对照');
    expect(within(lineageSection).getByTestId('calc-lineage-summary')).toHaveTextContent(
      '8 条可写重定位 · 真实 8 / 8 · 教学 6 / 8',
    );
    const lineage = within(lineageSection).getByTestId('calc-lineage-workbench');
    expect(lineage).toHaveTextContent('源码与输入对象');
    expect(lineage).toHaveTextContent('归档与符号决议');
    expect(lineage).toHaveTextContent('合并输入节与布局');
    expect(lineage).toHaveTextContent('应用重定位');
    expect(lineage).toHaveTextContent('src/calc/main.c');

    // 04 强 / 弱符号：三列并列流程图；05 重定位；旧布局实验区与数据边界已删除。
    const symbolSection = screen.getByTestId('symbol-resolution');
    expect(symbolSection).toHaveTextContent('04 · Symbol resolution');
    expect(screen.getByTestId('symbol-resolution-flow').children).toHaveLength(3);
    expect(screen.queryByTestId('layout-compare')).toBeNull();
    expect(screen.queryByTestId('link-boundary')).toBeNull();
    const patchSection = screen.getByTestId('patch-section');
    expect(patchSection).toHaveTextContent('05 · Relocation');
    expect(within(patchSection).getByTestId('patch-summary')).toHaveTextContent('8 / 8');

    // 06 Wrap-up: concise symbol-resolution + relocation recap and next-chapter CTA.
    const summary = screen.getByTestId('chapter-summary');
    expect(summary).toHaveTextContent('06 · Wrap-up');
    expect(summary).toHaveTextContent('小结：符号决议与重定位');
    const summarySymbol = within(summary).getByTestId('summary-symbol');
    expect(summarySymbol).toHaveTextContent('强定义覆盖弱定义');
    expect(summarySymbol).toHaveTextContent('calc_strong 退出码 22');
    expect(summarySymbol).toHaveTextContent('calc_weak 退出码 11');
    expect(summarySymbol).toHaveTextContent('multiple definition of `calc_pick`');
    const summaryRelocation = within(summary).getByTestId('summary-relocation');
    expect(summaryRelocation).toHaveTextContent('S + A − P');
    expect(summaryRelocation).toHaveTextContent('S + A');
    expect(summaryRelocation).toHaveTextContent('8 / 8 一致');
    expect(summaryRelocation).toHaveTextContent('0a 00 00 00');
    expect(summaryRelocation).toHaveTextContent('e0 1f 00 00');
    expect(within(summary).queryByTestId('summary-placement')).toBeNull();
    expect(within(summary).queryByTestId('summary-checklist')).toBeNull();
    expect(summary).not.toHaveTextContent('输出 ELF 里的落点');
    expect(summary).not.toHaveTextContent('教学');
    const cta = screen.getByTestId('summary-to-ch05');
    expect(cta).toHaveAttribute('href', '/ch/05');
    expect(cta).toHaveTextContent('下一章：链接控制脚本 · 谁决定地址与布局');
  });

  it('links calc source lines through input objects, symbol resolution, layout and patched bytes', async () => {
    renderAt('/ch/04');
    await waitForLab();

    const workbench = screen.getByTestId('calc-lineage-workbench');
    expect(workbench).toHaveTextContent('src/calc/main.c');
    expect(workbench).toHaveTextContent('int main(void)');
    expect(workbench).toHaveTextContent('names[3] 与 "zero" / "one" / "two"');
    expect(el('[data-calc-source-line="4"]')).toHaveAttribute('data-active', 'true');
    expect(el('[data-calc-source-line="4"]')).toHaveAttribute('data-calc-item', 'names');

    const resolveCol = within(workbench).getByTestId('lineage-col-resolve');
    expect(resolveCol).toHaveTextContent('ar · libcalc.a');
    expect(resolveCol).toHaveTextContent('archive—（直接输入对象）');
    expect(resolveCol).toHaveTextContent('actiondirect');
    expect(resolveCol).toHaveTextContent('Elf64_Sym · calc/main.o');
    expect(resolveCol).toHaveTextContent('st_namenames');
    expect(resolveCol).toHaveTextContent('st_info0x11（GLOBAL OBJECT）');
    expect(resolveCol).toHaveTextContent('st_shndx.data #3');
    expect(resolveCol).toHaveTextContent('st_size0x18（24 B）');
    expect(resolveCol).toHaveTextContent('Elf64_Sym · calc/.symtab');
    expect(resolveCol).toHaveTextContent('st_shndx.data #4');
    expect(resolveCol).toHaveTextContent('st_value0x00403010');
    expect(resolveCol).toHaveTextContent('defined_incalc/main.o');
    expect(resolveCol).toHaveTextContent('reloc_frommain.o');

    const layoutCol = within(workbench).getByTestId('lineage-col-layout');
    const outputCol = within(workbench).getByTestId('lineage-col-output');
    expect(layoutCol).toHaveTextContent('Elf64_Shdr · .data');
    expect(layoutCol).toHaveTextContent('教学 0x00403000 · Δ +0x10');
    expect(layoutCol).toHaveTextContent('sh_typeSHT_PROGBITS（1）');
    expect(layoutCol).toHaveTextContent('sh_flags0x3 · WRITE | ALLOC');
    expect(layoutCol).toHaveTextContent('sh_addr0x00403010');
    expect(layoutCol).toHaveTextContent('sh_offset0x00002010');
    expect(layoutCol).toHaveTextContent('sh_size0x00000018（24 B）');
    expect(layoutCol).toHaveTextContent('Elf64_Phdr · PT_LOAD[3]');
    expect(layoutCol).toHaveTextContent('p_filesz0x00000018（24 B）');
    expect(layoutCol).toHaveTextContent('p_memsz0x00000020（32 B）');
    expect(layoutCol).toHaveTextContent('p_flags0x6 · RW');
    expect(layoutCol).toHaveTextContent('Elf64_Shdr · .rodata');
    expect(layoutCol).toHaveTextContent('calc.map · main.o @ +0x0 · 0x18（24 B）');
    expect(layoutCol).toHaveTextContent('calc.map · main.o @ +0x0 · 0xd（13 B）');

    // No numbered arrows: relations are shown by nested ELF blocks and shared section accents.
    expect(workbench.querySelector('[data-testid^="lineage-col-arrow-"]')).toBeNull();
    expect(workbench.querySelector('[data-struct-arrow]')).toBeNull();
    expect(within(layoutCol).getByTestId('layout-shdr-data')).toHaveClass('border-l-data/70');
    expect(within(outputCol).getByTestId('output-bytes')).toHaveClass('border-l-data/70');
    expect(within(outputCol).getByTestId('output-rela-0')).toHaveClass('border-l-data/70');
    expect(within(outputCol).getByTestId('output-rela-0')).toHaveTextContent(
      'R_X86_64_64 · 目标 .data',
    );

    expect(outputCol).toHaveTextContent('calc .data · names');
    expect(outputCol).toHaveTextContent('file_offset 0x00002010');
    expect(outputCol).toHaveTextContent('st_value0x00403010');
    expect(outputCol).toHaveTextContent('Elf64_Rela · .rela.data[0]');
    expect(outputCol).toHaveTextContent('r_offset0x00000000 · P 0x00403010');
    expect(outputCol).toHaveTextContent('r_info0x0000000300000001 → #3 .rodata R_X86_64_64');
    expect(outputCol).toHaveTextContent('placeholder00 00 00 00 00 00 00 00');
    expect(outputCol).toHaveTextContent('teaching00 20 40 00 00 00 00 00');
    expect(outputCol).toHaveTextContent('real00 20 40 00 00 00 00 00 ✓');
    expect(outputCol).toHaveTextContent('r_addend + 0x5');
    expect(outputCol).toHaveTextContent('r_offset0x00000008 · P 0x00403018');

    // Clicking a mapped source line (calc_accumulator) updates all four columns.
    fireEvent.click(el('[data-calc-source-line="10"]'));
    expect(el('[data-calc-source-line="10"]')).toHaveAttribute('data-active', 'true');
    expect(workbench).toHaveTextContent('calc_accumulator');
    expect(resolveCol).toHaveTextContent('Elf64_Sym · calc/main.o');
    expect(resolveCol).toHaveTextContent('st_shndx.bss #5');
    expect(resolveCol).toHaveTextContent('st_value0x00403028');
    expect(layoutCol).toHaveTextContent('Elf64_Shdr · .bss');
    expect(layoutCol).toHaveTextContent('教学 0x00403018 · Δ +0x10');
    expect(layoutCol).toHaveTextContent('sh_typeSHT_NOBITS（8）');
    expect(layoutCol).toHaveTextContent('sh_size0x00000008（8 B）');
    expect(layoutCol).toHaveTextContent('calc.map · main.o @ +0x0 · 0x4（4 B）');
    expect(outputCol).toHaveTextContent('calc .bss · calc_accumulator');
    expect(outputCol).toHaveTextContent('sh_typeSHT_NOBITS');
    expect(outputCol).toHaveTextContent('—（仅在内存清零，无文件字节）');
    expect(outputCol).toHaveTextContent('Elf64_Rela · .rela.text[2]');
    expect(outputCol).toHaveTextContent('r_offset0x00000035 · P 0x00401044');
    expect(outputCol).toHaveTextContent(
      'r_info0x0000000b00000002 → #11 calc_accumulator R_X86_64_PC32',
    );
    expect(outputCol).toHaveTextContent('R_X86_64_PC32 · 目标 .text');
    expect(within(outputCol).getByTestId('output-bytes')).toHaveClass('border-l-bss/70');
    expect(within(outputCol).getByTestId('output-rela-2')).toHaveClass('border-l-code/70');
    expect(outputCol).toHaveTextContent('r_addend − 0x4');
    expect(outputCol).toHaveTextContent('teachingd0 1f 00 00');
    expect(outputCol).toHaveTextContent('reale0 1f 00 00（Δ +0x10）');

    // File tabs switch source and keep the other three columns in sync.
    fireEvent.click(within(workbench).getByRole('button', { name: 'start.S' }));
    expect(workbench).toHaveTextContent('.globl _start');
    expect(resolveCol).toHaveTextContent('st_name_start');
    expect(resolveCol).toHaveTextContent('st_info0x12（GLOBAL FUNC）');
    expect(resolveCol).toHaveTextContent('st_shndx.text #2');
    expect(resolveCol).toHaveTextContent('st_value0x00401000');
    expect(resolveCol).toHaveTextContent('reloc_frome_entry');
    expect(outputCol).toHaveTextContent('calc .text · _start');
    expect(outputCol).toHaveTextContent('file_offset 0x00001000');
    expect(outputCol).toHaveTextContent('Elf64_Rela · .rela.text[0]');
    expect(outputCol).toHaveTextContent('r_info0x0000000800000004 → #8 main R_X86_64_PLT32');
    expect(outputCol).toHaveTextContent('teaching0a 00 00 00');
    expect(outputCol).toHaveTextContent('real0a 00 00 00 ✓');

    fireEvent.click(within(workbench).getByRole('button', { name: 'add.c' }));
    expect(workbench).toHaveTextContent('calc_add');
    expect(resolveCol).toHaveTextContent('defined_incalc/add.o');
    expect(resolveCol).toHaveTextContent('reloc_frommain.o');
    expect(layoutCol).toHaveTextContent('Elf64_Shdr · .text');
    expect(layoutCol).toHaveTextContent('sh_addr0x00401000');
    expect(layoutCol).toHaveTextContent('sh_size0x000000af（175 B）');
    expect(layoutCol).toHaveTextContent('Elf64_Phdr · PT_LOAD[1]');
    expect(layoutCol).toHaveTextContent('calc.map · add.o @ +0x62 · 0x18（24 B）');
    expect(outputCol).toHaveTextContent('calc .text · calc_add');
    expect(outputCol).toHaveTextContent('file_offset 0x00001062');

    fireEvent.click(within(workbench).getByRole('button', { name: 'mul.c' }));
    expect(workbench).toHaveTextContent('calc_mul');
    expect(resolveCol).toHaveTextContent('archivecalc/libcalc.a');
    expect(resolveCol).toHaveTextContent('membermul.o');
    expect(resolveCol).toHaveTextContent('actionextracted');
    expect(resolveCol).toHaveTextContent('satisfiescalc_mul');
    expect(resolveCol).toHaveTextContent('referenced_bymain.o');
    expect(resolveCol).toHaveTextContent('defined_incalc/mul.o');
    expect(layoutCol).toHaveTextContent('calc.map · mul.o @ +0x7a · 0x35（53 B）');
    expect(layoutCol).toHaveTextContent('libcalc.a');
    expect(outputCol).toHaveTextContent('calc .text · calc_mul');
    expect(outputCol).toHaveTextContent('file_offset 0x0000107a');

    fireEvent.click(within(workbench).getByRole('button', { name: 'log.c' }));
    expect(workbench).toHaveTextContent('calc_checksum');
    expect(resolveCol).toHaveTextContent('archivecalc/libcalc.a');
    expect(resolveCol).toHaveTextContent('memberlog.o');
    expect(resolveCol).toHaveTextContent('actionskipped');
    expect(resolveCol).toHaveTextContent('unusedcalc_log_tag / calc_checksum');
    expect(resolveCol).toHaveTextContent('st_namecalc_log_tag / calc_checksum');
    expect(resolveCol).toHaveTextContent('st_info0x11（GLOBAL OBJECT） / 0x12（GLOBAL FUNC）');
    expect(resolveCol).toHaveTextContent('link_status未进入 calc（归档成员未抽取）');
    expect(layoutCol).toHaveTextContent('Elf64_Shdr · —');
    expect(layoutCol).toHaveTextContent('sh_name—（归档跳过，未合并）');
    expect(layoutCol).toHaveTextContent('link_statuslibcalc.a(log.o) skipped');
    expect(outputCol).toHaveTextContent('calc 输出 · —');
    expect(outputCol).toHaveTextContent('未进入 calc（归档成员未抽取）');
    expect(outputCol).toHaveTextContent('Elf64_Rela · 0 条');
    expect(outputCol).not.toHaveTextContent('R_X86_64_64');
    expect(workbench.querySelector('[data-testid^="lineage-col-arrow-"]')).toBeNull();
    expect(workbench.querySelector('[data-struct-arrow]')).toBeNull();
  });
});
