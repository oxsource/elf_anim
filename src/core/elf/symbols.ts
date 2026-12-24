import { ElfParseError, readU16, readU32, readU64, readU8, toElfError, type ElfResult } from './binary';
import { SECTION_TYPES, SPECIAL_SECTION_INDEX } from './enums';
import type { ElfHeader } from './header';
import { readCString } from './strings';
import type { ElfSectionHeader } from './tables';
import type { ElfVersionInfo } from './versions';

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export type ElfSymbolVersion = {
  /** Version index from `.gnu.version` (low 15 bits). */
  index: number;
  name: string;
  kind: 'verdef' | 'verneed';
  /** True when the hidden bit (0x8000) is set in `.gnu.version`. */
  hidden: boolean;
};

export type ElfSymbol = {
  tableSectionIndex: number;
  index: number;
  /** Raw `st_name` offset into the linked string table. */
  nameOffset: number;
  name: string;
  /** Name as readelf renders it, including `@VERSION` / `@@VERSION` when versioned. */
  displayName: string;
  /** Version metadata annotated from the GNU version sections (dynsym only). */
  version?: ElfSymbolVersion;
  info: number;
  /** Low nibble of st_info. */
  type: number;
  /** High nibble of st_info. */
  bind: number;
  other: number;
  /** Low two bits of st_other. */
  visibility: number;
  /** Raw 16-bit st_shndx (may be SHN_XINDEX). */
  shndx: number;
  /** Final section index after resolving SHT_SYMTAB_SHNDX. */
  sectionIndex: number;
  value: bigint;
  size: bigint;
  /** Absolute file offset of the first byte of the symbol name in its string table. */
  nameFileOffset: number;
  /** Length of the symbol name in bytes, excluding the terminating NUL. */
  nameByteLength: number;
  /** Number of raw bytes occupied by this symbol entry in the file. */
  entryFileOffset: number;
  entryByteLength: number;
};

export type ElfSymbolTable = {
  sectionIndex: number;
  sectionName: string;
  /** `SHT_SYMTAB` => static symbols, `SHT_DYNSYM` => dynamic symbols. */
  kind: 'symtab' | 'dynsym';
  stringTableIndex: number;
  stringTableName: string;
  entries: ElfSymbol[];
};

function toSafeInt(value: bigint, what: string): number {
  if (value < 0n || value > MAX_SAFE_BIGINT) {
    throw new ElfParseError('INVALID_FIELD', `${what}=${value.toString()} 超出安全范围`);
  }
  return Number(value);
}

function checkSectionRange(
  section: ElfSectionHeader,
  bytesLength: number,
  what: string,
): { start: number; size: number; end: number } {
  const start = toSafeInt(section.offset, `${what}.sh_offset`);
  const size = toSafeInt(section.size, `${what}.sh_size`);
  if (start + size > bytesLength) {
    throw new ElfParseError(
      'TRUNCATED',
      `${what} 需要字节 [${start}, ${start + size})，但文件只有 ${bytesLength} 字节`,
      start,
    );
  }
  return { start, size, end: start + size };
}

/**
 * Parse every `.symtab` / `.dynsym` section.
 * Symbol names are resolved through the linked string table (`sh_link`).
 * Version suffixes are added later by `applySymbolVersions`.
 */
