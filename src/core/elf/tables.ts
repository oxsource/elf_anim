import { ElfParseError, readU32, readU64, toElfError, type ElfResult } from './binary';
import type { ElfHeader } from './header';

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const PN_XNUM = 0xffff;
const SHN_XINDEX = 0xffff;

export type ElfProgramHeader = {
  index: number;
  type: number;
  flags: number;
  offset: bigint;
  vaddr: bigint;
  paddr: bigint;
  filesz: bigint;
  memsz: bigint;
  align: bigint;
};

export type ElfSectionHeader = {
  index: number;
  nameOffset: number;
  name?: string;
  type: number;
  flags: bigint;
  addr: bigint;
  offset: bigint;
  size: bigint;
  link: number;
  info: number;
  addralign: bigint;
  entsize: bigint;
};

export type ElfTableInfo = {
  phnum: number;
  shnum: number;
  shstrndx: number;
  extended: {
    phnum: boolean;
    shnum: boolean;
    shstrndx: boolean;
  };
};

type ResolvedCounts = ElfTableInfo & {
  rawSections?: ElfSectionHeader[];
};

function toSafeInteger(value: bigint, what: string): number {
  if (value < 0n || value > MAX_SAFE_BIGINT) {
    throw new ElfParseError('INVALID_FIELD', `${what}=${value.toString()} 超出安全范围`, undefined);
  }
  return Number(value);
}

function toFileOffset(value: bigint, bytesLength: number, what: string): number {
  if (value < 0n || value > MAX_SAFE_BIGINT) {
    throw new ElfParseError('INVALID_FIELD', `${what}=${value.toString()} 不是合法文件偏移`);
  }
  const offset = Number(value);
  if (offset > bytesLength) {
    throw new ElfParseError(
      'TRUNCATED',
      `${what} 指向文件偏移 0x${offset.toString(16)}，超出文件长度 ${bytesLength}`,
    );
  }
  return offset;
}

function readCString(bytes: Uint8Array, start: number, end: number, what: string): string {
  if (start < 0 || end > bytes.length || start > end) {
    throw new ElfParseError('INVALID_FIELD', `${what} 的字符串范围非法`);
  }
  const decoder = new TextDecoder('utf-8');
  let cursor = start;
  while (cursor < end && bytes[cursor] !== 0) cursor += 1;
  if (cursor === end) {
    throw new ElfParseError('INVALID_FIELD', `${what} 缺少结尾 NUL 字节`, start);
  }
  return decoder.decode(bytes.subarray(start, cursor));
}

function readSectionHeaderAt(
  bytes: Uint8Array,
  header: ElfHeader,
  offset: number,
  index: number,
): ElfSectionHeader {
  const is64 = header.classLabel === 'ELF64';
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const le = header.littleEndian;
  const u32 = (at: number, what: string) => readU32(bytes, view, at, le, what);
  const u64 = (at: number, what: string) => readU64(bytes, view, at, le, what);
  const addr = (at: number, what: string) => (is64 ? u64(at, what) : BigInt(u32(at, what)));

  if (is64) {
    return {
      index,
      nameOffset: u32(offset, 'sh_name'),
      type: u32(offset + 4, 'sh_type'),
      flags: u64(offset + 8, 'sh_flags'),
      addr: u64(offset + 16, 'sh_addr'),
      offset: u64(offset + 24, 'sh_offset'),
      size: u64(offset + 32, 'sh_size'),
      link: u32(offset + 40, 'sh_link'),
      info: u32(offset + 44, 'sh_info'),
      addralign: u64(offset + 48, 'sh_addralign'),
      entsize: u64(offset + 56, 'sh_entsize'),
    };
  }

  return {
    index,
    nameOffset: u32(offset, 'sh_name'),
    type: u32(offset + 4, 'sh_type'),
    flags: BigInt(u32(offset + 8, 'sh_flags')),
    addr: addr(offset + 12, 'sh_addr'),
    offset: addr(offset + 16, 'sh_offset'),
    size: addr(offset + 20, 'sh_size'),
    link: u32(offset + 24, 'sh_link'),
    info: u32(offset + 28, 'sh_info'),
    addralign: BigInt(u32(offset + 32, 'sh_addralign')),
    entsize: BigInt(u32(offset + 36, 'sh_entsize')),
  };
}

