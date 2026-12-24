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

function sectionRow(name: string): HTMLButtonElement {
  const rows = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-section-row]'));
  const row = rows.find((candidate) => candidate.textContent?.includes(name));
  if (!row) throw new Error(`missing section row for ${name}`);
  return row;
}

async function waitForHelloPie() {
  await screen.findByTestId('file-map');
  expect(screen.getByTestId('lens-panel')).toBeInTheDocument();
  expect(screen.getByText(/真实产物 · hello_pie/)).toBeInTheDocument();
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

describe('Chapter 02 · file map, symbols and perspective lens', () => {
  it('keeps one selected object linked across file / section / segment / dynamic lenses', async () => {
    renderAt('/ch/02');
    await waitForHelloPie();

    const initialSection = screen.getByTestId('lens-content').getAttribute('data-lens-mode');
    expect(initialSection).toBe('file');
    expect(document.querySelectorAll('[data-map-section]').length).toBeGreaterThan(25);
    // .bss is NOBITS: it has no file-map block, only a section-list row.
    expect(sectionRow('.bss')).toHaveTextContent(/0 B 磁盘/);

    // Select .dynamic from the section list: map, list and lens summary update together.
    fireEvent.click(sectionRow('.dynamic'));
    const dynamicIndex = sectionRow('.dynamic').getAttribute('data-section-row');
    expect(sectionRow('.dynamic')).toHaveAttribute('data-active', 'true');
    expect(el(`[data-map-section="${dynamicIndex}"]`)).toHaveAttribute('data-active', 'true');
    expect(el('[data-lens-summary="section"]')).toHaveTextContent('.dynamic');
    expect(el('[data-lens-summary="file"]')).not.toHaveTextContent('无文件字节');
    expect(el('[data-load-segment="5"]')).toHaveAttribute('data-active', 'true');

    // Dynamic lens: switching tabs keeps the same .dynamic selection and highlights its entries.
    fireEvent.click(el('[data-lens-tab="dynamic"]'));
    expect(screen.getByTestId('lens-content')).toHaveAttribute('data-lens-mode', 'dynamic');
    expect(el('[data-lens-summary="section"]')).toHaveTextContent('.dynamic');
    const activeDynamicRows = document.querySelectorAll('[data-dynamic-row][data-active="true"]');
    expect(activeDynamicRows.length).toBeGreaterThan(20);
    expect(screen.getByTestId('lens-content')).toHaveTextContent('libc.so.6');
    expect(screen.getByTestId('lens-content')).toHaveTextContent('DT_NEEDED');

    // Segment lens: PT_LOAD[5] is active for .dynamic, and its sections are clickable.
    fireEvent.click(el('[data-lens-tab="segment"]'));
    expect(screen.getByTestId('lens-content')).toHaveAttribute('data-lens-mode', 'segment');
    expect(el('[data-program-row="5"]')).toHaveAttribute('data-active', 'true');
    expect(el('[data-lens-summary="section"]')).toHaveTextContent('.dynamic');
    const segmentContent = screen.getByTestId('lens-content');
    expect(segmentContent).toHaveTextContent('memsz − filesz');
    fireEvent.click(within(segmentContent).getByRole('button', { name: /\.bss.*仅内存/ }));

    // .bss is now selected; the same PT_LOAD[5] stays active, and file lens explains NOBITS.
    expect(sectionRow('.bss')).toHaveAttribute('data-active', 'true');
    expect(el('[data-program-row="5"]')).toHaveAttribute('data-active', 'true');
    expect(el('[data-lens-summary="section"]')).toHaveTextContent('.bss');
    expect(el('[data-lens-summary="file"]')).toHaveTextContent('仅内存 · 不占文件');
    fireEvent.click(el('[data-lens-tab="file"]'));
    expect(screen.getByTestId('lens-content')).toHaveTextContent('文件里没有这段字节：只存在于内存');
    expect(screen.getByTestId('lens-content')).toHaveTextContent('SHT_NOBITS');

    // Select .dynstr directly, then look through the dynamic lens: DT_STRTAB points to it.
    fireEvent.click(sectionRow('.dynstr'));
    fireEvent.click(el('[data-lens-tab="dynamic"]'));
    const dynstrContent = screen.getByTestId('lens-content');
    expect(dynstrContent).toHaveTextContent('DT_STRTAB');
    const strtabRow = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-dynamic-row]'),
    ).find((row) => row.textContent?.includes('DT_STRTAB'));
    expect(strtabRow).toBeDefined();
    expect(strtabRow).toHaveAttribute('data-active', 'true');
    expect(strtabRow).toHaveTextContent('.dynstr');

    // Changing lens by selecting a segment row keeps the rest of the context synchronized.
    fireEvent.click(el('[data-lens-tab="file"]'));
    fireEvent.click(el('[data-load-segment="3"]'));
    expect(el('[data-lens-summary="segment"]')).toHaveTextContent('PT_LOAD[3]');
    expect(el('[data-load-segment="3"]')).toHaveAttribute('data-selected', 'true');
    expect(el('[data-lens-summary="section"]')).not.toHaveTextContent('.dynstr');
  });

  it('supports keyboard tab navigation, the .bss slider and entry focus from chapter 1', async () => {
    renderAt('/ch/02?artifact=hello%2Fhello_pie&focus=entry');
    await waitForHelloPie();

    // Entry focus banner + initial selection: .text inside PT_LOAD[3], lens starts on Segment.
    const banner = screen.getByTestId('entry-focus-banner');
    expect(banner).toHaveTextContent('0x0000000000001060');
    expect(banner).toHaveTextContent('.text');
    expect(banner).toHaveTextContent('PT_LOAD[3]');
    expect(screen.getByTestId('lens-content')).toHaveAttribute('data-lens-mode', 'segment');
    expect(sectionRow('.text')).toHaveAttribute('data-active', 'true');
    expect(el('[data-program-row="3"]')).toHaveAttribute('data-active', 'true');
    expect(el('[data-lens-summary="file"]')).toHaveTextContent('0x1060');

    // Keyboard arrow on the tablist moves focus + mode, preserving the selected .text.
    const segmentTab = el<HTMLButtonElement>('[data-lens-tab="segment"]');
    segmentTab.focus();
    fireEvent.keyDown(segmentTab, { key: 'ArrowRight' });
    expect(screen.getByTestId('lens-content')).toHaveAttribute('data-lens-mode', 'dynamic');
    expect(document.activeElement).toBe(el('[data-lens-tab="dynamic"]'));
    expect(sectionRow('.text')).toHaveAttribute('data-active', 'true');
    expect(el('[data-lens-summary="section"]')).toHaveTextContent('.text');

    // Readelf-style dynamic tab does not claim a direct link for .text.
    expect(screen.getByTestId('lens-content')).toHaveTextContent('没有直接地址对应关系');

    fireEvent.click(screen.getByRole('button', { name: '清除入口追踪' }));
    expect(screen.queryByTestId('entry-focus-banner')).not.toBeInTheDocument();

    // .bss lab: dragging only changes memory, never file size or disk bytes.
    const fileSizeBefore = screen.getByTestId('bss-file-size').textContent;
    expect(screen.getByTestId('bss-memory-size')).toHaveTextContent('8 B');
    const slider = el<HTMLInputElement>('#bss-extra-slider');
    expect(within(screen.getByTestId('bss-lab')).getByText(/模拟往 \.bss 追加/)).toBeInTheDocument();
    fireEvent.change(slider, { target: { value: '32' } });
    expect(screen.getByTestId('bss-memory-size')).toHaveTextContent('40 B');
    expect(screen.getByTestId('bss-file-size').textContent).toBe(fileSizeBefore);
    expect(screen.getByTestId('bss-lab')).toHaveTextContent(/真实 8 B \+ 模拟 32 B/);
    expect(screen.getByTestId('bss-lab')).toHaveTextContent(/p_memsz.*0x0000040|p_memsz/);
    fireEvent.click(screen.getByRole('button', { name: '重置' }));
    expect(screen.getByTestId('bss-memory-size')).toHaveTextContent('8 B');
  });

  it('opens calc/main.o: ET_REL symbols, st_name byte highlight and relocation trace', async () => {
    renderAt('/ch/02?artifact=calc%2Fmain.o');
    await screen.findByText(/真实产物 · main\.o/);
    await screen.findByTestId('file-map');

    // ET_REL has no program headers → no PT_LOAD overlay and no .dynamic.
    expect(screen.queryByTestId('segment-overlay')).not.toBeInTheDocument();
    expect(el('[data-lens-summary="segment"]')).toHaveTextContent('无段（ET_REL）');
    expect(el('[data-lens-summary="dynamic"]')).toHaveTextContent('无 .dynamic');
    expect(sectionRow('.rela.text')).toBeInTheDocument();
    expect(sectionRow('.rela.data')).toBeInTheDocument();

    // Segment lens for an ET_REL explains why there is no segment.
    fireEvent.click(el('[data-lens-tab="segment"]'));
    expect(screen.getByTestId('lens-content')).toHaveTextContent('ET_REL 没有程序头表');

    // Only .symtab exists for an object file; tools make .symtab active by default.
    expect(screen.getByRole('tab', { name: /\.symtab/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.queryByRole('tab', { name: /\.dynsym/ })).not.toBeInTheDocument();

    const symbolRow = (name: string): HTMLButtonElement => {
      const rows = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-symbol-row]'));
      const row = rows.find((candidate) => candidate.textContent?.trim().endsWith(name));
      if (!row) throw new Error(`missing symbol row ${name}`);
      return row;
    };

    // Hovering UND calc_add highlights its st_name bytes + trace to .rela.text; no def section.
    fireEvent.mouseEnter(symbolRow('calc_add'));
    expect(screen.getByTestId('symbol-trace')).toHaveTextContent('calc_add');
    expect(screen.getByTestId('symbol-trace')).toHaveTextContent('R_X86_64_PLT32');
    expect(screen.getByTestId('symbol-trace')).toHaveTextContent('UND');
    expect(screen.getByTestId('symbol-string-bytes')).toHaveTextContent('63 61 6c 63');
    expect(screen.getByTestId('symbol-string-byte-highlight')).toBeInTheDocument();
    expect(el('[data-testid="file-map"]')).toHaveTextContent(/符号追踪：高亮 \.symtab #13 calc_add/);
    // Other map blocks are dimmed while only the string bytes/def section stay highlighted.
    const dimmedBlocks = document.querySelectorAll('[data-map-section].opacity-25');
    expect(dimmedBlocks.length).toBeGreaterThan(10);
    // The .strtab block stays bright (not dimmed).
    const strtabRow = sectionRow('.strtab');
    const strtabIndex = strtabRow.getAttribute('data-section-row');
    expect(el(`[data-map-section="${strtabIndex}"]`).className).not.toContain('opacity-25');
    fireEvent.mouseLeave(symbolRow('calc_add'));

    // Defined data symbol `names`: hover highlights its def section .data as well.
    fireEvent.mouseEnter(symbolRow('names'));
    expect(screen.getByTestId('symbol-string-bytes')).toHaveTextContent('6e 61 6d 65 73');
    const dataIndex = sectionRow('.data').getAttribute('data-section-row');
    expect(el(`[data-map-section="${dataIndex}"]`).className).toContain('ring-2');
    const textRow = sectionRow('.text');
    expect(el(`[data-map-section="${textRow.getAttribute('data-section-row')}"]`).className).toContain(
      'opacity-25',
    );
    fireEvent.mouseLeave(symbolRow('names'));

    // Clicking calc_add pins the symbol selection in the lens; trace survives mouse leave.
    fireEvent.click(symbolRow('calc_add'));
    fireEvent.mouseLeave(symbolRow('calc_add'));
    expect(screen.getByTestId('symbol-trace')).toHaveTextContent('R_X86_64_PLT32');
    expect(el('[data-lens-summary="section"]')).toHaveTextContent('UND · 无定义节');
    expect(el('[data-lens-summary="segment"]')).toHaveTextContent('无段（ET_REL）');
    expect(el('[data-testid="lens-panel"]')).toHaveTextContent('Symbol');

    // Relocation table: .rela.text and .rela.data are primary; debug relocations hidden by default.
    expect(el('[data-reloc-section=".rela.text"]')).toHaveAttribute('aria-pressed', 'true');
    expect(document.querySelector('[data-reloc-section=".rela.debug_info"]')).toBeNull();
    fireEvent.click(el('[data-testid="debug-reloc-toggle"]'));
    expect(el('[data-reloc-section=".rela.debug_info"]')).toBeInTheDocument();

    const relocRows = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-relocation-row]'));
    expect(relocRows).toHaveLength(4);
    expect(relocRows[0]).toHaveTextContent('R_X86_64_PLT32');
    expect(relocRows[0]).toHaveTextContent('calc_add');
    fireEvent.click(relocRows[2]);
    expect(screen.getByText(/r_info = 0x0000000b00000002/)).toBeInTheDocument();
    expect(sectionRow('.text')).toHaveAttribute('data-active', 'true');
    expect(el('[data-lens-summary="section"]')).toHaveTextContent('.text');

    // Switching relocation section to .rela.data shows three R_X86_64_64 entries.
    fireEvent.click(el('[data-reloc-section=".rela.data"]'));
    const dataRelocs = Array.from(
      document.querySelectorAll<HTMLButtonElement>('[data-relocation-row]'),
    );
    expect(dataRelocs).toHaveLength(3);
    expect(dataRelocs[0]).toHaveTextContent('R_X86_64_64');
    expect(dataRelocs[0]).toHaveTextContent('.rodata');
  });
});
