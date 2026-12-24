import { ElfParseError, readU16, readU32, toElfError, type ElfResult } from './binary';
import { SECTION_TYPES } from './enums';
import type { ElfHeader } from './header';
import { readCString } from './strings';
import type { ElfSectionHeader } from './tables';

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export type ElfVersionSymbol = {
  /** Raw 16-bit `.gnu.version` value (bit 15 is the hidden flag). */
  raw: number;
  index: number;
  hidden: boolean;
  kind?: 'local' | 'global' | 'verdef' | 'verneed';
  name?: string;
};

export type ElfVersionDef = {
  index: number;
  flags: number;
  hash: number;
  names: string[];
};

export type ElfVersionNeedEntry = {
  name: string;
  flags: number;
  /** Raw `vna_other` (low 15 bits are the version index). */
  other: number;
  index: number;
  hash: number;
};

export type ElfVersionNeed = {
  file: string;
  entries: ElfVersionNeedEntry[];
};

export type ElfVersionInfo = {
  versym?: {
    sectionIndex: number;
    /** Index of the `.dynsym` section this version table describes (`sh_link`). */
    symbolTableIndex: number;
    entries: ElfVersionSymbol[];
  };
  verdef?: {
    sectionIndex: number;
    stringTableIndex: number;
    entries: ElfVersionDef[];
  };
  verneed?: {
    sectionIndex: number;
    stringTableIndex: number;
    entries: ElfVersionNeed[];
  };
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

function checkInside(
  relativeOffset: number,
  size: number,
  sectionSize: number,
  what: string,
): void {
  if (relativeOffset < 0 || size < 0 || relativeOffset + size > sectionSize) {
    throw new ElfParseError(
      'INVALID_FIELD',
      `${what} 的相对偏移 [${relativeOffset}, ${relativeOffset + size}) 超出节大小 ${sectionSize}`,
    );
  }
}

function readStringFromTable(
  bytes: Uint8Array,
  table: { start: number; end: number },
  offset: number,
  what: string,
): string {
  if (offset < 0 || offset >= table.end - table.start) {
    throw new ElfParseError('INVALID_FIELD', `${what} 的字符串偏移 ${offset} 超出字符串表`);
  }
  return readCString(bytes, table.start + offset, table.end, what).text;
}

/** Parse `.gnu.version`, `.gnu.version_d` and `.gnu.version_r` (GNU symbol versioning). */
export function parseVersions(
  bytes: Uint8Array,
  header: ElfHeader,
  sections: ElfSectionHeader[],
): ElfResult<ElfVersionInfo> {
  try {
    const le = header.littleEndian;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u16 = (at: number, what: string) => readU16(bytes, view, at, le, what);
    const u32 = (at: number, what: string) => readU32(bytes, view, at, le, what);

    const info: ElfVersionInfo = {};

    const versymSections = sections.filter(
      (section) => section.type === SECTION_TYPES.SHT_GNU_VERSYM,
    );
    for (const section of versymSections) {
      const name = section.name ?? `section[${section.index}]`;
      const range = sectionRange(section, bytes.length, name);
      if (range.size % 2 !== 0) {
        throw new ElfParseError('INVALID_FIELD', `${name}.sh_size=${range.size} 不是 2 的倍数`);
      }
      const entryCount = range.size / 2;
      const entries: ElfVersionSymbol[] = [];
      for (let i = 0; i < entryCount; i += 1) {
        const raw = u16(range.start + i * 2, `${name}[${i}]`);
        const index = raw & 0x7fff;
        entries.push({ raw, index, hidden: (raw & 0x8000) !== 0 });
      }
      info.versym = {
        sectionIndex: section.index,
        symbolTableIndex: section.link,
        entries,
      };
      break;
    }

    const verdefSection = sections.find(
      (section) => section.type === SECTION_TYPES.SHT_GNU_VERDEF,
    );
    if (verdefSection) {
      const name = verdefSection.name ?? `section[${verdefSection.index}]`;
      const range = sectionRange(verdefSection, bytes.length, name);
      if (verdefSection.link >= sections.length) {
        throw new ElfParseError('INVALID_FIELD', `${name}.sh_link 超出节头表范围`);
      }
      const stringSection = sections[verdefSection.link];
      const stringRange = sectionRange(
        stringSection,
        bytes.length,
        stringSection.name ?? `section[${stringSection.index}]`,
      );
      const defs: ElfVersionDef[] = [];
      const declaredCount = verdefSection.info;
      let cursor = 0;
      for (let i = 0; i < declaredCount || (declaredCount === 0 && cursor < range.size); i += 1) {
        if (cursor === 0 && i > 0) break;
        checkInside(cursor, 20, range.size, `${name}[${i}]`);
        const base = range.start + cursor;
        const flags = u16(base + 2, `${name}[${i}].vd_flags`);
        const index = u16(base + 4, `${name}[${i}].vd_ndx`) & 0x7fff;
        const count = u16(base + 6, `${name}[${i}].vd_cnt`);
        const hash = u32(base + 8, `${name}[${i}].vd_hash`);
        const auxOffset = u32(base + 12, `${name}[${i}].vd_aux`);
        const nextOffset = u32(base + 16, `${name}[${i}].vd_next`);
        const names: string[] = [];
        let auxCursor = cursor + auxOffset;
        for (let auxIndex = 0; auxIndex < count; auxIndex += 1) {
          checkInside(auxCursor, 8, range.size, `${name}[${i}].vda[${auxIndex}]`);
          const auxBase = range.start + auxCursor;
          const vdaName = u32(auxBase, `${name}[${i}].vda_name`);
          const vdaNext = u32(auxBase + 4, `${name}[${i}].vda_next`);
          names.push(
            readStringFromTable(bytes, stringRange, vdaName, `${name}[${i}].vda[${auxIndex}] 名称`),
          );
          if (vdaNext === 0) break;
          auxCursor += vdaNext;
        }
        defs.push({ index, flags, hash, names });
        if (nextOffset === 0) break;
        cursor += nextOffset;
      }
      info.verdef = {
        sectionIndex: verdefSection.index,
        stringTableIndex: stringSection.index,
        entries: defs,
      };
    }

    const verneedSection = sections.find(
      (section) => section.type === SECTION_TYPES.SHT_GNU_VERNEED,
    );
    if (verneedSection) {
      const name = verneedSection.name ?? `section[${verneedSection.index}]`;
      const range = sectionRange(verneedSection, bytes.length, name);
      if (verneedSection.link >= sections.length) {
        throw new ElfParseError('INVALID_FIELD', `${name}.sh_link 超出节头表范围`);
      }
      const stringSection = sections[verneedSection.link];
      const stringRange = sectionRange(
        stringSection,
        bytes.length,
        stringSection.name ?? `section[${stringSection.index}]`,
      );
      const needs: ElfVersionNeed[] = [];
      const declaredCount = verneedSection.info;
      let cursor = 0;
      for (let i = 0; i < declaredCount || (declaredCount === 0 && cursor < range.size); i += 1) {
        if (cursor === 0 && i > 0) break;
        checkInside(cursor, 16, range.size, `${name}[${i}]`);
        const base = range.start + cursor;
        const count = u16(base + 2, `${name}[${i}].vn_cnt`);
        const fileOffset = u32(base + 4, `${name}[${i}].vn_file`);
        const auxOffset = u32(base + 8, `${name}[${i}].vn_aux`);
        const nextOffset = u32(base + 12, `${name}[${i}].vn_next`);
        const file = readStringFromTable(bytes, stringRange, fileOffset, `${name}[${i}] 文件名`);
        const entries: ElfVersionNeedEntry[] = [];
        let auxCursor = cursor + auxOffset;
        for (let auxIndex = 0; auxIndex < count; auxIndex += 1) {
          checkInside(auxCursor, 16, range.size, `${name}[${i}].vna[${auxIndex}]`);
          const auxBase = range.start + auxCursor;
          const hash = u32(auxBase, `${name}[${i}].vna_hash`);
          const flags = u16(auxBase + 4, `${name}[${i}].vna_flags`);
          const other = u16(auxBase + 6, `${name}[${i}].vna_other`);
          const versionNameOffset = u32(auxBase + 8, `${name}[${i}].vna_name`);
          const vnaNext = u32(auxBase + 12, `${name}[${i}].vna_next`);
          entries.push({
            name: readStringFromTable(
              bytes,
              stringRange,
              versionNameOffset,
              `${name}[${i}].vna[${auxIndex}] 名称`,
            ),
            flags,
            other,
            index: other & 0x7fff,
            hash,
          });
          if (vnaNext === 0) break;
          auxCursor += vnaNext;
        }
        needs.push({ file, entries });
        if (nextOffset === 0) break;
        cursor += nextOffset;
      }
      info.verneed = {
        sectionIndex: verneedSection.index,
        stringTableIndex: stringSection.index,
        entries: needs,
      };
    }

    // Resolve version names for each `.gnu.version` slot.
    if (info.versym) {
      for (const entry of info.versym.entries) {
        if (entry.index === 0) {
          entry.kind = 'local';
          continue;
        }
        if (entry.index === 1) {
          entry.kind = 'global';
          continue;
        }
        const def = info.verdef?.entries.find((candidate) => candidate.index === entry.index);
        if (def && def.names.length > 0) {
          entry.kind = 'verdef';
          entry.name = def.names[0];
          continue;
        }
        const need = info.verneed?.entries.find((candidate) =>
          candidate.entries.some((version) => version.index === entry.index),
        );
        const version = need?.entries.find((candidate) => candidate.index === entry.index);
        if (need && version) {
          entry.kind = 'verneed';
          entry.name = version.name;
        }
      }
    }

    return { ok: true, value: info };
  } catch (error) {
    return { ok: false, error: toElfError(error) };
  }
}