function resolveCounts(bytes: Uint8Array, header: ElfHeader): ResolvedCounts {
  const is64 = header.classLabel === 'ELF64';
  const minSectionEntry = is64 ? 64 : 40;
  const minProgramEntry = is64 ? 56 : 32;
  const extended = {
    phnum: header.phnum === PN_XNUM,
    shnum: header.shnum === 0 && header.shoff !== 0n,
    shstrndx: header.shstrndx === SHN_XINDEX,
  };

  let shnum = header.shnum;
  let phnum = header.phnum;
  let shstrndx = header.shstrndx;
  let sectionZero: ElfSectionHeader | undefined;

  if (header.shoff !== 0n) {
    if (header.shentsize < minSectionEntry) {
      throw new ElfParseError(
        'INVALID_FIELD',
        `e_shentsize=${header.shentsize} 小于节头最小大小 ${minSectionEntry}`,
        58,
      );
    }
    const shoff = toFileOffset(header.shoff, bytes.length, 'e_shoff');
    sectionZero = readSectionHeaderAt(bytes, header, shoff, 0);
    if (extended.shnum) {
      shnum = toSafeInteger(sectionZero.size, 'section[0].sh_size');
    }
    if (extended.shstrndx) {
      shstrndx = sectionZero.link;
    }
    if (extended.phnum) {
      phnum = sectionZero.info;
    }
  } else if (extended.phnum || extended.shstrndx || header.shnum !== 0) {
    throw new ElfParseError('INVALID_FIELD', 'e_shoff 为 0，但 ELF 头仍声明了节头表或扩展计数', 40);
  }

  if (shnum > 0) {
    const required = shoffTableEnd(bytes.length, header.shoff, header.shentsize, shnum, 'e_shoff');
    if (required > bytes.length) {
      throw new ElfParseError(
        'TRUNCATED',
        `节头表需要 ${required} 字节，超出文件长度 ${bytes.length}`,
      );
    }
  }
  if (phnum > 0) {
    if (header.phentsize < minProgramEntry) {
      throw new ElfParseError(
        'INVALID_FIELD',
        `e_phentsize=${header.phentsize} 小于程序头最小大小 ${minProgramEntry}`,
        54,
      );
    }
    const required = shoffTableEnd(bytes.length, header.phoff, header.phentsize, phnum, 'e_phoff');
    if (required > bytes.length) {
      throw new ElfParseError(
        'TRUNCATED',
        `程序头表需要 ${required} 字节，超出文件长度 ${bytes.length}`,
      );
    }
  }

  return { phnum, shnum, shstrndx, extended, rawSections: sectionZero ? [sectionZero] : [] };
}

function shoffTableEnd(
  bytesLength: number,
  tableOffset: bigint,
  entrySize: number,
  count: number,
  what: string,
): number {
  const start = toFileOffset(tableOffset, bytesLength, what);
  if (!Number.isInteger(entrySize) || entrySize < 0 || count < 0) {
    throw new ElfParseError('INVALID_FIELD', `${what} 表项大小或数量非法`);
  }
  const total = entrySize * count;
  if (!Number.isSafeInteger(total) || start + total > bytesLength) {
    return Number.MAX_SAFE_INTEGER;
  }
  return start + total;
}

