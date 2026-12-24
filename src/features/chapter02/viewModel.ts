import {
  describeDynamicFlags,
  describeProgramHeaderType,
  describeSectionType,
  formatProgramFlags,
  SECTION_TYPES,
} from '../../core/elf/enums';
import type { ElfDynamicEntry } from '../../core/elf/dynamic';
import type { ParsedElf } from '../../core/elf/parse';
import type { ElfProgramHeader, ElfSectionHeader } from '../../core/elf/tables';
import { hexPad } from '../../lib/format';

const SHF_ALLOC_MASK = 0x2n;

export type LensMode = 'file' | 'section' | 'segment' | 'dynamic';

export const LENS_MODES: Array<{
  id: LensMode;
  label: string;
  hint: string;
}> = [
  { id: 'file', label: '文件偏移', hint: '字节与原始布局' },
  { id: 'section', label: 'Section', hint: '链接器 / 调试器的节' },
  { id: 'segment', label: 'Segment', hint: '内核装载器的段' },
  { id: 'dynamic', label: 'Dynamic', hint: '动态链接器的表项' },
];

export type Selection =
  | { kind: 'section'; index: number }
  | { kind: 'segment'; index: number }
  | { kind: 'dynamic'; index: number }
  | { kind: 'offset'; offset: number; size?: number; label?: string }
  | { kind: 'symbol'; tableSectionIndex: number; symbolIndex: number };

export type SectionCategory = 'code' | 'rodata' | 'data' | 'bss' | 'dynamic' | 'symbols' | 'debug' | 'other';

export const SECTION_CATEGORY_STYLES: Record<
  SectionCategory,
  {
    label: string;
    short: string;
    block: string;
    activeBlock: string;
    chip: string;
    swatch: string;
  }
> = {
  code: {
    label: '代码 / 可执行',
    short: '代码',
    block: 'border-code/50 bg-code/20 text-code',
    activeBlock: 'border-code bg-code/40 text-paper ring-2 ring-code/60',
    chip: 'border-code/35 bg-code/10 text-code',
    swatch: 'bg-code',
  },
  rodata: {
    label: '只读数据',
    short: '只读',
    block: 'border-rodata/45 bg-rodata/15 text-rodata',
    activeBlock: 'border-rodata bg-rodata/35 text-paper ring-2 ring-rodata/60',
    chip: 'border-rodata/35 bg-rodata/10 text-rodata',
    swatch: 'bg-rodata',
  },
  data: {
    label: '可写数据',
    short: '数据',
    block: 'border-data/45 bg-data/15 text-data',
    activeBlock: 'border-data bg-data/35 text-paper ring-2 ring-data/60',
    chip: 'border-data/35 bg-data/10 text-data',
    swatch: 'bg-data',
  },
  bss: {
    label: '零填充 / 不占文件',
    short: 'BSS',
    block: 'border-dashed border-bss/60 bg-bss/10 text-bss',
    activeBlock: 'border-bss bg-bss/30 text-paper ring-2 ring-bss/60',
    chip: 'border-dashed border-bss/40 bg-bss/10 text-bss',
    swatch: 'bg-bss',
  },
  dynamic: {
    label: '动态链接 / 重定位',
    short: '动态',
    block: 'border-dyn/45 bg-dyn/15 text-dyn',
    activeBlock: 'border-dyn bg-dyn/35 text-paper ring-2 ring-dyn/60',
    chip: 'border-dyn/35 bg-dyn/10 text-dyn',
    swatch: 'bg-dyn',
  },
  symbols: {
    label: '符号 / 字符串表',
    short: '符号',
    block: 'border-line-strong bg-surface-2 text-paper/85',
    activeBlock: 'border-paper/70 bg-surface-2 text-paper ring-2 ring-paper/40',
    chip: 'border-line-strong bg-surface-2 text-paper/85',
    swatch: 'bg-line-strong',
  },
  debug: {
    label: '调试 / 注释 / 元数据',
    short: '调试',
    block: 'border-line bg-ink/65 text-muted',
    activeBlock: 'border-line-strong bg-surface-2 text-paper ring-2 ring-line-strong',
    chip: 'border-line bg-ink/60 text-muted',
    swatch: 'bg-line',
  },
  other: {
    label: '其他',
    short: '其他',
    block: 'border-line bg-ink/60 text-muted',
    activeBlock: 'border-line-strong bg-surface-2 text-paper ring-2 ring-line-strong',
    chip: 'border-line bg-ink/60 text-muted',
    swatch: 'bg-line',
  },
};

