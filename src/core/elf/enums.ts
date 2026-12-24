/** Human-readable names for common ELF constants (Linux / x86-64 focus). */

export const ELF_CLASS = {
  ELFCLASSNONE: 0,
  ELFCLASS32: 1,
  ELFCLASS64: 2,
} as const;

export const ELF_DATA = {
  ELFDATANONE: 0,
  ELFDATA2LSB: 1,
  ELFDATA2MSB: 2,
} as const;

export const ELF_OSABI = {
  ELFOSABI_NONE: 0,
  ELFOSABI_HPUX: 1,
  ELFOSABI_NETBSD: 2,
  ELFOSABI_GNU: 3,
  ELFOSABI_LINUX: 3,
  ELFOSABI_SOLARIS: 6,
  ELFOSABI_AIX: 7,
  ELFOSABI_FREEBSD: 9,
  ELFOSABI_OPENBSD: 12,
} as const;

const OSABI_NAMES: Record<number, string> = {
  0: 'ELFOSABI_NONE（System V / 未指定）',
  1: 'ELFOSABI_HPUX',
  2: 'ELFOSABI_NETBSD',
  3: 'ELFOSABI_GNU（Linux 常用；历史别名 ELFOSABI_LINUX）',
  6: 'ELFOSABI_SOLARIS',
  7: 'ELFOSABI_AIX',
  8: 'ELFOSABI_IRIX',
  9: 'ELFOSABI_FREEBSD',
  10: 'ELFOSABI_TRU64',
  11: 'ELFOSABI_MODESTO',
  12: 'ELFOSABI_OPENBSD',
  13: 'ELFOSABI_OPENVMS',
  14: 'ELFOSABI_NSK',
  15: 'ELFOSABI_AROS',
  16: 'ELFOSABI_FENIXOS',
  17: 'ELFOSABI_CLOUDABI',
  18: 'ELFOSABI_OPENVOS',
};

const TYPE_NAMES: Record<number, string> = {
  0: 'ET_NONE（无类型）',
  1: 'ET_REL（可重定位目标文件）',
  2: 'ET_EXEC（可执行文件）',
  3: 'ET_DYN（共享对象 / PIE）',
  4: 'ET_CORE（核心转储）',
};

const MACHINE_NAMES: Record<number, string> = {
  0: 'EM_NONE',
  3: 'EM_386（Intel 80386）',
  8: 'EM_MIPS',
  20: 'EM_PPC',
  21: 'EM_PPC64',
  22: 'EM_S390',
  40: 'EM_ARM（AArch32）',
  43: 'EM_SPARCV9',
  50: 'EM_IA_64',
  62: 'EM_X86_64（AMD x86-64）',
  83: 'EM_AVR',
  183: 'EM_AARCH64（ARM64）',
  243: 'EM_RISCV',
  247: 'EM_BPF',
};

const PROGRAM_TYPE_NAMES: Record<number, string> = {
  0: 'PT_NULL',
  1: 'PT_LOAD',
  2: 'PT_DYNAMIC',
  3: 'PT_INTERP',
  4: 'PT_NOTE',
  5: 'PT_SHLIB',
  6: 'PT_PHDR',
  7: 'PT_TLS',
  0x6474e550: 'PT_GNU_EH_FRAME',
  0x6474e551: 'PT_GNU_STACK',
  0x6474e552: 'PT_GNU_RELRO',
  0x6474e553: 'PT_GNU_PROPERTY',
};

export function describeOsAbi(value: number): string {
  return OSABI_NAMES[value] ?? `未知 OSABI (${value})`;
}

export function describeElfType(value: number): string {
  if (TYPE_NAMES[value]) return TYPE_NAMES[value];
  if (value >= 0xfe00 && value <= 0xfeff) return `OS-specific (0x${value.toString(16)})`;
  if (value >= 0xff00 && value <= 0xffff) return `Processor-specific (0x${value.toString(16)})`;
  return `未知 e_type (${value})`;
}

export function describeMachine(value: number): string {
  return MACHINE_NAMES[value] ?? `未知 e_machine (${value})`;
}

export function describeProgramHeaderType(value: number): string {
  return PROGRAM_TYPE_NAMES[value] ?? `未知 p_type (0x${value.toString(16)})`;
}

