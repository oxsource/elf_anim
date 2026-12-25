import {
  describeSectionFlags,
  describeSectionType,
  describeElfType,
  SECTION_TYPES,
} from '../../core/elf/enums';
import type { ParsedElf } from '../../core/elf/parse';
import type { ElfProgramHeader, ElfSectionHeader } from '../../core/elf/tables';
import { bytesHex } from '../../lib/format';

const SHF_ALLOC = 0x2n;
const PF_X = 1;

export type LinkTargetKey = 'text' | 'data';

export type LinkTargetOption = {
  key: LinkTargetKey;
  name: string;
  label: string;
};

const LINK_TARGETS: LinkTargetOption[] = [
  { key: 'text', name: '.text', label: '代码' },
  { key: 'data', name: '.data', label: '可写数据' },
];

/** Targets available in this real artifact; `.text` is always preferred when present. */
export function linkTargetOptions(elf: ParsedElf): LinkTargetOption[] {
  const present = LINK_TARGETS.filter((target) =>
    elf.sections.some((section) => section.name === target.name),
  );
  return present.length > 0 ? present : LINK_TARGETS.slice(0, 1);
}

export type LinkRelocationSectionRef = {
  section: ElfSectionHeader;
  entryCount: number;
};

export type LinkDynamicRelocationHit = {
  sectionName: string;
  count: number;
  sampleType?: string;
  sampleOffset?: bigint;
};

export type LinkDefinedSymbol = {
  tableName: string;
  name: string;
  value: bigint;
  size: bigint;
};

export type LinkWalkthrough = {
  target: ElfSectionHeader;
  shstrtab?: ElfSectionHeader;
  tableEntryOffset: number;
  sectionHeaderTableSize: number;
  sectionCount: number;
  nameFileOffset?: number;
  nameByteLength: number;
  nameBytesHex?: string;
  fileStart: number;
  fileEnd: number;
  isNobits: boolean;
  isEtRel: boolean;
  typeLabel: string;
  flags: string[];
  linkSection?: ElfSectionHeader;
  infoSection?: ElfSectionHeader;
  relocationSections: LinkRelocationSectionRef[];
  relocationEntryTotal: number;
  relocationSamples: string[];
  referencingSections: ElfSectionHeader[];
  dynamicHits: LinkDynamicRelocationHit[];
  definedSymbols: LinkDefinedSymbol[];
  addressEqualsOffset: boolean;
  contrastData?: { addr: bigint; offset: bigint; different: boolean };
};

/**
 * Build the linking-view walkthrough for one real section: ELF header -> section
 * header table -> target entry -> name string -> bytes/address -> related tables.
 */
