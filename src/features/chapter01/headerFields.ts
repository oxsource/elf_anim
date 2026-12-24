import {
  describeElfType,
  describeMachine,
  describeOsAbi,
  formatProgramFlags,
  type ElfHeader,
  type ElfProgramHeader,
  type ElfSectionHeader,
} from '../../core/elf';
import { bytesHex, hexPad } from '../../lib/format';

export type HeaderTone = 'ident' | 'amber' | 'green' | 'violet' | 'pink' | 'pad';

export const HEADER_TONE_CLASSES: Record<
  HeaderTone,
  {
    byteIdle: string;
    byteHover: string;
    byteActive: string;
    chip: string;
    border: string;
    text: string;
    swatch: string;
  }
> = {
  ident: {
    byteIdle: 'border-code/25 bg-code/10 text-code',
    byteHover: 'border-code/60 bg-code/20 text-paper',
    byteActive: 'border-code bg-code/35 text-paper ring-2 ring-code/70',
    chip: 'border-code/35 bg-code/10 text-code',
    border: 'border-code/50',
    text: 'text-code',
    swatch: 'bg-code',
  },
  amber: {
    byteIdle: 'border-data/25 bg-data/10 text-data',
    byteHover: 'border-data/60 bg-data/20 text-paper',
    byteActive: 'border-data bg-data/35 text-paper ring-2 ring-data/70',
    chip: 'border-data/35 bg-data/10 text-data',
    border: 'border-data/50',
    text: 'text-data',
    swatch: 'bg-data',
  },
  green: {
    byteIdle: 'border-rodata/25 bg-rodata/10 text-rodata',
    byteHover: 'border-rodata/60 bg-rodata/20 text-paper',
    byteActive: 'border-rodata bg-rodata/35 text-paper ring-2 ring-rodata/70',
    chip: 'border-rodata/35 bg-rodata/10 text-rodata',
    border: 'border-rodata/50',
    text: 'text-rodata',
    swatch: 'bg-rodata',
  },
  violet: {
    byteIdle: 'border-bss/25 bg-bss/10 text-bss',
    byteHover: 'border-bss/60 bg-bss/20 text-paper',
    byteActive: 'border-bss bg-bss/35 text-paper ring-2 ring-bss/70',
    chip: 'border-bss/35 bg-bss/10 text-bss',
    border: 'border-bss/50',
    text: 'text-bss',
    swatch: 'bg-bss',
  },
  pink: {
    byteIdle: 'border-dyn/25 bg-dyn/10 text-dyn',
    byteHover: 'border-dyn/60 bg-dyn/20 text-paper',
    byteActive: 'border-dyn bg-dyn/35 text-paper ring-2 ring-dyn/70',
    chip: 'border-dyn/35 bg-dyn/10 text-dyn',
    border: 'border-dyn/50',
    text: 'text-dyn',
    swatch: 'bg-dyn',
  },
  pad: {
    byteIdle: 'border-line bg-surface-2/60 text-muted',
    byteHover: 'border-line-strong bg-surface-2 text-paper',
    byteActive: 'border-line-strong bg-surface-2 text-paper ring-2 ring-line-strong',
    chip: 'border-line bg-ink/60 text-muted',
    border: 'border-line-strong',
    text: 'text-muted',
    swatch: 'bg-line-strong',
  },
};

export type HeaderField = {
  id: string;
  /** C field name shown in the microscope, e.g. "e_entry". */
  name: string;
  /** Short Chinese label. */
  label: string;
  offset: number;
  size: number;
  group: 'ident' | 'header';
  tone: HeaderTone;
  endian: 'bytes' | 'u16' | 'u32' | 'u64';
  /** Raw bytes in file order, e.g. ["03", "00"]. */
  bytes: string[];
  /** Decoded human-readable value. */
  value: string;
  /** Compact value for cards. */
  compact: string;
  /** Explanation of the field's role. */
  description: string;
};

type FieldInput = Omit<HeaderField, 'bytes'>;

function rawSlice(bytes: Uint8Array, offset: number, size: number): string[] {
  return Array.from(bytes.subarray(offset, offset + size), (byte) =>
    byte.toString(16).padStart(2, '0'),
  );
}