export function sectionDisplayName(section: ElfSectionHeader): string {
  return section.name || (section.index === 0 ? 'NULL' : `section[${section.index}]`);
}

export function programDisplayName(program: ElfProgramHeader): string {
  const type = describeProgramHeaderType(program.type);
  const cleanType = type.startsWith('未知') ? `PT_0x${program.type.toString(16)}` : type;
  return `${cleanType}[${program.index}]`;
}

export function classifySection(section: ElfSectionHeader): SectionCategory {
  const name = section.name ?? '';
  const type = section.type;
  if (type === SECTION_TYPES.SHT_NOBITS) return 'bss';
  if (section.index === 0) return 'other';
  if (
    type === SECTION_TYPES.SHT_RELA ||
    type === SECTION_TYPES.SHT_REL ||
    type === SECTION_TYPES.SHT_DYNAMIC ||
    type === SECTION_TYPES.SHT_DYNSYM ||
    name.startsWith('.rela') ||
    name.startsWith('.rel.') ||
    name.startsWith('.dyn') ||
    name.startsWith('.gnu.')
  ) {
    return 'dynamic';
  }
  if (
    type === SECTION_TYPES.SHT_SYMTAB ||
    type === SECTION_TYPES.SHT_STRTAB ||
    name === '.symtab' ||
    name === '.strtab' ||
    name === '.shstrtab'
  ) {
    return 'symbols';
  }
  if ((section.flags & 0x4n) !== 0n) return 'code';
  if ((section.flags & 0x1n) !== 0n) return 'data';
  if ((section.flags & SHF_ALLOC_MASK) !== 0n) return 'rodata';
  if (
    type === SECTION_TYPES.SHT_NOTE ||
    name.startsWith('.debug') ||
    name === '.comment' ||
    name.startsWith('.note')
  ) {
    return 'debug';
  }
  return 'other';
}

export type FileBlock = {
  section: ElfSectionHeader;
  offset: number;
  size: number;
  category: SectionCategory;
};

export type FileGap = {
  offset: number;
  size: number;
  label?: string;
};

export type FileLayout = {
  fileSize: number;
  blocks: FileBlock[];
  gaps: FileGap[];
};

export function rangesOverlap(
  aStart: bigint,
  aSize: bigint,
  bStart: bigint,
  bSize: bigint,
): boolean {
  if (aSize <= 0n || bSize <= 0n) return false;
  return aStart < bStart + bSize && bStart < aStart + aSize;
}

/** Sections with real bytes on disk (SHT_NOBITS and zero-sized sections are excluded). */
export function computeFileLayout(elf: ParsedElf, fileSize: number): FileLayout {
  const blocks: FileBlock[] = [];
  for (const section of elf.sections) {
    if (section.index === 0) continue;
    if (section.type === SECTION_TYPES.SHT_NOBITS) continue;
    if (section.size === 0n) continue;
    const offset = Number(section.offset);
    const size = Number(section.size);
    if (offset >= fileSize || size <= 0) continue;
    blocks.push({
      section,
      offset,
      size: Math.min(size, fileSize - offset),
      category: classifySection(section),
    });
  }
  blocks.sort((a, b) => a.offset - b.offset || a.section.index - b.section.index);

  const gaps: FileGap[] = [];
  const appendGap = (offset: number, size: number) => {
    if (size <= 0) return;
    const shStart = Number(elf.header.shoff);
    const shEnd =
      shStart + (elf.header.shnum > 0 ? elf.header.shnum * elf.header.shentsize : 0);
    if (shEnd > shStart && offset < shStart && offset + size > shStart) {
      // Split the raw gap so the section header table gets its own labelled span.
      appendGap(offset, shStart - offset);
      gaps.push({
        offset: shStart,
        size: Math.min(offset + size, shEnd) - shStart,
        label: '节头表 + 尾部元数据',
      });
      appendGap(shEnd, offset + size - shEnd);
      return;
    }
    if (shEnd > shStart && offset === shStart && size >= shEnd - shStart) {
      gaps.push({ offset, size, label: '节头表 + 尾部元数据' });
      return;
    }
    gaps.push(makeGap(elf, offset, size));
  };
  let cursor = 0;
  for (const block of blocks) {
    if (block.offset > cursor) appendGap(cursor, block.offset - cursor);
    cursor = Math.max(cursor, block.offset + block.size);
  }
  if (cursor < fileSize) appendGap(cursor, fileSize - cursor);
  return { fileSize, blocks, gaps };
}

