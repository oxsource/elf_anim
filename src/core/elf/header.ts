import {
  ElfParseError,
  readU16,
  readU32,
  readU64,
  readU8,
  toElfError,
  type ElfResult,
} from './binary';
import {
  describeElfType,
  describeMachine,
  describeOsAbi,
  ELF_CLASS,
  ELF_DATA,
  ELF_OSABI,
} from './enums';

export type ElfClass = typeof ELF_CLASS.ELFCLASS32 | typeof ELF_CLASS.ELFCLASS64;
export type ElfEncoding = typeof ELF_DATA.ELFDATA2LSB | typeof ELF_DATA.ELFDATA2MSB;

export type ElfHeader = {
  ident: {
    magic: [number, number, number, number];
    class: ElfClass;
    data: ElfEncoding;
    version: number;
    osabi: number;
    abiVersion: number;
    padding: Uint8Array;
  };
  type: number;
  machine: number;
  version: number;
  entry: bigint;
  phoff: bigint;
  shoff: bigint;
  flags: number;
  ehsize: number;
  phentsize: number;
  phnum: number;
  shentsize: number;
  shnum: number;
  shstrndx: number;
  /** Derived display information (not raw fields). */
  classLabel: 'ELF32' | 'ELF64';
  littleEndian: boolean;
  expectedHeaderSize: 52 | 64;
};

export const ELF_MAGIC = [0x7f, 0x45, 0x4c, 0x46] as const;
export const EI_NIDENT = 16;

export function parseElfHeader(bytes: Uint8Array): ElfResult<ElfHeader> {
  try {
    return { ok: true, value: parseElfHeaderOrThrow(bytes) };
  } catch (error) {
    return { ok: false, error: toElfError(error) };
  }
}

