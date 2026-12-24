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

/* ------------------------------------------------------------------ */
/* Symbols                                                             */
/* ------------------------------------------------------------------ */

export const SYMBOL_BIND = {
  STB_LOCAL: 0,
  STB_GLOBAL: 1,
  STB_WEAK: 2,
  STB_GNU_UNIQUE: 10,
} as const;

export const SYMBOL_TYPE = {
  STT_NOTYPE: 0,
  STT_OBJECT: 1,
  STT_FUNC: 2,
  STT_SECTION: 3,
  STT_FILE: 4,
  STT_COMMON: 5,
  STT_TLS: 6,
  STT_GNU_IFUNC: 10,
} as const;

export const SYMBOL_VISIBILITY = {
  STV_DEFAULT: 0,
  STV_INTERNAL: 1,
  STV_HIDDEN: 2,
  STV_PROTECTED: 3,
} as const;

const SYMBOL_BIND_SHORT: Record<number, string> = {
  0: 'LOCAL',
  1: 'GLOBAL',
  2: 'WEAK',
  10: 'UNIQUE',
};

const SYMBOL_TYPE_SHORT: Record<number, string> = {
  0: 'NOTYPE',
  1: 'OBJECT',
  2: 'FUNC',
  3: 'SECTION',
  4: 'FILE',
  5: 'COMMON',
  6: 'TLS',
  10: 'IFUNC',
};

const SYMBOL_VISIBILITY_SHORT: Record<number, string> = {
  0: 'DEFAULT',
  1: 'INTERNAL',
  2: 'HIDDEN',
  3: 'PROTECTED',
};

export function symbolBindName(value: number): string {
  if (value >= 13 && value <= 15) return `PROC_${value}`;
  return SYMBOL_BIND_SHORT[value] ?? `BIND_${value}`;
}

export function symbolTypeName(value: number): string {
  if (value >= 13 && value <= 15) return `PROC_${value}`;
  return SYMBOL_TYPE_SHORT[value] ?? `TYPE_${value}`;
}

export function symbolVisibilityName(value: number): string {
  return SYMBOL_VISIBILITY_SHORT[value] ?? `VIS_${value}`;
}

export function describeSymbolBind(value: number): string {
  switch (value) {
    case 0:
      return 'LOCAL · 仅本文件可见';
    case 1:
      return 'GLOBAL · 全局符号';
    case 2:
      return 'WEAK · 弱符号（可被强符号覆盖）';
    case 10:
      return 'UNIQUE · GNU 唯一符号';
    default:
      return `${symbolBindName(value)} · 处理器/OS 扩展绑定`;
  }
}

export function describeSymbolType(value: number): string {
  switch (value) {
    case 0:
      return 'NOTYPE · 未指定类型';
    case 1:
      return 'OBJECT · 数据对象';
    case 2:
      return 'FUNC · 函数';
    case 3:
      return 'SECTION · 节符号';
    case 4:
      return 'FILE · 源文件名';
    case 5:
      return 'COMMON · 未分配公共块';
    case 6:
      return 'TLS · 线程局部存储';
    case 10:
      return 'IFUNC · 间接函数（GNU 扩展）';
    default:
      return `${symbolTypeName(value)} · 扩展类型`;
  }
}

export function describeSymbolVisibility(value: number): string {
  switch (value) {
    case 0:
    case 1:
      return `${symbolVisibilityName(value)} · 默认可见性`;
    case 2:
      return 'HIDDEN · 不导出到动态符号表';
    case 3:
      return 'PROTECTED · 模块内引用不可被抢占';
    default:
      return symbolVisibilityName(value);
  }
}

export const SPECIAL_SECTION_INDEX = {
  SHN_UNDEF: 0,
  SHN_LORESERVE: 0xff00,
  SHN_ABS: 0xfff1,
  SHN_COMMON: 0xfff2,
  SHN_XINDEX: 0xffff,
} as const;

export function sectionIndexShortName(
  index: number,
  sectionNames?: ReadonlyArray<string | undefined>,
): string {
  if (index === 0) return 'UND';
  if (index === 0xfff1) return 'ABS';
  if (index === 0xfff2) return 'COM';
  if (index === 0xffff) return 'XINDEX';
  const name = sectionNames?.[index];
  return name ? name : String(index);
}

/* ------------------------------------------------------------------ */
/* Relocations (x86-64 psABI)                                          */
/* ------------------------------------------------------------------ */