function defineHeaderFields(header: ElfHeader): FieldInput[] {
  const is64 = header.classLabel === 'ELF64';
  const fields: FieldInput[] = [];

  fields.push({
    id: 'magic',
    name: 'e_ident[EI_MAG0..3]',
    label: '魔数',
    offset: 0,
    size: 4,
    group: 'ident',
    tone: 'ident',
    endian: 'bytes',
    value: '\\x7fELF（7f 45 4c 46）',
    compact: '7f 45 4c 46',
    description: 'e_ident 的前 4 个字节必须是 0x7f 0x45 0x4c 0x46（\\x7fELF）；不匹配就不是 ELF 文件。',
  });
  fields.push({
    id: 'class',
    name: 'e_ident[EI_CLASS]',
    label: 'ELF 类别',
    offset: 4,
    size: 1,
    group: 'ident',
    tone: 'ident',
    endian: 'bytes',
    value: `${header.ident.class} = ${header.classLabel === 'ELF64' ? 'ELFCLASS64' : 'ELFCLASS32'}`,
    compact: header.classLabel,
    description: '1 = ELFCLASS32，2 = ELFCLASS64；它决定后续所有表项的宽度。',
  });
  fields.push({
    id: 'data',
    name: 'e_ident[EI_DATA]',
    label: '字节序',
    offset: 5,
    size: 1,
    group: 'ident',
    tone: 'ident',
    endian: 'bytes',
    value: `${header.ident.data} = ${header.ident.data === 1 ? 'ELFDATA2LSB（小端）' : 'ELFDATA2MSB（大端）'}`,
    compact: header.ident.data === 1 ? 'LSB 小端' : 'MSB 大端',
    description: '1 = ELFDATA2LSB（小端，低字节在前），2 = ELFDATA2MSB（大端）。',
  });
  fields.push({
    id: 'ident-version',
    name: 'e_ident[EI_VERSION]',
    label: 'ident 版本',
    offset: 6,
    size: 1,
    group: 'ident',
    tone: 'ident',
    endian: 'bytes',
    value: `${header.ident.version} = EV_CURRENT`,
    compact: 'EV_CURRENT',
    description: 'e_ident 的版本，当前标准只定义 1 = EV_CURRENT。',
  });
  fields.push({
    id: 'osabi',
    name: 'e_ident[EI_OSABI]',
    label: 'OS / ABI',
    offset: 7,
    size: 1,
    group: 'ident',
    tone: 'ident',
    endian: 'bytes',
    value: `${header.ident.osabi} = ${describeOsAbi(header.ident.osabi)}`,
    compact: `OSABI ${header.ident.osabi}`,
    description: '目标操作系统 ABI；Linux 样本通常为 0（System V）或 3（GNU/Linux）。',
  });
  fields.push({
    id: 'abiversion',
    name: 'e_ident[EI_ABIVERSION]',
    label: 'ABI 版本',
    offset: 8,
    size: 1,
    group: 'ident',
    tone: 'ident',
    endian: 'bytes',
    value: `${header.ident.abiVersion}`,
    compact: `${header.ident.abiVersion}`,
    description: 'ABI 的次版本号，通常为 0。',
  });
  fields.push({
    id: 'ident-pad',
    name: 'e_ident[EI_PAD]',
    label: '填充字节',
    offset: 9,
    size: 7,
    group: 'ident',
    tone: 'pad',
    endian: 'bytes',
    value: '7 字节保留区（通常全 0）',
    compact: '7 bytes',
    description: 'e_ident 剩余的 7 个保留字节，标准要求为 0，解析器应忽略其内容。',
  });

  fields.push({
    id: 'type',
    name: 'e_type',
    label: '文件类型',
    offset: 16,
    size: 2,
    group: 'header',
    tone: 'amber',
    endian: 'u16',
    value: `${header.type} = ${describeElfType(header.type)}`,
    compact: `${describeElfType(header.type).split(/[（(]/)[0]} · 0x${header.type.toString(16).padStart(4, '0')}`,
    description: 'ET_REL=1（目标文件）、ET_EXEC=2（固定地址可执行）、ET_DYN=3（PIE 或共享库）、ET_CORE=4。',
  });
  fields.push({
    id: 'machine',
    name: 'e_machine',
    label: '目标架构',
    offset: 18,
    size: 2,
    group: 'header',
    tone: 'amber',
    endian: 'u16',
    value: `${header.machine} = ${describeMachine(header.machine)}`,
    compact: `${describeMachine(header.machine).split(/[（(]/)[0]} · 0x${header.machine.toString(16).padStart(4, '0')}`,
    description: '目标指令集架构；本课程样本为 62 = EM_X86_64。',
  });
  fields.push({
    id: 'version',
    name: 'e_version',
    label: 'ELF 版本',
    offset: 20,
    size: 4,
    group: 'header',
    tone: 'amber',
    endian: 'u32',
    value: `${header.version} = EV_CURRENT`,
    compact: `0x${header.version.toString(16).padStart(8, '0')}`,
    description: 'ELF 文件格式版本，当前固定为 1。',
  });
  fields.push({
    id: 'entry',
    name: 'e_entry',
    label: '入口虚拟地址',
    offset: 24,
    size: is64 ? 8 : 4,
    group: 'header',
    tone: 'green',
    endian: is64 ? 'u64' : 'u32',
    value: hexPad(header.entry, is64 ? 16 : 8),
    compact: hexPad(header.entry, is64 ? 16 : 8),
    description:
      '进程开始执行时的虚拟地址（不是文件偏移）。ET_REL 尚未分配地址，通常为 0。',
  });
  fields.push({
    id: 'phoff',
    name: 'e_phoff',
    label: '程序头表偏移',
    offset: is64 ? 32 : 28,
    size: is64 ? 8 : 4,
    group: 'header',
    tone: 'violet',
    endian: is64 ? 'u64' : 'u32',
    value: header.phoff === 0n ? '0（没有程序头表）' : `${hexPad(header.phoff)}（${header.phoff.toString()} 字节）`,
    compact: hexPad(header.phoff, is64 ? 16 : 8),
    description: '程序头表在文件中的字节偏移；0 表示没有程序头表（例如 .o 文件）。',
  });
  fields.push({
    id: 'shoff',
    name: 'e_shoff',
    label: '节头表偏移',
    offset: is64 ? 40 : 32,
    size: is64 ? 8 : 4,
    group: 'header',
    tone: 'violet',
    endian: is64 ? 'u64' : 'u32',
    value: header.shoff === 0n ? '0（没有节头表）' : `${hexPad(header.shoff)}（${header.shoff.toString()} 字节）`,
    compact: hexPad(header.shoff, is64 ? 16 : 8),
    description: '节头表在文件中的字节偏移。readelf -S 会从 e_shoff 开始读 e_shnum 个节头。',
  });
  fields.push({
    id: 'flags',
    name: 'e_flags',
    label: '处理器标志',
    offset: is64 ? 48 : 36,
    size: 4,
    group: 'header',
    tone: 'amber',
    endian: 'u32',
    value: `${hexPad(header.flags)}（x86-64 不使用）`,
    compact: hexPad(header.flags, 8),
    description: '与处理器相关的标志位；x86-64 psABI 未定义标志，真实样本为 0。',
  });
  fields.push({
    id: 'ehsize',
    name: 'e_ehsize',
    label: 'ELF 头大小',
    offset: is64 ? 52 : 40,
    size: 2,
    group: 'header',
    tone: 'pink',
    endian: 'u16',
    value: `${header.ehsize} 字节（ELF64 头 = 64 字节）`,
    compact: `${header.ehsize} B`,
    description: 'ELF 头本身的大小；ELF64 为 64，ELF32 为 52。',
  });
  fields.push({
    id: 'phentsize',
    name: 'e_phentsize',
    label: '程序头表项大小',
    offset: is64 ? 54 : 42,
    size: 2,
    group: 'header',
    tone: 'pink',
    endian: 'u16',
    value: `${header.phentsize} 字节/项`,
    compact: `${header.phentsize} B`,
    description: '程序头表中每个表项的字节数；ELF64 为 56，ELF32 为 32。',
  });
  fields.push({
    id: 'phnum',
    name: 'e_phnum',
    label: '程序头表项数量',
    offset: is64 ? 56 : 44,
    size: 2,
    group: 'header',
    tone: 'pink',
    endian: 'u16',
    value: `${header.phnum} 项${header.phnum === 0 ? '（None）' : ''}`,
    compact: `${header.phnum} 项`,
    description: '程序头表的表项数量；0 表示文件没有程序头表（例如 .o）；0xffff 表示真实数量在 section[0].sh_info。',
  });
  fields.push({
    id: 'shentsize',
    name: 'e_shentsize',
    label: '节头表项大小',
    offset: is64 ? 58 : 46,
    size: 2,
    group: 'header',
    tone: 'pink',
    endian: 'u16',
    value: `${header.shentsize} 字节/项`,
    compact: `${header.shentsize} B`,
    description: '节头表中每个表项的字节数；ELF64 为 64，ELF32 为 40。',
  });
  fields.push({
    id: 'shnum',
    name: 'e_shnum',
    label: '节头表项数量',
    offset: is64 ? 60 : 48,
    size: 2,
    group: 'header',
    tone: 'pink',
    endian: 'u16',
    value: `${header.shnum} 项${header.shnum === 0 ? '（扩展编号：见 section[0].sh_size）' : ''}`,
    compact: `${header.shnum} 项`,
    description: '节头表的表项数量；若值为 0 且 e_shoff 非 0，真实数量存放在 section[0].sh_size。',
  });
  fields.push({
    id: 'shstrndx',
    name: 'e_shstrndx',
    label: '节名表索引',
    offset: is64 ? 62 : 50,
    size: 2,
    group: 'header',
    tone: 'pink',
    endian: 'u16',
    value: `${header.shstrndx}${header.shstrndx === 0xffff ? '（扩展：见 section[0].sh_link）' : '（.shstrtab）'}`,
    compact: `[${header.shstrndx}]`,
    description: '存放节名的字符串表节索引（通常是 .shstrtab）；0xffff 表示真实索引在 section[0].sh_link。',
  });

  return fields;
}