function makeGap(elf: ParsedElf, offset: number, size: number): FileGap {
  const headerEnd = Number(elf.header.phoff) + elf.header.phnum * elf.header.phentsize;
  if (offset === 0 && size >= elf.header.ehsize) {
    return {
      offset,
      size,
      label:
        elf.programHeaders.length > 0 && headerEnd > elf.header.ehsize
          ? 'ELF 头 + 程序头表 + 对齐空隙'
          : 'ELF 头 + 对齐空隙',
    };
  }
  if (
    offset === Number(elf.header.shoff) &&
    elf.header.shnum > 0 &&
    size >= elf.header.shnum * elf.header.shentsize
  ) {
    return { offset, size, label: '节头表 + 尾部元数据' };
  }
  if (offset + size === Number(elf.header.shoff)) return { offset, size, label: '对齐 / 尾部空隙' };
  return { offset, size };
}

export function findSectionAtFileOffset(elf: ParsedElf, offset: number): ElfSectionHeader | undefined {
  return elf.sections.find(
    (section) =>
      section.index !== 0 &&
      section.type !== SECTION_TYPES.SHT_NOBITS &&
      section.size > 0n &&
      offset >= Number(section.offset) &&
      offset < Number(section.offset) + Number(section.size),
  );
}

export function findDynamicEntryAtFileOffset(
  elf: ParsedElf,
  offset: number,
): ElfDynamicEntry | undefined {
  if (!elf.dynamic) return undefined;
  return elf.dynamic.entries.find(
    (entry) => offset >= entry.fileOffset && offset < entry.fileOffset + entry.entryByteLength,
  );
}

export type SectionProgramOverlap = {
  program: ElfProgramHeader;
  coverage: 'file+memory' | 'file' | 'memory-only';
};

export function overlapForSectionAndProgram(
  section: ElfSectionHeader,
  program: ElfProgramHeader,
): SectionProgramOverlap['coverage'] | null {
  if (section.index === 0 || section.size === 0n) return null;
  if ((section.flags & SHF_ALLOC_MASK) === 0n) return null;
  const fileOverlap =
    section.type !== SECTION_TYPES.SHT_NOBITS &&
    rangesOverlap(section.offset, section.size, program.offset, program.filesz);
  const memoryOverlap = rangesOverlap(section.addr, section.size, program.vaddr, program.memsz);
  if (fileOverlap && memoryOverlap) return 'file+memory';
  if (memoryOverlap) return 'memory-only';
  return null;
}

export function overlapsForSection(elf: ParsedElf, sectionIndex: number): SectionProgramOverlap[] {
  const section = elf.sections[sectionIndex];
  if (!section) return [];
  const overlaps: SectionProgramOverlap[] = [];
  for (const program of elf.programHeaders) {
    const coverage = overlapForSectionAndProgram(section, program);
    if (coverage) overlaps.push({ program, coverage });
  }
  return overlaps;
}

export type ProgramSectionOverlap = {
  section: ElfSectionHeader;
  coverage: 'file+memory' | 'memory-only';
};

export function sectionsForProgram(elf: ParsedElf, program: ElfProgramHeader): ProgramSectionOverlap[] {
  const result: ProgramSectionOverlap[] = [];
  for (const section of elf.sections) {
    const coverage = overlapForSectionAndProgram(section, program);
    if (!coverage) continue;
    result.push({ section, coverage: coverage === 'memory-only' ? 'memory-only' : 'file+memory' });
  }
  result.sort((a, b) => Number(a.section.offset) - Number(b.section.offset));
  return result;
}

