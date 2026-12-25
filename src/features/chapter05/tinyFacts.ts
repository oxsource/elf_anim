import type { ElfRelocation, ParsedElf } from '../../core/elf';
import { bytesHex } from '../../lib/format';
import {
  pfLabel,
  PROGRAM_TYPE_LOAD,
  type RealProgramHeaderFact,
  type RealSectionFact,
  type RealTinyFacts,
} from './sandboxModel';

export const TINY_SECTION_NAMES = ['.text', '.rodata', '.data', '.bss'] as const;

export type TinySectionName = (typeof TINY_SECTION_NAMES)[number];

export function findRealSection(
  facts: RealTinyFacts,
  name: string,
): RealSectionFact | undefined {
  return facts.sections.find((section) => section.name === name);
}

export function realLoadSegments(facts: RealTinyFacts): RealProgramHeaderFact[] {
  return facts.programHeaders.filter((header) => header.type === PROGRAM_TYPE_LOAD);
}

export function realNonLoadHeaders(facts: RealTinyFacts): RealProgramHeaderFact[] {
  return facts.programHeaders.filter((header) => header.type !== PROGRAM_TYPE_LOAD);
}

/** Find the PT_LOAD whose memory image contains the named output section. */
export function realLoadForSection(
  facts: RealTinyFacts,
  name: string,
): RealProgramHeaderFact | undefined {
  const section = findRealSection(facts, name);
  if (!section) return undefined;
  const start = BigInt(section.addr);
  const end = start + BigInt(section.size);
  return realLoadSegments(facts).find((load) => {
    const loadStart = BigInt(load.vaddr);
    const loadEnd = loadStart + BigInt(load.memsz);
    return start >= loadStart && end <= loadEnd;
  });
}

function hex(value: number): string {
  return `0x${value.toString(16)}`;
}

/**
 * A compact, truthful excerpt of GNU ld's built-in script for the real
 * tiny_default layout. Addresses, file offsets and segment flags come from the
 * manifest's readelf-derived facts; the script text itself is a reference
 * outline, not the complete built-in script.
 */
export function buildDefaultScriptSnippet(facts: RealTinyFacts): string {
  const headerLoad = realLoadSegments(facts)[0];
  const text = findRealSection(facts, '.text');
  const rodata = findRealSection(facts, '.rodata');
  const data = findRealSection(facts, '.data');
  const bss = findRealSection(facts, '.bss');
  const dataLoad = realLoadForSection(facts, '.data');
  const textLoad = realLoadForSection(facts, '.text');
  const rodataLoad = realLoadForSection(facts, '.rodata');
  if (!headerLoad || !text || !rodata || !data || !bss || !textLoad || !rodataLoad || !dataLoad) {
    return '/* GNU ld 内置默认脚本 · 缺少 tiny_default 真实布局事实 */\n';
  }
  const headerNote = `LOAD[${headerLoad.index}] ${pfLabel(headerLoad.flags)}`;
  const textNote = `LOAD[${textLoad.index}] ${pfLabel(textLoad.flags)}`;
  const rodataNote = `LOAD[${rodataLoad.index}] ${pfLabel(rodataLoad.flags)}`;
  const dataNote = `LOAD[${dataLoad.index}] ${pfLabel(dataLoad.flags)}`;
  return `/* GNU ld 内置默认脚本 · 结构示意（只描述本样本用到的部分，不是完整脚本文件） */
ENTRY(_start)
SECTIONS {
  . = ${hex(headerLoad.vaddr)} + SIZEOF_HEADERS;       /* 第 0 页：ELF 头 + 程序头（${hex(headerLoad.filesz)} B）→ ${headerNote} */
  .text : { *(.text .text.*) }          /* ${hex(text.addr)} 页 → ${textNote} */
  .rodata : { *(.rodata .rodata.*) }    /* ${hex(rodata.addr)} 页 → ${rodataNote}（-z separate-code） */
  .data : { *(.data .data.*) }          /* ${hex(data.addr)}（文件偏移 ${hex(data.offset)}，低 12 位同余）→ ${dataNote} */
  .bss : { *(.bss .bss.*) *(COMMON) }   /* ${hex(bss.addr)}，NOBITS，并入 LOAD[${dataLoad.index}] 的 memsz */
  /* 没有 PHDRS 块时，ld 还会自动追加 GNU_STACK (RW) */
}
`;
}

/** The single writable relocation in tiny.o's .rela.text. */
export function findTinyTextRelocation(elf: ParsedElf): ElfRelocation | undefined {
  return elf.relocations.find((section) => section.sectionName === '.rela.text')?.entries[0];
}

/** Human-readable relocation expression, e.g. `R_X86_64_PC32 .rodata − 0x4`. */
export function tinyRelocationExpression(reloc: ElfRelocation): string {
  const symbol = reloc.symbolDisplayName ?? reloc.symbolName ?? '—';
  const addend =
    reloc.addend === 0n
      ? ''
      : reloc.addend < 0n
        ? ` − 0x${(-reloc.addend).toString(16)}`
        : ` + 0x${reloc.addend.toString(16)}`;
  return `${reloc.typeName} ${symbol}${addend}`;
}

/**
 * Read the 4 bytes GNU ld wrote for tiny.o's `.rela.text` PC32 relocation
 * (r_offset 0x11) from a real output file. Used to show that the same input
 * relocation produces different bytes when .rodata moves.
 */
export function tinyTextPatchHex(
  real: { facts: RealTinyFacts; bytes: Uint8Array },
  relOffset: number,
  byteLength = 4,
): string {
  const text = findRealSection(real.facts, '.text');
  if (!text) return '—';
  const start = text.offset + relOffset;
  if (start < 0 || start + byteLength > real.bytes.length) return '—';
  return bytesHex(real.bytes.slice(start, start + byteLength));
}

/** Packed footprint of tiny.o's four input sections (real tiny_merge LOAD memsz). */
export function packedFootprintBytes(facts: RealTinyFacts): bigint {
  return BigInt(realLoadSegments(facts)[0]?.memsz ?? 0);
}