export function computeHeaderFields(header: ElfHeader, bytes: Uint8Array): HeaderField[] {
  return defineHeaderFields(header).map((field) => ({
    ...field,
    bytes: rawSlice(bytes, field.offset, field.size),
  }));
}

export function findFieldAtOffset(fields: HeaderField[], offset: number): HeaderField | undefined {
  return fields.find((field) => offset >= field.offset && offset < field.offset + field.size);
}

/** Decode a raw little/big-endian integer from field bytes; used by tests and the bit panel. */
export function decodeFieldInteger(
  raw: Uint8Array,
  littleEndian: boolean,
  signed = false,
): bigint {
  let value = 0n;
  // Little-endian stores the least-significant byte first, so fold from the end.
  const order = littleEndian ? Array.from(raw.keys()).reverse() : Array.from(raw.keys());
  for (const index of order) {
    value = (value << 8n) | BigInt(raw[index]);
  }
  if (signed) {
    const bits = BigInt(raw.length * 8);
    const signBit = 1n << (bits - 1n);
    if (value & signBit) return value - (1n << bits);
  }
  return value;
}

export type EntryResolution = {
  entry: bigint;
  program?: ElfProgramHeader;
  section?: ElfSectionHeader;
  fileOffset?: bigint;
  note: string;
};

