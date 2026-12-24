import { ElfParseError, formatBytes, readU32, toElfError, type ElfResult } from './binary';
import { NOTE_TYPE, noteTypeName, SECTION_TYPES } from './enums';
import type { ElfHeader } from './header';
import type { ElfSectionHeader } from './tables';

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

export type ElfNoteAbiTag = {
  os: number;
  osName: string;
  major: number;
  minor: number;
  patch: number;
  version: string;
};

export type ElfNoteProperty = {
  type: number;
  typeName: string;
  dataSize: number;
  dataHex: string;
  flags?: string[];
};

export type ElfNote = {
  index: number;
  owner: string;
  type: number;
  typeName: string;
  descSize: number;
  descHex: string;
  fileOffset: number;
  buildId?: string;
  abiTag?: ElfNoteAbiTag;
  properties?: ElfNoteProperty[];
};

export type ElfNoteSection = {
  sectionIndex: number;
  sectionName: string;
  address: bigint;
  entries: ElfNote[];
};

const ABI_OS_NAMES: Record<number, string> = {
  0: 'Linux',
  1: 'GNU Hurd',
  2: 'Solaris',
  3: 'FreeBSD',
};

const GNU_PROPERTY_NAMES: Record<number, string> = {
  0xc0000002: 'GNU_PROPERTY_X86_FEATURE_1_AND',
  0xc0008002: 'GNU_PROPERTY_X86_ISA_1_NEEDED',
  0xc0010002: 'GNU_PROPERTY_X86_ISA_1_USED',
  0xc0008001: 'GNU_PROPERTY_X86_ISA_1_NEEDED',
  0xc0000000: 'GNU_PROPERTY_STACK_SIZE',
  0xc0000001: 'GNU_PROPERTY_NO_COPY_ON_PROTECTED',
};

const X86_ISA_NAMES = ['x86-64-baseline', 'x86-64-v2', 'x86-64-v3', 'x86-64-v4'];

function toSafeInt(value: bigint, what: string): number {
  if (value < 0n || value > MAX_SAFE_BIGINT) {
    throw new ElfParseError('INVALID_FIELD', `${what}=${value.toString()} 超出安全范围`);
  }
  return Number(value);
}

function align4(value: number): number {
  return (value + 3) & ~3;
}

function align8(value: number): number {
  return (value + 7) & ~7;
}

function decodeProperty(
  type: number,
  data: Uint8Array,
  le: boolean,
): ElfNoteProperty {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const property: ElfNoteProperty = {
    type,
    typeName: GNU_PROPERTY_NAMES[type] ?? `GNU_PROPERTY_0x${type.toString(16)}`,
    dataSize: data.byteLength,
    dataHex: formatBytes(data),
  };
  if (type === 0xc0000002 && data.byteLength >= 4) {
    const bits = view.getUint32(0, le);
    const flags: string[] = [];
    if (bits & 0x1) flags.push('IBT');
    if (bits & 0x2) flags.push('SHSTK');
    if (bits & 0x4) flags.push('LAM_U48');
    if (bits & 0x8) flags.push('LAM_U57');
    property.flags = flags;
  } else if ((type === 0xc0008002 || type === 0xc0010002 || type === 0xc0008001) && data.byteLength >= 4) {
    const bits = view.getUint32(0, le);
    const flags: string[] = [];
    for (let i = 0; i < X86_ISA_NAMES.length; i += 1) {
      if (bits & (1 << i)) flags.push(X86_ISA_NAMES[i]);
    }
    property.flags = flags;
  }
  return property;
}

