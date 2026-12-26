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
    expect(el('[data-source-row="26"]')).toHaveAttribute('data-active', 'true');

    // The twin instruction in the .s column is selected too (call/pair mapping).
    const activeAsm = document.querySelectorAll('[data-asm-line][data-active="true"]');
    expect(activeAsm).toHaveLength(1);
    expect(activeAsm[0]).toHaveAttribute('data-source-line', '26');

    // Clicking a C line clears the single-instruction lock and highlights all related instructions.
    fireEvent.click(el('[data-source-row="25"]'));
    expect(el('[data-source-row="25"]')).toHaveAttribute('data-active', 'true');
    expect(document.querySelectorAll('[data-disasm-index][data-active="true"]')).toHaveLength(0);
    expect(
      document.querySelectorAll('[data-asm-line][data-related="true"]').length,
    ).toBeGreaterThan(2);
    expect(
      document.querySelectorAll('[data-disasm-index][data-related="true"]').length,
    ).toBeGreaterThan(2);

    // Switching to -O2 swaps assembly/object columns and shows inlining / .text.startup facts.
    fireEvent.click(el('[data-opt="O2"]'));
    expect(screen.getByTestId('col-assembly')).toHaveTextContent('pipeline_O2.s');
    expect(screen.getByTestId('col-object')).toHaveTextContent('pipeline_O2.o');
    expect(screen.getByTestId('col-object')).toHaveTextContent('.text.startup');
    expect(screen.getByTestId('col-object')).toHaveTextContent('inl helper');
    expect(screen.getByTestId('col-object')).not.toHaveTextContent('R_X86_64_PLT32');
  });

  it('can reveal raw linemarkers and debug assembly directives', async () => {
    renderAt('/ch/03');
    await screen.findByTestId('pipeline-columns', {}, { timeout: 5000 });

    expect(document.querySelector('[data-linemarker]')).toBeNull();
    fireEvent.click(screen.getByTestId('toggle-raw-preprocessed'));
    expect(document.querySelector('[data-linemarker]')).not.toBeNull();
    expect(screen.getByTestId('col-preprocessed')).toHaveTextContent(
      '# 1 "public/samples/src/pipeline/pipeline.c"',
    );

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
    expect(within(overview).getByTestId('overview-ch02-link')).toHaveAttribute('href', '/ch/02');
    expect(screen.queryByTestId('pipeline-source-map')).toBeNull();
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

    expect(within(overview).queryByTestId('elf-placement')).toBeNull();
    expect(overview).not.toHaveTextContent('C 里的东西，在 ELF 里落到哪里');

    // The separate walkthrough was removed: the four-column workbench is section 02.
    expect(screen.queryByTestId('compile-walkthrough')).toBeNull();
    const workbench = screen.getByTestId('pipeline-workbench');
    expect(workbench).toHaveTextContent('02 · Source linkage');
    expect(workbench).toHaveTextContent('点一行 C，追到 .s 与 .o 字节');
    expect(workbench).toHaveTextContent('点击任意源码行或指令，按真实行号与字节映射同步定位');
    expect(workbench).not.toHaveTextContent('四栏联动');

    // 03 ELF layout: complete file layout + ET_REL memory view.
    const layout = screen.getByTestId('elf-layout');
    expect(layout).toHaveTextContent('03 · ELF layout');
    expect(layout).toHaveTextContent('编译后的 ELF：完整文件布局与内存视图');
    const fileLayout = within(layout).getByTestId('elf-file-layout');
    expect(fileLayout.querySelectorAll('[data-elf-section]')).toHaveLength(22);
    const fileSections = Array.from(fileLayout.querySelectorAll('[data-elf-section]')).map((node) =>
      node.getAttribute('data-elf-section'),
    );
    expect(fileSections).toEqual(
      expect.arrayContaining([
        '.text',
        '.rodata',
        '.data',
        '.bss',
        '.rela.text',
        '.symtab',
        '.strtab',
        '.shstrtab',
        '.debug_info',
        '.debug_frame',
        '.note.gnu.property',
        '.note.GNU-stack',
      ]),
    );
    expect(fileLayout).toHaveTextContent('ELF 头');
    expect(fileLayout).toHaveTextContent('节头表');
    expect(fileLayout).toHaveTextContent('23 项 × 64 B');
    expect(fileLayout).toHaveTextContent('0x0040');
    expect(fileLayout).toHaveTextContent('0x00d4');
    expect(fileLayout).toHaveTextContent('0x0c00');
    const memoryLayout = within(layout).getByTestId('elf-memory-layout');
    expect(memoryLayout).toHaveTextContent('e_phoff = 0 · e_phnum = 0');
    expect(memoryLayout).toHaveTextContent('没有程序头');
    expect(memoryLayout).toHaveTextContent('sh_addr 0x00000000');
    expect(
      Array.from(memoryLayout.querySelectorAll('[data-memory-section]')).map((node) =>
        node.getAttribute('data-memory-section'),
      ),
    ).toEqual(['.text', '.rodata', '.data', '.bss', '.note.gnu.property']);
    expect(memoryLayout).toHaveTextContent('helper @ 0x0（25 B）');
    expect(memoryLayout).toHaveTextContent('compute @ 0x19（61 B）');
    expect(memoryLayout).toHaveTextContent('main @ 0x56（62 B）');
    expect(memoryLayout).toHaveTextContent('banner @ 0x0（14 B）');
    expect(memoryLayout).toHaveTextContent('global_seed @ 0x0（4 B）');
    expect(within(layout).getByTestId('elf-layout-summary')).toHaveTextContent('15 项符号条目');
    expect(within(layout).getByTestId('elf-layout-summary')).toHaveTextContent('共 198 B');

    // 03 Wrap-up: concise 3-stage summary, no placement block / checklist, next-chapter CTA.
    expect(screen.queryByTestId('compare-facts')).toBeNull();
    expect(screen.queryByTestId('compare-panel')).toBeNull();
    expect(screen.queryByTestId('pipeline-boundary')).toBeNull();
    expect(screen.queryByTestId('pipeline-selection')).toBeNull();
    const summary = screen.getByTestId('chapter-summary');
    expect(summary).toHaveTextContent('04 · Wrap-up');
    expect(summary).toHaveTextContent('小结：C 变成 .o');
    const chain = within(summary).getByTestId('summary-chain');
    expect(chain).toHaveTextContent('PREPROCESS · 预处理');
    expect(chain).toHaveTextContent('COMPILE · 编译');
    expect(chain).toHaveTextContent('ASSEMBLE · 汇编');
    expect(chain).toHaveTextContent('L20');
    expect(within(summary).queryByTestId('summary-placement')).toBeNull();
    expect(within(summary).queryByTestId('summary-checklist')).toBeNull();
    expect(summary).not.toHaveTextContent('代码与数据在 ELF 里的落点');
    const cta = screen.getByTestId('summary-to-ch04');
    expect(cta).toHaveAttribute('href', '/ch/04');
    expect(cta).toHaveTextContent('下一章：静态链接 · 符号决议与重定位');
  });

  it('syncs selected source lines, .s instructions and .o instructions across the linked columns', async () => {
    renderAt('/ch/03');
    await screen.findByTestId('pipeline-columns', {}, { timeout: 5000 });

    // Initial selection marks the first real L20 instruction in source / .s / .o columns.
    expect(el('[data-source-row="20"]')).toHaveAttribute('data-active', 'true');
    const activeDisasm = document.querySelector<HTMLElement>(
      '[data-disasm-index][data-active="true"]',
    );
    if (!activeDisasm) throw new Error('missing initial active disasm instruction');
    expect(activeDisasm).toHaveTextContent('edx,DWORD PTR [rbp-0x4]');
    expect(activeDisasm).toHaveTextContent('8b55fc');
    const activeAsm = document.querySelectorAll('[data-asm-line][data-active="true"]');
    expect(activeAsm).toHaveLength(1);
    expect(activeAsm[0]).toHaveAttribute('data-source-line', '20');
    expect(screen.getByTestId('object-ch02-link')).toHaveAttribute('href', '/ch/02');

    // The old standalone selection panel is gone; clicking a C row updates the columns only.
    expect(screen.queryByTestId('pipeline-selection')).toBeNull();
    expect(screen.queryByTestId('instruction-detail')).toBeNull();
    expect(screen.queryByTestId('related-instructions')).toBeNull();
    fireEvent.click(el('[data-source-row="25"]'));
    expect(el('[data-source-row="25"]')).toHaveAttribute('data-active', 'true');
    expect(el('[data-preprocessed-row="25"]')).toHaveAttribute('data-active', 'true');
    expect(document.querySelectorAll('[data-disasm-index][data-active="true"]')).toHaveLength(0);
    const relatedDisasm = document.querySelectorAll<HTMLButtonElement>(
      '[data-disasm-index][data-related="true"]',
    );
    expect(relatedDisasm.length).toBeGreaterThan(2);
    expect(
      document.querySelectorAll('[data-asm-line][data-related="true"]').length,
    ).toBeGreaterThan(2);

    // Clicking one highlighted .o instruction locks it and twin-highlights its .s line.
    fireEvent.click(relatedDisasm[0]);
    expect(relatedDisasm[0]).toHaveAttribute('data-active', 'true');
    expect(document.querySelectorAll('[data-disasm-index][data-active="true"]')).toHaveLength(1);
    expect(document.querySelectorAll('[data-asm-line][data-active="true"]')).toHaveLength(1);

    // Switching optimization swaps the real artifact and its chapter-2 deep link.
    fireEvent.click(el('[data-opt="O2"]'));
    expect(screen.getByTestId('col-assembly')).toHaveTextContent('pipeline_O2.s');
    expect(screen.getByTestId('col-object')).toHaveTextContent('pipeline_O2.o');
    expect(screen.getByTestId('object-ch02-link')).toHaveAttribute('href', '/ch/02');

    // Raw .i mode explains linemarkers and keeps the active source line marked.
    fireEvent.click(screen.getByTestId('toggle-raw-preprocessed'));
    expect(screen.getByTestId('linemarker-help')).toHaveTextContent('linemarker');
    expect(el('[data-preprocessed-row="25"]')).toHaveAttribute('data-active', 'true');

    // Switch back to -O0 and select a relocation source line (L26).
    fireEvent.click(el('[data-opt="O0"]'));
    expect(el('[data-opt="O0"]')).toHaveAttribute('aria-pressed', 'true');
    expect(el('[data-opt="O2"]')).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(el('[data-source-row="26"]'));
    expect(el('[data-source-row="26"]')).toHaveAttribute('data-active', 'true');
    expect(
      document.querySelectorAll('[data-disasm-index][data-related="true"]').length,
    ).toBeGreaterThan(0);
    const relocRow = Array.from(document.querySelectorAll<HTMLElement>('[data-disasm-reloc]')).find(
      (row) => row.textContent?.includes('global_seed'),
    );
    expect(relocRow).toBeDefined();
    expect(relocRow).toHaveTextContent('R_X86_64_PC32');
    expect(relocRow).toHaveTextContent('global_seed');
    expect(relocRow).toHaveTextContent('占位 00 00 00 00');

    // A data-definition line only highlights source / preprocessed columns.
    fireEvent.click(el('[data-source-row="15"]'));
    expect(el('[data-source-row="15"]')).toHaveAttribute('data-active', 'true');
    expect(document.querySelectorAll('[data-disasm-index][data-active="true"]')).toHaveLength(0);
    expect(document.querySelectorAll('[data-disasm-index][data-related="true"]')).toHaveLength(0);
  });
});
