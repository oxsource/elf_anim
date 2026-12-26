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

describe('Chapter 01 · ELF64 header structure', () => {
  it('renders the generic ELF64 header layout and syncs the field map with the decode panel', async () => {
    renderAt('/ch/01');
    expect(
      screen.getByRole('heading', { level: 1, name: /ELF 头：文件的身份证/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('规范结构 · System V gABI 4.1')).toBeInTheDocument();
    expect(screen.queryByLabelText('选择真实样本')).toBeNull();
    expect(screen.queryByTestId('header-hex-viewer')).toBeNull();
    expect(screen.queryByTestId('hello-source-map')).toBeNull();
    expect(document.body.textContent).not.toContain('hello_pie');
    expect(screen.getByRole('region', { name: 'ELF64 头总览' })).toBeInTheDocument();
    expect(screen.getByText('规范定义 · 不含具体文件值')).toBeInTheDocument();

    const fieldMap = await screen.findByTestId('header-field-map');

    // The ELF64 header is laid out as an 8-column byte map: 8 rows of 8 bytes,
    // with each field block spanning its real byte size at its exact offset.
    expect(
      screen.getByRole('heading', { name: /头部内存排布：点字段，立即看清规范定义/ }),
    ).toBeInTheDocument();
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
    expect(
      document.querySelector('[data-field-row="00"]')?.querySelectorAll('[data-field-card]'),
    ).toHaveLength(5);
    expect(
      document.querySelector('[data-field-row="08"]')?.querySelectorAll('[data-field-card]'),
    ).toHaveLength(2);
    expect(
      document.querySelector('[data-field-row="10"]')?.querySelectorAll('[data-field-card]'),
    ).toHaveLength(3);
    expect(
      document.querySelector('[data-field-row="18"] [data-field-card="entry"]'),
    ).not.toBeNull();

    // Initial selection is e_entry; the hint explains the generic virtual-address rule.
    expect(el('[data-field-card="entry"]')).toHaveAttribute('data-selected', 'true');
    expect(el('[data-field-card="entry"]')).toHaveAttribute('data-active', 'true');
    expect(el('[data-field-card="type"]')).not.toHaveAttribute('data-active');
    expect(screen.getByTestId('decoded-value')).toHaveTextContent(
      '虚拟地址（ELF32 为 4 字节 u32）',
    );
    const entryHint = screen.getByTestId('entry-hint');
    expect(entryHint).toHaveTextContent('e_entry 是虚拟地址而不是文件偏移');
    expect(within(entryHint).getByRole('link')).toHaveAttribute('href', '/ch/02?focus=entry');

    // Decode panel has a fixed height so switching fields never shifts the page.
    expect(screen.getByTestId('bits-decode-panel')).toHaveClass('h-[708px]');

    // Clicking a field block updates selection + decode panel together.
    fireEvent.click(el('[data-field-card="type"]'));
    expect(el('[data-field-card="type"]')).toHaveAttribute('data-selected', 'true');
    expect(el('[data-field-card="type"]')).toHaveAttribute('data-active', 'true');
    expect(el('[data-field-card="entry"]')).not.toHaveAttribute('data-selected');
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'type');
    expect(screen.getByTestId('decoded-value')).toHaveTextContent('ET_REL=1');
    expect(screen.getByTestId('decoded-value')).toHaveTextContent('ET_DYN=3');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent(
      'C 类型：Elf64_Half（u16）',
    );
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('bits 0–7 · 低字节');
    // The analysis panel explains purpose and when to use the field, not endian arithmetic.
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('有什么用');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('决定文件类型');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('什么时候用');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('内核决定如何装载');
    expect(screen.getByTestId('header-field-inspector')).not.toHaveTextContent('反过来的字节序');

    // Hover previews another field, then reverts to the pinned selection.
    fireEvent.mouseEnter(el('[data-field-card="machine"]'));
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'machine');
    expect(el('[data-field-card="machine"]')).toHaveAttribute('data-active', 'true');
    expect(el('[data-field-card="type"]')).not.toHaveAttribute('data-active');
    expect(screen.getByTestId('decoded-value')).toHaveTextContent('EM_X86_64=62');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('目标指令集架构');
    fireEvent.mouseLeave(el('[data-field-card="machine"]'));
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'type');

    // The decode panel has its own field selector and prev/next buttons.
    const fieldSelector = screen.getByTestId('field-selector') as HTMLSelectElement;
    fireEvent.change(fieldSelector, { target: { value: 'entry' } });
    expect(fieldSelector.value).toBe('entry');
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'entry');
    expect(screen.getByTestId('entry-hint')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '下一个字段' }));
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'phoff');
    expect(el('[data-field-card="phoff"]')).toHaveAttribute('data-active', 'true');
    expect(fieldSelector.value).toBe('phoff');

    fireEvent.click(screen.getByRole('button', { name: '上一个字段' }));
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'entry');

    fireEvent.change(fieldSelector, { target: { value: 'machine' } });
    expect(screen.getByTestId('header-field-inspector')).toHaveAttribute('data-field', 'machine');
    expect(el('[data-field-card="machine"]')).toHaveAttribute('data-active', 'true');
    expect(screen.getByTestId('decoded-value')).toHaveTextContent('EM_X86_64=62');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent('目标指令集架构');
    expect(screen.getByTestId('header-field-inspector')).toHaveTextContent(
      '内核装载前检查架构是否匹配',
    );
  });

  it('runs the generic little-endian 2D byte demo with a text note', async () => {
    renderAt('/ch/01');
    await screen.findByTestId('header-field-map');
    expect(document.body.textContent).not.toContain('真实产物');
    expect(document.body.textContent).not.toContain('Check yourself');
    expect(screen.queryByTestId('header-challenge')).toBeNull();

    expect(screen.getByRole('heading', { name: /小端组合/ })).toBeInTheDocument();
    expect(screen.getByText('教学示例 · 规范常量')).toBeInTheDocument();
    const endian = screen.getByTestId('endian-demo');
    expect(endian).toHaveTextContent('规范编码示例');
    expect(endian).toHaveTextContent('ET_DYN');
    expect(endian).toHaveTextContent('小端把低位字节排在文件前面');

    // The math stays in the text note below; the scene itself is a 2D byte animation.
    expect(within(endian).queryAllByTestId('weight-slot')).toHaveLength(0);
    expect(within(endian).getByTestId('endian-scene')).toHaveClass('h-[286px]');
    const note = within(endian).getByTestId('endian-note');
    expect(note).toHaveTextContent('计算备注');
    expect(note).toHaveTextContent('0x03×256');
    expect(note).toHaveTextContent('0x0003');
    expect(note).toHaveTextContent('ET_DYN');
    expect(note).toHaveTextContent('0x0300');

    // Step 1: bytes in file order; value slots are still placeholders.
    expect(within(endian).getByTestId('endian-file-byte-0')).toHaveTextContent('0x03');
    expect(within(endian).getByTestId('endian-file-byte-1')).toHaveTextContent('0x00');
    expect(within(endian).getByTestId('endian-slot-placeholder-high')).toHaveTextContent('?');
    expect(within(endian).getByTestId('endian-slot-placeholder-low')).toHaveTextContent('?');
    expect(within(endian).queryByTestId('endian-result')).not.toBeInTheDocument();

    // Step 2: low byte moves to bits 7–0, high byte moves to bits 15–8.
    fireEvent.click(within(endian).getByRole('button', { name: /下一步/ }));
    expect(within(endian).queryByTestId('endian-file-byte-0')).not.toBeInTheDocument();
    expect(within(endian).getByTestId('endian-slot-low')).toHaveTextContent('0x03');
    expect(within(endian).getByTestId('endian-slot-high')).toHaveTextContent('0x00');
    expect(within(endian).queryByTestId('endian-result')).not.toBeInTheDocument();

    // Step 3: merged 16-bit result.
    fireEvent.click(within(endian).getByRole('button', { name: /下一步/ }));
    expect(within(endian).getByTestId('endian-result')).toHaveTextContent('0x0003');
    expect(within(endian).getByRole('button', { name: /重播/ })).toBeInTheDocument();

    // Switching fields resets to file order and shows the matching text note.
    fireEvent.click(within(endian).getByRole('tab', { name: 'e_machine' }));
    expect(within(endian).queryByTestId('endian-result')).not.toBeInTheDocument();
    const machineNote = within(endian).getByTestId('endian-note');
    expect(machineNote).toHaveTextContent('0x3e×256');
    expect(machineNote).toHaveTextContent('0x003e');
    expect(machineNote).toHaveTextContent('0x3e00');
    expect(machineNote).toHaveTextContent('EM_X86_64');

    fireEvent.click(within(endian).getByRole('button', { name: /3\. 合并读取/ }));
    expect(within(endian).getByTestId('endian-result')).toHaveTextContent('0x003e');
    expect(within(endian).getByTestId('endian-slot-low')).toHaveTextContent('0x3e');
    expect(within(endian).getByTestId('endian-slot-high')).toHaveTextContent('0x00');
    expect(within(endian).getAllByText('EM_X86_64').length).toBeGreaterThan(0);
    expect(window.localStorage.getItem('elf-anim:progress:v1')).toBeNull();
  });

  it('maps GNU readelf -h output lines to generic ELF header fields', async () => {
    renderAt('/ch/01');
    await screen.findByTestId('header-field-map');

    expect(
      screen.getByRole('heading', { name: /readelf -h 的输出行对应哪个字段/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('格式示意 · 非某个文件的真实输出')).toBeInTheDocument();
    const bodyText = document.body.textContent ?? '';
    expect(bodyText).not.toContain('0x1060');
    expect(bodyText).not.toContain('14792');
    expect(bodyText).not.toContain('readelf -hW hello');

    const formatSample = screen.getByText(/^ELF Header:/);
    expect(formatSample).toHaveTextContent('ELF Header:');
    expect(formatSample).toHaveTextContent('Entry point address: <e_entry>');
    expect(formatSample).toHaveTextContent('<e_phnum>');
    expect(formatSample).toHaveTextContent('<e_shstrndx>');

    const table = screen.getByTestId('readelf-field-map');
    expect(table.querySelectorAll('tbody tr')).toHaveLength(19);
    expect(table).toHaveTextContent('Entry point address');
    expect(table).toHaveTextContent('e_entry');
    expect(table).toHaveTextContent('Number of section headers');
    expect(table).toHaveTextContent('e_shnum');
    expect(table).toHaveTextContent('Section header string table index');
    expect(table).toHaveTextContent('e_shstrndx');
    expect(bodyText).toContain('本章只描述 ELF64 头的字段定义与编码规则');
  });

  it('ends with a generic bridge from the ELF header to program and section headers', async () => {
    renderAt('/ch/01');
    await screen.findByTestId('header-field-map');

    const bridge = screen.getByTestId('header-to-tables');
    expect(
      within(bridge).getByRole('heading', {
        name: /头部之后：为什么还需要程序头表和节头表/,
      }),
    ).toBeInTheDocument();
    expect(bridge.textContent).not.toContain('0x39c8');
    expect(bridge.textContent).not.toContain('2,368');

    const linking = within(bridge).getByTestId('view-linking-card');
    expect(linking).toHaveTextContent('LINKING VIEW · 链接视图');
    expect(linking).toHaveTextContent('e_shoff');
    expect(linking).toHaveTextContent('8 B · 节头表的文件偏移');
    expect(linking).toHaveTextContent('64 B × 项数 = 整张表大小');
    expect(linking).toHaveTextContent('e_shstrndx');
    expect(linking).toHaveTextContent('.shstrtab');
    expect(linking).toHaveTextContent('第 2 章读节');
    expect(linking).toHaveTextContent('第 4 章');
    expect(linking).toHaveTextContent('第 5 章');

    const execution = within(bridge).getByTestId('view-execution-card');
    expect(execution).toHaveTextContent('EXECUTION VIEW · 执行视图');
    expect(execution).toHaveTextContent('e_phoff');
    expect(execution).toHaveTextContent('8 B · 程序头表的文件偏移');
    expect(execution).toHaveTextContent('56 B × 项数 = 整张表大小');
    expect(execution).toHaveTextContent('e_phnum');
    expect(execution).toHaveTextContent('第 6 章');
    expect(execution).toHaveTextContent('第 7 章');
    const note = within(execution).getByTestId('program-header-note');
    expect(note).toHaveTextContent('e_phoff = 0 且 e_phnum = 0');
    expect(note).toHaveTextContent('ET_REL');
    expect(note).toHaveTextContent('没有程序头表');

    expect(within(bridge).queryByTestId('spec-quotes')).toBeNull();
    expect(bridge.textContent).not.toContain('For convenience and efficiency');

    const cta = within(bridge).getByTestId('bridge-to-ch02');
    expect(cta).toHaveAttribute('href', '/ch/02');
    expect(cta).toHaveTextContent('继续第 2 章：节、段与符号');
  });
});