const X86_64_RELOCATION_NAMES: Record<number, string> = {
  0: 'R_X86_64_NONE',
  1: 'R_X86_64_64',
  2: 'R_X86_64_PC32',
  3: 'R_X86_64_GOT32',
  4: 'R_X86_64_PLT32',
  5: 'R_X86_64_COPY',
  6: 'R_X86_64_GLOB_DAT',
  7: 'R_X86_64_JUMP_SLOT',
  8: 'R_X86_64_RELATIVE',
  9: 'R_X86_64_GOTPCREL',
  10: 'R_X86_64_32',
  11: 'R_X86_64_32S',
  12: 'R_X86_64_16',
  13: 'R_X86_64_PC16',
  14: 'R_X86_64_8',
  15: 'R_X86_64_PC8',
  16: 'R_X86_64_DTPMOD64',
  17: 'R_X86_64_DTPOFF64',
  18: 'R_X86_64_TPOFF64',
  19: 'R_X86_64_TLSGD',
  20: 'R_X86_64_TLSLD',
  21: 'R_X86_64_DTPOFF32',
  22: 'R_X86_64_GOTTPOFF',
  23: 'R_X86_64_TPOFF32',
  24: 'R_X86_64_PC64',
  25: 'R_X86_64_GOTOFF64',
  26: 'R_X86_64_GOTPC32',
  27: 'R_X86_64_GOT64',
  28: 'R_X86_64_GOTPCREL64',
  29: 'R_X86_64_GOTPC64',
  30: 'R_X86_64_GOTPLT64',
  31: 'R_X86_64_PLTOFF64',
  32: 'R_X86_64_SIZE32',
  33: 'R_X86_64_SIZE64',
  34: 'R_X86_64_GOTPC32_TLSDESC',
  35: 'R_X86_64_TLSDESC_CALL',
  36: 'R_X86_64_TLSDESC',
  37: 'R_X86_64_IRELATIVE',
  38: 'R_X86_64_RELATIVE64',
  41: 'R_X86_64_GOTPCRELX',
  42: 'R_X86_64_REX_GOTPCRELX',
};

export function x86_64RelocationName(type: number): string | undefined {
  return X86_64_RELOCATION_NAMES[type];
}

export function describeRelocationType(type: number, machine = 62): string {
  if (machine === 62) {
    return X86_64_RELOCATION_NAMES[type] ?? `未知 x86-64 重定位类型 (${type})`;
  }
  return `重定位类型 ${type}（machine=${machine}）`;
}

export const RELOCATION_TYPE = {
  R_X86_64_64: 1,
  R_X86_64_PC32: 2,
  R_X86_64_PLT32: 4,
  R_X86_64_GLOB_DAT: 6,
  R_X86_64_JUMP_SLOT: 7,
  R_X86_64_RELATIVE: 8,
  R_X86_64_32: 10,
  R_X86_64_IRELATIVE: 37,
} as const;

/* ------------------------------------------------------------------ */
/* Dynamic tags                                                        */
/* ------------------------------------------------------------------ */

const DYNAMIC_TAG_NAMES: Record<number, string> = {
  0: 'DT_NULL',
  1: 'DT_NEEDED',
  2: 'DT_PLTRELSZ',
  3: 'DT_PLTGOT',
  4: 'DT_HASH',
  5: 'DT_STRTAB',
  6: 'DT_SYMTAB',
  7: 'DT_RELA',
  8: 'DT_RELASZ',
  9: 'DT_RELAENT',
  10: 'DT_STRSZ',
  11: 'DT_SYMENT',
  12: 'DT_INIT',
  13: 'DT_FINI',
  14: 'DT_SONAME',
  15: 'DT_RPATH',
  16: 'DT_SYMBOLIC',
  17: 'DT_REL',
  18: 'DT_RELSZ',
  19: 'DT_RELENT',
  20: 'DT_PLTREL',
  21: 'DT_DEBUG',
  22: 'DT_TEXTREL',
  23: 'DT_JMPREL',
  24: 'DT_BIND_NOW',
  25: 'DT_INIT_ARRAY',
  26: 'DT_FINI_ARRAY',
  27: 'DT_INIT_ARRAYSZ',
  28: 'DT_FINI_ARRAYSZ',
  29: 'DT_RUNPATH',
  30: 'DT_FLAGS',
  32: 'DT_PREINIT_ARRAY',
  33: 'DT_PREINIT_ARRAYSZ',
  34: 'DT_SYMTAB_SHNDX',
  0x6ffffef5: 'DT_GNU_HASH',
  0x6ffffff0: 'DT_VERSYM',
  0x6ffffff9: 'DT_RELACOUNT',
  0x6ffffffa: 'DT_RELCOUNT',
  0x6ffffffb: 'DT_FLAGS_1',
  0x6ffffffc: 'DT_VERDEF',
  0x6ffffffd: 'DT_VERDEFNUM',
  0x6ffffffe: 'DT_VERNEED',
  0x6fffffff: 'DT_VERNEEDNUM',
};

