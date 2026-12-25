import type { ElfSectionHeader, ElfSymbol, ParsedElf } from '../../core/elf';
import type { TeachingLayout } from './linkerModel';

export type ArchiveMode = 'ok' | 'bad_order' | 'whole';

export type OutputSectionFact = {
  name: string;
  addr: bigint;
  size: bigint;
  type: number;
  flags: bigint;
};

export type OutputSymbolFact = {
  name: string;
  value: bigint;
  size: bigint;
  bind: number;
  type: number;
  sectionName?: string;
};

export type LoadSegmentFact = {
  flags: number;
  vaddr: bigint;
  filesz: bigint;
  memsz: bigint;
};

export type CalcOutputFacts = {
  isEtExec: boolean;
  entry: bigint;
  entrySymbol?: OutputSymbolFact;
  sections: {
    text?: OutputSectionFact;
    rodata?: OutputSectionFact;
    data?: OutputSectionFact;
    bss?: OutputSectionFact;
    symtab?: OutputSectionFact;
    strtab?: OutputSectionFact;
  };
  symbols: Record<string, OutputSymbolFact | undefined>;
  programHeaderCount: number;
  loadSegments: LoadSegmentFact[];
};

export function findFinalSymbol(elf: ParsedElf, name: string): ElfSymbol | undefined {
  for (const table of elf.symbolTables) {
    const found = table.entries.find((symbol) => symbol.displayName === name || symbol.name === name);
    if (found) return found;
  }
  return undefined;
}

export function findOutputSection(elf: ParsedElf, name: string): ElfSectionHeader | undefined {
  return elf.sections.find((section) => section.index !== 0 && section.name === name);
}

function toOutputSectionFact(section: ElfSectionHeader | undefined): OutputSectionFact | undefined {
  if (!section) return undefined;
  return {
    name: section.name ?? '',
    addr: section.addr,
    size: section.size,
    type: section.type,
    flags: section.flags,
  };
}

function toOutputSymbolFact(elf: ParsedElf, symbol: ElfSymbol): OutputSymbolFact {
  const section = elf.sections[symbol.sectionIndex];
  return {
    name: symbol.displayName || symbol.name,
    value: symbol.value,
    size: symbol.size,
    bind: symbol.bind,
    type: symbol.type,
    ...(section?.name ? { sectionName: section.name } : {}),
  };
}

/** Read real output facts from a linked ELF (sections, resolved symbols, entry, PT_LOAD). */
export function buildCalcOutputFacts(elf: ParsedElf): CalcOutputFacts {
  const symbols: Record<string, OutputSymbolFact | undefined> = {};
  for (const table of elf.symbolTables) {
    for (const symbol of table.entries) {
      const name = symbol.displayName || symbol.name;
      if (!name || name in symbols) continue;
      symbols[name] = toOutputSymbolFact(elf, symbol);
    }
  }
  const entrySymbol = Object.values(symbols).find(
    (symbol) => symbol && symbol.type === 2 && symbol.value === elf.header.entry,
  );
  return {
    isEtExec: elf.header.type === 2,
    entry: elf.header.entry,
    ...(entrySymbol ? { entrySymbol } : {}),
    sections: {
      text: toOutputSectionFact(findOutputSection(elf, '.text')),
      rodata: toOutputSectionFact(findOutputSection(elf, '.rodata')),
      data: toOutputSectionFact(findOutputSection(elf, '.data')),
      bss: toOutputSectionFact(findOutputSection(elf, '.bss')),
      symtab: toOutputSectionFact(findOutputSection(elf, '.symtab')),
      strtab: toOutputSectionFact(findOutputSection(elf, '.strtab')),
    },
    symbols,
    programHeaderCount: elf.header.phnum,
    loadSegments: elf.programHeaders
      .filter((program) => program.type === 1)
      .map((program) => ({
        flags: program.flags,
        vaddr: program.vaddr,
        filesz: program.filesz,
        memsz: program.memsz,
      })),
  };
}

export type LayoutSectionComparison = {
  name: string;
  teachingBase: bigint;
  teachingSize: bigint;
  realAddr?: bigint;
  realSize?: bigint;
  delta?: bigint;
};

export function compareLayoutSections(
  layout: TeachingLayout,
  calcElf: ParsedElf,
): LayoutSectionComparison[] {
  return layout.sections.map((section) => {
    const real = findOutputSection(calcElf, section.name);
    return {
      name: section.name,
      teachingBase: section.base,
      teachingSize: section.size,
      ...(real
        ? { realAddr: real.addr, realSize: real.size, delta: real.addr - section.base }
        : {}),
    };
  });
}

export type LayoutSymbolComparison = {
  name: string;
  teaching: TeachingLayout['symbols'][string];
  real?: ElfSymbol;
  delta?: bigint;
};

export function compareLayoutSymbols(
  layout: TeachingLayout,
  calcElf: ParsedElf,
): LayoutSymbolComparison[] {
  return Object.keys(layout.symbols).map((name) => {
    const teaching = layout.symbols[name];
    const real = findFinalSymbol(calcElf, name);
    return {
      name,
      teaching,
      ...(real ? { real, delta: real.value - teaching.address } : {}),
    };
  });
}