const DYNAMIC_ADDRESS_TAGS = new Set<number>([
  3, // DT_PLTGOT
  4, // DT_HASH
  5, // DT_STRTAB
  6, // DT_SYMTAB
  7, // DT_RELA
  12, // DT_INIT
  13, // DT_FINI
  17, // DT_REL
  23, // DT_JMPREL
  25, // DT_INIT_ARRAY
  26, // DT_FINI_ARRAY
  32, // DT_PREINIT_ARRAY
  0x6ffffef5, // DT_GNU_HASH
  0x6ffffff0, // DT_VERSYM
  0x6ffffffc, // DT_VERDEF
  0x6ffffffe, // DT_VERNEED
]);

/** For an address-like dynamic tag, find the section whose sh_addr equals d_ptr. */
export function dynamicTargetSectionIndex(elf: ParsedElf, entry: ElfDynamicEntry): number | undefined {
  if (!DYNAMIC_ADDRESS_TAGS.has(entry.tag)) return undefined;
  if (entry.value === 0n) return undefined;
  const section = elf.sections.find(
    (candidate) =>
      candidate.index !== 0 &&
      candidate.size > 0n &&
      candidate.addr === entry.value &&
      (candidate.flags & SHF_ALLOC_MASK) !== 0n,
  );
  return section?.index;
}

export function dynamicTargetSection(elf: ParsedElf, entry: ElfDynamicEntry): ElfSectionHeader | undefined {
  const index = dynamicTargetSectionIndex(elf, entry);
  return index === undefined ? undefined : elf.sections[index];
}

export function formatDynamicValue(entry: ElfDynamicEntry): string {
  if (entry.string !== undefined) return `"${entry.string}"`;
  const flagTokens = describeDynamicFlags(entry.tag, entry.value);
  if (flagTokens.length > 0) return flagTokens.join(' | ');
  if (entry.tag === 20) return Number(entry.value) === 7 ? 'RELA' : Number(entry.value) === 17 ? 'REL' : entry.value.toString();
  return hexPad(entry.value);
}

function relatedDynamicForSection(elf: ParsedElf, sectionIndex: number): number[] {
  if (!elf.dynamic) return [];
  if (sectionIndex === elf.dynamic.sectionIndex) return elf.dynamic.entries.map((entry) => entry.index);
  return elf.dynamic.entries
    .filter((entry) => dynamicTargetSectionIndex(elf, entry) === sectionIndex)
    .map((entry) => entry.index);
}

function dynamicForProgram(elf: ParsedElf, program: ElfProgramHeader): number[] {
  if (!elf.dynamic) return [];
  const overlaps = sectionsForProgram(elf, program);
  const overlapIndices = new Set(overlaps.map((item) => item.section.index));
  if (overlapIndices.has(elf.dynamic.sectionIndex)) {
    return elf.dynamic.entries.map((entry) => entry.index);
  }
  return elf.dynamic.entries
    .filter((entry) => {
      const target = dynamicTargetSectionIndex(elf, entry);
      return target !== undefined && overlapIndices.has(target);
    })
    .map((entry) => entry.index);
}

export type ResolvedSelection = {
  selection: Selection;
  title: string;
  kindLabel: string;
  fileRange?: { offset: number; size: number };
  memoryOnly?: boolean;
  sectionIndices: number[];
  primarySectionIndex?: number;
  programIndices: number[];
  primaryProgramIndex?: number;
  dynamicIndices: number[];
  note?: string;
};

function resolveSection(elf: ParsedElf, index: number, selection: Selection): ResolvedSelection {
  const section = elf.sections[index];
  if (!section) {
    return {
      selection,
      title: `未知 section[${index}]`,
      kindLabel: 'Section',
      sectionIndices: [],
      programIndices: [],
      dynamicIndices: [],
    };
  }
  const name = sectionDisplayName(section);
  const isNobits = section.type === SECTION_TYPES.SHT_NOBITS;
  const fileRange =
    !isNobits && section.size > 0n
      ? { offset: Number(section.offset), size: Number(section.size) }
      : section.size > 0n
        ? { offset: Number(section.offset), size: 0 }
        : undefined;
  const overlaps = overlapsForSection(elf, index);
  const primaryProgram =
    overlaps.find((item) => item.program.type === 1)?.program ?? overlaps[0]?.program;
  return {
    selection,
    title: `${name} #${section.index}`,
    kindLabel: 'Section',
    fileRange,
    memoryOnly: isNobits,
    sectionIndices: [index],
    primarySectionIndex: index,
    programIndices: overlaps.map((item) => item.program.index),
    primaryProgramIndex: primaryProgram?.index,
    dynamicIndices: relatedDynamicForSection(elf, index),
    note: isNobits
      ? 'SHT_NOBITS：文件里没有字节，只在内存中分配并用 0 填充。'
      : undefined,
  };
}