export function dynamicTagName(tag: number): string {
  return DYNAMIC_TAG_NAMES[tag] ?? `DT_0x${tag.toString(16)}`;
}

/** readelf-style tag label without the `DT_` prefix. */
export function dynamicTagShortName(tag: number): string {
  return dynamicTagName(tag).replace(/^DT_/, '');
}

export const DYNAMIC_STRING_TAGS = new Set<number>([
  1, // DT_NEEDED
  14, // DT_SONAME
  15, // DT_RPATH
  29, // DT_RUNPATH
  0x7ffffffd, // DT_AUXILIARY
  0x7fffffff, // DT_FILTER
]);

const DT_FLAGS_NAMES: Array<[number, string]> = [
  [0x1, 'ORIGIN'],
  [0x2, 'SYMBOLIC'],
  [0x4, 'TEXTREL'],
  [0x8, 'BIND_NOW'],
  [0x10, 'STATIC_TLS'],
];

const DT_FLAGS_1_NAMES: Array<[number, string]> = [
  [0x1, 'NOW'],
  [0x2, 'GLOBAL'],
  [0x4, 'GROUP'],
  [0x8, 'NODELETE'],
  [0x10, 'LOADFLTR'],
  [0x20, 'INITFIRST'],
  [0x40, 'NOOPEN'],
  [0x80, 'ORIGIN'],
  [0x100, 'DIRECT'],
  [0x200, 'TRANS'],
  [0x400, 'INTERPOSE'],
  [0x800, 'NODEFLIB'],
  [0x1000, 'NODUMP'],
  [0x2000, 'CONFALT'],
  [0x4000, 'ENDFILTEE'],
  [0x8000, 'DISPRELDNE'],
  [0x10000, 'DISPRELPND'],
  [0x20000, 'NODIRECT'],
  [0x40000, 'IGNMULDEF'],
  [0x80000, 'NOKSYMS'],
  [0x100000, 'NOHDR'],
  [0x200000, 'EDITED'],
  [0x400000, 'NORELOC'],
  [0x800000, 'SYMINTPOSE'],
  [0x1000000, 'GLOBAUDIT'],
  [0x2000000, 'SINGLETON'],
  [0x4000000, 'STUB'],
  [0x8000000, 'PIE'],
];

export function describeDynamicFlags(tag: number, value: bigint | number): string[] {
  const numeric = typeof value === 'bigint' ? value : BigInt(value);
  const table = tag === 30 ? DT_FLAGS_NAMES : tag === 0x6ffffffb ? DT_FLAGS_1_NAMES : [];
  if (table.length === 0) return [];
  const names: string[] = [];
  for (const [bit, name] of table) {
    if ((numeric & BigInt(bit)) !== 0n) names.push(name);
  }
  return names;
}

/* ------------------------------------------------------------------ */
/* Notes                                                               */
/* ------------------------------------------------------------------ */

export const NOTE_TYPE = {
  NT_GNU_ABI_TAG: 1,
  NT_GNU_BUILD_ID: 3,
  NT_GNU_GOLD_VERSION: 4,
  NT_GNU_PROPERTY_TYPE_0: 5,
} as const;

export function noteTypeName(owner: string, type: number): string {
  if (owner === 'GNU') {
    if (type === 1) return 'NT_GNU_ABI_TAG';
    if (type === 3) return 'NT_GNU_BUILD_ID';
    if (type === 4) return 'NT_GNU_GOLD_VERSION';
    if (type === 5) return 'NT_GNU_PROPERTY_TYPE_0';
  }
  return `NT_${owner || 'UNKNOWN'}_0x${type.toString(16)}`;
}
