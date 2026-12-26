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

  it('supports keyboard tab navigation, the .bss explanation and entry focus from chapter 1', async () => {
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

    // .bss is now a read-only explanation: real numbers, history and role; no simulation slider.
    const bssPanel = screen.getByTestId('bss-lab');
    const fileSizeBefore = screen.getByTestId('bss-file-size').textContent;
    expect(screen.getByTestId('bss-memory-size')).toHaveTextContent('8 B');
    expect(within(bssPanel).queryByRole('slider')).not.toBeInTheDocument();
    expect(within(bssPanel).queryByRole('button', { name: '重置' })).not.toBeInTheDocument();
    expect(bssPanel).not.toHaveTextContent(/模拟往 \.bss 追加/);
    expect(bssPanel).not.toHaveTextContent(/教学模拟/);
    expect(within(bssPanel).getByTestId('bss-history')).toHaveTextContent('Block Started by Symbol');
    expect(within(bssPanel).getByTestId('bss-history')).toHaveTextContent('IBM 704');
    expect(within(bssPanel).getByTestId('bss-history')).toHaveTextContent('SHT_NOBITS');
    expect(within(bssPanel).getByTestId('bss-role')).toHaveTextContent(
      /未初始化或初值为 0 的全局 \/ 静态变量/,
    );
    const bssProgram = within(bssPanel).getByTestId('bss-program');
    expect(bssProgram).toHaveTextContent('PT_LOAD[5]');
    expect(bssProgram).toHaveTextContent('p_filesz');
    expect(bssProgram).toHaveTextContent('p_memsz');
    expect(bssProgram).toHaveTextContent('+8 B');
    expect(bssProgram).toHaveTextContent('0x4010');
    expect(within(bssPanel).getByTestId('bss-verify')).toHaveTextContent('readelf -S');
    expect(within(bssPanel).getByTestId('bss-verify')).toHaveTextContent('readelf -l');
    expect(screen.getByTestId('bss-file-size').textContent).toBe(fileSizeBefore);
  });

  it('zooms and pans the file map with W/S and A/D keys and keeps PT_LOAD labels inside full-background cards', async () => {
    renderAt('/ch/02');
    await waitForHelloPie();

    const map = screen.getByTestId('file-map');
    const viewport = screen.getByTestId('file-map-scroll');
    const zoomLabel = screen.getByTestId('file-map-zoom');
    expect(zoomLabel).toHaveTextContent('缩放 1×');
    // The old fixed multiplier buttons are gone; zoom is continuous.
    expect(within(map).queryByRole('button', { name: '2×' })).not.toBeInTheDocument();
    expect(within(map).queryByRole('button', { name: '4×' })).not.toBeInTheDocument();
    expect(viewport).toHaveAttribute('tabindex', '0');

    // Aligned overlay lanes contain only bars; all text lives in full-background legend cards.
    const overlay = screen.getByTestId('segment-overlay');
    expect(overlay.querySelectorAll('[data-load-segment]')).toHaveLength(4);
    expect(overlay).not.toHaveTextContent('PT_LOAD[2]');
    const legend = screen.getByTestId('pt-load-legend');
    const cards = Array.from(legend.querySelectorAll<HTMLButtonElement>('[data-load-legend]'));
    expect(cards).toHaveLength(4);
    expect(cards[0]).toHaveTextContent('PT_LOAD[2] · R');
    expect(cards[0]).toHaveTextContent('offset 0x0 · filesz 1576 B · memsz 1576 B');
    expect(cards[3]).toHaveTextContent('PT_LOAD[5] · RW');
    expect(cards[3]).toHaveTextContent('offset 0x2db8 · filesz 600 B · memsz 608 B');
    expect(cards[3]).toHaveTextContent('+8 B 仅内存（memsz − filesz，装载时清零）');

    // Clicking either a legend card or its aligned lane selects the same segment in the lens.
    fireEvent.click(cards[3]);
    expect(el('[data-lens-summary="segment"]')).toHaveTextContent('PT_LOAD[5]');
    expect(cards[3]).toHaveAttribute('data-selected', 'true');
    expect(el('[data-load-segment="5"]')).toHaveAttribute('data-selected', 'true');

    // jsdom has no layout; give the viewport a scrollable geometry to verify anchor + panning.
    Object.defineProperty(viewport, 'clientWidth', { configurable: true, value: 500 });
    Object.defineProperty(viewport, 'scrollWidth', { configurable: true, value: 2000 });
    viewport.scrollLeft = 400;

    // W / S zoom in / out continuously (×1.5 each press) and keep the viewport centre anchored.
    fireEvent.keyDown(viewport, { key: 'w' });
    expect(zoomLabel).toHaveTextContent('缩放 1.5×');
    expect(el('[data-zoom]')).toHaveAttribute('data-zoom', '1.5');
    expect(viewport.scrollLeft).toBe(400);
    fireEvent.keyDown(viewport, { key: 'w' });
    expect(zoomLabel).toHaveTextContent('缩放 2.25×');
    fireEvent.keyDown(viewport, { key: 's' });
    expect(zoomLabel).toHaveTextContent('缩放 1.5×');

    // A / D move the viewport horizontally by 20% of its width (minimum 120px).
    viewport.scrollLeft = 400;
    fireEvent.keyDown(viewport, { key: 'd' });
    expect(viewport.scrollLeft).toBe(520);
    fireEvent.keyDown(viewport, { key: 'a' });
    expect(viewport.scrollLeft).toBe(400);

    // Zoom buttons mirror the same continuous zoom; reset returns to 1× and scrolls back to the start.
    fireEvent.click(within(map).getByRole('button', { name: /放大文件地图/ }));
    expect(zoomLabel).toHaveTextContent('缩放 2.25×');
    fireEvent.click(within(map).getByRole('button', { name: /复位/ }));
    expect(zoomLabel).toHaveTextContent('缩放 1×');
    expect(viewport.scrollLeft).toBe(0);
    expect(within(map).getByRole('button', { name: /缩小文件地图/ })).toBeDisabled();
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

  it('frames sections and segments with an overview, two header walkthroughs and a wrap-up into chapter 3', async () => {
    renderAt('/ch/02');
    await waitForHelloPie();

    // 01 · Overview: common sections and segments are introduced before PT_LOAD values are used.
    const overview = screen.getByTestId('overview-section');
    expect(
      within(overview).getByRole('heading', { name: /先分清节与段：同一份文件的两种目录/ }),
    ).toBeInTheDocument();
    expect(within(overview).getByTestId('common-sections')).toHaveTextContent('.text');
    expect(within(overview).getByTestId('common-sections')).toHaveTextContent('.bss');
    expect(within(overview).getByTestId('common-sections')).toHaveTextContent('SHT_NOBITS');
    expect(within(overview).getByTestId('common-segments')).toHaveTextContent('PT_LOAD');
    expect(within(overview).getByTestId('common-segments')).toHaveTextContent('PT_INTERP');
    expect(within(overview).getByTestId('common-segments')).toHaveTextContent('PT_DYNAMIC');
    expect(within(overview).getByTestId('common-segments')).toHaveTextContent(
      '把文件的一段字节映射到虚拟地址',
    );
    expect(within(overview).getByTestId('overview-relation')).toHaveTextContent(
      '一个段里装着多个节',
    );

    // 02 · Linking view: ELF header -> section header table -> .shstrtab -> .text -> related symbols.
    const link = screen.getByTestId('link-walkthrough');
    const linkStep = () => within(link).getByTestId('link-walkthrough-step');
    const nextLink = () => fireEvent.click(within(link).getByRole('button', { name: /下一步/ }));

    expect(linkStep()).toHaveTextContent('在 ELF 头里找到节头表');
    expect(linkStep()).toHaveTextContent('e_shoff');
    expect(linkStep()).toHaveTextContent('0x39c8');
    expect(linkStep()).toHaveTextContent('64 B');
    expect(linkStep()).toHaveTextContent('37');
    expect(linkStep()).toHaveTextContent('0x39c8 + i × 0x40');

    nextLink();
    expect(linkStep()).toHaveTextContent('找到 .text 的节头表项');
    expect(linkStep()).toHaveTextContent('.text #16');
    expect(linkStep()).toHaveTextContent('0x3dc8');
    expect(linkStep()).toHaveTextContent('0xb9');
    expect(linkStep()).toHaveTextContent('SHT_PROGBITS');
    // Stepping syncs the same section to the perspective lens below.
    expect(el('[data-lens-summary="section"]')).toHaveTextContent('.text');
    expect(screen.getByTestId('lens-content')).toHaveAttribute('data-lens-mode', 'section');

    nextLink();
    expect(linkStep()).toHaveTextContent('用 sh_name 到 .shstrtab 里读出名字');
    expect(linkStep()).toHaveTextContent('0x385b + 0xb9 = 0x3914');
    expect(linkStep()).toHaveTextContent('2e 74 65 78 74 00');
    expect(linkStep()).toHaveTextContent('".text"');

    nextLink();
    expect(linkStep()).toHaveTextContent('定位节的内容与虚拟地址');
    expect(linkStep()).toHaveTextContent('0x1060 – 0x1167');
    expect(linkStep()).toHaveTextContent('ALLOC | EXECINSTR');
    expect(linkStep()).toHaveTextContent('263 B');
    expect(linkStep()).toHaveTextContent('同文件的 .data 则是 sh_addr 0x4000、sh_offset 0x3000');

    nextLink();
    expect(linkStep()).toHaveTextContent('顺着 sh_link / sh_info 看关联节');
    expect(linkStep()).toHaveTextContent('已经链接完成');
    expect(linkStep()).toHaveTextContent('main、deregister_tm_clones、register_tm_clones 等');
    expect(linkStep()).toHaveTextContent('6 个符号定义在 .text');

    // Switch the same walkthrough to .data: sh_addr ≠ sh_offset and a runtime relocation lands there.
    fireEvent.click(within(link).getByRole('button', { name: /\.data/ }));
    expect(linkStep()).toHaveTextContent('.rela.dyn × 1 条');
    expect(linkStep()).toHaveTextContent('R_X86_64_RELATIVE @ 0x4008');
    fireEvent.click(within(link).getByRole('button', { name: '4. 内容与地址' }));
    expect(linkStep()).toHaveTextContent('0x3000 – 0x3010');
    expect(linkStep()).toHaveTextContent('0x4000');
    expect(linkStep()).toHaveTextContent('sh_offset 0x3000');
    expect(within(link).getByTestId('link-walkthrough-note')).toHaveTextContent('System V gABI 4.1 Ch.4');

    // 03 · Loading view: ELF header -> program header table -> PT_LOAD[3] -> file offset 0x1060 -> .bss tail.
    const load = screen.getByTestId('load-walkthrough');
    const loadStep = () => within(load).getByTestId('load-walkthrough-step');
    const nextLoad = () => fireEvent.click(within(load).getByRole('button', { name: /下一步/ }));

    expect(loadStep()).toHaveTextContent('在 ELF 头里找到程序头表');
    expect(loadStep()).toHaveTextContent('e_phoff');
    expect(loadStep()).toHaveTextContent('0x40');
    expect(loadStep()).toHaveTextContent('56 B');
    expect(loadStep()).toHaveTextContent('13');
    expect(loadStep()).toHaveTextContent('ET_DYN');

    nextLoad();
    expect(loadStep()).toHaveTextContent('找包含目标的 PT_LOAD');
    expect(loadStep()).toHaveTextContent('0x0000000000001060');
    expect(loadStep()).toHaveTextContent('e_entry · 落在 .text');
    expect(loadStep()).toHaveTextContent('PT_LOAD[3]');
    expect(loadStep()).toHaveTextContent('0xe8');
    expect(loadStep()).toHaveTextContent('0x1000 – 0x1175');
    expect(loadStep()).toHaveTextContent('p_flags = 0x5 → R E（可读 + 可执行）');

    // The persistent PT_LOAD table marks the tracked row and shows all four real loads.
    const programTable = within(load).getByTestId('load-program-table');
    expect(programTable.querySelectorAll('[data-load-table-row]')).toHaveLength(4);
    expect(el('[data-load-table-row="3"]')).toHaveAttribute('data-target', 'true');
    expect(el('[data-load-table-row="5"]')).toHaveTextContent('(+8 补零)');

    nextLoad();
    expect(loadStep()).toHaveTextContent('文件范围怎样变成内存范围');
    expect(loadStep()).toHaveTextContent('0x1000 – 0x1175');
    expect(loadStep()).toHaveTextContent('0 B');
    expect(loadStep()).toHaveTextContent('R E · 0x1000');
    expect(loadStep()).toHaveTextContent('对齐 ✓');

    nextLoad();
    expect(loadStep()).toHaveTextContent('从目标地址反推文件偏移');
    expect(loadStep()).toHaveTextContent('file_offset = p_offset + (address − p_vaddr) = 0x1000 + (0x1060 − 0x1000) = 0x1060');
    expect(loadStep()).toHaveTextContent('f3 0f 1e fa 31 ed 49 89');
    expect(loadStep()).toHaveTextContent('ET_DYN（PIE / 共享对象）');

    nextLoad();
    expect(loadStep()).toHaveTextContent('p_memsz 比 p_filesz 多出来的地方');
    expect(loadStep()).toHaveTextContent('0x4010 · 8 B');
    expect(loadStep()).toHaveTextContent('PT_LOAD[5]');
    expect(loadStep()).toHaveTextContent('600 B → 608 B');
    expect(loadStep()).toHaveTextContent('+8 B');
    expect(loadStep()).toHaveTextContent('.bss 的 sh_addr 0x4010 正落在这个尾部 ✓');

    // Clicking a PT_LOAD row syncs the segment to the perspective lens.
    fireEvent.click(el('[data-load-table-row="5"]'));
    expect(el('[data-lens-summary="segment"]')).toHaveTextContent('PT_LOAD[5]');
    expect(screen.getByTestId('lens-content')).toHaveAttribute('data-lens-mode', 'segment');

    // Other program headers are summarized with real values and a spec reference.
    const loadNote = within(load).getByTestId('load-walkthrough-note');
    expect(loadNote).toHaveTextContent('PT_INTERP[1]');
    expect(loadNote).toHaveTextContent('/lib64/ld-linux-x86-64.so.2');
    expect(loadNote).toHaveTextContent('PT_DYNAMIC[6]');
    expect(loadNote).toHaveTextContent('.dynamic');
    expect(loadNote).toHaveTextContent('System V gABI 4.1 Ch.5');

    // 08 · Wrap-up: two routes, a reusable checklist, then a natural bridge into chapter 3.
    const summary = screen.getByTestId('chapter-summary');
    expect(within(summary).getByTestId('summary-linking-route')).toHaveTextContent('e_shoff');
    expect(within(summary).getByTestId('summary-linking-route')).toHaveTextContent('.shstrtab');
    expect(within(summary).getByTestId('summary-loading-route')).toHaveTextContent('e_phoff');
    expect(within(summary).getByTestId('summary-loading-route')).toHaveTextContent('PT_LOAD');
    expect(within(summary).getByTestId('summary-checklist')).toHaveTextContent('字节在哪？');
    expect(within(summary).getByTestId('summary-checklist')).toHaveTextContent('内存在哪？');
    expect(within(summary).getByTestId('summary-checklist')).toHaveTextContent('和谁有关？');
    expect(within(summary).getByTestId('summary-to-ch03')).toHaveAttribute('href', '/ch/03');
    expect(within(summary).getByTestId('summary-to-ch03')).toHaveTextContent(
      '下一章：从 C 到机器码 · 编译流水线',
    );
  });

  it('explains ET_REL in the loading view and switches to hello_pie from there', async () => {
    renderAt('/ch/02?artifact=hello%2Fhello.o');
    await screen.findByText(/真实产物 · hello\.o/);
    await screen.findByTestId('file-map');

    // The overview names the current ET_REL sample and explains why no PT_LOAD exists yet.
    expect(screen.getByTestId('overview-relation')).toHaveTextContent('ET_REL 目标文件');
    expect(screen.getByTestId('overview-relation')).toHaveTextContent('e_phoff = 0');

    // Linking view still works on the ET_REL object: header table -> .text -> .rela.text.
    const linkStep = () => within(screen.getByTestId('link-walkthrough')).getByTestId('link-walkthrough-step');
    expect(linkStep()).toHaveTextContent('0x8b8');
    expect(linkStep()).toHaveTextContent('23');
    fireEvent.click(
      within(screen.getByTestId('link-walkthrough')).getByRole('button', { name: '4. 内容与地址' }),
    );
    expect(linkStep()).toHaveTextContent('0x40 – 0x5e');
    expect(linkStep()).toHaveTextContent('ET_REL 的 sh_addr = 0');
    fireEvent.click(
      within(screen.getByTestId('link-walkthrough')).getByRole('button', { name: '5. 关联节' }),
    );
    expect(linkStep()).toHaveTextContent('.rela.text × 2 条');
    expect(linkStep()).toHaveTextContent('R_X86_64_PC32 .rodata');
    expect(linkStep()).toHaveTextContent('R_X86_64_PLT32 puts');
    expect(linkStep()).toHaveTextContent('main');

    // Loading view falls back to an ET_REL explanation instead of faking PT_LOAD values.
    const fallback = screen.getByTestId('load-etrel-fallback');
    expect(fallback).toHaveTextContent('e_phoff = 0');
    expect(fallback).toHaveTextContent('e_phnum = 0');
    expect(fallback).toHaveTextContent('没有程序头表');
    expect(screen.queryByTestId('load-program-table')).not.toBeInTheDocument();

    // The provided button switches to hello_pie, and the loading walkthrough becomes real.
    fireEvent.click(screen.getByTestId('load-switch-to-hello-pie'));
    await waitFor(() => {
      expect(screen.queryByTestId('load-etrel-fallback')).not.toBeInTheDocument();
    });
    await screen.findByText(/真实产物 · hello_pie/);
    const load = screen.getByTestId('load-walkthrough');
    expect(within(load).getByTestId('load-walkthrough-step')).toHaveTextContent('e_phoff');
    expect(within(load).getByTestId('load-walkthrough-step')).toHaveTextContent('0x40');
    expect(within(load).getByTestId('load-walkthrough-step')).toHaveTextContent('13');
  });

  it('shows real source → section → segment mappings for the selected artifact', async () => {
    renderAt('/ch/02');
    await screen.findByTestId('file-map', {}, { timeout: 5000 });
    const map = await screen.findByTestId('ch02-source-map', {}, { timeout: 4000 });
    expect(map).toHaveTextContent('src/hello/hello.c');
    expect(map).toHaveTextContent('puts("Hello from ELF!");');
    expect(within(map).getByTestId('ch02-source-map-item-main')).toHaveTextContent(
      '.text 0x1060 · 0x107（263 B）',
    );
    expect(within(map).getByTestId('ch02-source-map-item-literal')).toHaveTextContent(
      '.rodata 0x2000 · 0x14（20 B）',
    );

    // Switching to tiny_flat loads tiny.S and its real section addresses.
    fireEvent.change(screen.getByLabelText(/选择真实 ELF 样本/), {
      target: { value: 'tiny/tiny_flat' },
    });
    await waitFor(() => {
      const tinyMap = screen.queryByTestId('ch02-source-map');
      expect(tinyMap).toBeTruthy();
      expect(tinyMap).toHaveTextContent('src/tiny/tiny.S');
    }, { timeout: 5000 });
    const tinyMap = screen.getByTestId('ch02-source-map');
    expect(tinyMap).toHaveTextContent('.ascii "hello from tiny\\n"');
    expect(within(tinyMap).getByTestId('ch02-source-map-item-message')).toHaveTextContent(
      '.rodata 0x401000 · 0x10（16 B）',
    );
    expect(within(tinyMap).getByTestId('ch02-source-map-item-magic')).toHaveTextContent(
      '.data 0x402000 · 0x8（8 B）',
    );
    expect(within(tinyMap).getByTestId('ch02-source-map-item-scratch')).toHaveTextContent(
      '.bss 0x402010 · 0x40（64 B，NOBITS）',
    );
    expect(within(tinyMap).getByTestId('ch02-source-map-item-start')).toHaveTextContent(
      '.text 0x400000 · 0x2a（42 B）',
    );

    // calc/main.o shows its real ET_REL source mapping.
    fireEvent.change(screen.getByLabelText(/选择真实 ELF 样本/), {
      target: { value: 'calc/main.o' },
    });
    await waitFor(() => {
      expect(screen.queryByTestId('ch02-source-map')).toHaveTextContent('src/calc/main.c');
    }, { timeout: 5000 });
    const calcMap = screen.getByTestId('ch02-source-map');
    expect(calcMap).toHaveTextContent('int main(void)');
    expect(calcMap).toHaveTextContent('ET_REL：无程序头 · sh_addr = 0');
  });
});
