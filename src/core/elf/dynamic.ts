import { ElfParseError, readU32, toElfError, type ElfResult } from './binary';
import { describeDynamicFlags, dynamicTagName, DYNAMIC_STRING_TAGS, SECTION_TYPES } from './enums';
import type { ElfHeader } from './header';
import { readCString } from './strings';
import type { ElfSectionHeader } from './tables';

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export type ElfDynamicEntry = {
  index: number;
  tag: number;
  tagName: string;
  value: bigint;
  /** For DT_NEEDED / DT_SONAME / DT_RPATH / DT_RUNPATH: the string from the linked string table. */
  string?: string;
  /** Absolute file offset of that string when present. */
  stringFileOffset?: number;
  stringByteLength?: number;
  /** Decoded DT_FLAGS / DT_FLAGS_1 bits, if applicable. */
  flagTokens: string[];
  /** Absolute file offset of this dynamic entry. */
  fileOffset: number;
  /** Byte width of the dynamic entry (16 for ELF64, 8 for ELF32). */
  entryByteLength: number;
};

export type ElfDynamicSection = {
  sectionIndex: number;
  sectionName: string;
  stringTableIndex: number;
  stringTableName: string;
  /** Virtual address of `.dynamic` (sh_addr). */
  address: bigint;
  entries: ElfDynamicEntry[];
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

/** Parse the `.dynamic` section (if present), resolving DT_NEEDED / DT_SONAME / RUNPATH strings. */
export function parseDynamic(
  bytes: Uint8Array,
  header: ElfHeader,
  sections: ElfSectionHeader[],
): ElfResult<ElfDynamicSection | undefined> {
  try {
    const section = sections.find((candidate) => candidate.type === SECTION_TYPES.SHT_DYNAMIC);
    if (!section) return { ok: true, value: undefined };

    const is64 = header.classLabel === 'ELF64';
    const le = header.littleEndian;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const sectionName = section.name ?? `section[${section.index}]`;
    const range = sectionRange(section, bytes.length, sectionName);

    if (section.link >= sections.length) {
      throw new ElfParseError('INVALID_FIELD', `${sectionName}.sh_link 超出节头表范围`);
    }
    const stringSection = sections[section.link];
    if (stringSection.type !== SECTION_TYPES.SHT_STRTAB) {
      throw new ElfParseError('INVALID_FIELD', `${sectionName}.sh_link 未指向 SHT_STRTAB`);
    }
    const stringName = stringSection.name ?? `section[${stringSection.index}]`;
    const stringRange = sectionRange(stringSection, bytes.length, stringName);

    const standardSize = is64 ? 16 : 8;
    const entrySize =
      section.entsize === 0n ? standardSize : toSafeInt(section.entsize, `${sectionName}.sh_entsize`);
    if (entrySize < standardSize) {
      throw new ElfParseError(
        'INVALID_FIELD',
        `${sectionName}.sh_entsize=${entrySize} 小于动态表项最小大小 ${standardSize}`,
      );
    }
    if (range.size % entrySize !== 0) {
      throw new ElfParseError(
        'INVALID_FIELD',
        `${sectionName}.sh_size=${range.size} 不是 sh_entsize=${entrySize} 的整数倍`,
      );
    }
    const count = range.size / entrySize;
    const entries: ElfDynamicEntry[] = [];

    for (let index = 0; index < count; index += 1) {
      const base = range.start + index * entrySize;
      let tagBig: bigint;
      let value: bigint;
      if (is64) {
        tagBig = view.getBigInt64(base, le);
        value = view.getBigUint64(base + 8, le);
      } else {
        tagBig = BigInt(view.getInt32(base, le));
        value = BigInt(readU32(bytes, view, base + 4, le, `${sectionName}[${index}].d_val`));
      }
      if (tagBig < 0n || tagBig > MAX_SAFE_BIGINT) {
        throw new ElfParseError(
          'INVALID_FIELD',
          `${sectionName}[${index}].d_tag=${tagBig.toString()} 超出支持范围`,
        );
      }
      const tag = Number(tagBig);
      const entry: ElfDynamicEntry = {
        index,
        tag,
        tagName: dynamicTagName(tag),
        value,
        flagTokens: describeDynamicFlags(tag, value),
        fileOffset: base,
        entryByteLength: entrySize,
      };

      if (DYNAMIC_STRING_TAGS.has(tag)) {
        if (value < 0n || value >= BigInt(stringRange.size)) {
          throw new ElfParseError(
            'INVALID_FIELD',
            `${sectionName}[${index}] 字符串偏移 ${value.toString()} 超出 ${stringName} 大小 ${stringRange.size}`,
          );
        }
        const stringOffset = Number(value);
        const cstring = readCString(
          bytes,
          stringRange.start + stringOffset,
          stringRange.end,
          `${sectionName}[${index}] 字符串`,
        );
        entry.string = cstring.text;
        entry.stringFileOffset = stringRange.start + stringOffset;
        entry.stringByteLength = cstring.byteLength;
      }
      entries.push(entry);
      // DT_NULL terminates the dynamic array; bytes after it are section padding.
      if (tag === 0) break;
    }

    return {
      ok: true,
      value: {
        sectionIndex: section.index,
        sectionName,
        stringTableIndex: stringSection.index,
        stringTableName: stringName,
        address: section.addr,
        entries,
      },
    };
  } catch (error) {
    return { ok: false, error: toElfError(error) };
  }
}