function resolveSegment(elf: ParsedElf, index: number, selection: Selection): ResolvedSelection {
  const program = elf.programHeaders[index];
  if (!program) {
    return {
      selection,
      title: `未知 segment[${index}]`,
      kindLabel: 'Segment',
      sectionIndices: [],
      programIndices: [],
      dynamicIndices: [],
    };
  }
  const overlaps = sectionsForProgram(elf, program);
  return {
    selection,
    title: programDisplayName(program),
    kindLabel: 'Segment',
    fileRange:
      program.filesz > 0n
        ? { offset: Number(program.offset), size: Number(program.filesz) }
        : undefined,
    memoryOnly: program.filesz === 0n && program.memsz > 0n,
    sectionIndices: overlaps.map((item) => item.section.index),
    programIndices: [index],
    primaryProgramIndex: index,
    dynamicIndices: dynamicForProgram(elf, program),
    note: `${describeProgramHeaderType(program.type)} · 权限 ${formatProgramFlags(program.flags).trim()} · filesz ${hexPad(program.filesz)} / memsz ${hexPad(program.memsz)}`,
  };
}

function resolveDynamic(elf: ParsedElf, index: number, selection: Selection): ResolvedSelection {
  const entry = elf.dynamic?.entries[index];
  if (!elf.dynamic || !entry) {
    return {
      selection,
      title: `未知 dynamic[${index}]`,
      kindLabel: 'Dynamic',
      sectionIndices: [],
      programIndices: [],
      dynamicIndices: [],
    };
  }
  const targetIndex = dynamicTargetSectionIndex(elf, entry);
  const targetOverlaps = targetIndex !== undefined ? overlapsForSection(elf, targetIndex) : [];
  const entryOverlaps = elf.programHeaders.filter((program) =>
    rangesOverlap(
      BigInt(entry.fileOffset),
      BigInt(entry.entryByteLength),
      program.offset,
      program.filesz,
    ),
  );
  const programs = new Map<number, ElfProgramHeader>();
  for (const overlap of targetOverlaps) programs.set(overlap.program.index, overlap.program);
  for (const program of entryOverlaps) programs.set(program.index, program);
  const primaryProgram =
    [...programs.values()].find((program) => program.type === 1) ?? [...programs.values()][0];
  return {
    selection,
    title: `${entry.tagName} #${entry.index}`,
    kindLabel: 'Dynamic',
    fileRange: { offset: entry.fileOffset, size: entry.entryByteLength },
    sectionIndices: targetIndex !== undefined ? [targetIndex] : [elf.dynamic.sectionIndex],
    primarySectionIndex: targetIndex ?? elf.dynamic.sectionIndex,
    programIndices: [...programs.keys()],
    primaryProgramIndex: primaryProgram?.index,
    dynamicIndices: [entry.index],
    note: targetIndex !== undefined
      ? `d_ptr = ${hexPad(entry.value)} → ${sectionDisplayName(elf.sections[targetIndex])}`
      : `${entry.tagName} = ${formatDynamicValue(entry)}`,
  };
}