export function parseSymbolTables(
  bytes: Uint8Array,
  header: ElfHeader,
  sections: ElfSectionHeader[],
): ElfResult<ElfSymbolTable[]> {
  try {
    const is64 = header.classLabel === 'ELF64';
    const le = header.littleEndian;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const standardSize = is64 ? 24 : 16;
    const tables: ElfSymbolTable[] = [];

    for (const section of sections) {
      if (section.type !== SECTION_TYPES.SHT_SYMTAB && section.type !== SECTION_TYPES.SHT_DYNSYM) {
        continue;
      }
      const sectionName = section.name ?? `section[${section.index}]`;
      if (section.link >= sections.length) {
        throw new ElfParseError(
          'INVALID_FIELD',
          `${sectionName}.sh_link=${section.link} 超出节头表范围（共 ${sections.length} 项）`,
        );
      }
      const stringSection = sections[section.link];
      if (stringSection.type !== SECTION_TYPES.SHT_STRTAB) {
        throw new ElfParseError(
          'INVALID_FIELD',
          `${sectionName}.sh_link 指向的节 [${section.link}] 不是 SHT_STRTAB`,
        );
      }
      const stringRange = checkSectionRange(
        stringSection,
        bytes.length,
        `${stringSection.name ?? `section[${stringSection.index}]`}`,
      );
      const range = checkSectionRange(section, bytes.length, sectionName);

      const explicitEntSize = toSafeInt(section.entsize, `${sectionName}.sh_entsize`);
      const entrySize = explicitEntSize === 0 ? standardSize : explicitEntSize;
      if (entrySize < standardSize) {
        throw new ElfParseError(
          'INVALID_FIELD',
          `${sectionName}.sh_entsize=${entrySize} 小于符号表项最小大小 ${standardSize}`,
        );
      }
      if (range.size % entrySize !== 0) {
        throw new ElfParseError(
          'INVALID_FIELD',
          `${sectionName}.sh_size=${range.size} 不是 sh_entsize=${entrySize} 的整数倍`,
        );
      }
      const count = range.size / entrySize;

      // Optional SHT_SYMTAB_SHNDX table linked to this symbol table.
      let shndxTable: Uint32Array | undefined;
      const shndxSection = sections.find(
        (candidate) =>
          candidate.type === SECTION_TYPES.SHT_SYMTAB_SHNDX && candidate.link === section.index,
      );
      if (shndxSection) {
        const shndxRange = checkSectionRange(
          shndxSection,
          bytes.length,
          shndxSection.name ?? `section[${shndxSection.index}]`,
        );
        const shndxEntSize =
          shndxSection.entsize === 0n ? 4 : toSafeInt(shndxSection.entsize, 'shndx.sh_entsize');
        if (shndxRange.size < count * 4) {
          throw new ElfParseError(
            'INVALID_FIELD',
            `${shndxSection.name ?? 'SHT_SYMTAB_SHNDX'} 的条目数少于符号表 ${sectionName}`,
          );
        }
        shndxTable = new Uint32Array(count);
        for (let i = 0; i < count; i += 1) {
          shndxTable[i] = view.getUint32(shndxRange.start + i * shndxEntSize, le);
        }
      }

      const entries: ElfSymbol[] = [];
      for (let index = 0; index < count; index += 1) {
        const base = range.start + index * entrySize;
        const nameOffset = readU32(bytes, view, base, le, `${sectionName}[${index}].st_name`);
        let info: number;
        let other: number;
        let shndx: number;
        let value: bigint;
        let size: bigint;
        if (is64) {
          info = readU8(bytes, base + 4, `${sectionName}[${index}].st_info`);
          other = readU8(bytes, base + 5, `${sectionName}[${index}].st_other`);
          shndx = readU16(bytes, view, base + 6, le, `${sectionName}[${index}].st_shndx`);
          value = readU64(bytes, view, base + 8, le, `${sectionName}[${index}].st_value`);
          size = readU64(bytes, view, base + 16, le, `${sectionName}[${index}].st_size`);
        } else {
          value = BigInt(readU32(bytes, view, base + 4, le, `${sectionName}[${index}].st_value`));
          size = BigInt(readU32(bytes, view, base + 8, le, `${sectionName}[${index}].st_size`));
          info = readU8(bytes, base + 12, `${sectionName}[${index}].st_info`);
          other = readU8(bytes, base + 13, `${sectionName}[${index}].st_other`);
          shndx = readU16(bytes, view, base + 14, le, `${sectionName}[${index}].st_shndx`);
        }

        if (nameOffset >= stringRange.size) {
          throw new ElfParseError(
            'INVALID_FIELD',
            `${sectionName}[${index}].st_name=${nameOffset} 超出字符串表大小 ${stringRange.size}`,
          );
        }
        const cstring = readCString(
          bytes,
          stringRange.start + nameOffset,
          stringRange.end,
          `${sectionName}[${index}] 名称`,
        );

        let sectionIndex = shndx;
        if (shndx === SPECIAL_SECTION_INDEX.SHN_XINDEX) {
          if (!shndxTable) {
            throw new ElfParseError(
              'INVALID_FIELD',
              `${sectionName}[${index}] 使用 SHN_XINDEX，但缺少对应的 SHT_SYMTAB_SHNDX 节`,
            );
          }
          sectionIndex = shndxTable[index];
        }

        // readelf synthesizes the section name for STT_SECTION symbols whose
        // st_name is 0; keep the raw name intact and use the display name for UI/tests.
        const type = info & 0x0f;
        const displayName =
          type === 3 && cstring.text === ''
            ? (sections[sectionIndex]?.name ?? '')
            : cstring.text;

        entries.push({
          tableSectionIndex: section.index,
          index,
          nameOffset,
          name: cstring.text,
          displayName,
          info,
          type: info & 0x0f,
          bind: info >> 4,
          other,
          visibility: other & 0x03,
          shndx,
          sectionIndex,
          value,
          size,
          nameFileOffset: stringRange.start + nameOffset,
          nameByteLength: cstring.byteLength,
          entryFileOffset: base,
          entryByteLength: entrySize,
        });
      }

      tables.push({
        sectionIndex: section.index,
        sectionName,
        kind: section.type === SECTION_TYPES.SHT_DYNSYM ? 'dynsym' : 'symtab',
        stringTableIndex: stringSection.index,
        stringTableName: stringSection.name ?? `section[${stringSection.index}]`,
        entries,
      });
    }

    return { ok: true, value: tables };
  } catch (error) {
    return { ok: false, error: toElfError(error) };
  }
}

