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
  it('always uses the fixed hello_pie sample and ignores artifact query params', async () => {
    renderAt('/ch/02?artifact=hello%2Fhello.o');
    await waitForHelloPie();
    expect(screen.queryByLabelText(/选择真实 ELF 样本/)).toBeNull();
    expect(screen.queryByTestId('ch02-source-map')).toBeNull();
    expect(screen.queryByText(/hello\.o/)).toBeNull();
  });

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
    expect(screen.getByTestId('lens-content')).toHaveTextContent(
      '文件里没有这段字节：只存在于内存',
    );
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
    renderAt('/ch/02?focus=entry');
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
    expect(within(bssPanel).getByTestId('bss-history')).toHaveTextContent(
      'Block Started by Symbol',
    );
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

  it('animates link and load lookup steps with memory-structure arrows and step records', async () => {
    renderAt('/ch/02');
    await waitForHelloPie();

    const link = screen.getByTestId('link-walkthrough');
    const linkView = within(link).getByTestId('link-addressing-view');
    expect(linkView).not.toHaveClass('border');
    expect(linkView).toHaveTextContent('内存结构视图 · 箭头线逐步寻址');
    expect(linkView).toHaveTextContent('目标位置 · e_shoff 0x39c8');
    const linkMemory = within(linkView).getByTestId('link-addressing-view-memory');
    expect(linkMemory.parentElement).toHaveClass('grid');
    expect(linkMemory.parentElement).toHaveTextContent('当前查询与步骤记录');
    expect(linkMemory.querySelector('.overflow-x-auto')).toBeNull();
    const linkSvg = linkMemory.querySelector('svg');
    expect(linkSvg).toHaveClass('mx-auto', 'w-full');
    expect(linkSvg).toHaveAttribute('viewBox', '0 0 680 544');
    expect(linkSvg?.parentElement?.getAttribute('style')).toContain('aspect-ratio');
    expect(linkSvg?.parentElement).toHaveClass('max-w-[540px]');
    expect(linkMemory).toHaveClass('h-full');
    expect(within(linkView).getByTestId('link-addressing-view-steps')).toHaveClass('h-full');
    expect(within(link).getByTestId('link-trace-gap-0')).toHaveTextContent('不相关区间');
    expect(within(link).getByTestId('link-trace-gap-0')).toHaveTextContent('4,128 B');
    expect(within(link).getByTestId('link-trace-gap-1')).toHaveTextContent('9,972 B');
    expect(within(link).getByTestId('link-trace-gap-2')).toHaveTextContent('3 B');
    expect(within(linkView).getByTestId('link-addressing-view-steps')).toHaveTextContent(
      '当前查询与步骤记录',
    );
    const linkStepsPane = within(link).getByTestId('link-addressing-view-steps');
    expect(within(linkStepsPane).getByTestId('link-trace-log-current')).toBeInTheDocument();
    const linkControls = within(link).getByTestId('link-addressing-view-controls');
    expect(within(linkControls).getByRole('button', { name: /下一步/ })).toBeInTheDocument();
    expect(linkControls).toHaveClass('border-t');
    const linkShtNode = within(link).getByTestId('link-trace-node-sht');
    const linkShtAddress = within(linkShtNode).getByText('file 0x39c8');
    expect(linkShtAddress).toHaveAttribute('fill', '#8aa3ad');
    const linkBlockRect = linkShtNode.querySelector('rect');
    expect(Number(linkShtAddress.getAttribute('x'))).toBeLessThan(
      Number(linkBlockRect?.getAttribute('x')),
    );
    expect(within(link).getByTestId('link-addressing-view-target-address')).toHaveTextContent(
      '目标位置 · e_shoff 0x39c8',
    );
    expect(within(link).getByTestId('link-trace-log-current')).toHaveTextContent(
      'ELF 头 @ file offset 0x0',
    );
    const linkLog = within(link).getByTestId('link-trace-log');
    expect(linkLog).toHaveTextContent('寻址步骤记录');
    expect(linkLog).toHaveTextContent('已记录 1 / 5 步');
    expect(linkLog.querySelectorAll('[data-testid^="link-trace-log-item-"]')).toHaveLength(5);
    expect(within(linkLog).getByTestId('link-trace-log-item-0')).toHaveAttribute(
      'data-state',
      'current',
    );
    expect(within(linkLog).getByTestId('link-trace-log-item-1')).toHaveAttribute(
      'data-state',
      'pending',
    );
    expect(within(link).getByTestId('link-trace-node-elf')).toHaveAttribute('data-active', 'true');
    expect(within(link).getByTestId('link-trace-arrow-elf-to-sht')).toHaveAttribute(
      'data-visible',
      'true',
    );
    expect(within(link).getByTestId('link-trace-arrow-elf-to-sht')).toHaveTextContent('1');
    expect(within(link).queryByTestId('link-trace-arrow-sht-to-name')).toBeNull();
    expect(within(link).queryByTestId('link-trace-arrow-sht-to-section')).toBeNull();
    expect(linkView.querySelectorAll('path.trace-arrow-path').length).toBeGreaterThan(0);

    const nextLink = () =>
      fireEvent.click(within(link).getAllByRole('button', { name: /下一步/ })[0]);

    nextLink();
    expect(within(link).getByTestId('link-trace-node-sht')).toHaveAttribute('data-active', 'true');
    expect(
      within(within(link).getByTestId('link-trace-node-sht')).getByText('file 0x39c8'),
    ).toHaveAttribute('fill', '#45c6f0');
    expect(within(link).getByTestId('link-trace-node-elf')).not.toHaveAttribute('data-active');
    expect(within(link).getByTestId('link-trace-log-item-0')).toHaveAttribute('data-state', 'done');
    expect(within(link).getByTestId('link-trace-log-item-1')).toHaveAttribute(
      'data-state',
      'current',
    );
    expect(within(link).getByTestId('link-trace-log')).toHaveTextContent('已记录 2 / 5 步');

    nextLink();
    expect(within(link).getByTestId('link-trace-node-shstrtab')).toHaveAttribute(
      'data-active',
      'true',
    );
    expect(within(link).getByTestId('link-trace-arrow-sht-to-name')).toHaveAttribute(
      'data-visible',
      'true',
    );
    expect(within(link).getByTestId('link-trace-arrow-sht-to-name')).toHaveTextContent('2');
    expect(within(link).getByTestId('link-trace-log-item-2')).toHaveTextContent('读节名');
    expect(within(link).queryByTestId('link-trace-arrow-sht-to-section')).toBeNull();

    nextLink();
    expect(within(link).getByTestId('link-trace-node-section')).toHaveAttribute(
      'data-active',
      'true',
    );
    expect(within(link).getByTestId('link-trace-arrow-sht-to-section')).toHaveAttribute(
      'data-visible',
      'true',
    );
    expect(within(link).getByTestId('link-trace-arrow-sht-to-section')).toHaveTextContent('3');

    nextLink();
    expect(within(link).getByTestId('link-trace-node-related')).toHaveAttribute(
      'data-active',
      'true',
    );
    expect(within(link).getByTestId('link-trace-arrow-sht-to-related')).toHaveAttribute(
      'data-visible',
      'true',
    );
    expect(within(link).getByTestId('link-trace-arrow-sht-to-related')).toHaveTextContent('4');
    expect(within(link).getByTestId('link-trace-log')).toHaveTextContent('已记录 5 / 5 步');

    const load = screen.getByTestId('load-walkthrough');
    const loadView = within(load).getByTestId('load-addressing-view');
    expect(loadView).not.toHaveClass('border');
    expect(loadView).toHaveTextContent('内存结构视图 · 箭头线逐步寻址');
    const loadSvg = within(loadView)
      .getByTestId('load-addressing-view-memory')
      .querySelector('svg');
    expect(loadSvg).toHaveAttribute('viewBox', '0 0 680 544');
    expect(within(load).getByTestId('load-trace-arrow-elf-to-pht')).toHaveTextContent('1');
    const loadStepsPane = within(load).getByTestId('load-addressing-view-steps');
    expect(within(loadStepsPane).getByTestId('load-trace-log-current')).toBeInTheDocument();
    const loadControls = within(load).getByTestId('load-addressing-view-controls');
    expect(within(loadControls).getByRole('button', { name: /下一步/ })).toBeInTheDocument();
    const loadGap = within(load).getByTestId('load-trace-gap-to-bss');
    expect(within(loadGap).getByText('mem 0x1175')).toHaveAttribute('text-anchor', 'end');
    const loadLog = within(load).getByTestId('load-trace-log');
    expect(loadLog).toHaveTextContent('已记录 1 / 5 步');
    expect(within(load).getByTestId('load-trace-node-elf')).toHaveAttribute('data-active', 'true');
    expect(within(load).getByTestId('load-trace-arrow-elf-to-pht')).toHaveAttribute(
      'data-visible',
      'true',
    );
    expect(within(load).queryByTestId('load-trace-arrow-pht-to-mapping')).toBeNull();
    expect(within(load).queryByTestId('load-trace-arrow-mapping-to-file')).toBeNull();
    expect(within(load).queryByTestId('load-trace-arrow-pht-to-zero')).toBeNull();

    const nextLoad = () =>
      fireEvent.click(within(load).getAllByRole('button', { name: /下一步/ })[0]);

    nextLoad();
    expect(within(load).getByTestId('load-trace-node-pht')).toHaveAttribute('data-active', 'true');
    expect(within(load).getByTestId('load-trace-arrow-pht-to-mapping')).toHaveAttribute(
      'data-visible',
      'true',
    );
    expect(within(load).getByTestId('load-trace-arrow-pht-to-mapping')).toHaveTextContent('2');
    expect(within(load).getByTestId('load-trace-log')).toHaveTextContent('已记录 2 / 5 步');

    nextLoad();
    expect(within(load).getByTestId('load-trace-node-mapping')).toHaveAttribute(
      'data-active',
      'true',
    );
    expect(within(load).getByTestId('load-trace-arrow-mapping-to-file')).toHaveAttribute(
      'data-visible',
      'true',
    );
    expect(within(load).getByTestId('load-trace-arrow-mapping-to-file')).toHaveTextContent('3');
    expect(within(load).getByTestId('load-trace-log-item-2')).toHaveAttribute(
      'data-state',
      'current',
    );

    nextLoad();
    expect(within(load).getByTestId('load-trace-node-file-bytes')).toHaveAttribute(
      'data-active',
      'true',
    );
    expect(within(load).getByTestId('load-trace-node-file-bytes')).toHaveTextContent(
      'file_offset = 0x1060',
    );

    nextLoad();
    expect(within(load).getByTestId('load-trace-node-zero-tail')).toHaveAttribute(
      'data-active',
      'true',
    );
    expect(within(load).getByTestId('load-trace-arrow-pht-to-zero')).toHaveAttribute(
      'data-visible',
      'true',
    );
    expect(within(load).getByTestId('load-trace-arrow-pht-to-zero')).toHaveTextContent('4');
    expect(within(load).getByTestId('load-trace-log')).toHaveTextContent('已记录 5 / 5 步');
    expect(loadView.querySelectorAll('path.trace-arrow-path').length).toBeGreaterThan(0);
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

  it('frames sections and segments with an overview, two header walkthroughs and a wrap-up into chapter 3', async () => {
    renderAt('/ch/02');
    await waitForHelloPie();

    // 01 · Overview starts directly with the member lists and the fixed sample relation.
    const overview = screen.getByTestId('overview-section');
    expect(
      within(overview).getByRole('heading', { name: /常见节与段：成员速查与当前文件实例/ }),
    ).toBeInTheDocument();
    expect(within(overview).queryByText('SECTION · 节 · 链接视图')).toBeNull();
    expect(within(overview).queryByText('SEGMENT · 段 · 执行视图')).toBeNull();
    expect(within(overview).getByTestId('common-sections')).toHaveTextContent('.text');
    expect(within(overview).getByTestId('common-sections')).toHaveTextContent('.bss');
    expect(within(overview).getByTestId('common-sections')).toHaveTextContent('SHT_NOBITS');
    const sectionCards = within(overview).getByTestId('common-sections');
    expect(sectionCards).toHaveTextContent('.symtab');
    expect(sectionCards).toHaveTextContent('不随进程装载');
    expect(sectionCards).toHaveTextContent('.dynsym');
    expect(sectionCards).toHaveTextContent('随所在 PT_LOAD 进入内存');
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
    const linkStep = () => within(link).getByTestId('link-trace-log-current');
    const nextLink = () => fireEvent.click(within(link).getByRole('button', { name: /下一步/ }));

    expect(linkStep()).toHaveTextContent('ELF 头不存节的内容');
    expect(linkStep()).toHaveTextContent('e_shoff');
    expect(linkStep()).toHaveTextContent('0x39c8');
    expect(linkStep()).toHaveTextContent('64 B');
    expect(linkStep()).toHaveTextContent('37');
    expect(linkStep()).toHaveTextContent('0x39c8 + i × 0x40');

    nextLink();
    expect(linkStep()).toHaveTextContent('节头表 #16 .text');
    expect(linkStep()).toHaveTextContent('sh_name');
    expect(linkStep()).toHaveTextContent('0x3dc8');
    expect(linkStep()).toHaveTextContent('0xb9');
    expect(linkStep()).toHaveTextContent('SHT_PROGBITS');
    // Stepping syncs the same section to the perspective lens below.
    expect(el('[data-lens-summary="section"]')).toHaveTextContent('.text');
    expect(screen.getByTestId('lens-content')).toHaveAttribute('data-lens-mode', 'section');

    nextLink();
    expect(linkStep()).toHaveTextContent('把 .shstrtab 的 sh_offset 加上 sh_name');
    expect(linkStep()).toHaveTextContent('0x385b + 0xb9 = 0x3914');
    expect(linkStep()).toHaveTextContent('2e 74 65 78 74 00');
    expect(linkStep()).toHaveTextContent('".text"');

    nextLink();
    expect(linkStep()).toHaveTextContent('sh_offset 与 sh_size 给出节在文件里的字节范围');
    expect(linkStep()).toHaveTextContent('0x1060 – 0x1167');
    expect(linkStep()).toHaveTextContent('ALLOC | EXECINSTR');
    expect(linkStep()).toHaveTextContent('263 B');
    expect(linkStep()).toHaveTextContent('同文件的 .data 则是 sh_addr 0x4000、sh_offset 0x3000');

    nextLink();
    expect(linkStep()).toHaveTextContent('sh_link 指向配套的表');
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
    expect(within(link).getByTestId('link-walkthrough-note')).toHaveTextContent(
      'System V gABI 4.1 Ch.4',
    );

    // 03 · Loading view: ELF header -> program header table -> PT_LOAD[3] -> file offset 0x1060 -> .bss tail.
    const load = screen.getByTestId('load-walkthrough');
    const loadStep = () => within(load).getByTestId('load-trace-log-current');
    const nextLoad = () => fireEvent.click(within(load).getByRole('button', { name: /下一步/ }));

    expect(loadStep()).toHaveTextContent('装载器先读 ELF 头的这四个字段');
    expect(loadStep()).toHaveTextContent('e_phoff');
    expect(loadStep()).toHaveTextContent('0x40');
    expect(loadStep()).toHaveTextContent('56 B');
    expect(loadStep()).toHaveTextContent('13');
    expect(loadStep()).toHaveTextContent('ET_DYN');

    nextLoad();
    expect(loadStep()).toHaveTextContent('程序头 #3 PT_LOAD[3]');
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
    expect(loadStep()).toHaveTextContent('p_offset 开始的 p_filesz 个字节被映射');
    expect(loadStep()).toHaveTextContent('0x1000 – 0x1175');
    expect(loadStep()).toHaveTextContent('0 B');
    expect(loadStep()).toHaveTextContent('R E · 0x1000');
    expect(loadStep()).toHaveTextContent('对齐 ✓');

    nextLoad();
    expect(loadStep()).toHaveTextContent('目标地址落在哪个 PT_LOAD 确定后');
    expect(loadStep()).toHaveTextContent(
      'file_offset = p_offset + (address − p_vaddr) = 0x1000 + (0x1060 − 0x1000) = 0x1060',
    );
    expect(loadStep()).toHaveTextContent('f3 0f 1e fa 31 ed 49 89');
    expect(loadStep()).toHaveTextContent('ET_DYN（PIE / 共享对象）');

    nextLoad();
    expect(loadStep()).toHaveTextContent('可写数据段常常 p_memsz > p_filesz');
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
    expect(within(summary).getByTestId('summary-checklist')).toHaveTextContent(
      'p_filesz 之后到 p_memsz 的部分',
    );
    expect(within(summary).getByTestId('summary-to-ch03')).toHaveAttribute('href', '/ch/03');
    expect(within(summary).getByTestId('summary-to-ch03')).toHaveTextContent(
      '下一章：从 C 到机器码 · 编译流水线',
    );
  });

  it('explains dynamic relocation r_offset as a virtual address in the symbols panel', async () => {
    renderAt('/ch/02');
    await waitForHelloPie();

    const panel = screen.getByTestId('symbols-relocations-panel');
    fireEvent.click(within(panel).getByRole('button', { name: /\.rela\.plt/ }));
    fireEvent.click(within(panel).getAllByRole('button', { name: /R_X86_64_JUMP_SLOT/ })[0]);
    expect(within(panel).getByText(/r_offset = 0x00003fd0/)).toHaveTextContent(
      '虚拟地址，落在 .got',
    );
    expect(within(panel).getByText(/r_offset = 0x00003fd0/)).toHaveTextContent(
      'sh_info = 24（.got）',
    );
  });
});
