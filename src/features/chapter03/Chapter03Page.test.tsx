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
    await screen.findByTestId('pipeline-columns');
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
    await screen.findByTestId('pipeline-columns');

    expect(document.querySelector('[data-linemarker]')).toBeNull();
    fireEvent.click(screen.getByTestId('toggle-raw-preprocessed'));
    expect(document.querySelector('[data-linemarker]')).not.toBeNull();
    expect(screen.getByTestId('col-preprocessed')).toHaveTextContent('# 1 "public/samples/src/pipeline/pipeline.c"');

    expect(screen.getByTestId('col-assembly')).toHaveTextContent('已折叠');
    fireEvent.click(screen.getByTestId('toggle-debug-asm'));
    expect(screen.getByTestId('col-assembly')).toHaveTextContent('.debug_info');
    expect(screen.getByTestId('col-assembly')).not.toHaveTextContent('已折叠');
  });
});
