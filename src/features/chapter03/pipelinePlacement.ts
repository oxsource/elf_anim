import type { ParsedElf } from '../../core/elf';
import { SECTION_TYPES } from '../../core/elf';
import { bytesHex } from '../../lib/format';

export type PlacementSection = {
  index: number;
  name: string;
  type: number;
  flags: bigint;
  addr: bigint;
  offset: number;
  size: number;
  bytesHex?: string;
};

export type PlacedSymbol = {
  name: string;
  sectionName: string;
  sectionIndex: number;
  /** Section-relative offset (`st_value`). ET_REL objects have no virtual address yet. */
  value: number;
  size: number;
  bind: number;
  type: number;
};

export type TextRelocationFact = {
  sectionName: string;
  targetSectionName: string;
  offset: number;
  typeName: string;
  symbolName: string;
  symbolSectionIndex?: number;
  addend: number;
  symbolValue?: number;
};

export type TextRelocationGroup = {
  section: PlacementSection;
  targetSectionName: string;
  entries: TextRelocationFact[];
};

export type TextSectionPlacement = {
  section: PlacementSection;
  functions: PlacedSymbol[];
};

export type PipelinePlacementFacts = {
  isEtRel: boolean;
  entry: bigint;
  phoff: bigint;
  phnum: number;
  sectionCount: number;
  textSections: TextSectionPlacement[];
  rodata?: PlacementSection;
  data?: PlacementSection;
  bss?: PlacementSection;
  rodataSymbols: PlacedSymbol[];
  dataSymbols: PlacedSymbol[];
  bssSymbols: PlacedSymbol[];
  symtab?: PlacementSection;
  strtab?: PlacementSection;
  symbolCount: number;
  textRelocations: TextRelocationGroup[];
  debugSections: PlacementSection[];
};

const STT_OBJECT = 1;
const STT_FUNC = 2;

function toPlacementSection(
  section: ParsedElf['sections'][number],
  bytes: Uint8Array,
  includeBytes = false,
): PlacementSection {
  const offset = Number(section.offset);
  const size = Number(section.size);
  const canRead =
    includeBytes &&
    section.type !== SECTION_TYPES.SHT_NOBITS &&
    size > 0 &&
    offset >= 0 &&
    offset + size <= bytes.length;
  return {
    index: section.index,
    name: section.name ?? `section[${section.index}]`,
    type: section.type,
    flags: section.flags,
    addr: section.addr,
    offset,
    size,
    ...(canRead ? { bytesHex: bytesHex(bytes.subarray(offset, offset + size)) } : {}),
  };
}

/**
 * Read where the compiler/assembler placed code, data, symbols and relocations in a real `.o`.
 * Everything is derived from the parsed ELF bytes and section headers, not hard-coded per sample.
 */
export function buildPlacementFacts(elf: ParsedElf, bytes: Uint8Array): PipelinePlacementFacts {
  const sections = elf.sections;
  const sectionByName = (name: string) => sections.find((section) => section.name === name);
  const symtabTable = elf.symbolTables.find((table) => table.kind === 'symtab');
  const symbols = symtabTable?.entries ?? [];

  const placedInSection = (sectionIndex: number): PlacedSymbol[] => {
    const section = sections[sectionIndex];
    if (!section) return [];
    return symbols
      .filter(
        (symbol) =>
          symbol.sectionIndex === sectionIndex &&
          (symbol.type === STT_OBJECT || symbol.type === STT_FUNC) &&
          (symbol.displayName || symbol.name).length > 0,
      )
      .map((symbol) => ({
        name: symbol.displayName || symbol.name,
        sectionName: section.name ?? '',
        sectionIndex,
        value: Number(symbol.value),
        size: Number(symbol.size),
        bind: symbol.bind,
        type: symbol.type,
      }))
      .sort((a, b) => a.value - b.value || a.name.localeCompare(b.name));
  };

  const textSections: TextSectionPlacement[] = sections
    .filter((section) => section.index !== 0 && (section.name ?? '').startsWith('.text'))
    .map((section) => ({
      section: toPlacementSection(section, bytes),
      functions: placedInSection(section.index).filter((symbol) => symbol.type === STT_FUNC),
    }));

  const rodataRaw = sectionByName('.rodata');
  const dataRaw = sectionByName('.data');
  const bssRaw = sectionByName('.bss');
  const symtabRaw = sectionByName('.symtab');
  const strtabRaw = sectionByName('.strtab');

  const rodata = rodataRaw ? toPlacementSection(rodataRaw, bytes, true) : undefined;
  const data = dataRaw ? toPlacementSection(dataRaw, bytes, true) : undefined;
  const bss = bssRaw ? toPlacementSection(bssRaw, bytes) : undefined;
  const symtab = symtabRaw ? toPlacementSection(symtabRaw, bytes) : undefined;
  const strtab = strtabRaw ? toPlacementSection(strtabRaw, bytes) : undefined;

  const textRelocations: TextRelocationGroup[] = elf.relocations
    .filter((group) => group.targetSectionName.startsWith('.text'))
    .map((group) => {
      const rawSection = sections[group.sectionIndex];
      const section = rawSection
        ? toPlacementSection(rawSection, bytes)
        : {
            index: group.sectionIndex,
            name: group.sectionName,
            type: SECTION_TYPES.SHT_RELA,
            flags: 0n,
            addr: 0n,
            offset: 0,
            size: 0,
          };
      return {
        section,
        targetSectionName: group.targetSectionName,
        entries: group.entries.map((entry) => ({
          sectionName: group.sectionName,
          targetSectionName: group.targetSectionName,
          offset: Number(entry.offset),
          typeName: entry.typeName,
          symbolName: entry.symbolDisplayName ?? entry.symbolName ?? `symbol[${entry.symbolIndex}]`,
          ...(entry.symbolSectionIndex !== undefined ? { symbolSectionIndex: entry.symbolSectionIndex } : {}),
          addend: Number(entry.addend),
          ...(entry.symbolValue !== undefined ? { symbolValue: Number(entry.symbolValue) } : {}),
        })),
      };
    });

  const debugSections = sections
    .filter((section) => (section.name ?? '').startsWith('.debug'))
    .map((section) => toPlacementSection(section, bytes));

  return {
    isEtRel: elf.header.type === 1,
    entry: elf.header.entry,
    phoff: elf.header.phoff,
    phnum: elf.header.phnum,
    sectionCount: sections.filter((section) => section.index !== 0).length,
    textSections,
    ...(rodata ? { rodata } : {}),
    ...(data ? { data } : {}),
    ...(bss ? { bss } : {}),
    rodataSymbols: rodataRaw ? placedInSection(rodataRaw.index) : [],
    dataSymbols: dataRaw ? placedInSection(dataRaw.index) : [],
    bssSymbols: bssRaw ? placedInSection(bssRaw.index) : [],
    ...(symtab ? { symtab } : {}),
    ...(strtab ? { strtab } : {}),
    symbolCount: symbols.length,
    textRelocations,
    debugSections,
  };
}

export function primaryTextFunctions(facts: PipelinePlacementFacts): PlacedSymbol[] {
  return facts.textSections.flatMap((item) => item.functions);
}

export function findPlacedSymbol(
  facts: PipelinePlacementFacts,
  name: string,
): PlacedSymbol | undefined {
  return (
    primaryTextFunctions(facts).find((symbol) => symbol.name === name) ??
    [...facts.rodataSymbols, ...facts.dataSymbols, ...facts.bssSymbols].find(
      (symbol) => symbol.name === name,
    )
  );
}
