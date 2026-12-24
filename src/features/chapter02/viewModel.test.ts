// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf, SECTION_TYPES, type ParsedElf } from '../../core/elf';
import {
  classifySection,
  computeFileLayout,
  dynamicTargetSectionIndex,
  findSectionAtFileOffset,
  overlapForSectionAndProgram,
  resolveSelection,
  sectionsForProgram,
  selectionKey,
} from './viewModel';

function loadElf(relativePath: string): { elf: ParsedElf; bytes: Uint8Array } {
  const bytes = new Uint8Array(readFileSync(path.resolve(process.cwd(), 'public/samples', relativePath)));
  const result = parseElf(bytes);
  if (!result.ok) throw new Error(`${relativePath}: ${result.error.message}`);
  return { elf: result.value, bytes };
}

const hello = loadElf('hello/hello_pie');
const calcMain = loadElf('calc/main.o');
const libgreet = loadElf('greet/libgreet.so.1');

function sectionIndexByName(elf: ParsedElf, name: string): number {
  const section = elf.sections.find((candidate) => candidate.name === name);
  if (!section) throw new Error(`missing section ${name}`);
  return section.index;
}

describe('chapter 2 view model on real hello_pie', () => {
  it('builds a file layout without NOBITS bytes, sorted by real offsets', () => {
    const layout = computeFileLayout(hello.elf, hello.bytes.length);
    expect(layout.blocks.length).toBeGreaterThan(30);
    expect(layout.blocks.some((block) => block.section.name === '.bss')).toBe(false);
    expect(layout.blocks.some((block) => block.section.type === SECTION_TYPES.SHT_NOBITS)).toBe(false);
    for (let i = 1; i < layout.blocks.length; i += 1) {
      expect(layout.blocks[i].offset).toBeGreaterThanOrEqual(
        layout.blocks[i - 1].offset + layout.blocks[i - 1].size,
      );
    }
    const text = layout.blocks.find((block) => block.section.name === '.text');
    expect(text).toMatchObject({ offset: 0x1060, size: 0x107, category: 'code' });
    const trailingGap = layout.gaps.find((gap) => gap.offset === Number(hello.elf.header.shoff));
    expect(trailingGap).toMatchObject({ label: '节头表 + 尾部元数据' });
    expect(trailingGap?.size).toBe(hello.elf.header.shnum * hello.elf.header.shentsize);
    // Gaps + blocks cover the file contiguously from byte 0.
    let cursor = 0;
    const spans = [
      ...layout.blocks.map((block) => ({ offset: block.offset, size: block.size })),
      ...layout.gaps.map((gap) => ({ offset: gap.offset, size: gap.size })),
    ].sort((a, b) => a.offset - b.offset);
    for (const span of spans) {
      expect(span.offset).toBe(cursor);
      cursor += span.size;
    }
    expect(cursor).toBe(hello.bytes.length);
    expect(layout.gaps[0].label).toContain('ELF 头');
  });

  it('classifies sections into consistent categories', () => {
    const category = (name: string) => classifySection(hello.elf.sections[sectionIndexByName(hello.elf, name)]);
    expect(category('.text')).toBe('code');
    expect(category('.rodata')).toBe('rodata');
    expect(category('.data')).toBe('data');
    expect(category('.bss')).toBe('bss');
    expect(category('.dynamic')).toBe('dynamic');
    expect(category('.rela.dyn')).toBe('dynamic');
    expect(category('.dynsym')).toBe('dynamic');
    expect(category('.symtab')).toBe('symbols');
    expect(category('.debug_info')).toBe('debug');
  });

  it('maps a section to its PT_LOAD and related dynamic table entries', () => {
    const dynamicIndex = sectionIndexByName(hello.elf, '.dynamic');
    const dynamicResolved = resolveSelection(hello.elf, { kind: 'section', index: dynamicIndex });
    expect(dynamicResolved.title).toBe('.dynamic #23');
    expect(dynamicResolved.fileRange).toEqual({ offset: 0x2dc8, size: 0x1f0 });
    expect(dynamicResolved.primaryProgramIndex).toBe(5);
    expect(dynamicResolved.programIndices).toEqual(expect.arrayContaining([5, 12]));
    expect(dynamicResolved.dynamicIndices).toHaveLength(hello.elf.dynamic?.entries.length ?? 0);

    const dynstrIndex = sectionIndexByName(hello.elf, '.dynstr');
    const dynstrResolved = resolveSelection(hello.elf, { kind: 'section', index: dynstrIndex });
    expect(dynstrResolved.primaryProgramIndex).toBe(2);
    const dynstrTags = dynstrResolved.dynamicIndices.map(
      (index) => hello.elf.dynamic?.entries[index].tagName,
    );
    expect(dynstrTags).toContain('DT_STRTAB');
    expect(dynstrTags).not.toContain('DT_NEEDED');

    const bssIndex = sectionIndexByName(hello.elf, '.bss');
    const bssSection = hello.elf.sections[bssIndex];
    const bssResolved = resolveSelection(hello.elf, { kind: 'section', index: bssIndex });
    expect(bssResolved.memoryOnly).toBe(true);
    expect(bssResolved.fileRange).toEqual({ offset: Number(bssSection.offset), size: 0 });
    expect(bssResolved.programIndices).toEqual([5]);
    expect(bssResolved.dynamicIndices).toEqual([]);
    expect(bssResolved.note).toContain('SHT_NOBITS');

    const symtabIndex = sectionIndexByName(hello.elf, '.symtab');
    const symtabResolved = resolveSelection(hello.elf, { kind: 'section', index: symtabIndex });
    expect(symtabResolved.programIndices).toEqual([]);
    expect(symtabResolved.primaryProgramIndex).toBeUndefined();
    expect(symtabResolved.dynamicIndices).toEqual([]);
  });

  it('shows memory-only .bss inside PT_LOAD[5] and all dynamic entries for the segment', () => {
    const program = hello.elf.programHeaders[5];
    expect(program.type).toBe(1);
    const overlaps = sectionsForProgram(hello.elf, program);
    const bss = overlaps.find((item) => item.section.name === '.bss');
    expect(bss?.coverage).toBe('memory-only');
    expect(overlaps.find((item) => item.section.name === '.data')?.coverage).toBe('file+memory');
    expect(overlaps.find((item) => item.section.name === '.text')).toBeUndefined();

    const resolved = resolveSelection(hello.elf, { kind: 'segment', index: 5 });
    expect(resolved.title).toBe('PT_LOAD[5]');
    expect(resolved.primaryProgramIndex).toBe(5);
    expect(resolved.fileRange).toEqual({ offset: 0x2db8, size: 0x258 });
    expect(resolved.sectionIndices).toEqual(expect.arrayContaining([bss ? sectionIndexByName(hello.elf, '.bss') : -1]));
    expect(resolved.dynamicIndices).toHaveLength(hello.elf.dynamic?.entries.length ?? 0);
    expect(resolved.note).toContain('filesz 0x258 / memsz 0x260');

    const bssIndex = sectionIndexByName(hello.elf, '.bss');
    expect(overlapForSectionAndProgram(hello.elf.sections[bssIndex], program)).toBe('memory-only');
    expect(overlapForSectionAndProgram(hello.elf.sections[bssIndex], hello.elf.programHeaders[12])).toBeNull();
  });

  it('resolves dynamic entries to the sections they point at', () => {
    const dynamic = hello.elf.dynamic;
    expect(dynamic).toBeDefined();
    if (!dynamic) return;
    const strtabEntry = dynamic.entries.find((entry) => entry.tag === 5); // DT_STRTAB
    expect(strtabEntry).toBeDefined();
    if (!strtabEntry) return;
    const dynstrIndex = sectionIndexByName(hello.elf, '.dynstr');
    expect(dynamicTargetSectionIndex(hello.elf, strtabEntry)).toBe(dynstrIndex);

    const resolved = resolveSelection(hello.elf, { kind: 'dynamic', index: strtabEntry.index });
    expect(resolved.title).toBe(`DT_STRTAB #${strtabEntry.index}`);
    expect(resolved.primarySectionIndex).toBe(dynstrIndex);
    expect(resolved.fileRange).toEqual({
      offset: 0x2dc8 + strtabEntry.index * 16,
      size: 16,
    });
    expect(resolved.programIndices).toEqual(expect.arrayContaining([2, 5, 6]));
    expect(resolved.primaryProgramIndex).toBe(2);
    expect(resolved.note).toContain('d_ptr = 0x480 → .dynstr');

    const needed = dynamic.entries.find((entry) => entry.tag === 1);
    expect(needed?.string).toBe('libc.so.6');
    if (needed) {
      expect(dynamicTargetSectionIndex(hello.elf, needed)).toBeUndefined();
      const neededResolved = resolveSelection(hello.elf, { kind: 'dynamic', index: needed.index });
      expect(neededResolved.primarySectionIndex).toBe(dynamic.sectionIndex);
      expect(neededResolved.note).toBe('DT_NEEDED = "libc.so.6"');
    }
  });

  it('resolves symbol selections: UND has no section/program, defined main has .text + PT_LOAD[3]', () => {
    const dynsym = hello.elf.symbolTables.find((table) => table.kind === 'dynsym');
    if (!dynsym) throw new Error('missing dynsym');
    const puts = dynsym.entries.find((symbol) => symbol.name === 'puts');
    expect(puts).toBeDefined();
    if (!puts) return;
    const putsResolved = resolveSelection(hello.elf, {
      kind: 'symbol',
      tableSectionIndex: dynsym.sectionIndex,
      symbolIndex: puts.index,
    });
    expect(putsResolved.fileRange).toEqual({
      offset: puts.nameFileOffset,
      size: puts.nameByteLength + 1,
    });
    expect(putsResolved.sectionIndices).toEqual([]);
    expect(putsResolved.primarySectionIndex).toBeUndefined();
    expect(putsResolved.programIndices).toEqual([]);
    expect(putsResolved.dynamicIndices).toEqual(
      expect.arrayContaining([
        hello.elf.dynamic?.entries.find((entry) => entry.tag === 5)?.index,
        hello.elf.dynamic?.entries.find((entry) => entry.tag === 6)?.index,
      ]),
    );
    expect(putsResolved.note).toContain('未定义符号（UND）');

    const symtab = hello.elf.symbolTables.find((table) => table.kind === 'symtab');
    const main = symtab?.entries.find((symbol) => symbol.name === 'main');
    expect(main).toBeDefined();
    if (!symtab || !main) return;
    const mainResolved = resolveSelection(hello.elf, {
      kind: 'symbol',
      tableSectionIndex: symtab.sectionIndex,
      symbolIndex: main.index,
    });
    const textIndex = sectionIndexByName(hello.elf, '.text');
    expect(mainResolved.primarySectionIndex).toBe(textIndex);
    expect(mainResolved.primaryProgramIndex).toBe(3);
    expect(mainResolved.programIndices).toEqual([3]);
    expect(mainResolved.dynamicIndices).toEqual([]);
    expect(mainResolved.title).toBe('main · .symtab #31');
  });

  it('infers a section from a raw file offset and labels header/gap offsets', () => {
    const textIndex = sectionIndexByName(hello.elf, '.text');
    expect(findSectionAtFileOffset(hello.elf, 0x1060)?.index).toBe(textIndex);
    const fromOffset = resolveSelection(hello.elf, { kind: 'offset', offset: 0x1060 });
    expect(fromOffset.title).toBe('文件偏移 0x1060 → .text');
    expect(fromOffset.fileRange).toEqual({ offset: 0x1060, size: 1 });
    expect(fromOffset.primarySectionIndex).toBe(textIndex);

    const gap = resolveSelection(hello.elf, { kind: 'offset', offset: 0x10 });
    expect(gap.title).toBe('文件偏移 0x10');
    expect(gap.note).toContain('不属于任何节');
    expect(selectionKey({ kind: 'offset', offset: 0x10 })).toBe('offset-16');

    // Selecting an offset inside .dynamic (2nd DT entry) resolves to that dynamic entry.
    const secondEntry = hello.elf.dynamic?.entries[1];
    expect(secondEntry).toBeDefined();
    const dynEntryOffset = (secondEntry?.fileOffset ?? 0) + 3;
    const dynOffset = resolveSelection(hello.elf, { kind: 'offset', offset: dynEntryOffset });
    expect(dynOffset.title).toContain(`${secondEntry?.tagName} #1`);
    // DT_INIT points at .init, so the same object is linked to .init even though its bytes live in .dynamic.
    expect(dynOffset.primarySectionIndex).toBe(sectionIndexByName(hello.elf, '.init'));
  });
});