export const PROGRAM_FLAGS = {
  PF_X: 1,
  PF_W: 2,
  PF_R: 4,
} as const;

/** Render program-header flags in the familiar "R E" / "RW " / "R  " form. */
export function formatProgramFlags(flags: number): string {
  return `${flags & PROGRAM_FLAGS.PF_R ? 'R' : ' '}${flags & PROGRAM_FLAGS.PF_W ? 'W' : ' '}${
    flags & PROGRAM_FLAGS.PF_X ? 'E' : ' '
  }`;
}

export const SECTION_TYPES = {
  SHT_NULL: 0,
  SHT_PROGBITS: 1,
  SHT_SYMTAB: 2,
  SHT_STRTAB: 3,
  SHT_RELA: 4,
  SHT_HASH: 5,
  SHT_DYNAMIC: 6,
  SHT_NOTE: 7,
  SHT_NOBITS: 8,
  SHT_REL: 9,
  SHT_SHLIB: 10,
  SHT_DYNSYM: 11,
  SHT_INIT_ARRAY: 14,
  SHT_FINI_ARRAY: 15,
  SHT_PREINIT_ARRAY: 16,
  SHT_GROUP: 17,
  SHT_SYMTAB_SHNDX: 18,
  SHT_GNU_HASH: 0x6ffffff6,
  SHT_GNU_VERDEF: 0x6ffffffd,
  SHT_GNU_VERNEED: 0x6ffffffe,
  SHT_GNU_VERSYM: 0x6fffffff,
} as const;

const SECTION_TYPE_NAMES: Record<number, string> = {
  0: 'SHT_NULL',
  1: 'SHT_PROGBITS',
  2: 'SHT_SYMTAB',
  3: 'SHT_STRTAB',
  4: 'SHT_RELA',
  5: 'SHT_HASH',
  6: 'SHT_DYNAMIC',
  7: 'SHT_NOTE',
  8: 'SHT_NOBITS',
  9: 'SHT_REL',
  10: 'SHT_SHLIB',
  11: 'SHT_DYNSYM',
  14: 'SHT_INIT_ARRAY',
  15: 'SHT_FINI_ARRAY',
  16: 'SHT_PREINIT_ARRAY',
  17: 'SHT_GROUP',
  18: 'SHT_SYMTAB_SHNDX',
  0x6ffffff6: 'SHT_GNU_HASH',
  0x6ffffffd: 'SHT_GNU_VERDEF',
  0x6ffffffe: 'SHT_GNU_VERNEED',
  0x6fffffff: 'SHT_GNU_VERSYM',
};

export function describeSectionType(value: number): string {
  return SECTION_TYPE_NAMES[value] ?? `未知 sh_type (0x${value.toString(16)})`;
}

export const SECTION_FLAGS = {
  SHF_WRITE: 0x1,
  SHF_ALLOC: 0x2,
  SHF_EXECINSTR: 0x4,
  SHF_MERGE: 0x10,
  SHF_STRINGS: 0x20,
  SHF_INFO_LINK: 0x40,
  SHF_LINK_ORDER: 0x80,
  SHF_OS_NONCONFORMING: 0x100,
  SHF_GROUP: 0x200,
  SHF_TLS: 0x400,
  SHF_COMPRESSED: 0x800,
} as const;

const SECTION_FLAG_NAMES: Array<[number, string]> = [
  [0x1, 'SHF_WRITE'],
  [0x2, 'SHF_ALLOC'],
  [0x4, 'SHF_EXECINSTR'],
  [0x10, 'SHF_MERGE'],
  [0x20, 'SHF_STRINGS'],
  [0x40, 'SHF_INFO_LINK'],
  [0x80, 'SHF_LINK_ORDER'],
  [0x100, 'SHF_OS_NONCONFORMING'],
  [0x200, 'SHF_GROUP'],
  [0x400, 'SHF_TLS'],
  [0x800, 'SHF_COMPRESSED'],
];

export function describeSectionFlags(flags: bigint): string[] {
  const names: string[] = [];
  for (const [bit, name] of SECTION_FLAG_NAMES) {
    if ((flags & BigInt(bit)) !== 0n) names.push(name);
  }
  return names;
}