export function buildLinkWalkthrough(
  elf: ParsedElf,
  bytes: Uint8Array,
  targetName: string,
): LinkWalkthrough | undefined {
  const target = elf.sections.find((section) => section.name === targetName);
  if (!target) return undefined;
  const { header } = elf;

  const shstrtab =
    elf.table.shstrndx > 0 && elf.table.shstrndx < elf.sections.length
      ? elf.sections[elf.table.shstrndx]
      : undefined;

  let nameFileOffset: number | undefined;
  let nameBytesHex: string | undefined;
  const nameByteLength = target.name?.length ?? 0;
  if (shstrtab && shstrtab.type !== SECTION_TYPES.SHT_NOBITS && target.name) {
    const offset = Number(shstrtab.offset) + target.nameOffset;
    const end = offset + nameByteLength + 1;
    if (offset >= 0 && end <= bytes.length) {
      nameFileOffset = offset;
      nameBytesHex = bytesHex(bytes.subarray(offset, end));
    }
  }

  const linkSection =
    target.link > 0 && target.link < elf.sections.length
      ? elf.sections[target.link]
      : undefined;
  const infoSection =
    target.info > 0 && target.info < elf.sections.length
      ? elf.sections[target.info]
      : undefined;

  const relocationSections: LinkRelocationSectionRef[] = [];
  const relocationSamples: string[] = [];
  let relocationEntryTotal = 0;
  for (const relocation of elf.relocations) {
    if (relocation.targetSectionIndex !== target.index) continue;
    const section = elf.sections[relocation.sectionIndex];
    if (!section) continue;
    relocationSections.push({ section, entryCount: relocation.entries.length });
    relocationEntryTotal += relocation.entries.length;
    for (const entry of relocation.entries) {
      if (relocationSamples.length >= 4) break;
      const symbol = entry.symbolDisplayName ?? entry.symbolName;
      relocationSamples.push(symbol ? `${entry.typeName} ${symbol}` : entry.typeName);
    }
  }

  const referencingSections = elf.sections.filter(
    (section) => section.index !== target.index && section.link === target.index,
  );

  const dynamicHitsMap = new Map<string, LinkDynamicRelocationHit>();
  if (target.addr !== 0n && target.size > 0n) {
    for (const relocation of elf.relocations) {
      if (relocation.targetSectionIndex !== 0) continue;
      for (const entry of relocation.entries) {
        if (entry.offset < target.addr || entry.offset >= target.addr + target.size) {
          continue;
        }
        const existing = dynamicHitsMap.get(relocation.sectionName);
        if (existing) {
          existing.count += 1;
        } else {
          dynamicHitsMap.set(relocation.sectionName, {
            sectionName: relocation.sectionName,
            count: 1,
            sampleType: entry.typeName,
            sampleOffset: entry.offset,
          });
        }
      }
    }
  }
  const dynamicHits = [...dynamicHitsMap.values()];

  const seenSymbols = new Set<string>();
  const definedSymbols: LinkDefinedSymbol[] = [];
  for (const table of elf.symbolTables) {
    for (const symbol of table.entries) {
      if (symbol.sectionIndex !== target.index) continue;
      if (!symbol.name || symbol.nameByteLength === 0) continue;
      if (symbol.type === 3) continue; // STT_SECTION synthetic symbol
      if (seenSymbols.has(symbol.name)) continue;
      seenSymbols.add(symbol.name);
      definedSymbols.push({
        tableName: table.sectionName,
        name: symbol.name,
        value: symbol.value,
        size: symbol.size,
      });
    }
  }

  const dataSection = elf.sections.find((section) => section.name === '.data');
  const contrastData =
    target.name !== '.data' && dataSection && dataSection.addr !== 0n
      ? {
          addr: dataSection.addr,
          offset: dataSection.offset,
          different: dataSection.addr !== dataSection.offset,
        }
      : undefined;

  return {
    target,
    shstrtab,
    tableEntryOffset: Number(header.shoff) + target.index * header.shentsize,
    sectionHeaderTableSize: elf.table.shnum * header.shentsize,
    sectionCount: elf.table.shnum,
    nameFileOffset,
    nameByteLength,
    nameBytesHex,
    fileStart: Number(target.offset),
    fileEnd: Number(target.offset + target.size),
    isNobits: target.type === SECTION_TYPES.SHT_NOBITS,
    isEtRel: header.type === 1,
    typeLabel: describeSectionType(target.type),
    flags: describeSectionFlags(target.flags),
    linkSection,
    infoSection,
    relocationSections,
    relocationEntryTotal,
    relocationSamples,
    referencingSections,
    dynamicHits,
    definedSymbols,
    addressEqualsOffset: target.addr === target.offset,
    contrastData,
  };
}

export type LoadTarget = {
  address: bigint;
  kind: 'entry' | 'section';
  label: string;
  section?: ElfSectionHeader;
};

export type LoadWalkthrough = {
  target: LoadTarget;
  segment: ElfProgramHeader;
  segmentTableEntryOffset: number;
  programHeaderTableSize: number;
  loadPrograms: ElfProgramHeader[];
  targetDelta: bigint;
  fileOffset: number;
  targetInsideFile: boolean;
  targetBytesHex?: string;
  zeroTail: bigint;
  align: bigint;
  vaddrMod: bigint;
  offsetMod: bigint;
  alignOk: boolean;
  isPie: boolean;
  isExec: boolean;
  typeLabel: string;
  interp?: { program: ElfProgramHeader; path?: string };
  dynamic?: { program: ElfProgramHeader; section?: ElfSectionHeader };
  bss?: ElfSectionHeader;
  bssProgram?: ElfProgramHeader;
  bssTail: bigint;
  bssInTail: boolean;
  bssZeroStart: bigint;
  bssZeroEnd: bigint;
};

function sectionContainingAddress(
  elf: ParsedElf,
  address: bigint,
): ElfSectionHeader | undefined {
  return elf.sections.find(
    (section) =>
      section.index !== 0 &&
      (section.flags & SHF_ALLOC) !== 0n &&
      section.size > 0n &&
      address >= section.addr &&
      address < section.addr + section.size,
  );
}

function readInterpPath(
  bytes: Uint8Array,
  program: ElfProgramHeader,
): string | undefined {
  const start = Number(program.offset);
  const size = Number(program.filesz);
  if (size <= 0 || start < 0 || start + size > bytes.length) return undefined;
  let end = start;
  const limit = start + size;
  while (end < limit && bytes[end] !== 0) end += 1;
  return new TextDecoder('utf-8').decode(bytes.subarray(start, end));
}

/**
 * Build the loading-view walkthrough: ELF header -> program header table ->
 * matching PT_LOAD -> address/file-offset conversion -> zero tail (.bss).
 * Returns null when the file has no program headers (ET_REL).
 */