/** Explain where e_entry points using real program headers and section headers. */
export function resolveEntry(
  header: ElfHeader,
  programHeaders: ElfProgramHeader[],
  sections: ElfSectionHeader[],
): EntryResolution {
  const entry = header.entry;
  if (header.type === 1) {
    return {
      entry,
      note: 'ET_REL 目标文件还没有被链接分配虚拟地址，e_entry 通常为 0。等链接器决定入口后，它才会指向真实地址。',
    };
  }
  if (entry === 0n) {
    return {
      entry,
      note: '入口地址为 0：这通常是共享库（由 dlopen 或被依赖加载），本身不作为程序直接执行。',
    };
  }
  const program = programHeaders.find(
    (candidate) =>
      candidate.type === 1 && entry >= candidate.vaddr && entry < candidate.vaddr + candidate.memsz,
  );
  const section = sections.find(
    (candidate) =>
      candidate.index !== 0 &&
      (candidate.flags & 0x2n) !== 0n &&
      candidate.size > 0n &&
      entry >= candidate.addr &&
      entry < candidate.addr + candidate.size,
  );
  if (!program) {
    return {
      entry,
      section,
      note: '没有找到覆盖该入口地址的 PT_LOAD 段；请检查程序头或链接脚本。',
    };
  }
  const delta = entry - program.vaddr;
  const inFile = delta < program.filesz;
  return {
    entry,
    program,
    section,
    fileOffset: inFile ? program.offset + delta : undefined,
    note: inFile
      ? `在内核视角，e_entry 落在 PT_LOAD[${program.index}]（权限 ${formatProgramFlags(program.flags).trim()}）：虚拟地址 0x${program.vaddr.toString(16)} + 0x${delta.toString(16)}，对应文件偏移 0x${(program.offset + delta).toString(16)}。`
      : `e_entry 落在 PT_LOAD[${program.index}] 仅存在于内存的部分（memsz > filesz），文件里没有对应字节。`,
  };
}

export function rawBytesHexAt(bytes: Uint8Array, offset: number, size: number): string {
  return bytesHex(bytes.subarray(offset, offset + size));
}
