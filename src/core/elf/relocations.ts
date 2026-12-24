import { ElfParseError, readU32, readU64, toElfError, type ElfResult } from './binary';
import { describeRelocationType, SECTION_TYPES } from './enums';
import type { ElfHeader } from './header';
import type { ElfSymbolTable } from './symbols';
import type { ElfSectionHeader } from './tables';

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export type ElfRelocation = {
  relocationSectionIndex: number;
  relocationSectionName: string;
  /** `sh_info` of the relocation section: the section being patched. */
  targetSectionIndex: number;
  targetSectionName: string;
  index: number;
  offset: bigint;
  info: bigint;
  type: number;
  typeName: string;
  symbolIndex: number;
  addend: bigint;
  symbolName?: string;
  symbolDisplayName?: string;
  symbolValue?: bigint;
  symbolSectionIndex?: number;
  /** Absolute file offset of this relocation entry. */
  fileOffset: number;
  entryByteLength: number;
};

export type ElfRelocationSection = {
  sectionIndex: number;
  sectionName: string;
  targetSectionIndex: number;
  targetSectionName: string;
  symbolTableSectionIndex: number;
  kind: 'RELA' | 'REL';
  entries: ElfRelocation[];
};

function toSafeInt(value: bigint, what: string): number {
  if (value < 0n || value > MAX_SAFE_BIGINT) {
    throw new ElfParseError('INVALID_FIELD', `${what}=${value.toString()} 超出安全范围`);
  }
  return Number(value);
}

function sectionRange(
  section: ElfSectionHeader,
  bytesLength: number,
  what: string,
): { start: number; size: number; end: number } {
  const start = toSafeInt(section.offset, `${what}.sh_offset`);
  const size = toSafeInt(section.size, `${what}.sh_size`);
  if (start + size > bytesLength) {
    throw new ElfParseError('TRUNCATED', `${what} 超出文件长度 ${bytesLength}`, start);
  }
  return { start, size, end: start + size };
}

/**
 * Parse every `.rela.*` / `.rel.*` section and resolve symbol references through
 * the linked symbol table (`sh_link`). Pass symbol tables already annotated
 * with versions (e.g. from `parseElf`) to get readelf-style display names.
 */
export function parseRelocations(
  bytes: Uint8Array,
  header: ElfHeader,
  sections: ElfSectionHeader[],
  symbolTables: ElfSymbolTable[],
): ElfResult<ElfRelocationSection[]> {
  try {
    const is64 = header.classLabel === 'ELF64';
    const le = header.littleEndian;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const results: ElfRelocationSection[] = [];

    for (const section of sections) {
      const isRela = section.type === SECTION_TYPES.SHT_RELA;
      const isRel = section.type === SECTION_TYPES.SHT_REL;
      if (!isRela && !isRel) continue;

      const sectionName = section.name ?? `section[${section.index}]`;
      const range = sectionRange(section, bytes.length, sectionName);
      const table = symbolTables.find((candidate) => candidate.sectionIndex === section.link);
      if (!table) {
        throw new ElfParseError(
          'INVALID_FIELD',
          `${sectionName}.sh_link=${section.link} 未指向已解析的符号表`,
        );
      }
      const targetSectionIndex = section.info;
      const targetHeader = sections[targetSectionIndex];
      const targetSectionName =
        targetSectionIndex === 0
          ? '动态地址'
          : targetHeader?.name || `section[${targetSectionIndex}]`;

      const standardSize = is64 ? (isRela ? 24 : 16) : isRela ? 12 : 8;
      const explicitEntSize =
        section.entsize === 0n ? standardSize : toSafeInt(section.entsize, `${sectionName}.sh_entsize`);
      if (explicitEntSize < standardSize) {
        throw new ElfParseError(
          'INVALID_FIELD',
          `${sectionName}.sh_entsize=${explicitEntSize} 小于最小表项大小 ${standardSize}`,
        );
      }
      if (range.size % explicitEntSize !== 0) {
        throw new ElfParseError(
          'INVALID_FIELD',
          `${sectionName}.sh_size=${range.size} 不是 sh_entsize=${explicitEntSize} 的整数倍`,
        );
      }
      const count = range.size / explicitEntSize;
      const entries: ElfRelocation[] = [];

      for (let index = 0; index < count; index += 1) {
        const base = range.start + index * explicitEntSize;
        let offset: bigint;
        let info: bigint;
        let addend = 0n;
        let symbolIndex: number;
        let type: number;
        if (is64) {
          offset = readU64(bytes, view, base, le, `${sectionName}[${index}].r_offset`);
          info = readU64(bytes, view, base + 8, le, `${sectionName}[${index}].r_info`);
          symbolIndex = Number(info >> 32n);
          type = Number(info & 0xffffffffn);
          if (isRela) {
            addend = view.getBigInt64(base + 16, le);
          }
        } else {
          offset = BigInt(readU32(bytes, view, base, le, `${sectionName}[${index}].r_offset`));
          info = BigInt(readU32(bytes, view, base + 4, le, `${sectionName}[${index}].r_info`));
          symbolIndex = Number(info >> 8n);
          type = Number(info & 0xffn);
          if (isRela) {
            addend = BigInt(view.getInt32(base + 8, le));
          }
        }

        const symbol = table.entries[symbolIndex];
        if (!symbol) {
          throw new ElfParseError(
            'INVALID_FIELD',
            `${sectionName}[${index}] 引用符号 #${symbolIndex}，但符号表只有 ${table.entries.length} 项`,
          );
        }

        entries.push({
          relocationSectionIndex: section.index,
          relocationSectionName: sectionName,
          targetSectionIndex,
          targetSectionName,
          index,
          offset,
          info,
          type,
          typeName: describeRelocationType(type, header.machine),
          symbolIndex,
          addend,
          symbolName: symbol.name,
          symbolDisplayName: symbol.displayName,
          symbolValue: symbol.value,
          symbolSectionIndex: symbol.sectionIndex,
          fileOffset: base,
          entryByteLength: explicitEntSize,
        });
      }

      results.push({
        sectionIndex: section.index,
        sectionName,
        targetSectionIndex,
        targetSectionName,
        symbolTableSectionIndex: table.sectionIndex,
        kind: isRela ? 'RELA' : 'REL',
        entries,
      });
    }

    return { ok: true, value: results };
  } catch (error) {
    return { ok: false, error: toElfError(error) };
  }
}