export function buildLoadWalkthrough(
  elf: ParsedElf,
  bytes: Uint8Array,
): LoadWalkthrough | null {
  const { header } = elf;
  const loads = elf.programHeaders.filter((program) => program.type === 1);
  if (loads.length === 0) return null;

  const textSection = elf.sections.find(
    (section) =>
      section.name === '.text' &&
      (section.flags & SHF_ALLOC) !== 0n &&
      section.size > 0n &&
      section.addr !== 0n,
  );

  let target: LoadTarget | undefined;
  let segment: ElfProgramHeader | undefined;

  if (header.entry !== 0n) {
    const covering = loads.find(
      (program) =>
        header.entry >= program.vaddr && header.entry < program.vaddr + program.memsz,
    );
    if (covering) {
      target = {
        address: header.entry,
        kind: 'entry',
        label: 'e_entry',
        section: sectionContainingAddress(elf, header.entry),
      };
      segment = covering;
    }
  }
  if (!target && textSection) {
    const covering = loads.find(
      (program) =>
        textSection.addr >= program.vaddr &&
        textSection.addr < program.vaddr + program.memsz,
    );
    if (covering) {
      target = {
        address: textSection.addr,
        kind: 'section',
        label: '.text 起始地址',
        section: textSection,
      };
      segment = covering;
    }
  }
  if (!target || !segment) {
    segment = loads.find((program) => (program.flags & PF_X) !== 0) ?? loads[0];
    target = {
      address: segment.vaddr,
      kind: 'section',
      label: '段起始地址',
      section: sectionContainingAddress(elf, segment.vaddr),
    };
  }

  const delta = target.address - segment.vaddr;
  const fileOffsetBig = segment.offset + delta;
  const fileOffset = Number(fileOffsetBig);
  const targetInsideFile =
    delta >= 0n &&
    delta < segment.filesz &&
    fileOffset >= 0 &&
    fileOffset < bytes.length;
  const targetBytesHex = targetInsideFile
    ? bytesHex(bytes.subarray(fileOffset, Math.min(bytes.length, fileOffset + 8)))
    : undefined;

  const interpProgram = elf.programHeaders.find((program) => program.type === 3);
  const interp = interpProgram
    ? { program: interpProgram, path: readInterpPath(bytes, interpProgram) }
    : undefined;

  const dynamicProgram = elf.programHeaders.find((program) => program.type === 2);
  const dynamicSection = dynamicProgram
    ? elf.sections.find(
        (section) =>
          section.type === SECTION_TYPES.SHT_DYNAMIC &&
          section.addr >= dynamicProgram.vaddr &&
          section.addr < dynamicProgram.vaddr + dynamicProgram.memsz,
      ) ?? elf.sections.find((section) => section.type === SECTION_TYPES.SHT_DYNAMIC)
    : undefined;
  const dynamic = dynamicProgram
    ? { program: dynamicProgram, section: dynamicSection }
    : undefined;

  const bss =
    elf.sections.find(
      (section) => section.name === '.bss' && section.size > 0n && section.addr !== 0n,
    ) ??
    elf.sections.find(
      (section) =>
        section.type === SECTION_TYPES.SHT_NOBITS &&
        section.size > 0n &&
        section.addr !== 0n,
    );
  let bssProgram: ElfProgramHeader | undefined;
  if (bss) {
    bssProgram = loads.find(
      (program) =>
        program.memsz > program.filesz &&
        bss.addr >= program.vaddr &&
        bss.addr + bss.size <= program.vaddr + program.memsz,
    );
  }
  if (!bssProgram) {
    bssProgram = loads.find((program) => program.memsz > program.filesz);
  }
  const bssTail = bssProgram ? bssProgram.memsz - bssProgram.filesz : 0n;
  const bssZeroStart = bssProgram ? bssProgram.vaddr + bssProgram.filesz : 0n;
  const bssZeroEnd = bssProgram ? bssProgram.vaddr + bssProgram.memsz : 0n;
  const bssInTail = Boolean(
    bss &&
      bssProgram &&
      bss.addr >= bssZeroStart &&
      bss.addr + bss.size <= bssZeroEnd,
  );

  const align = segment.align;
  const vaddrMod = align > 1n ? segment.vaddr % align : 0n;
  const offsetMod = align > 1n ? segment.offset % align : 0n;
  const alignOk = align <= 1n || vaddrMod === offsetMod;

  return {
    target,
    segment,
    segmentTableEntryOffset: Number(header.phoff) + segment.index * header.phentsize,
    programHeaderTableSize: elf.table.phnum * header.phentsize,
    loadPrograms: loads,
    targetDelta: delta,
    fileOffset,
    targetInsideFile,
    targetBytesHex,
    zeroTail: segment.memsz - segment.filesz,
    align,
    vaddrMod,
    offsetMod,
    alignOk,
    isPie: header.type === 3,
    isExec: header.type === 2,
    typeLabel: describeElfType(header.type),
    interp,
    dynamic,
    bss,
    bssProgram,
    bssTail,
    bssInTail,
    bssZeroStart,
    bssZeroEnd,
  };
}

