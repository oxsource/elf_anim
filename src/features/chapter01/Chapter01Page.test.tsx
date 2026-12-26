import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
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

function hexByte(offset: number): HTMLButtonElement {
  return el<HTMLButtonElement>(`[data-offset="${offset}"]`);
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

describe('Chapter 01 · ELF header byte microscope', () => {
  it('renders real hello_pie bytes and links bytes ↔ fields ↔ decode bits', async () => {
    renderAt('/ch/01');
    expect(
      screen.getByRole('heading', { level: 1, name: /ELF 头：文件的身份证/ }),
    ).toBeInTheDocument();
    await screen.findByTestId('header-hex-viewer');

    // 64 real header bytes are rendered, initial selection is e_entry.
    expect(document.querySelectorAll('[data-offset]')).toHaveLength(64);
    expect(hexByte(24)).toHaveAttribute('data-field', 'entry');
    expect(hexByte(24)).toHaveAttribute('data-active', 'true');
    expect(hexByte(16)).toHaveAttribute('data-field', 'type');
    expect(hexByte(16)).not.toHaveAttribute('data-active');

    // The header is laid out as an 8-column byte map: 8 rows of 8 bytes for ELF64,
    // with each field block spanning its real byte size at its exact offset.
    expect(
      screen.getByRole('heading', { name: /头部内存排布：点字段，立即解码/ }),
    ).toBeInTheDocument();
    const fieldMap = screen.getByTestId('header-field-map');
    expect(fieldMap.querySelectorAll('[data-field-row]')).toHaveLength(8);
    expect(fieldMap.querySelectorAll('[data-field-card]')).toHaveLength(20);
    expect(el('[data-field-card="magic"]')).toHaveAttribute('data-start', '1');
    expect(el('[data-field-card="magic"]')).toHaveAttribute('data-span', '4');
    expect(el('[data-field-card="class"]')).toHaveAttribute('data-start', '5');
    expect(el('[data-field-card="class"]')).toHaveAttribute('data-span', '1');
    expect(el('[data-field-card="type"]')).toHaveAttribute('data-start', '1');
    expect(el('[data-field-card="type"]')).toHaveAttribute('data-span', '2');
    expect(el('[data-field-card="entry"]')).toHaveAttribute('data-start', '1');
    expect(el('[data-field-card="entry"]')).toHaveAttribute('data-span', '8');
    expect(document.querySelector('[data-field-row="00"]')?.querySelectorAll('[data-field-card]')).toHaveLength(5);
    expect(document.querySelector('[data-field-row="08"]')?.querySelectorAll('[data-field-card]')).toHaveLength(2);
    expect(document.querySelector('[data-field-row="10"]')?.querySelectorAll('[data-field-card]')).toHaveLength(3);
    expect(document.querySelector('[data-field-row="18"] [data-field-card="entry"]')).not.toBeNull();

    // e_entry hint is calculated from real program + section headers.
    const entryHint = screen.getByTestId('entry-hint');
    expect(entryHint).toHaveTextContent('0x0000000000001060');
    expect(entryHint).toHaveTextContent('PT_LOAD[3]');
    expect(entryHint).toHaveTextContent('.text');
    expect(entryHint).toHaveTextContent('0x1060');

    // Clicking a field block updates hex highlight + bit decoder together.
    fireEvent.click(el('[data-field-card="type"]'));
    expect(hexByte(16)).toHaveAttribute('data-active', 'true');
    expect(hexByte(17)).toHaveAttribute('data-active', 'true');
    expect(hexByte(24)).not.toHaveAttribute('data-active');
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'type');
    expect(screen.getByTestId('decoded-value')).toHaveTextContent('ET_DYN');
    expect(screen.getByTestId('decoded-value')).toHaveTextContent('3 =');
    // The analysis panel explains purpose and when to use the field, not endian arithmetic.
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('有什么用');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('决定文件类型');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('什么时候用');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('内核决定如何装载');
    expect(screen.getByTestId('header-field-inspector')).not.toHaveTextContent('反过来的字节序');
    // Decode panel has a fixed height so switching fields never shifts the page.
    expect(screen.getByTestId('bits-decode-panel')).toHaveClass('h-[708px]');

    // Hover previews another field, then reverts to the pinned selection.
    fireEvent.mouseEnter(el('[data-field-card="machine"]'));
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'machine');
    expect(hexByte(18)).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('EM_X86_64');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('目标指令集架构');
    fireEvent.mouseLeave(el('[data-field-card="machine"]'));
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'type');

    // Clicking a real byte selects its field.
    fireEvent.click(hexByte(0));
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'magic');
    expect(hexByte(3)).toHaveAttribute('data-active', 'true');

    // Arrow keys move across bytes and keep the field hover state in sync.
    act(() => hexByte(0).focus());
    fireEvent.keyDown(hexByte(0), { key: 'ArrowRight' });
    expect(document.activeElement).toBe(hexByte(1));
    expect(hexByte(0)).toHaveAttribute('data-active', 'true');
    expect(hexByte(3)).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'magic');

    // The decode panel has its own field selector and prev/next buttons, so
    // switching fields never requires scrolling back up to a separate card list.
    const fieldSelector = screen.getByTestId('field-selector') as HTMLSelectElement;
    fireEvent.change(fieldSelector, { target: { value: 'entry' } });
    expect(fieldSelector.value).toBe('entry');
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'entry');
    expect(screen.getByTestId('entry-hint')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '下一个字段' }));
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'phoff');
    expect(hexByte(32)).toHaveAttribute('data-active', 'true');
    expect(fieldSelector.value).toBe('phoff');

    fireEvent.click(screen.getByRole('button', { name: '上一个字段' }));
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'entry');

    fireEvent.change(fieldSelector, { target: { value: 'machine' } });
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'machine');
    expect(hexByte(18)).toHaveAttribute('data-active', 'true');
    expect(el('[data-field-card="machine"]')).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('decoded-value')).toHaveTextContent('62 = EM_X86_64');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('目标指令集架构');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent(
      '内核装载前检查架构是否匹配',
    );
  });

  it('runs the little-endian step demo and omits the removed challenge section', async () => {
    renderAt('/ch/01');
    await screen.findByTestId('header-hex-viewer');

    // Little-endian demo: e_type 03 00 -> 0x0003; switch to e_machine 3e 00 -> 0x003e.
    const endian = screen.getByTestId('endian-demo');
    // Both byte cards reserve a fixed weight slot even on step 1, so steps never change height.
    expect(within(endian).getAllByTestId('weight-slot')).toHaveLength(2);
    expect(within(endian).getByTestId('endian-explanation')).toHaveClass('h-[66px]', 'sm:h-[52px]');
    fireEvent.click(within(endian).getByRole('button', { name: /下一步/ }));
    expect(within(endian).queryByTestId('endian-result')).not.toBeInTheDocument();
    fireEvent.click(within(endian).getByRole('button', { name: /下一步/ }));
    expect(within(endian).getByTestId('endian-result')).toHaveTextContent('0x0003');
    fireEvent.click(within(endian).getByRole('tab', { name: 'e_machine' }));
    expect(within(endian).queryByTestId('endian-result')).not.toBeInTheDocument();
    fireEvent.click(within(endian).getByRole('button', { name: /3\. 合成结果/ }));
    expect(within(endian).getByTestId('endian-result')).toHaveTextContent('0x003e');

    // The former challenge section is intentionally gone from chapter 1.
    expect(screen.queryByTestId('header-challenge')).toBeNull();
    expect(screen.queryByRole('heading', { name: /两道小挑战/ })).toBeNull();
    expect(document.body.textContent).not.toContain('Check yourself');

    // Raw readelf -h output from the manifest is shown verbatim.
    expect(screen.getByRole('heading', { name: /与 GNU readelf -h 的真实输出对照/ })).toBeInTheDocument();
    expect(screen.getByText(/Entry point address:\s+0x1060/)).toBeInTheDocument();
    expect(screen.getByText(/Start of section headers:\s+14792/)).toBeInTheDocument();
    expect(window.localStorage.getItem('elf-anim:progress:v1')).toBeNull();
  });

  it('ends with spec quotes and a bridge from the ELF header to program and section headers', async () => {
    renderAt('/ch/01');
    await screen.findByTestId('header-hex-viewer');

    const bridge = screen.getByTestId('header-to-tables');
    expect(
      within(bridge).getByRole('heading', {
        name: /头部之后：为什么还需要程序头表和节头表/,
      }),
    ).toBeInTheDocument();

    // Linking view card: real e_shoff / e_shentsize / e_shnum values from hello_pie.
    const linking = within(bridge).getByTestId('view-linking-card');
    expect(linking).toHaveTextContent('LINKING VIEW · 链接视图');
    expect(linking).toHaveTextContent('e_shoff');
    expect(linking).toHaveTextContent('0x39c8');
    expect(linking).toHaveTextContent('64 B × 37 = 2,368 B');
    expect(linking).toHaveTextContent('e_shstrndx');
    expect(linking).toHaveTextContent('第 2 章读节');
    expect(linking).toHaveTextContent('第 4 章');
    expect(linking).toHaveTextContent('第 5 章');

    // Execution view card: real e_phoff / e_phentsize / e_phnum values from hello_pie.
    const execution = within(bridge).getByTestId('view-execution-card');
    expect(execution).toHaveTextContent('EXECUTION VIEW · 执行视图');
    expect(execution).toHaveTextContent('e_phoff');
    expect(execution).toHaveTextContent('0x40');
    expect(execution).toHaveTextContent('56 B × 13 = 728 B');
    expect(execution).toHaveTextContent('第 6 章');
    expect(execution).toHaveTextContent('第 7 章');

    // The bridge points back to the spec by chapter reference; raw spec quotes are not repeated here.
    expect(bridge).toHaveTextContent('System V gABI 4.1 · Ch.4 / Ch.5');
    expect(within(bridge).queryByTestId('spec-quotes')).toBeNull();
    expect(bridge.textContent).not.toContain('For convenience and efficiency');

    // Bridge CTA keeps the current real sample and goes to chapter 2.
    expect(within(bridge).getByTestId('bridge-to-ch02')).toHaveAttribute(
      'href',
      '/ch/02?artifact=hello%2Fhello_pie',
    );

    // hello.o (ET_REL) has no program header table; the execution card explains why.
    fireEvent.change(screen.getByLabelText('选择真实样本'), {
      target: { value: 'hello/hello.o' },
    });
    await waitFor(() => {
      expect(screen.getByTestId('no-program-headers-note')).toBeInTheDocument();
    });
    const relBridge = screen.getByTestId('header-to-tables');
    expect(within(relBridge).getByTestId('no-program-headers-note')).toHaveTextContent('ET_REL');
    expect(within(relBridge).getByTestId('no-program-headers-note')).toHaveTextContent('e_phnum = 0');
    expect(within(relBridge).getByTestId('view-execution-card')).toHaveTextContent(
      '0 B × 0 = 0 B',
    );
    expect(within(relBridge).getByTestId('bridge-to-ch02')).toHaveAttribute(
      'href',
      '/ch/02?artifact=hello%2Fhello.o',
    );
  });

  it('switches to the ET_REL hello.o artifact and resets header state', async () => {
    renderAt('/ch/01');
    await screen.findByTestId('header-hex-viewer');

    fireEvent.change(screen.getByLabelText('选择真实样本'), {
      target: { value: 'hello/hello.o' },
    });

    await waitFor(() => {
      expect(el('[data-field-card="type"]')).toHaveTextContent('ET_REL');
    });
    expect(screen.getByTestId('decoded-value')).toHaveTextContent('0'); // e_entry = 0
    const entryHint = screen.getByTestId('entry-hint');
    expect(entryHint).toHaveTextContent('ET_REL');
    expect(screen.queryByText('PT_LOAD[3]')).not.toBeInTheDocument();
    expect(screen.getByText(/Entry point address:\s+0x0/)).toBeInTheDocument();

    // Selecting the type field decodes the new artifact's real bytes.
    fireEvent.click(el('[data-field-card="type"]'));
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'type');
    expect(screen.getByTestId('decoded-value')).toHaveTextContent('ET_REL');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('决定文件类型');

    // e_entry in hello.o still starts at byte offset 24; its value is zero.
    fireEvent.click(hexByte(24));
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'entry');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('0x0000000000000000');
  });

  it('shows hello.c source mapped to the selected real hello* sections and segments', async () => {
    renderAt('/ch/01');
    const map = await screen.findByTestId('hello-source-map', {}, { timeout: 4000 });
    expect(map).toHaveTextContent('src/hello/hello.c');
    expect(map).toHaveTextContent('#include <stdio.h>');
    expect(map).toHaveTextContent('puts("Hello from ELF!");');

    const mainItem = within(map).getByTestId('hello-source-map-item-main');
    expect(mainItem).toHaveTextContent('.text 0x1060 · 0x107（263 B）');
    expect(mainItem).toHaveTextContent('main 在 .text @ 0x1149 · 30 B');
    expect(mainItem).toHaveTextContent('PT_LOAD[3] R-E · 文件偏移 0x1060');
    expect(within(map).getByTestId('hello-source-map-item-literal')).toHaveTextContent(
      '.rodata 0x2000 · 0x14（20 B）',
    );
    expect(within(map).getByTestId('hello-source-map-item-literal')).toHaveTextContent(
      'PT_LOAD[4] R-- · 文件偏移 0x2000',
    );
    expect(within(map).getByTestId('hello-source-map-item-include')).toHaveTextContent(
      '.dynsym · puts@GLIBC_2.2.5（未定义）',
    );
    expect(within(map).getByTestId('hello-source-map-item-include')).toHaveTextContent(
      '.rela.plt · R_X86_64_JUMP_SLOT puts @ 0x3fd0',
    );
    expect(within(map).getByTestId('hello-source-map-detail')).toHaveTextContent(
      'e_entry = 0x1060',
    );

    // Line 5 (the string literal) selects the narrower literal mapping; clicking the main card syncs back.
    fireEvent.click(el('[data-source-line="5"]'));
    expect(el('[data-source-line="5"]')).toHaveAttribute('data-source-item', 'literal');
    expect(within(map).getByTestId('hello-source-map-item-literal')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(mainItem);
    expect(el('[data-source-line="3"]')).toHaveAttribute('aria-pressed', 'true');
    expect(el('[data-source-line="5"]')).toHaveAttribute('aria-pressed', 'false');

    // Switching to the ET_REL hello.o updates the same source map to sh_addr = 0 and .rela.text.
    fireEvent.change(screen.getByLabelText('选择真实样本'), {
      target: { value: 'hello/hello.o' },
    });
    await waitFor(() => {
      const relMap = screen.getByTestId('hello-source-map');
      expect(relMap).toHaveTextContent('ET_REL：无程序头 · sh_addr = 0 · 文件偏移 0x40');
    }, { timeout: 4000 });
    const relMap = screen.getByTestId('hello-source-map');
    expect(within(relMap).getByTestId('hello-source-map-item-main')).toHaveTextContent(
      '.text 0x0 · 0x1e（30 B）',
    );
    expect(within(relMap).getByTestId('hello-source-map-item-main')).toHaveTextContent(
      'main 在 .text @ 0x0 · 30 B',
    );
    expect(within(relMap).getByTestId('hello-source-map-item-include')).toHaveTextContent(
      '.symtab · puts（未定义）',
    );
    expect(within(relMap).getByTestId('hello-source-map-item-include')).toHaveTextContent(
      '.rela.text · R_X86_64_PLT32 puts − 0x4 @ 0x13',
    );
  });
});
