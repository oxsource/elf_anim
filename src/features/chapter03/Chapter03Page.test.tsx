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

beforeEach(() => {
  window.localStorage.clear();
  resetSamplesCache();
  vi.stubGlobal('fetch', createSampleFetch());
});

afterEach(() => {
  vi.unstubAllGlobals();
  resetSamplesCache();
});

describe('Chapter 03 · compile pipeline viewer', () => {
  it('replays real .i/.s/.o artifacts and links source lines to instructions and relocations', async () => {
    renderAt('/ch/03');
    await screen.findByTestId('pipeline-columns', {}, { timeout: 5000 });
    expect(screen.getByText('真实产物回放')).toBeInTheDocument();
    expect(screen.getByText('不在浏览器里编译 C')).toBeInTheDocument();

    // All four columns are present and fed by real files.
    expect(screen.getByTestId('col-source')).toHaveTextContent('pipeline.c');
    expect(screen.getByTestId('col-preprocessed')).toHaveTextContent('pipeline.i');
    expect(screen.getByTestId('col-assembly')).toHaveTextContent('pipeline_O0.s');
    expect(screen.getByTestId('col-object')).toHaveTextContent('pipeline_O0.o');

    // Default selected line L20: macro expansion SCALE/BONUS → 3/5 in .i and data-line highlight in .o.
    expect(el('[data-source-row="20"]')).toHaveAttribute('data-classification', 'expanded');
    expect(el('[data-source-row="1"]')).toHaveAttribute('data-classification', 'directive');
    expect(screen.getByTestId('preprocess-transform')).toHaveTextContent('return value * 3 + 5;');
    expect(el('[data-preprocessed-row="20"]')).toHaveTextContent('return value * 3 + 5;');
    expect(el('[data-preprocessed-row="20"]')).toHaveAttribute('data-classification', 'expanded');

    // O0 .o column shows real symbols, relocations and placeholder zero bytes.
    const objectCol = screen.getByTestId('col-object');
    expect(objectCol).toHaveTextContent('helper · 25 B');
    expect(objectCol).toHaveTextContent('R_X86_64_PC32');
    expect(objectCol).toHaveTextContent('global_seed');
    expect(objectCol).toHaveTextContent('R_X86_64_PLT32');
    expect(objectCol).toHaveTextContent('compute');
    expect(objectCol).toHaveTextContent('占位 00 00 00 00');
    expect(within(objectCol).getAllByText('00').length).toBeGreaterThanOrEqual(4);

    // Clicking the `mov edx, DWORD PTR global_seed[rip]` instruction shows its bytes and PC32 relocation.
    const relocInstruction = Array.from(
      document.querySelectorAll<HTMLElement>('[data-disasm-reloc]'),
    ).find((row) => row.textContent?.includes('global_seed'));
    if (!relocInstruction) throw new Error('missing global_seed relocation row');
    const disasmButton = relocInstruction.previousElementSibling as HTMLButtonElement;
    fireEvent.click(disasmButton);
    expect(disasmButton).toHaveAttribute('data-active', 'true');
    const detail = screen.getByTestId('instruction-detail');
    expect(detail).toHaveTextContent('R_X86_64_PC32 · global_seed − 0x4');
    expect(detail).toHaveTextContent('8b 15 00 00 00 00');
    expect(detail).toHaveTextContent('源码 L26');
    expect(el('[data-source-row="26"]')).toHaveAttribute('data-active', 'true');

    // The twin instruction in the .s column is selected too (call/pair mapping).
    const activeAsm = document.querySelectorAll('[data-asm-line][data-active="true"]');
    expect(activeAsm).toHaveLength(1);
    expect(activeAsm[0]).toHaveAttribute('data-source-line', '26');

    // Clicking a C line clears the single-instruction lock and highlights all related instructions.
    fireEvent.click(el('[data-source-row="25"]'));
    expect(el('[data-source-row="25"]')).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('instruction-detail')).toHaveTextContent('点击左侧 .s 指令');
    expect(document.querySelectorAll('[data-asm-line][data-related="true"]').length).toBeGreaterThan(2);
    expect(document.querySelectorAll('[data-disasm-index][data-related="true"]').length).toBeGreaterThan(2);

    // Switching to -O2 swaps assembly/object columns and shows inlining / .text.startup facts.
    fireEvent.click(el('[data-opt="O2"]'));
    expect(screen.getByTestId('col-assembly')).toHaveTextContent('pipeline_O2.s');
    expect(screen.getByTestId('col-object')).toHaveTextContent('pipeline_O2.o');
    expect(screen.getByTestId('col-object')).toHaveTextContent('.text.startup');
    expect(screen.getByTestId('col-object')).toHaveTextContent('inl helper');
    expect(screen.getByTestId('col-object')).not.toHaveTextContent('R_X86_64_PLT32');
    expect(screen.getByTestId('compare-O2')).toHaveTextContent('compute · .text');
    expect(screen.getByTestId('compare-O2')).toHaveTextContent('内联上下文：helper / compute');
    expect(screen.getByTestId('compare-O0')).toHaveTextContent('helper · .text');
  });

  it('can reveal raw linemarkers and debug assembly directives', async () => {
    renderAt('/ch/03');
    await screen.findByTestId('pipeline-columns', {}, { timeout: 5000 });

    expect(document.querySelector('[data-linemarker]')).toBeNull();
    fireEvent.click(screen.getByTestId('toggle-raw-preprocessed'));
    expect(document.querySelector('[data-linemarker]')).not.toBeNull();
    expect(screen.getByTestId('col-preprocessed')).toHaveTextContent('# 1 "public/samples/src/pipeline/pipeline.c"');

    expect(screen.getByTestId('col-assembly')).toHaveTextContent('已折叠');
    fireEvent.click(screen.getByTestId('toggle-debug-asm'));
    expect(screen.getByTestId('col-assembly')).toHaveTextContent('.debug_info');
    expect(screen.getByTestId('col-assembly')).not.toHaveTextContent('已折叠');
  });

  it('frames the chapter with overview, walkthrough, comparison, boundary and wrap-up into chapter 4', async () => {
    renderAt('/ch/03');
    await screen.findByTestId('pipeline-columns', {}, { timeout: 5000 });

    // 01 Overview: bridge from chapter 2 + pipeline stages + real ELF placements.
    const overview = screen.getByTestId('pipeline-overview');
    expect(overview).toHaveTextContent('01 · Overview');
    expect(within(overview).getByTestId('overview-bridge')).toHaveTextContent('承接第 2 章');
    expect(within(overview).getByTestId('overview-bridge')).toHaveTextContent('R_X86_64_PC32');
    expect(within(overview).getByTestId('overview-ch02-link')).toHaveAttribute(
      'href',
      '/ch/02?artifact=pipeline%2Fpipeline_O0.o',
    );
    const stages = within(overview).getByTestId('pipeline-stages');
    expect(stages).toHaveTextContent('预处理');
    expect(stages).toHaveTextContent('gcc -E');
    expect(stages).toHaveTextContent('编译');
    expect(stages).toHaveTextContent('gcc -S');
    expect(stages).toHaveTextContent('汇编');
    expect(stages).toHaveTextContent('gcc -c');
    expect(stages).toHaveTextContent('链接');
    expect(stages).toHaveTextContent('本章不执行');
    expect(within(overview).getByTestId('overview-et-rel')).toHaveTextContent('ET_REL');
    expect(within(overview).getByTestId('overview-et-rel')).toHaveTextContent('e_phnum = 0');
    expect(within(overview).getByTestId('overview-et-rel')).toHaveTextContent('22 个有效节');

    const placement = within(overview).getByTestId('elf-placement');
    expect(within(placement).getByTestId('placement-text')).toHaveTextContent('148 B');
    expect(within(placement).getByTestId('placement-text')).toHaveTextContent(
      'helper @ 节内 0x0 · 25 B · compute @ 节内 0x19 · 61 B · main @ 节内 0x56 · 62 B',
    );
    expect(within(placement).getByTestId('placement-rodata')).toHaveTextContent('banner');
    expect(within(placement).getByTestId('placement-rodata')).toHaveTextContent('14 B');
    expect(within(placement).getByTestId('placement-rodata')).toHaveTextContent(
      '70 69 70 65 6c 69 6e 65 20 64 65 6d 6f 00',
    );
    expect(within(placement).getByTestId('placement-data')).toHaveTextContent('global_seed');
    expect(within(placement).getByTestId('placement-data')).toHaveTextContent('4 B');
    expect(within(placement).getByTestId('placement-data')).toHaveTextContent('07 00 00 00');
    expect(within(placement).getByTestId('placement-bss')).toHaveTextContent('0 B');
    expect(within(placement).getByTestId('placement-bss')).toHaveTextContent('SHT_NOBITS');
    expect(within(placement).getByTestId('placement-symtab')).toHaveTextContent('360 + 51 B');
    expect(within(placement).getByTestId('placement-rela')).toHaveTextContent(
      'R_X86_64_PC32 global_seed − 0x4 @ 0x47',
    );
    expect(within(placement).getByTestId('placement-rela')).toHaveTextContent(
      'R_X86_64_PLT32 compute − 0x4 @ 0x78',
    );
    expect(within(placement).getByTestId('placement-debug')).toHaveTextContent('不进入进程内存');

    // 02 Walkthrough: six steps with real data, syncing selection into the workbench.
    const walkthrough = screen.getByTestId('compile-walkthrough');
    expect(walkthrough).toHaveTextContent('02 · 逐行走查');
    expect(screen.getByTestId('compile-walkthrough-step')).toHaveTextContent('第 1 / 6 步');
    expect(screen.getByTestId('walkthrough-source-text')).toHaveTextContent('return value * SCALE + BONUS;');
    const stepGroup = within(walkthrough).getByRole('group', { name: '编译流水线走查步骤' });
    const clickStep = (pattern: RegExp) => {
      fireEvent.click(within(stepGroup).getByRole('button', { name: pattern }));
    };

    clickStep(/^2\. \.i$/);
    expect(screen.getByTestId('compile-walkthrough-step')).toHaveTextContent('第 2 / 6 步');
    expect(screen.getByTestId('walkthrough-i-line')).toHaveTextContent('return value * 3 + 5;');
    expect(screen.getByTestId('compile-walkthrough-step')).toHaveTextContent('586 B');

    clickStep(/^3\. \.s$/);
    expect(screen.getByTestId('walkthrough-asm-lines')).toHaveTextContent('mov edx, DWORD PTR [rbp-4]');
    expect(screen.getByTestId('walkthrough-asm-lines')).toHaveTextContent('add eax, 5');
    expect(screen.getByTestId('compile-walkthrough-step')).toHaveTextContent('.loc 1 20');

    clickStep(/^4\. \.o$/);
    expect(screen.getByTestId('walkthrough-o-bytes')).toHaveTextContent('8b 55 fc');
    expect(screen.getByTestId('walkthrough-o-bytes')).toHaveTextContent('83 c0 05');
    expect(screen.getByTestId('walkthrough-helper-symbol')).toHaveTextContent('helper @ 节内 0x0 · 25 B');
    expect(screen.getByTestId('walkthrough-et-rel')).toHaveTextContent('ET_REL');
    expect(el('[data-source-row="20"]')).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('instruction-detail')).toHaveTextContent('8b 55 fc');
    expect(document.querySelectorAll('[data-asm-line][data-active="true"]')).toHaveLength(1);

    clickStep(/^5\. 数据$/);
    expect(screen.getByTestId('walkthrough-rodata')).toHaveTextContent('banner @ 节内 0x0');
    expect(screen.getByTestId('walkthrough-rodata')).toHaveTextContent(
      '70 69 70 65 6c 69 6e 65 20 64 65 6d 6f 00',
    );
    expect(screen.getByTestId('walkthrough-data')).toHaveTextContent('global_seed @ 节内 0x0');
    expect(screen.getByTestId('walkthrough-data')).toHaveTextContent('07 00 00 00');
    expect(screen.getByTestId('walkthrough-bss')).toHaveTextContent('SHT_NOBITS');
    expect(screen.getByTestId('walkthrough-symtab')).toHaveTextContent('banner → .rodata');
    expect(el('[data-source-row="15"]')).toHaveAttribute('data-active', 'true');

    clickStep(/^6\. 重定位$/);
    expect(screen.getByTestId('walkthrough-reloc-pc32')).toHaveTextContent('R_X86_64_PC32');
    expect(screen.getByTestId('walkthrough-reloc-pc32')).toHaveTextContent('global_seed');
    expect(screen.getByTestId('walkthrough-reloc-pc32')).toHaveTextContent('0x47');
    expect(screen.getByTestId('walkthrough-reloc-plt32')).toHaveTextContent('R_X86_64_PLT32');
    expect(screen.getByTestId('walkthrough-reloc-plt32')).toHaveTextContent('compute');
    expect(screen.getByTestId('walkthrough-reloc-plt32')).toHaveTextContent('0x78');
    expect(screen.getByTestId('walkthrough-call-helper')).toHaveTextContent('e8 cc ff ff ff');
    expect(screen.getByTestId('walkthrough-call-helper')).toHaveTextContent('不需要重定位');
    expect(el('[data-source-row="26"]')).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('instruction-detail')).toHaveTextContent('R_X86_64_PC32 · global_seed − 0x4');
    expect(screen.getByTestId('instruction-detail')).toHaveTextContent('8b 15 00 00 00 00');

    // 04 Compare: real facts including relocation-type change and .s line-count caveat.
    expect(screen.getByTestId('compare-facts')).toHaveTextContent(
      'R_X86_64_PC32 → global_seed − 0x4 × 2',
    );
    expect(screen.getByTestId('compare-facts')).toHaveTextContent('call compute 的 PLT32 消失');
    expect(screen.getByTestId('compare-s-line-note')).toHaveTextContent('605 行 / 8877 B');
    expect(screen.getByTestId('compare-s-line-note')).toHaveTextContent('922 行 / 13260 B');
    expect(screen.getByTestId('compare-s-line-note')).toHaveTextContent('从 148 B');

    // 05 Boundary: real build commands, shared .i caveat and self-check commands.
    const boundary = screen.getByTestId('pipeline-boundary');
    expect(boundary).toHaveTextContent('__OPTIMIZE__');
    expect(boundary).toHaveTextContent('readelf -h -S -s -r pipeline/pipeline_O0.o');
    expect(boundary).toHaveTextContent('objdump -dr -M intel pipeline/pipeline_O0.o');
    expect(boundary).toHaveTextContent('并不是把这里的 pipeline.o 重新链接');
    const commands = within(boundary).getByTestId('build-commands');
    expect(commands.querySelectorAll('li')).toHaveLength(5);
    expect(commands).toHaveTextContent('gcc -E -fno-pie');
    expect(commands).toHaveTextContent('-O2');
    expect(within(boundary).getByRole('link', { name: /pipeline_O2.o/ })).toHaveAttribute(
      'href',
      '/ch/02?artifact=pipeline%2Fpipeline_O2.o',
    );

    // 06 Wrap-up: placement recap + explicit next-chapter CTA.
    const summary = screen.getByTestId('chapter-summary');
    expect(summary).toHaveTextContent('06 · Wrap-up');
    expect(summary).toHaveTextContent('helper @ 0x0（25 B）');
    expect(summary).toHaveTextContent('R_X86_64_PC32 global_seed − 0x4 @ 0x47');
    expect(summary).toHaveTextContent('R_X86_64_PLT32 compute − 0x4 @ 0x78');
    const cta = screen.getByTestId('summary-to-ch04');
    expect(cta).toHaveAttribute('href', '/ch/04');
    expect(cta).toHaveTextContent('下一章：静态链接 · 符号决议与重定位');
  });

  it('preselects a real L20 instruction, lists related instructions and links the .o back to chapter 2', async () => {
    renderAt('/ch/03');
    await screen.findByTestId('pipeline-columns', {}, { timeout: 5000 });

    // Initial selection locks the first real L20 instruction instead of showing an empty prompt.
    const detail = screen.getByTestId('instruction-detail');
    expect(detail).toHaveTextContent('.text @ 0x000b');
    expect(detail).toHaveTextContent('edx,DWORD PTR [rbp-0x4]');
    expect(detail).toHaveTextContent('8b 55 fc');
    expect(detail).toHaveTextContent('源码 L20');
    expect(detail).not.toHaveTextContent('点击左侧 .s 指令');
    expect(screen.getByTestId('object-ch02-link')).toHaveAttribute(
      'href',
      '/ch/02?artifact=pipeline%2Fpipeline_O0.o',
    );

    // Clicking a C line releases the lock and lists the related .o instructions.
    fireEvent.click(el('[data-source-row="25"]'));
    const related = screen.getByTestId('related-instructions');
    const relatedButtons = Array.from(related.querySelectorAll<HTMLButtonElement>('button'));
    expect(relatedButtons.length).toBeGreaterThan(2);
    expect(screen.getByTestId('instruction-detail')).toHaveTextContent('点击左侧 .s 指令');

    // Locking one of them restores the twin .s highlight and byte detail.
    fireEvent.click(relatedButtons[0]);
    expect(screen.getByTestId('instruction-detail')).not.toHaveTextContent('点击左侧 .s 指令');
    expect(document.querySelectorAll('[data-asm-line][data-active="true"]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-disasm-index][data-active="true"]')).toHaveLength(1);

    // Switching optimization swaps the real artifact and its chapter-2 deep link.
    fireEvent.click(el('[data-opt="O2"]'));
    expect(screen.getByTestId('object-ch02-link')).toHaveAttribute(
      'href',
      '/ch/02?artifact=pipeline%2Fpipeline_O2.o',
    );

    // Raw .i mode explains linemarkers and keeps the active source line marked.
    fireEvent.click(screen.getByTestId('toggle-raw-preprocessed'));
    expect(screen.getByTestId('linemarker-help')).toHaveTextContent('linemarker');
    expect(el('[data-preprocessed-row="25"]')).toHaveAttribute('data-active', 'true');

    // The walkthrough is always -O0: stepping it while the workbench is on -O2 switches back to -O0.
    const stepGroup = within(screen.getByTestId('compile-walkthrough')).getByRole('group', {
      name: '编译流水线走查步骤',
    });
    fireEvent.click(within(stepGroup).getByRole('button', { name: /^6\. 重定位$/ }));
    expect(el('[data-opt="O0"]')).toHaveAttribute('aria-pressed', 'true');
    expect(el('[data-opt="O2"]')).toHaveAttribute('aria-pressed', 'false');
    expect(el('[data-source-row="26"]')).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('instruction-detail')).toHaveTextContent(
      'R_X86_64_PC32 · global_seed − 0x4',
    );

    // A data-definition line has no machine instruction; the detail panel explains where data goes.
    fireEvent.click(el('[data-source-row="15"]'));
    expect(screen.getByTestId('instruction-detail')).toHaveTextContent(
      '这一行没有对应的 .text 指令',
    );
    expect(screen.getByTestId('instruction-detail')).toHaveTextContent(
      '数据定义会进入 .rodata / .data 等数据节',
    );
  });

  it('shows pipeline.c source lines mapped to real -O0 sections, symbols and relocations', async () => {
    renderAt('/ch/03');
    await screen.findByTestId('pipeline-columns', {}, { timeout: 5000 });
    const map = screen.getByTestId('pipeline-source-map');
    expect(map).toHaveTextContent('src/pipeline/pipeline.c');
    expect(map).toHaveTextContent('static const char banner[] = "pipeline demo";');
    expect(map).toHaveTextContent('int global_seed = 7;');
    expect(map).toHaveTextContent('static int helper(int value)');
    expect(map).toHaveTextContent('return value * SCALE + BONUS;');

    expect(within(map).getByTestId('pipeline-source-map-item-banner')).toHaveTextContent(
      '.rodata 0x0 · 0xe（14 B）· banner @ 0x0',
    );
    expect(within(map).getByTestId('pipeline-source-map-item-banner')).toHaveTextContent(
      'ET_REL：无程序头 · sh_addr = 0 · 文件偏移 0xd8',
    );
    expect(within(map).getByTestId('pipeline-source-map-item-global-seed')).toHaveTextContent(
      '.data 0x0 · 0x4（4 B）· global_seed @ 0x0',
    );
    fireEvent.click(within(map).getByTestId('pipeline-source-map-item-global-seed'));
    expect(within(map).getByTestId('pipeline-source-map-detail')).toHaveTextContent(
      '07 00 00 00',
    );
    expect(within(map).getByTestId('pipeline-source-map-item-helper')).toHaveTextContent(
      'helper @ 节内 0x0 · 25 B',
    );
    const compute = within(map).getByTestId('pipeline-source-map-item-compute');
    expect(compute).toHaveTextContent('compute @ 节内 0x19 · 61 B');
    fireEvent.click(compute);
    expect(within(map).getByTestId('pipeline-source-map-detail')).toHaveTextContent(
      'R_X86_64_PC32 global_seed − 0x4 @ 0x47',
    );
    expect(el('[data-source-line="23"]')).toHaveAttribute('data-source-item', 'compute');
    const main = within(map).getByTestId('pipeline-source-map-item-main');
    expect(main).toHaveTextContent('main @ 节内 0x56 · 62 B');
    fireEvent.click(main);
    expect(within(map).getByTestId('pipeline-source-map-detail')).toHaveTextContent(
      'R_X86_64_PLT32 compute − 0x4 @ 0x78',
    );
  });
});