export function parseSectionHeaders(
  bytes: Uint8Array,
  header: ElfHeader,
): ElfResult<{ headers: ElfSectionHeader[]; table: ElfTableInfo }> {
  try {
    const counts = resolveCounts(bytes, header);
    const raw: ElfSectionHeader[] = [];
    if (counts.shnum > 0) {
      const shoff = toFileOffset(header.shoff, bytes.length, 'e_shoff');
      for (let index = 0; index < counts.shnum; index += 1) {
        raw.push(readSectionHeaderAt(bytes, header, shoff + index * header.shentsize, index));
      }
    }

    // Resolve names via the section header string table when one is declared.
    if (counts.shstrndx !== 0) {
      if (counts.shstrndx >= raw.length) {
        throw new ElfParseError(
          'INVALID_FIELD',
          `e_shstrndx=${counts.shstrndx} 超出节头表范围（共 ${raw.length} 项）`,
        );
      }
      const stringSection = raw[counts.shstrndx];
      const strStart = toFileOffset(stringSection.offset, bytes.length, 'shstrtab.sh_offset');
      const strEnd = shoffTableEnd(
        bytes.length,
        stringSection.offset,
        1,
        toSafeInteger(stringSection.size, 'shstrtab.sh_size'),
        'shstrtab.sh_offset',
      );
      if (strEnd > bytes.length) {
        throw new ElfParseError('TRUNCATED', '节名表超出文件长度');
      }
      for (const section of raw) {
        if (section.index === 0) {
          section.name = '';
          continue;
        }
        if (BigInt(section.nameOffset) >= stringSection.size) {
          throw new ElfParseError(
            'INVALID_FIELD',
            `section[${section.index}].sh_name=${section.nameOffset} 超出节名表大小`,
          );
        }
        section.name = readCString(
          bytes,
          strStart + section.nameOffset,
          strEnd,
          `section[${section.index}] 名称`,
        );
      }
    } else {
      raw.forEach((section) => {
        section.name = section.index === 0 ? '' : undefined;
      });
    }

    return {
      ok: true,
      value: {
        headers: raw,
        table: {
          phnum: counts.phnum,
          shnum: counts.shnum,
          shstrndx: counts.shstrndx,
          extended: counts.extended,
        },
      },
    };
  } catch (error) {
    return { ok: false, error: toElfError(error) };
  }
}

export function parseProgramHeaders(
  bytes: Uint8Array,
  header: ElfHeader,
): ElfResult<{ headers: ElfProgramHeader[]; table: ElfTableInfo }> {
  try {
    const counts = resolveCounts(bytes, header);
    const is64 = header.classLabel === 'ELF64';
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const le = header.littleEndian;
    const u32 = (at: number, what: string) => readU32(bytes, view, at, le, what);
    const u64 = (at: number, what: string) => readU64(bytes, view, at, le, what);
    const addr = (at: number, what: string) => (is64 ? u64(at, what) : BigInt(u32(at, what)));

    const headers: ElfProgramHeader[] = [];
    if (counts.phnum > 0) {
      const phoff = toFileOffset(header.phoff, bytes.length, 'e_phoff');
      for (let index = 0; index < counts.phnum; index += 1) {
        const base = phoff + index * header.phentsize;
        if (is64) {
          headers.push({
            index,
            type: u32(base, 'p_type'),
            flags: u32(base + 4, 'p_flags'),
            offset: u64(base + 8, 'p_offset'),
            vaddr: u64(base + 16, 'p_vaddr'),
            paddr: u64(base + 24, 'p_paddr'),
            filesz: u64(base + 32, 'p_filesz'),
            memsz: u64(base + 40, 'p_memsz'),
            align: u64(base + 48, 'p_align'),
          });
        } else {
          headers.push({
            index,
            type: u32(base, 'p_type'),
            offset: addr(base + 4, 'p_offset'),
            vaddr: addr(base + 8, 'p_vaddr'),
            paddr: addr(base + 12, 'p_paddr'),
            filesz: addr(base + 16, 'p_filesz'),
            memsz: addr(base + 20, 'p_memsz'),
            flags: u32(base + 24, 'p_flags'),
            align: addr(base + 28, 'p_align'),
          });
        }
      }
    }

    return {
      ok: true,
      value: {
        headers,
        table: {
          phnum: counts.phnum,
          shnum: counts.shnum,
          shstrndx: counts.shstrndx,
          extended: counts.extended,
        },
      },
    };
  } catch (error) {
    return { ok: false, error: toElfError(error) };
  }
}