describe('chapter 2 view model on ET_REL and shared objects', () => {
  it('handles calc/main.o: no program headers, no dynamic, symbols/relocations intact', () => {
    const layout = computeFileLayout(calcMain.elf, calcMain.bytes.length);
    const relaText = resolveSelection(calcMain.elf, {
      kind: 'section',
      index: sectionIndexByName(calcMain.elf, '.rela.text'),
    });
    expect(relaText.programIndices).toEqual([]);
    expect(relaText.dynamicIndices).toEqual([]);
    expect(relaText.fileRange).toEqual({ offset: 0x678, size: 0x60 });
    const relaData = layout.blocks.find((block) => block.section.name === '.rela.data');
    expect(relaData).toMatchObject({ offset: 0x6d8, size: 0x48, category: 'dynamic' });

    const symtab = calcMain.elf.symbolTables[0];
    const calcAdd = symtab.entries.find((symbol) => symbol.name === 'calc_add');
    const names = symtab.entries.find((symbol) => symbol.name === 'names');
    expect(calcAdd?.sectionIndex).toBe(0);
    if (!symtab || !calcAdd || !names) return;
    const undResolved = resolveSelection(calcMain.elf, {
      kind: 'symbol',
      tableSectionIndex: symtab.sectionIndex,
      symbolIndex: calcAdd.index,
    });
    expect(undResolved.primarySectionIndex).toBeUndefined();
    expect(undResolved.programIndices).toEqual([]);
    expect(undResolved.fileRange?.size).toBe('calc_add'.length + 1);
    const namesResolved = resolveSelection(calcMain.elf, {
      kind: 'symbol',
      tableSectionIndex: symtab.sectionIndex,
      symbolIndex: names.index,
    });
    expect(namesResolved.primarySectionIndex).toBe(sectionIndexByName(calcMain.elf, '.data'));
    expect(namesResolved.programIndices).toEqual([]);
    expect(calcMain.elf.programHeaders).toHaveLength(0);
    expect(calcMain.elf.dynamic).toBeUndefined();
  });

  it('reads GNU symbol versions and dynamic targets from libgreet.so.1', () => {
    const dynsym = libgreet.elf.symbolTables.find((table) => table.kind === 'dynsym');
    expect(dynsym).toBeDefined();
    if (!dynsym) return;
    const greet = dynsym.entries.find((symbol) => symbol.name === 'greet');
    const greetVersion = dynsym.entries.find((symbol) => symbol.name === 'greet_version');
    expect(greet?.displayName).toBe('greet@@GREET_1.0');
    expect(greet?.version).toMatchObject({ index: 2, name: 'GREET_1.0', kind: 'verdef', hidden: false });
    expect(greetVersion?.displayName).toBe('greet_version@@GREET_1.0');
    const versionMarker = dynsym.entries.find((symbol) => symbol.name === 'GREET_1.0');
    expect(versionMarker?.displayName).toBe('GREET_1.0');
    expect(versionMarker?.sectionIndex).toBe(0xfff1);

    const soname = libgreet.elf.dynamic?.entries.find((entry) => entry.tag === 14);
    expect(soname?.string).toBe('libgreet.so.1');
    const dynamic = libgreet.elf.dynamic;
    const dynsymIndex = dynsym.sectionIndex;
    const dynsymResolved = resolveSelection(libgreet.elf, { kind: 'section', index: dynsymIndex });
    expect(
      dynsymResolved.dynamicIndices.map((index) => dynamic?.entries[index].tagName),
    ).toContain('DT_SYMTAB');
    expect(libgreet.elf.versions.verdef?.entries.map((entry) => entry.names[0])).toEqual([
      'libgreet.so.1',
      'GREET_1.0',
    ]);
  });
});