function resolveSymbol(
  elf: ParsedElf,
  tableSectionIndex: number,
  symbolIndex: number,
  selection: Selection,
): ResolvedSelection {
  const table = elf.symbolTables.find((candidate) => candidate.sectionIndex === tableSectionIndex);
  const symbol = table?.entries[symbolIndex];
  if (!table || !symbol) {
    return {
      selection,
      title: `未知符号 #${symbolIndex}`,
      kindLabel: 'Symbol',
      sectionIndices: [],
      programIndices: [],
      dynamicIndices: [],
    };
  }
  const name = symbol.displayName || symbol.name || '(null)';
  const defSection =
    symbol.sectionIndex > 0 && symbol.sectionIndex < elf.sections.length
      ? elf.sections[symbol.sectionIndex]
      : undefined;
  const defOverlaps = defSection ? overlapsForSection(elf, defSection.index) : [];
  const primaryProgram =
    defOverlaps.find((item) => item.program.type === 1)?.program ?? defOverlaps[0]?.program;
  const dynamicIndices = elf.dynamic
    ? elf.dynamic.entries
        .filter((entry) => {
          const target = dynamicTargetSectionIndex(elf, entry);
          return target === table.sectionIndex || target === table.stringTableIndex;
        })
        .map((entry) => entry.index)
    : [];
  return {
    selection,
    title: `${name} · ${table.sectionName} #${symbol.index}`,
    kindLabel: 'Symbol',
    fileRange:
      symbol.nameByteLength > 0
        ? { offset: symbol.nameFileOffset, size: symbol.nameByteLength + 1 }
        : undefined,
    sectionIndices: defSection ? [defSection.index] : [],
    primarySectionIndex: defSection?.index,
    programIndices: defOverlaps.map((item) => item.program.index),
    primaryProgramIndex: primaryProgram?.index,
    dynamicIndices,
    note:
      symbol.sectionIndex === 0
        ? '未定义符号（UND）：没有定义节；它的引用记录在重定位表中，留给链接器 / 动态链接器填写。'
        : defSection
          ? `定义在 ${sectionDisplayName(defSection)}，值 ${hexPad(symbol.value)}，大小 ${symbol.size} 字节。`
          : `节索引 ${symbol.sectionIndex}（ABS / COMMON 等特殊节）。`,
  };
}

function resolveOffset(elf: ParsedElf, offset: number, selection: Selection): ResolvedSelection {
  const section = findSectionAtFileOffset(elf, offset);
  if (!section) {
    return {
      selection,
      title: `文件偏移 ${hexPad(offset)}`,
      kindLabel: '文件偏移',
      fileRange: { offset, size: 1 },
      sectionIndices: [],
      programIndices: elf.programHeaders
        .filter((program) => rangesOverlap(BigInt(offset), 1n, program.offset, program.filesz))
        .map((program) => program.index),
      dynamicIndices: [],
      note: '该偏移位于 ELF 头、程序头表、对齐空隙或尾部，不属于任何节。',
    };
  }
  const dynamicEntry = findDynamicEntryAtFileOffset(elf, offset);
  if (dynamicEntry && elf.dynamic) {
    const resolved = resolveDynamic(elf, dynamicEntry.index, selection);
    return {
      ...resolved,
      kindLabel: '文件偏移',
      title: `文件偏移 ${hexPad(offset)} · ${resolved.title}`,
      fileRange: { offset, size: 1 },
    };
  }
  const resolved = resolveSection(elf, section.index, selection);
  return {
    ...resolved,
    kindLabel: '文件偏移',
    title: `文件偏移 ${hexPad(offset)} → ${sectionDisplayName(section)}`,
    fileRange: { offset, size: 1 },
  };
}

/** Resolve any selected object into one cross-lens context used by all four views. */
export function resolveSelection(elf: ParsedElf, selection: Selection): ResolvedSelection {
  switch (selection.kind) {
    case 'section':
      return resolveSection(elf, selection.index, selection);
    case 'segment':
      return resolveSegment(elf, selection.index, selection);
    case 'dynamic':
      return resolveDynamic(elf, selection.index, selection);
    case 'symbol':
      return resolveSymbol(elf, selection.tableSectionIndex, selection.symbolIndex, selection);
    case 'offset':
      return resolveOffset(elf, selection.offset, selection);
  }
}

export function selectionKey(selection: Selection | null): string {
  if (!selection) return 'none';
  switch (selection.kind) {
    case 'section':
      return `section-${selection.index}`;
    case 'segment':
      return `segment-${selection.index}`;
    case 'dynamic':
      return `dynamic-${selection.index}`;
    case 'offset':
      return `offset-${selection.offset}`;
    case 'symbol':
      return `symbol-${selection.tableSectionIndex}-${selection.symbolIndex}`;
  }
}

export function describeSectionTypeShort(section: ElfSectionHeader): string {
  return describeSectionType(section.type).replace(/\s*（.*$/, '');
}