function resolveVersionName(info: ElfVersionInfo, index: number): {
  name: string;
  kind: 'verdef' | 'verneed';
} | null {
  const def = info.verdef?.entries.find((entry) => entry.index === index);
  if (def && def.names.length > 0) {
    return { name: def.names[0], kind: 'verdef' };
  }
  const need = info.verneed?.entries.find((entry) =>
    entry.entries.some((version) => version.index === index),
  );
  if (need) {
    const version = need.entries.find((candidate) => candidate.index === index);
    if (version) return { name: version.name, kind: 'verneed' };
  }
  return null;
}

export function symbolDisplayName(symbol: ElfSymbol, version: ElfSymbolVersion): string {
  // GNU ld emits version-definition marker symbols whose name equals the version
  // name; readelf leaves those unadorned.
  if (symbol.name === version.name) return symbol.name;
  if (symbol.sectionIndex === SPECIAL_SECTION_INDEX.SHN_UNDEF) {
    return `${symbol.name}@${version.name}`;
  }
  if (version.kind === 'verdef' && !version.hidden) {
    return `${symbol.name}@@${version.name}`;
  }
  return `${symbol.name}@${version.name}`;
}

/** Annotate `.dynsym` entries with GNU symbol version names and readelf-style decoration. */
export function applySymbolVersions(
  tables: ElfSymbolTable[],
  versions: ElfVersionInfo,
): ElfSymbolTable[] {
  const versym = versions.versym;
  if (!versym) return tables;
  return tables.map((table) => {
    if (table.kind !== 'dynsym') return table;
    if (versym.symbolTableIndex !== table.sectionIndex) return table;
    const entries = table.entries.map((symbol) => {
      const raw = versym.entries[symbol.index]?.raw;
      if (raw === undefined) return symbol;
      const index = raw & 0x7fff;
      if (index <= 1) return symbol;
      const resolved = resolveVersionName(versions, index);
      if (!resolved) return symbol;
      const version: ElfSymbolVersion = {
        index,
        name: resolved.name,
        kind: resolved.kind,
        hidden: (raw & 0x8000) !== 0,
      };
      return {
        ...symbol,
        version,
        displayName: symbolDisplayName(symbol, version),
      };
    });
    return { ...table, entries };
  });
}
