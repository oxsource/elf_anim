import type { ElfProgramHeader, ElfSectionHeader, ElfSymbol, ParsedElf } from '../core/elf';
import { hexPad } from './format';

function flagsLabel(flags: number): string {
  return `${flags & 4 ? 'R' : '-'}${flags & 2 ? 'W' : '-'}${flags & 1 ? 'E' : '-'}`;
}

export function addrHex(value: bigint | number): string {
  return `0x${BigInt(value).toString(16)}`;
}

export function findSection(elf: ParsedElf, name: string): ElfSectionHeader | undefined {
  return elf.sections.find((section) => section.name === name);
}

export function findSymbol(elf: ParsedElf, name: string): ElfSymbol | undefined {
  let fallback: ElfSymbol | undefined;
  for (const table of elf.symbolTables) {
    for (const symbol of table.entries) {
      if (symbol.displayName === name) return symbol;
      if (!fallback && symbol.name === name) fallback = symbol;
    }
  }
  return fallback;
}

export function findLoadForSection(
  elf: ParsedElf,
  section: ElfSectionHeader,
): ElfProgramHeader | undefined {
  if (section.addr === 0n || section.size === 0n) return undefined;
  const start = section.addr;
  const end = start + section.size;
  return elf.programHeaders.find((program) => {
    if (program.type !== 1) return false;
    const loadStart = program.vaddr;
    const loadEnd = loadStart + program.memsz;
    return start >= loadStart && end <= loadEnd;
  });
}

/** Human-readable section address and size, e.g. `.rodata 0x2000 · 0x14（20 B）`. */
export function sectionPlace(section: ElfSectionHeader): string {
  const nobits = section.type === 8 ? '，NOBITS' : '';
  return `${section.name ?? `section[${section.index}]`} ${addrHex(section.addr)} · ${hexPad(section.size)}（${section.size} B${nobits}）`;
}

/** Where the section lives: PT_LOAD with flags/offset, or the ET_REL explanation. */
export function sectionSegment(elf: ParsedElf, section: ElfSectionHeader): string {
  if (elf.programHeaders.length === 0 || section.addr === 0n) {
    const offset = `文件偏移 ${hexPad(section.offset)}`;
    return elf.programHeaders.length === 0
      ? `ET_REL：无程序头 · sh_addr = 0 · ${offset}（等链接器分配地址）`
      : `sh_addr = 0 · ${offset}`;
  }
  const load = findLoadForSection(elf, section);
  if (!load) {
    return `无 PT_LOAD 覆盖 · 文件偏移 ${hexPad(section.offset)}（不装载）`;
  }
  return `PT_LOAD[${load.index}] ${flagsLabel(load.flags)} · 文件偏移 ${hexPad(section.offset)}`;
}

export function sectionSizeLabel(section: ElfSectionHeader): string {
  return `${hexPad(section.size)}（${section.size} B）`;
}

export function symbolSectionLabel(elf: ParsedElf, symbol: ElfSymbol): string {
  const section = elf.sections[symbol.sectionIndex];
  if (!section) return `${symbol.displayName}（未定义 / 外部符号）`;
  if (symbol.sectionIndex === 0) return `${symbol.displayName}（未定义，等待链接 / 动态解析）`;
  return `${symbol.displayName} @ ${section.name ?? `section[${section.index}]`} ${addrHex(symbol.value)}${symbol.size > 0n ? ` · ${symbol.size} B` : ''}`;
}