function parseElfHeaderOrThrow(bytes: Uint8Array): ElfHeader {
  if (bytes.length < EI_NIDENT) {
    throw new ElfParseError('TOO_SHORT', `文件只有 ${bytes.length} 字节，连 16 字节的 e_ident 都不够`);
  }

  const magic: [number, number, number, number] = [
    bytes[0],
    bytes[1],
    bytes[2],
    bytes[3],
  ];
  if (
    magic[0] !== ELF_MAGIC[0] ||
    magic[1] !== ELF_MAGIC[1] ||
    magic[2] !== ELF_MAGIC[2] ||
    magic[3] !== ELF_MAGIC[3]
  ) {
    throw new ElfParseError(
      'INVALID_MAGIC',
      '不是 ELF 文件：前四个字节必须是 7f 45 4c 46（\\x7fELF）',
      0,
    );
  }

  const rawClass = readU8(bytes, 4, 'e_ident[EI_CLASS]');
  if (rawClass !== ELF_CLASS.ELFCLASS32 && rawClass !== ELF_CLASS.ELFCLASS64) {
    throw new ElfParseError(
      'UNSUPPORTED_CLASS',
      `不支持的 ELF 类别 EI_CLASS=${rawClass}（仅支持 1=ELF32、2=ELF64）`,
      4,
    );
  }
  const elfClass: ElfClass = rawClass;

  const rawData = readU8(bytes, 5, 'e_ident[EI_DATA]');
  if (rawData !== ELF_DATA.ELFDATA2LSB && rawData !== ELF_DATA.ELFDATA2MSB) {
    throw new ElfParseError(
      'UNSUPPORTED_DATA',
      `不支持的字节序 EI_DATA=${rawData}（仅支持 1=小端、2=大端）`,
      5,
    );
  }
  const encoding: ElfEncoding = rawData;

  const identVersion = readU8(bytes, 6, 'e_ident[EI_VERSION]');
  if (identVersion !== 1) {
    throw new ElfParseError(
      'UNSUPPORTED_VERSION',
      `不支持的 ELF 版本 EI_VERSION=${identVersion}（当前必须为 1=EV_CURRENT）`,
      6,
    );
  }

  const expectedHeaderSize = elfClass === ELF_CLASS.ELFCLASS64 ? 64 : 52;
  if (bytes.length < expectedHeaderSize) {
    throw new ElfParseError(
      'TRUNCATED',
      `ELF${elfClass === ELF_CLASS.ELFCLASS64 ? 64 : 32} 头需要 ${expectedHeaderSize} 字节，但文件只有 ${bytes.length} 字节`,
    );
  }

  const littleEndian = encoding === ELF_DATA.ELFDATA2LSB;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const is64 = elfClass === ELF_CLASS.ELFCLASS64;

  const u16 = (offset: number, what: string) => readU16(bytes, view, offset, littleEndian, what);
  const u32 = (offset: number, what: string) => readU32(bytes, view, offset, littleEndian, what);
  const addr = (offset: number, what: string) =>
    is64 ? readU64(bytes, view, offset, littleEndian, what) : BigInt(u32(offset, what));

  const type = u16(16, 'e_type');
  const machine = u16(18, 'e_machine');
  const version = u32(20, 'e_version');
  if (version !== 1) {
    throw new ElfParseError(
      'UNSUPPORTED_VERSION',
      `不支持的 e_version=${version}（当前必须为 1=EV_CURRENT）`,
      20,
    );
  }

  const header: ElfHeader = is64
    ? {
        ident: readIdent(bytes, elfClass, encoding, identVersion),
        type,
        machine,
        version,
        entry: addr(24, 'e_entry'),
        phoff: addr(32, 'e_phoff'),
        shoff: addr(40, 'e_shoff'),
        flags: u32(48, 'e_flags'),
        ehsize: u16(52, 'e_ehsize'),
        phentsize: u16(54, 'e_phentsize'),
        phnum: u16(56, 'e_phnum'),
        shentsize: u16(58, 'e_shentsize'),
        shnum: u16(60, 'e_shnum'),
        shstrndx: u16(62, 'e_shstrndx'),
        classLabel: 'ELF64',
        littleEndian,
        expectedHeaderSize,
      }
    : {
        ident: readIdent(bytes, elfClass, encoding, identVersion),
        type,
        machine,
        version,
        entry: addr(24, 'e_entry'),
        phoff: addr(28, 'e_phoff'),
        shoff: addr(32, 'e_shoff'),
        flags: u32(36, 'e_flags'),
        ehsize: u16(40, 'e_ehsize'),
        phentsize: u16(42, 'e_phentsize'),
        phnum: u16(44, 'e_phnum'),
        shentsize: u16(46, 'e_shentsize'),
        shnum: u16(48, 'e_shnum'),
        shstrndx: u16(50, 'e_shstrndx'),
        classLabel: 'ELF32',
        littleEndian,
        expectedHeaderSize,
      };

  if (header.ehsize < expectedHeaderSize) {
    throw new ElfParseError(
      'INVALID_FIELD',
      `e_ehsize=${header.ehsize} 小于 ELF${header.classLabel.slice(3)} 头的最小大小 ${expectedHeaderSize}`,
      is64 ? 52 : 40,
    );
  }

  return header;
}

function readIdent(
  bytes: Uint8Array,
  elfClass: ElfClass,
  encoding: ElfEncoding,
  identVersion: number,
): ElfHeader['ident'] {
  return {
    magic: [bytes[0], bytes[1], bytes[2], bytes[3]],
    class: elfClass,
    data: encoding,
    version: identVersion,
    osabi: readU8(bytes, 7, 'e_ident[EI_OSABI]'),
    abiVersion: readU8(bytes, 8, 'e_ident[EI_ABIVERSION]'),
    padding: bytes.slice(9, EI_NIDENT),
  };
}

/** Convenience view for UI: names derived from raw fields. */
export function summarizeHeader(header: ElfHeader) {
  return {
    type: describeElfType(header.type),
    machine: describeMachine(header.machine),
    osabi: describeOsAbi(header.ident.osabi),
    classLabel: header.classLabel,
    byteOrder: header.littleEndian ? 'little-endian (LSB)' : 'big-endian (MSB)',
    expectedHeaderSize: header.expectedHeaderSize,
  };
}

export { ELF_OSABI };