/** Parse every SHT_NOTE section: owner/type/descriptor plus GNU build-id, ABI tag and properties. */
export function parseNotes(
  bytes: Uint8Array,
  header: ElfHeader,
  sections: ElfSectionHeader[],
): ElfResult<ElfNoteSection[]> {
  try {
    const le = header.littleEndian;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const u32 = (at: number, what: string) => readU32(bytes, view, at, le, what);
    const results: ElfNoteSection[] = [];

    for (const section of sections) {
      if (section.type !== SECTION_TYPES.SHT_NOTE) continue;
      const sectionName = section.name ?? `section[${section.index}]`;
      const start = toSafeInt(section.offset, `${sectionName}.sh_offset`);
      const size = toSafeInt(section.size, `${sectionName}.sh_size`);
      const end = start + size;
      if (end > bytes.length) {
        throw new ElfParseError('TRUNCATED', `${sectionName} 超出文件长度 ${bytes.length}`, start);
      }
      const entries: ElfNote[] = [];
      let cursor = start;
      while (cursor + 12 <= end) {
        const namesz = u32(cursor, `${sectionName}[${entries.length}].n_namesz`);
        const descsz = u32(cursor + 4, `${sectionName}[${entries.length}].n_descsz`);
        const type = u32(cursor + 8, `${sectionName}[${entries.length}].n_type`);
        if (namesz === 0 && descsz === 0) break;
        const nameStart = cursor + 12;
        const descStart = nameStart + align4(namesz);
        const next = descStart + align4(descsz);
        if (descStart > end || next > end) {
          throw new ElfParseError(
            'TRUNCATED',
            `${sectionName} 的 note（namesz=${namesz}, descsz=${descsz}）超出节边界`,
            cursor,
          );
        }
        let ownerRaw = new TextDecoder('latin1').decode(bytes.subarray(nameStart, nameStart + namesz));
        while (ownerRaw.endsWith('\0')) ownerRaw = ownerRaw.slice(0, -1);
        const descBytes = bytes.subarray(descStart, descStart + descsz);
        const descHex = formatBytes(descBytes);
        const entry: ElfNote = {
          index: entries.length,
          owner: ownerRaw,
          type,
          typeName: noteTypeName(ownerRaw, type),
          descSize: descsz,
          descHex,
          fileOffset: cursor,
        };

        if (ownerRaw === 'GNU' && type === NOTE_TYPE.NT_GNU_BUILD_ID) {
          entry.buildId = Array.from(descBytes, (b) => b.toString(16).padStart(2, '0')).join('');
        }
        if (ownerRaw === 'GNU' && type === NOTE_TYPE.NT_GNU_ABI_TAG && descsz >= 16) {
          const os = view.getUint32(descStart, le);
          const major = view.getUint32(descStart + 4, le);
          const minor = view.getUint32(descStart + 8, le);
          const patch = view.getUint32(descStart + 12, le);
          entry.abiTag = {
            os,
            osName: ABI_OS_NAMES[os] ?? `OS ${os}`,
            major,
            minor,
            patch,
            version: `${major}.${minor}.${patch}`,
          };
        }
        if (ownerRaw === 'GNU' && type === NOTE_TYPE.NT_GNU_PROPERTY_TYPE_0) {
          const properties: ElfNoteProperty[] = [];
          let propCursor = 0;
          while (propCursor + 8 <= descsz) {
            const propType = view.getUint32(descStart + propCursor, le);
            const propSize = view.getUint32(descStart + propCursor + 4, le);
            const dataStartInDesc = propCursor + 8;
            if (dataStartInDesc + propSize > descsz) break;
            const data = descBytes.subarray(dataStartInDesc, dataStartInDesc + propSize);
            properties.push(decodeProperty(propType, data, le));
            const step = align8(dataStartInDesc + propSize) - propCursor;
            if (step <= 0) break;
            propCursor += step;
          }
          entry.properties = properties;
        }

        entries.push(entry);
        if (next <= cursor) break;
        cursor = next;
      }

      results.push({
        sectionIndex: section.index,
        sectionName,
        address: section.addr,
        entries,
      });
    }

    return { ok: true, value: results };
  } catch (error) {
    return { ok: false, error: toElfError(error) };
  }
}
