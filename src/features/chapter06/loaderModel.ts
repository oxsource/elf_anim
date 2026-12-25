import { describeProgramHeaderType } from '../../core/elf/enums';
import type { ParsedElf } from '../../core/elf/parse';
import type { ElfProgramHeader, ElfSectionHeader } from '../../core/elf/tables';
import { bytesHex, hexPad } from '../../lib/format';
import { classifySection, type SectionCategory } from '../chapter02/viewModel';

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

export const PAGE_SIZE = 0x1000n;
export const PAGE_MASK = 0xfffn;

export const PT_LOAD = 1;
export const PT_DYNAMIC = 2;
export const PT_INTERP = 3;
export const PT_NOTE = 4;
export const PT_PHDR = 6;
export const PT_TLS = 7;
export const PT_GNU_EH_FRAME = 0x6474e550;
export const PT_GNU_STACK = 0x6474e551;
export const PT_GNU_RELRO = 0x6474e552;
export const PT_GNU_PROPERTY = 0x6474e553;

export const ET_EXEC = 2;
export const ET_DYN = 3;

/** Teaching physical memory layout: page-table pages start at 0x10000, data frames at 0x100000. */
export const PHYS_TABLE_BASE = 0x1_0000n;
export const PHYS_FRAME_BASE = 0x10_0000n;

/** Fixed bases used when ASLR is switched off (teaching constants, not kernel exact values). */
export const PIE_FIXED_BASE = 0x5555_5555_4000n;
export const INTERP_FIXED_BASE = 0x7fff_f7fc_0000n;
export const STACK_FIXED_TOP = 0x7fff_ffff_f000n;

const PIE_BASE_BASE = 0x5555_5555_4000n;
const INTERP_BASE_BASE = 0x7f00_0000_0000n;
const STACK_TOP_BASE = 0x7fff_ffff_f000n;
const VDSO_GAP = 0x10_0000n;

/** Interpreter mapping is symbolic: we do not load a real ld.so, so size and entry offset are simulated. */
export const INTERP_SIM_SIZE = 0x30000n;
export const INTERP_SIM_ENTRY_OFFSET = 0x2a000n;
export const INTERP_SIM_RTLD_FINI_OFFSET = 0x2b000n;
export const VDSO_SIM_SIZE = 0x2000n;

export const TLB_CAPACITY = 8;

/** User-space canonical limit for 4-level paging (bit 47 must be 0). */
const USER_CANONICAL_LIMIT = 0x0000_8000_0000_0000n;

/* ------------------------------------------------------------------ */
/* Small helpers                                                       */
/* ------------------------------------------------------------------ */

export function alignDown(value: bigint, align: bigint): bigint {
  const rem = ((value % align) + align) % align;
  return value - rem;
}

export function alignUp(value: bigint, align: bigint): bigint {
  const down = alignDown(value, align);
  return down === value ? value : down + align;
}

/** /proc/pid/maps style permission string from PF_ flags: R=4, W=2, X=1. */
export function formatPerms(flags: number): string {
  return `${flags & 4 ? 'r' : '-'}${flags & 2 ? 'w' : '-'}${flags & 1 ? 'x' : '-'}p`;
}

export function programTypeLabel(type: number): string {
  const label = describeProgramHeaderType(type);
  return label.startsWith('未知') ? `PT_0x${type.toString(16)}` : label;
}

function basename(path: string): string {
  return path.split('/').filter(Boolean).pop() ?? path;
}

/** Deterministic 32-bit PRNG so "ASLR" results are reproducible for tests and screenshots. */
function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return (t ^ (t >>> 14)) >>> 0;
  };
}

function sortByAddress<T extends { addr?: bigint; start?: bigint }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const av = a.addr ?? a.start ?? 0n;
    const bv = b.addr ?? b.start ?? 0n;
    return av < bv ? -1 : av > bv ? 1 : 0;
  });
}

/* ------------------------------------------------------------------ */
/* Real artifact inputs                                                */
/* ------------------------------------------------------------------ */

export type EntryInstruction = {
  address: bigint;
  bytesHex: string;
  mnemonic: string;
  length: number;
};

export type LoaderArtifact = {
  id: string;
  path: string;
  elf: ParsedElf;
  bytes: Uint8Array;
  interp?: string;
  entrySymbol?: string;
  entryInstr?: EntryInstruction;
  nextInstr?: EntryInstruction;
};

export type LoaderOptions = {
  aslr: boolean;
  seed: number;
};

/** Parse the instructions at e_entry (and the next one) out of real objdump -d text. */
export function parseEntryInstructions(
  objdump: string | undefined,
  entry: bigint,
): { first?: EntryInstruction; next?: EntryInstruction } {
  if (!objdump) return {};
  const instructions: EntryInstruction[] = [];
  for (const line of objdump.split(/\r?\n/)) {
    const match = /^\s*([0-9a-f]+):\s+((?:[0-9a-f]{2}\s)+)\s*(.*)$/.exec(line);
    if (!match) continue;
    const byteTokens = match[2].trim().split(/\s+/);
    const mnemonic = match[3].trim();
    instructions.push({
      address: BigInt(`0x${match[1]}`),
      bytesHex: byteTokens.join(' '),
      mnemonic,
      length: byteTokens.length,
    });
  }
  const index = instructions.findIndex((ins) => ins.address === entry);
  if (index === -1) return {};
  return { first: instructions[index], next: instructions[index + 1] };
}

export function readInterpString(elf: ParsedElf, bytes: Uint8Array): string | undefined {
  const program = elf.programHeaders.find((candidate) => candidate.type === PT_INTERP);
  if (!program) return undefined;
  const start = Number(program.offset);
  const end = start + Number(program.filesz);
  if (start < 0 || end > bytes.length) return undefined;
  let stop = start;
  while (stop < end && bytes[stop] !== 0) stop += 1;
  return new TextDecoder().decode(bytes.subarray(start, stop));
}

export function findEntrySymbol(elf: ParsedElf): string | undefined {
  let fallback: string | undefined;
  for (const table of elf.symbolTables) {
    for (const symbol of table.entries) {
      if (!symbol.name || symbol.value !== elf.header.entry) continue;
      if (symbol.type === 2) return symbol.name;
      if (!fallback) fallback = symbol.name;
    }
  }
  return fallback;
}

function hasInterpHeader(elf: ParsedElf): boolean {
  return elf.programHeaders.some((program) => program.type === PT_INTERP);
}

function hasDynamicFlagPie(elf: ParsedElf): boolean {
  const entries = elf.dynamic?.entries ?? [];
  return entries.some(
    (entry) => entry.tag === 0x6ffffffb && (entry.value & 0x08000000n) !== 0n,
  );
}

/* ------------------------------------------------------------------ */
/* Runtime bases / ASLR (teaching simulation)                          */
/* ------------------------------------------------------------------ */

export type AddressBases = {
  aslr: boolean;
  seed: number;
  loadBias: bigint;
  interpBase: bigint;
  stackTop: bigint;
  vdsoBase: bigint;
  randomBytes: Uint8Array;
};

/**
 * Compute the load bias, interpreter base, stack top and vDSO base.
 * ET_EXEC keeps load_bias = 0 even when ASLR is on; ET_DYN gets a randomized page-aligned
 * base when ASLR is on. The ranges and PRNG are teaching choices, not kernel constants.
 */
export function computeRuntimeBases(
  elf: ParsedElf,
  aslr: boolean,
  seed: number,
): AddressBases {
  const isEtDyn = elf.header.type === ET_DYN;
  const dynamic = hasInterpHeader(elf);
  if (!aslr) {
    const randomBytes = new Uint8Array(16);
    for (let i = 0; i < 16; i += 1) randomBytes[i] = i;
    return {
      aslr: false,
      seed,
      loadBias: isEtDyn ? PIE_FIXED_BASE : 0n,
      interpBase: dynamic ? INTERP_FIXED_BASE : 0n,
      stackTop: STACK_FIXED_TOP,
      vdsoBase: STACK_FIXED_TOP - VDSO_GAP,
      randomBytes,
    };
  }

  const rng = mulberry32((seed >>> 0) ^ 0x9e3779b9);
  const loadRand = rng();
  const interpRand = rng();
  const stackRand = rng();
  const vdsoRand = rng();
  const randomBytes = new Uint8Array(16);
  for (let i = 0; i < 16; i += 1) randomBytes[i] = rng() & 0xff;

  const loadBias = isEtDyn
    ? PIE_BASE_BASE + (BigInt(loadRand & 0x3ffff) << 12n)
    : 0n;
  const interpBase = dynamic
    ? INTERP_BASE_BASE + (BigInt(interpRand & 0xffff) << 12n)
    : 0n;
  const stackTop = STACK_TOP_BASE - (BigInt(stackRand & 0xffff) << 12n);
  const vdsoBase = stackTop - VDSO_GAP - (BigInt(vdsoRand & 0xf) << 12n);

  return { aslr: true, seed, loadBias, interpBase, stackTop, vdsoBase, randomBytes };
}

/* ------------------------------------------------------------------ */
/* Layout model                                                        */
/* ------------------------------------------------------------------ */

export type AuxvSource = 'real' | 'reference' | 'sim';

export type AuxvEntry = {
  type: number;
  name: string;
  value: bigint;
  format: 'hex' | 'dec';
  source: AuxvSource;
  note: string;
};

export type StackStringKind = 'random' | 'platform' | 'execfn' | 'argv' | 'envp';

export type StackString = {
  addr: bigint;
  kind: StackStringKind;
  text: string;
  hex?: string;
};

export type StackWordKind =
  | 'argc'
  | 'argv'
  | 'argv-null'
  | 'envp'
  | 'envp-null'
  | 'auxv-type'
  | 'auxv-value';

export type StackWord = {
  addr: bigint;
  offset: bigint;
  value: bigint;
  kind: StackWordKind;
  label: string;
};

export type StackLayout = {
  top: bigint;
  rsp: bigint;
  start: bigint;
  end: bigint;
  pages: bigint[];
  strings: StackString[];
  words: StackWord[];
  argv: string[];
  envp: string[];
  execfn: string;
  randomAddr: bigint;
  platformAddr: bigint;
  lowestStringAddr: bigint;
  vectorBytes: bigint;
};

export type MappingKind = 'load' | 'interp' | 'stack' | 'vdso';

export type LoaderMapping = {
  id: string;
  kind: MappingKind;
  label: string;
  shortLabel: string;
  start: bigint;
  end: bigint;
  perms: string;
  pfFlags: number;
  /** Page-aligned file offset shown in the maps-style table; 0 for anonymous mappings. */
  offset: bigint;
  filePath?: string;
  segmentIndex?: number;
  loadOrder?: number;
  pVaddr?: bigint;
  pOffset?: bigint;
  pFilesz?: bigint;
  pMemsz?: bigint;
  pAlign?: bigint;
  filePages: bigint[];
  anonPages: bigint[];
  tailZeroSize: bigint;
  pteWritable: boolean;
  pteNx: boolean;
  simulated: boolean;
  severity: 'normal' | 'rwx';
  note: string;
};

export type LoaderLoad = {
  /** Program header index in the real ELF. */
  index: number;
  order: number;
  offset: bigint;
  vaddr: bigint;
  paddr: bigint;
  filesz: bigint;
  memsz: bigint;
  align: bigint;
  flags: number;
  perms: string;
  congruent: boolean;
  pageCount: number;
  filePageCount: number;
  anonPageCount: number;
  zeroFillBytes: bigint;
  runtimeStart: bigint;
  runtimeEnd: bigint;
  mapStart: bigint;
  mapEnd: bigint;
  fileStart: bigint;
  tailZeroSize: bigint;
  mappingId: string;
  sectionNames: string[];
};

export type SectionLensEntry = {
  index: number;
  name: string;
  addr: bigint;
  size: bigint;
  offset: bigint;
  type: number;
  nobits: boolean;
  alloc: boolean;
  category: SectionCategory;
  /** Program header index of the containing PT_LOAD, if any. */
  segmentIndex: number | null;
  runtimeStart: bigint | null;
  runtimeEnd: bigint | null;
};

export type ProgramHeaderRole =
  | 'load'
  | 'interp'
  | 'phdr'
  | 'dynamic'
  | 'note'
  | 'tls'
  | 'gnu-stack'
  | 'gnu-relro'
  | 'gnu-eh-frame'
  | 'gnu-property'
  | 'other';

export type ProgramHeaderInfo = {
  index: number;
  type: number;
  typeName: string;
  role: ProgramHeaderRole;
  flags: number;
  perms: string;
  offset: bigint;
  vaddr: bigint;
  paddr: bigint;
  filesz: bigint;
  memsz: bigint;
  align: bigint;
  runtimeRange?: { start: bigint; end: bigint };
  explanation: string;
  valueText?: string;
};

export type LoaderLayout = {
  artifactId: string;
  path: string;
  programName: string;
  /** Real ELF type (ET_EXEC / ET_DYN) and real entry value. */
  elfType: number;
  elfTypeName: string;
  isEtDyn: boolean;
  /** ET_DYN + PT_INTERP: position-independent executable. */
  isPie: boolean;
  /** Has PT_INTERP: kernel starts ld.so first. */
  isDynamic: boolean;
  df1Pie: boolean;
  realEntry: bigint;
  realPhnum: number;
  realPhentsize: number;
  realPhoff: bigint;
  entrySymbol: string;
  bases: AddressBases;
  loadBias: bigint;
  interp?: {
    path: string;
    base: bigint;
    start: bigint;
    end: bigint;
    entrySim: bigint;
    rtldFiniSim: bigint;
    mappingId: string;
  };
  vdso: { start: bigint; end: bigint; mappingId: string };
  stack: StackLayout;
  auxv: AuxvEntry[];
  mappings: LoaderMapping[];
  loads: LoaderLoad[];
  sections: SectionLensEntry[];
  programHeaders: ProgramHeaderInfo[];
  entry: {
    va: bigint;
    pageVa: bigint;
    pageOffset: bigint;
    symbol: string;
    loadIndex: number;
    mappingId: string;
    fileOffset: bigint | null;
    firstInstr?: EntryInstruction;
    nextInstr?: EntryInstruction;
    firstInstrSize: number;
  };
  registersAtEntry: { rip: bigint; rsp: bigint; rdx: bigint };
  stackHasGnuStack: boolean;
  stackExecutable: boolean;
};

const BITS_PER_LEVEL = {
  PML4: '47:39',
  PDPT: '38:30',
  PD: '29:21',
  PT: '20:12',
} as const;

function computeAtPhdr(
  elf: ParsedElf,
  bias: bigint,
): { value: bigint; source: AuxvSource; note: string } {
  const ptPhdr = elf.programHeaders.find((program) => program.type === PT_PHDR);
  if (ptPhdr) {
    const value = bias + ptPhdr.vaddr;
    return {
      value,
      source: 'real',
      note: `PT_PHDR.p_vaddr + load_bias = ${hexPad(value, 12)}`,
    };
  }
  const phEnd =
    elf.header.phoff + BigInt(elf.header.phnum) * BigInt(elf.header.phentsize);
  for (const program of elf.programHeaders) {
    if (program.type !== PT_LOAD) continue;
    if (elf.header.phoff >= program.offset && phEnd <= program.offset + program.filesz) {
      const value = bias + program.vaddr + (elf.header.phoff - program.offset);
      return {
        value,
        source: 'real',
        note: `程序头表位于 LOAD[${program.index}] 内：load_bias + p_vaddr + (e_phoff - p_offset) = ${hexPad(value, 12)}`,
      };
    }
  }
  return {
    value: 0n,
    source: 'sim',
    note: '无 PT_PHDR，且程序头表不在任何 PT_LOAD 内（未映射）；静态 _start 不读取 auxv，本页教学记 0',
  };
}

function buildStackLayout(
  artifact: LoaderArtifact,
  layoutBase: {
    bias: bigint;
    interpBase: bigint;
    vdsoStart: bigint;
    stackTop: bigint;
    randomBytes: Uint8Array;
  },
): { stack: StackLayout; auxv: AuxvEntry[] } {
  const { elf } = artifact;
  const { bias, interpBase, vdsoStart, stackTop, randomBytes } = layoutBase;
  const dynamic = hasInterpHeader(elf);

  let cursor = stackTop - 0x20n;
  const strings: StackString[] = [];
  const placeString = (text: string, kind: StackStringKind): bigint => {
    const length = BigInt(new TextEncoder().encode(text).length + 1);
    cursor -= length;
    strings.push({ addr: cursor, kind, text });
    return cursor;
  };

  cursor = alignDown(cursor - BigInt(randomBytes.length), 8n);
  const randomAddr = cursor;
  strings.push({ addr: randomAddr, kind: 'random', text: '', hex: bytesHex(randomBytes) });

  const platformAddr = placeString('x86_64', 'platform');
  const execfn = `./${basename(artifact.path)}`;
  const execfnAddr = placeString(execfn, 'execfn');
  const argv = [execfn];
  const envp = ['LC_ALL=C', 'PATH=/usr/local/bin:/usr/bin:/bin'];
  const argvAddrs = argv.map((text) => placeString(text, 'argv'));
  const envpAddrs = envp.map((text) => placeString(text, 'envp'));
  const lowestStringAddr = cursor;

  const atPhdr = computeAtPhdr(elf, bias);
  const entryVa = bias + elf.header.entry;
  const auxv: AuxvEntry[] = [
    {
      type: 33,
      name: 'AT_SYSINFO_EHDR',
      value: vdsoStart,
      format: 'hex',
      source: 'sim',
      note: 'vDSO 映射起点（地址为教学模拟）',
    },
    {
      type: 3,
      name: 'AT_PHDR',
      value: atPhdr.value,
      format: 'hex',
      source: atPhdr.source,
      note: atPhdr.note,
    },
    {
      type: 4,
      name: 'AT_PHENT',
      value: BigInt(elf.header.phentsize),
      format: 'dec',
      source: 'real',
      note: `e_phentsize = ${elf.header.phentsize} 字节 / 项`,
    },
    {
      type: 5,
      name: 'AT_PHNUM',
      value: BigInt(elf.header.phnum),
      format: 'dec',
      source: 'real',
      note: `e_phnum = ${elf.header.phnum} 个程序头`,
    },
    {
      type: 6,
      name: 'AT_PAGESZ',
      value: PAGE_SIZE,
      format: 'dec',
      source: 'reference',
      note: 'x86-64 常用 4 KiB 页',
    },
    {
      type: 7,
      name: 'AT_BASE',
      value: interpBase,
      format: 'hex',
      source: dynamic ? 'sim' : 'reference',
      note: dynamic
        ? '解释器（ld.so）装载基址；无 PT_INTERP 时为 0'
        : '无 PT_INTERP（静态程序）→ 0',
    },
    {
      type: 8,
      name: 'AT_FLAGS',
      value: 0n,
      format: 'hex',
      source: 'reference',
      note: '保留字段，通常为 0',
    },
    {
      type: 9,
      name: 'AT_ENTRY',
      value: entryVa,
      format: 'hex',
      source: 'real',
      note: `load_bias + e_entry = ${hexPad(entryVa, 12)}（程序入口的运行时地址）`,
    },
    { type: 11, name: 'AT_UID', value: 1000n, format: 'dec', source: 'sim', note: '教学模拟：假设 uid=1000' },
    { type: 12, name: 'AT_EUID', value: 1000n, format: 'dec', source: 'sim', note: '教学模拟：假设 euid=1000' },
    { type: 13, name: 'AT_GID', value: 1000n, format: 'dec', source: 'sim', note: '教学模拟：假设 gid=1000' },
    { type: 14, name: 'AT_EGID', value: 1000n, format: 'dec', source: 'sim', note: '教学模拟：假设 egid=1000' },
    {
      type: 15,
      name: 'AT_PLATFORM',
      value: platformAddr,
      format: 'hex',
      source: 'sim',
      note: '指向栈上字符串 "x86_64"',
    },
    { type: 16, name: 'AT_HWCAP', value: 0n, format: 'hex', source: 'sim', note: '教学简化：不枚举 CPU 特性位' },
    { type: 17, name: 'AT_CLKTCK', value: 100n, format: 'dec', source: 'reference', note: 'Linux 常见值 100' },
    { type: 23, name: 'AT_SECURE', value: 0n, format: 'dec', source: 'reference', note: '非 setuid 场景为 0' },
    {
      type: 25,
      name: 'AT_RANDOM',
      value: randomAddr,
      format: 'hex',
      source: 'sim',
      note: '指向栈上 16 字节随机数',
    },
    { type: 26, name: 'AT_HWCAP2', value: 0n, format: 'hex', source: 'sim', note: '教学简化：不枚举扩展特性位' },
    {
      type: 31,
      name: 'AT_EXECFN',
      value: execfnAddr,
      format: 'hex',
      source: 'sim',
      note: `指向栈上字符串 "${execfn}"`,
    },
    { type: 0, name: 'AT_NULL', value: 0n, format: 'hex', source: 'reference', note: 'auxv 结束标记' },
  ];

  type RawWord = { kind: StackWordKind; value: bigint; label: string };
  const raw: RawWord[] = [];
  raw.push({ kind: 'argc', value: BigInt(argv.length), label: `argc = ${argv.length}` });
  argvAddrs.forEach((addr, index) => {
    raw.push({
      kind: 'argv',
      value: addr,
      label: `argv[${index}] → ${hexPad(addr, 12)} ("${argv[index]}")`,
    });
  });
  raw.push({ kind: 'argv-null', value: 0n, label: 'argv[argc] = NULL' });
  envpAddrs.forEach((addr, index) => {
    raw.push({
      kind: 'envp',
      value: addr,
      label: `envp[${index}] → ${hexPad(addr, 12)} ("${envp[index]}")`,
    });
  });
  raw.push({ kind: 'envp-null', value: 0n, label: 'envp[envc] = NULL' });
  for (const entry of auxv) {
    raw.push({
      kind: 'auxv-type',
      value: BigInt(entry.type),
      label: `auxv ${entry.name}（type ${entry.type}）`,
    });
    raw.push({
      kind: 'auxv-value',
      value: entry.value,
      label: `  ${entry.name} = ${
        entry.format === 'dec' ? entry.value.toString(10) : hexPad(entry.value, 12)
      }`,
    });
  }

  const vectorBytes = BigInt(raw.length) * 8n;
  const rsp = alignDown(lowestStringAddr - vectorBytes, 16n);
  const words: StackWord[] = raw.map((word, index) => ({
    addr: rsp + BigInt(index) * 8n,
    offset: BigInt(index) * 8n,
    value: word.value,
    kind: word.kind,
    label: word.label,
  }));

  const start = stackTop - 2n * PAGE_SIZE;
  const stack: StackLayout = {
    top: stackTop,
    rsp,
    start,
    end: stackTop,
    pages: [start, start + PAGE_SIZE],
    strings: sortByAddress(strings),
    words,
    argv,
    envp,
    execfn,
    randomAddr,
    platformAddr,
    lowestStringAddr,
    vectorBytes,
  };
  return { stack, auxv };
}

function roleOfProgramHeader(type: number): ProgramHeaderRole {
  switch (type) {
    case PT_LOAD:
      return 'load';
    case PT_INTERP:
      return 'interp';
    case PT_PHDR:
      return 'phdr';
    case PT_DYNAMIC:
      return 'dynamic';
    case PT_NOTE:
      return 'note';
    case PT_TLS:
      return 'tls';
    case PT_GNU_STACK:
      return 'gnu-stack';
    case PT_GNU_RELRO:
      return 'gnu-relro';
    case PT_GNU_EH_FRAME:
      return 'gnu-eh-frame';
    case PT_GNU_PROPERTY:
      return 'gnu-property';
    default:
      return 'other';
  }
}

function explainProgramHeader(
  program: ElfProgramHeader,
  role: ProgramHeaderRole,
  valueText?: string,
): string {
  switch (role) {
    case 'load':
      return `按 p_offset / p_filesz 映射文件页，p_memsz 超出部分零填充；权限 ${formatPerms(program.flags)}`;
    case 'interp':
      return `解释器路径 "${valueText ?? ''}"：内核据此加载 ld.so，再把控制权先交给它`;
    case 'phdr':
      return '程序头表自身在内存中的位置（供 AT_PHDR 与 ld.so 使用）';
    case 'dynamic':
      return '动态数组（DT_* 表项）；运行后由 ld.so 读取（第 7 章展开）';
    case 'note':
      return '注释段：build-id / ABI-tag / GNU property 等元数据';
    case 'tls':
      return '线程局部存储（TLS）初始化模板（第 8 章展开）';
    case 'gnu-stack':
      return program.flags & 1
        ? '声明栈可执行（包含 PF_X）— 会削弱 NX 保护'
        : '声明栈不需要执行权限（无 PF_X）→ NX 栈；p_filesz=0，不对应文件内容';
    case 'gnu-relro':
      return '重定位只读区域：ld.so 完成重定位后对其 mprotect 只读（第 7 章）；execve 映射阶段先随所在 LOAD 的权限';
    case 'gnu-eh-frame':
      return '异常展开索引（.eh_frame_hdr）';
    case 'gnu-property':
      return '硬件 / ABI 属性提示（如 CET IBT / SHSTK 需求）';
    default:
      return '其他程序头（本页不展开）';
  }
}

function computeLoaderLoads(
  elf: ParsedElf,
  bias: bigint,
  mappingIdOf: (index: number) => string,
  sectionsByLoad: Map<number, string[]>,
): { loads: LoaderLoad[]; mappings: LoaderMapping[] } {
  const loads: LoaderLoad[] = [];
  const mappings: LoaderMapping[] = [];
  let order = 0;

  for (const program of elf.programHeaders) {
    if (program.type !== PT_LOAD) continue;
    const align = program.align > 1n ? program.align : PAGE_SIZE;
    const congruent =
      program.align > 1n
        ? ((program.vaddr - program.offset) % align + align) % align === 0n
        : true;
    const flags = program.flags;
    const perms = formatPerms(flags);
    const runtimeStart = bias + program.vaddr;
    const runtimeEnd = runtimeStart + program.memsz;
    const mapStart = alignDown(runtimeStart, PAGE_SIZE);
    const mapEnd = alignUp(runtimeEnd, PAGE_SIZE);
    const zeroFillBytes = program.memsz > program.filesz ? program.memsz - program.filesz : 0n;

    const filePages: bigint[] = [];
    if (program.filesz > 0n) {
      const fileEnd = runtimeStart + program.filesz;
      for (let page = alignDown(runtimeStart, PAGE_SIZE); page < fileEnd; page += PAGE_SIZE) {
        filePages.push(page);
      }
    }
    const anonPages: bigint[] = [];
    const tailZeroStart = runtimeStart + program.filesz;
    const tailZeroEnd = alignUp(tailZeroStart, PAGE_SIZE);
    const anonStart = alignUp(tailZeroStart, PAGE_SIZE);
    for (let page = anonStart; page < runtimeEnd; page += PAGE_SIZE) {
      anonPages.push(page);
    }
    const tailZeroSize =
      program.filesz > 0n && program.memsz > program.filesz && tailZeroEnd > tailZeroStart
        ? (tailZeroEnd < mapEnd ? tailZeroEnd : mapEnd) - tailZeroStart
        : 0n;

    const mappingId = mappingIdOf(program.index);
    const pageCount = Number((mapEnd - mapStart) / PAGE_SIZE);
    const writable = (flags & 2) !== 0;
    const executable = (flags & 1) !== 0;

    loads.push({
      index: program.index,
      order,
      offset: program.offset,
      vaddr: program.vaddr,
      paddr: program.paddr,
      filesz: program.filesz,
      memsz: program.memsz,
      align: program.align,
      flags,
      perms,
      congruent,
      pageCount,
      filePageCount: filePages.length,
      anonPageCount: anonPages.length,
      zeroFillBytes,
      runtimeStart,
      runtimeEnd,
      mapStart,
      mapEnd,
      fileStart: alignDown(program.offset, PAGE_SIZE),
      tailZeroSize,
      mappingId,
      sectionNames: sectionsByLoad.get(program.index) ?? [],
    });

    mappings.push({
      id: mappingId,
      kind: 'load',
      label: `LOAD[${program.index}]`,
      shortLabel: `LOAD[${program.index}]`,
      start: mapStart,
      end: mapEnd,
      perms,
      pfFlags: flags,
      offset: alignDown(program.offset, PAGE_SIZE),
      segmentIndex: program.index,
      loadOrder: order,
      pVaddr: program.vaddr,
      pOffset: program.offset,
      pFilesz: program.filesz,
      pMemsz: program.memsz,
      pAlign: program.align,
      filePages,
      anonPages,
      tailZeroSize,
      pteWritable: writable,
      pteNx: !executable,
      simulated: false,
      severity: writable && executable ? 'rwx' : 'normal',
      note: `运行时 VMA ${hexPad(mapStart, 12)}–${hexPad(mapEnd, 12)}；文件页 ${filePages.length} 个${
        anonPages.length ? `，零填充页 ${anonPages.length} 个` : ''
      }`,
    });
    order += 1;
  }

  return { loads, mappings };
}

function buildSectionsLens(
  elf: ParsedElf,
  loads: LoaderLoad[],
  bias: bigint,
): { sections: SectionLensEntry[]; sectionsByLoad: Map<number, string[]> } {
  const sectionsByLoad = new Map<number, string[]>();

  // First pass: attribute every SHF_ALLOC section to the containing PT_LOAD (by real p_vaddr/memsz).
  const withSegment = elf.sections
    .filter((section) => section.index !== 0)
    .map((section) => {
      const alloc = (section.flags & 0x2n) !== 0n;
      let segmentIndex: number | null = null;
      if (alloc && section.size > 0n) {
        const start = section.addr;
        const end = section.addr + section.size;
        const exact = loads.find(
          (load) => start >= load.vaddr && end <= load.vaddr + load.memsz,
        );
        const loose =
          exact ?? loads.find((load) => start >= load.vaddr && start < load.vaddr + load.memsz);
        if (loose) segmentIndex = loose.index;
      }
      if (segmentIndex !== null) {
        const list = sectionsByLoad.get(segmentIndex) ?? [];
        list.push(section.name ?? `section[${section.index}]`);
        sectionsByLoad.set(segmentIndex, list);
      }
      return { section, alloc, segmentIndex };
    });

  const sections: SectionLensEntry[] = withSegment.map(({ section, alloc, segmentIndex }) => ({
    index: section.index,
    name: section.name ?? `section[${section.index}]`,
    addr: section.addr,
    size: section.size,
    offset: section.offset,
    type: section.type,
    nobits: section.type === 8,
    alloc,
    category: classifySection(section as ElfSectionHeader),
    segmentIndex,
    runtimeStart: alloc && segmentIndex !== null ? bias + section.addr : null,
    runtimeEnd:
      alloc && segmentIndex !== null ? bias + section.addr + section.size : null,
  }));

  return { sections, sectionsByLoad };
}

export function buildLoaderLayout(
  artifact: LoaderArtifact,
  options: LoaderOptions,
): LoaderLayout {
  const { elf } = artifact;
  const aslr = options.aslr;
  const seed = options.seed >>> 0;
  const bases = computeRuntimeBases(elf, aslr, seed);
  const bias = bases.loadBias;
  const isEtDyn = elf.header.type === ET_DYN;
  const isDynamic = hasInterpHeader(elf);
  const df1Pie = hasDynamicFlagPie(elf);
  const isPie = isEtDyn && isDynamic;
  const elfTypeName = isEtDyn ? 'ET_DYN' : elf.header.type === ET_EXEC ? 'ET_EXEC' : `e_type=${elf.header.type}`;

  const mappingIdOf = (index: number) => `load-${index}`;
  // First build loads with placeholder section names, then attribute sections and patch names.
  const firstPass = computeLoaderLoads(elf, bias, mappingIdOf, new Map());
  const { sections, sectionsByLoad } = buildSectionsLens(elf, firstPass.loads, bias);
  const loads = firstPass.loads.map((load) => ({
    ...load,
    sectionNames: sectionsByLoad.get(load.index) ?? [],
  }));
  const loadMappings = firstPass.mappings.map((mapping) => ({
    ...mapping,
    filePath: artifact.path,
    label: `${artifact.path} · ${mapping.shortLabel}`,
  }));

  const interpPath = artifact.interp ?? readInterpString(elf, artifact.bytes);
  const interp =
    isDynamic && interpPath
      ? {
          path: interpPath,
          base: bases.interpBase,
          start: bases.interpBase,
          end: bases.interpBase + INTERP_SIM_SIZE,
          entrySim: bases.interpBase + INTERP_SIM_ENTRY_OFFSET,
          rtldFiniSim: bases.interpBase + INTERP_SIM_RTLD_FINI_OFFSET,
          mappingId: 'interp',
        }
      : undefined;

  const vdso = {
    start: bases.vdsoBase,
    end: bases.vdsoBase + VDSO_SIM_SIZE,
    mappingId: 'vdso',
  };

  const { stack, auxv } = buildStackLayout(artifact, {
    bias,
    interpBase: interp?.base ?? 0n,
    vdsoStart: vdso.start,
    stackTop: bases.stackTop,
    randomBytes: bases.randomBytes,
  });

  const gnuStack = elf.programHeaders.find((program) => program.type === PT_GNU_STACK);
  const stackHasGnuStack = gnuStack !== undefined;
  const stackExecutable = gnuStack ? (gnuStack.flags & 1) !== 0 : false;
  const stackPerms = stackExecutable ? 'rwxp' : 'rw-p';
  const stackPfFlags = 6 | (stackExecutable ? 1 : 0);

  const extraMappings: LoaderMapping[] = [];
  if (interp) {
    extraMappings.push({
      id: 'interp',
      kind: 'interp',
      label: interp.path,
      shortLabel: 'ld.so',
      start: interp.start,
      end: interp.end,
      perms: 'r-xp',
      pfFlags: 5,
      offset: 0n,
      filePath: interp.path,
      filePages: [],
      anonPages: [],
      tailZeroSize: 0n,
      pteWritable: false,
      pteNx: false,
      simulated: true,
      severity: 'normal',
      note: `解释器映射（大小 ${hexPad(INTERP_SIM_SIZE)}、权限与基址为教学示意；真实 ld.so 由内核按自身 PT_LOAD 映射）`,
    });
  }

  extraMappings.push({
    id: 'vdso',
    kind: 'vdso',
    label: '[vdso]',
    shortLabel: 'vdso',
    start: vdso.start,
    end: vdso.end,
    perms: 'r-xp',
    pfFlags: 5,
    offset: 0n,
    filePath: '[vdso]',
    filePages: [],
    anonPages: [],
    tailZeroSize: 0n,
    pteWritable: false,
    pteNx: false,
    simulated: true,
    severity: 'normal',
    note: '内核提供的 vDSO 代码页（大小与地址为教学示意）',
  });

  extraMappings.push({
    id: 'stack',
    kind: 'stack',
    label: '[stack]',
    shortLabel: 'stack',
    start: stack.start,
    end: stack.end,
    perms: stackPerms,
    pfFlags: stackPfFlags,
    offset: 0n,
    filePath: '[stack]',
    filePages: [],
    anonPages: [...stack.pages],
    tailZeroSize: 0n,
    pteWritable: true,
    pteNx: !stackExecutable,
    simulated: true,
    severity: 'normal',
    note: stackHasGnuStack
      ? `初始栈（2 页示意）；PT_GNU_STACK flags=${gnuStack?.flags} → ${stackPerms}`
      : '初始栈（2 页示意）；缺少 PT_GNU_STACK：本模型按 NX 栈显示，真实内核在部分架构上可能按可执行栈处理',
  });

  const mappings = sortByAddress([...loadMappings, ...extraMappings]);

  const entryLoad =
    loads.find(
      (load) =>
        elf.header.entry >= load.vaddr && elf.header.entry < load.vaddr + load.filesz,
    ) ?? loads.find((load) => elf.header.entry >= load.vaddr && elf.header.entry < load.vaddr + load.memsz);
  if (!entryLoad) {
    throw new Error(`${artifact.path}: e_entry ${hexPad(elf.header.entry)} 不在任何 PT_LOAD 内`);
  }
  const entryVa = bias + elf.header.entry;
  const entrySymbol =
    artifact.entrySymbol ?? findEntrySymbol(elf) ?? `e_entry(${hexPad(elf.header.entry)})`;

  const registersAtEntry = {
    rip: entryVa,
    rsp: stack.rsp,
    rdx: interp ? interp.rtldFiniSim : 0n,
  };

  const programHeaders: ProgramHeaderInfo[] = elf.programHeaders.map((program) => {
    const role = roleOfProgramHeader(program.type);
    const typeName = programTypeLabel(program.type);
    let valueText: string | undefined;
    let runtimeRange: { start: bigint; end: bigint } | undefined;

    if (role === 'interp') {
      valueText = interpPath;
      if (program.memsz > 0n) {
        runtimeRange = { start: bias + program.vaddr, end: bias + program.vaddr + program.memsz };
      }
    } else if (role === 'load') {
      const mapping = mappings.find((candidate) => candidate.segmentIndex === program.index);
      if (mapping) runtimeRange = { start: mapping.start, end: mapping.end };
    } else if (role === 'gnu-stack') {
      valueText = `${formatPerms(program.flags)}（flags=${program.flags}）`;
    } else if (role === 'gnu-relro') {
      runtimeRange = {
        start: bias + program.vaddr,
        end: bias + program.vaddr + program.memsz,
      };
    } else if (program.memsz > 0n) {
      runtimeRange = { start: bias + program.vaddr, end: bias + program.vaddr + program.memsz };
    }

    return {
      index: program.index,
      type: program.type,
      typeName,
      role,
      flags: program.flags,
      perms: formatPerms(program.flags),
      offset: program.offset,
      vaddr: program.vaddr,
      paddr: program.paddr,
      filesz: program.filesz,
      memsz: program.memsz,
      align: program.align,
      ...(runtimeRange ? { runtimeRange } : {}),
      explanation: explainProgramHeader(program, role, valueText),
      ...(valueText ? { valueText } : {}),
    };
  });

  return {
    artifactId: artifact.id,
    path: artifact.path,
    programName: basename(artifact.path),
    elfType: elf.header.type,
    elfTypeName,
    isEtDyn,
    isPie,
    isDynamic,
    df1Pie,
    realEntry: elf.header.entry,
    realPhnum: elf.header.phnum,
    realPhentsize: elf.header.phentsize,
    realPhoff: elf.header.phoff,
    entrySymbol,
    bases,
    loadBias: bias,
    ...(interp ? { interp } : {}),
    vdso,
    stack,
    auxv,
    mappings,
    loads,
    sections,
    programHeaders,
    entry: {
      va: entryVa,
      pageVa: alignDown(entryVa, PAGE_SIZE),
      pageOffset: entryVa & PAGE_MASK,
      symbol: entrySymbol,
      loadIndex: entryLoad.index,
      mappingId: entryLoad.mappingId,
      fileOffset: entryLoad.offset + (elf.header.entry - entryLoad.vaddr),
      ...(artifact.entryInstr ? { firstInstr: artifact.entryInstr } : {}),
      ...(artifact.nextInstr ? { nextInstr: artifact.nextInstr } : {}),
      firstInstrSize: artifact.entryInstr?.length ?? 4,
    },
    registersAtEntry,
    stackHasGnuStack,
    stackExecutable,
  };
}

/* ------------------------------------------------------------------ */
/* Page tables, TLB and physical frames (teaching simulation)          */
/* ------------------------------------------------------------------ */

export type PteFlags = {
  writable: boolean;
  user: boolean;
  nx: boolean;
};

export type TableLevel = 'PML4' | 'PDPT' | 'PD' | 'PT';

export const TABLE_LEVELS: TableLevel[] = ['PML4', 'PDPT', 'PD', 'PT'];

export type BranchEntry = {
  kind: 'branch';
  index: number;
  child: TableNode;
};

export type LeafPte = {
  kind: 'leaf';
  index: number;
  frameIndex: number;
  physBase: bigint;
  flags: PteFlags;
};

export type TableEntry = BranchEntry | LeafPte;

export type TableNode = {
  level: TableLevel;
  /** Teaching physical address of this 4 KiB table page. */
  physBase: bigint;
  entries: TableEntry[];
};

export type PhysicalFrame = {
  index: number;
  physBase: bigint;
  pageVa: bigint;
  label: string;
  source: 'file' | 'zero' | 'stack';
  flags: PteFlags;
};

export type TlbEntry = {
  pageVa: bigint;
  frameIndex: number;
  framePhysBase: bigint;
  flags: PteFlags;
  uses: number;
};

export type PageState = {
  root: TableNode;
  tlb: TlbEntry[];
  frames: PhysicalFrame[];
  nextTablePhys: bigint;
  nextFrameIndex: number;
};

export type WalkStep = {
  level: TableLevel;
  bits: string;
  entryIndex: number;
  tablePhysBase: bigint;
  entryPhysAddr: bigint;
  entry?: TableEntry;
  present: boolean;
  skipped: boolean;
  failedHere: boolean;
  coveredBase: bigint;
  coveredSize: bigint;
};

export type PageWalkResult = {
  va: bigint;
  vpn: bigint;
  pageOffset: bigint;
  canonical: boolean;
  steps: WalkStep[];
  present: boolean;
  failedAt?: TableLevel;
  frameIndex?: number;
  framePhysBase?: bigint;
  physAddr?: bigint;
  perms?: PteFlags;
};

const LEVEL_SHIFT: Record<TableLevel, bigint> = {
  PML4: 39n,
  PDPT: 30n,
  PD: 21n,
  PT: 12n,
};

function levelIndices(va: bigint): Record<TableLevel, number> {
  return {
    PML4: Number((va >> 39n) & 0x1ffn),
    PDPT: Number((va >> 30n) & 0x1ffn),
    PD: Number((va >> 21n) & 0x1ffn),
    PT: Number((va >> 12n) & 0x1ffn),
  };
}

export function createEmptyPageState(): PageState {
  return {
    root: { level: 'PML4', physBase: PHYS_TABLE_BASE, entries: [] },
    tlb: [],
    frames: [],
    nextTablePhys: PHYS_TABLE_BASE + PAGE_SIZE,
    nextFrameIndex: 0,
  };
}

function framePhysBaseOf(index: number): bigint {
  return PHYS_FRAME_BASE + BigInt(index) * PAGE_SIZE;
}

/** Walk the 4-level page table for a virtual address. Never throws; reports the missing level. */
export function walkPageTable(root: TableNode, va: bigint): PageWalkResult {
  const vpn = va >> 12n;
  const pageOffset = va & PAGE_MASK;
  const canonical = va >= 0n && va < USER_CANONICAL_LIMIT;
  const indices = levelIndices(va);

  const steps: WalkStep[] = [];
  let node: TableNode | undefined = root;
  let failedAt: TableLevel | undefined;
  let leaf: LeafPte | undefined;

  for (const level of TABLE_LEVELS) {
    const entryIndex = indices[level];
    const shift = LEVEL_SHIFT[level];
    const coveredBase = (va >> shift) << shift;
    const coveredSize = 1n << shift;
    if (failedAt || !node) {
      steps.push({
        level,
        bits: BITS_PER_LEVEL[level],
        entryIndex,
        tablePhysBase: 0n,
        entryPhysAddr: 0n,
        present: false,
        skipped: true,
        failedHere: false,
        coveredBase,
        coveredSize,
      });
      continue;
    }
    const entry: TableEntry | undefined = node.entries.find(
      (candidate) => candidate.index === entryIndex,
    );
    const step: WalkStep = {
      level,
      bits: BITS_PER_LEVEL[level],
      entryIndex,
      tablePhysBase: node.physBase,
      entryPhysAddr: node.physBase + BigInt(entryIndex) * 8n,
      ...(entry ? { entry } : {}),
      present: entry !== undefined,
      skipped: false,
      failedHere: false,
      coveredBase,
      coveredSize,
    };
    steps.push(step);
    if (!entry) {
      step.failedHere = true;
      failedAt = level;
      node = undefined;
    } else if (entry.kind === 'branch') {
      node = entry.child;
    } else {
      leaf = entry;
      node = undefined;
    }
  }

  const base: PageWalkResult = {
    va,
    vpn,
    pageOffset,
    canonical,
    steps,
    present: canonical && failedAt === undefined && leaf !== undefined,
    ...(failedAt ? { failedAt } : {}),
  };
  if (!base.present || !leaf) return base;
  return {
    ...base,
    frameIndex: leaf.frameIndex,
    framePhysBase: leaf.physBase,
    physAddr: leaf.physBase + pageOffset,
    perms: leaf.flags,
  };
}

type PageMeta = {
  flags: PteFlags;
  label: string;
  source: PhysicalFrame['source'];
};

function installPage(
  state: PageState,
  pageVa: bigint,
  flags: PteFlags,
  meta: { label: string; source: PhysicalFrame['source'] },
): { state: PageState; frame: PhysicalFrame; newTableCount: number } {
  const indices = levelIndices(pageVa);
  const frame: PhysicalFrame = {
    index: state.nextFrameIndex,
    physBase: framePhysBaseOf(state.nextFrameIndex),
    pageVa,
    label: meta.label,
    source: meta.source,
    flags,
  };
  const leaf: LeafPte = {
    kind: 'leaf',
    index: indices.PT,
    frameIndex: frame.index,
    physBase: frame.physBase,
    flags,
  };
  let nextTablePhys = state.nextTablePhys;

  const insert = (node: TableNode, levelIndex: number): TableNode => {
    const level = TABLE_LEVELS[levelIndex];
    const entryIndex = indices[level];
    const without = node.entries.filter((entry) => entry.index !== entryIndex);
    if (level === 'PT') {
      return {
        ...node,
        entries: [...without, leaf].sort((a, b) => a.index - b.index),
      };
    }
    const existing = node.entries.find((entry) => entry.index === entryIndex);
    let child: TableNode;
    if (existing && existing.kind === 'branch') {
      child = existing.child;
    } else {
      child = {
        level: TABLE_LEVELS[levelIndex + 1],
        physBase: nextTablePhys,
        entries: [],
      };
      nextTablePhys += PAGE_SIZE;
    }
    const nextChild = insert(child, levelIndex + 1);
    return {
      ...node,
      entries: [
        ...without,
        { kind: 'branch', index: entryIndex, child: nextChild } as BranchEntry,
      ].sort((a, b) => a.index - b.index),
    };
  };

  const root = insert(state.root, 0);
  return {
    state: {
      root,
      tlb: state.tlb,
      frames: [...state.frames, frame],
      nextTablePhys,
      nextFrameIndex: state.nextFrameIndex + 1,
    },
    frame,
    newTableCount: Number((nextTablePhys - state.nextTablePhys) / PAGE_SIZE),
  };
}

function tlbInsert(tlb: TlbEntry[], pageVa: bigint, leaf: { frameIndex: number; physBase: bigint; flags: PteFlags }): TlbEntry[] {
  const rest = tlb.filter((entry) => entry.pageVa !== pageVa);
  const next: TlbEntry = {
    pageVa,
    frameIndex: leaf.frameIndex,
    framePhysBase: leaf.physBase,
    flags: leaf.flags,
    uses: 1,
  };
  return [...rest, next].slice(-TLB_CAPACITY);
}

function tlbTouch(tlb: TlbEntry[], pageVa: bigint): TlbEntry[] {
  const found = tlb.find((entry) => entry.pageVa === pageVa);
  if (!found) return tlb;
  return [...tlb.filter((entry) => entry.pageVa !== pageVa), { ...found, uses: found.uses + 1 }].slice(
    -TLB_CAPACITY,
  );
}

function sectionNamesInPage(layout: LoaderLayout, pageVa: bigint): string[] {
  return layout.sections
    .filter(
      (section) =>
        section.alloc &&
        section.size > 0n &&
        section.runtimeStart !== null &&
        section.runtimeStart < pageVa + PAGE_SIZE &&
        pageVa < section.runtimeStart + section.size,
    )
    .map((section) => section.name);
}

/** Resolve what a page contains and which PTE permissions it should get. */
export function pageMetaForVa(layout: LoaderLayout, pageVa: bigint): PageMeta | undefined {
  const mapping = layout.mappings.find(
    (candidate) => pageVa >= candidate.start && pageVa < candidate.end,
  );
  if (!mapping) return undefined;
  if (mapping.kind === 'load') {
    const flags: PteFlags = {
      writable: mapping.pteWritable,
      user: true,
      nx: mapping.pteNx,
    };
    const names = sectionNamesInPage(layout, pageVa);
    const nameText =
      names.length > 0
        ? `${names.slice(0, 3).join(' / ')}${names.length > 3 ? ' …' : ''}`
        : mapping.shortLabel;
    if (mapping.anonPages.includes(pageVa)) {
      return { flags, label: `零填充页：${nameText}`, source: 'zero' };
    }
    return { flags, label: `文件页：${nameText}`, source: 'file' };
  }
  if (mapping.kind === 'stack') {
    return {
      flags: { writable: true, user: true, nx: mapping.pteNx },
      label:
        pageVa === alignDown(layout.stack.rsp, PAGE_SIZE)
          ? '初始栈页（argc / argv / auxv）'
          : '初始栈页（栈增长预留）',
      source: 'stack',
    };
  }
  if (mapping.kind === 'interp') {
    return {
      flags: { writable: false, user: true, nx: false },
      label: '解释器页（示意，不建模 ld.so）',
      source: 'file',
    };
  }
  return {
    flags: { writable: false, user: true, nx: false },
    label: 'vDSO 页（示意，不建模）',
    source: 'zero',
  };
}

/* ------------------------------------------------------------------ */
/* Page access simulation (for the page-table lab)                     */
/* ------------------------------------------------------------------ */

export type PageAccessKind = 'exec' | 'read' | 'write';

export type PageAccessOutcome =
  | 'tlb-hit'
  | 'tlb-miss-walk-hit'
  | 'demand-fault'
  | 'protection-fault'
  | 'segfault';

export type PageAccessResult = {
  va: bigint;
  pageVa: bigint;
  access: PageAccessKind;
  outcome: PageAccessOutcome;
  tlbHit: boolean;
  walkBefore: PageWalkResult;
  walkAfter?: PageWalkResult;
  fault?: 'demand' | 'protection' | 'segfault';
  frame?: PhysicalFrame;
  physAddr?: bigint;
  frameIndex?: number;
  flags?: PteFlags;
  state: PageState;
  message: string;
};

export const ACCESS_LABELS: Record<PageAccessKind, string> = {
  exec: '取指',
  read: '读取',
  write: '写入',
};

function permissionDenied(flags: PteFlags, access: PageAccessKind): string | null {
  if (!flags.user) return '页表项未设置 User 位';
  if (access === 'write' && !flags.writable) return '页表项为只读（Writable=0）';
  if (access === 'exec' && flags.nx) return '页表项设置了 NX（禁止取指）';
  return null;
}

/** Simulate one CPU page access: TLB lookup, 4-level walk, demand fault or protection fault. */
export function accessPage(
  state: PageState,
  layout: LoaderLayout,
  va: bigint,
  access: PageAccessKind,
): PageAccessResult {
  const pageVa = alignDown(va, PAGE_SIZE);
  const offset = va & PAGE_MASK;
  const meta = pageMetaForVa(layout, pageVa);
  const walkBefore = walkPageTable(state.root, va);
  const tlbEntry = state.tlb.find((entry) => entry.pageVa === pageVa);

  // 1) TLB hit: translation is reused, but permission checks still apply.
  if (tlbEntry) {
    const denied = permissionDenied(tlbEntry.flags, access);
    if (denied) {
      return {
        va,
        pageVa,
        access,
        outcome: 'protection-fault',
        tlbHit: true,
        walkBefore,
        fault: 'protection',
        flags: tlbEntry.flags,
        state,
        message: `TLB 命中，但权限检查失败：${denied} → #PF 保护错误（P=1）`,
      };
    }
    const nextState = { ...state, tlb: tlbTouch(state.tlb, pageVa) };
    return {
      va,
      pageVa,
      access,
      outcome: 'tlb-hit',
      tlbHit: true,
      walkBefore,
      physAddr: tlbEntry.framePhysBase + offset,
      frameIndex: tlbEntry.frameIndex,
      flags: tlbEntry.flags,
      state: nextState,
      message: `TLB 命中：VPN ${hexPad(walkBefore.vpn)} → 帧 #${tlbEntry.frameIndex}（${hexPad(tlbEntry.framePhysBase, 12)}），物理地址 ${hexPad(
        tlbEntry.framePhysBase + offset,
        12,
      )}；CPU 不访问页表`,
    };
  }

  // 2) No VMA covers this page: a real CPU raises a page fault and the kernel delivers SIGSEGV.
  if (!meta) {
    return {
      va,
      pageVa,
      access,
      outcome: 'segfault',
      tlbHit: false,
      walkBefore,
      fault: 'segfault',
      state,
      message: '没有任何 VMA 覆盖该地址 → 内核无法补页，向进程发送 SIGSEGV（段错误）',
    };
  }

  // 3) TLB miss, but the PTE is already present in the page table.
  if (walkBefore.present && walkBefore.perms && walkBefore.frameIndex !== undefined && walkBefore.framePhysBase !== undefined) {
    const denied = permissionDenied(walkBefore.perms, access);
    if (denied) {
      return {
        va,
        pageVa,
        access,
        outcome: 'protection-fault',
        tlbHit: false,
        walkBefore,
        fault: 'protection',
        flags: walkBefore.perms,
        state,
        message: `TLB 未命中 → 4 级页表走查命中，但权限检查失败：${denied} → #PF 保护错误（P=1）`,
      };
    }
    const nextState = {
      ...state,
      tlb: tlbInsert(state.tlb, pageVa, {
        frameIndex: walkBefore.frameIndex,
        physBase: walkBefore.framePhysBase,
        flags: walkBefore.perms,
      }),
    };
    const physAddr = walkBefore.framePhysBase + offset;
    return {
      va,
      pageVa,
      access,
      outcome: 'tlb-miss-walk-hit',
      tlbHit: false,
      walkBefore,
      walkAfter: walkBefore,
      physAddr,
      frameIndex: walkBefore.frameIndex,
      flags: walkBefore.perms,
      state: nextState,
      message: `TLB 未命中 → 4 级页表走查全部命中（PTE 已存在）→ 回填 TLB → 物理地址 ${hexPad(physAddr, 12)}`,
    };
  }

  // 4) PTE not present: demand paging. The kernel installs page tables + a frame.
  const installed = installPage(state, pageVa, meta.flags, {
    label: meta.label,
    source: meta.source,
  });
  const walkAfter = walkPageTable(installed.state.root, va);
  const denied = permissionDenied(meta.flags, access);
  if (denied) {
    return {
      va,
      pageVa,
      access,
      outcome: 'protection-fault',
      tlbHit: false,
      walkBefore,
      walkAfter,
      fault: 'protection',
      frame: installed.frame,
      flags: meta.flags,
      state: installed.state,
      message: `缺页（P=0）→ 内核装入页面并建立 PTE（权限由真实 PT_LOAD 决定）；重试访问仍触发保护错误：${denied} → #PF（P=1），TLB 未回填`,
    };
  }
  const leaf = walkAfter.steps[3]?.entry;
  if (!leaf || leaf.kind !== 'leaf') {
    // Defensive: installing a page must make the PT entry present.
    return {
      va,
      pageVa,
      access,
      outcome: 'segfault',
      tlbHit: false,
      walkBefore,
      walkAfter,
      fault: 'segfault',
      state: installed.state,
      message: '内部错误：建立 PTE 后仍无法完成页表走查',
    };
  }
  const nextState = {
    ...installed.state,
    tlb: tlbInsert(installed.state.tlb, pageVa, {
      frameIndex: installed.frame.index,
      physBase: installed.frame.physBase,
      flags: leaf.flags,
    }),
  };
  const physAddr = installed.frame.physBase + offset;
  return {
    va,
    pageVa,
    access,
    outcome: 'demand-fault',
    tlbHit: false,
    walkBefore,
    walkAfter,
    fault: 'demand',
    frame: installed.frame,
    physAddr,
    frameIndex: installed.frame.index,
    flags: leaf.flags,
    state: nextState,
    message: `缺页异常（P=0）：TLB 未命中 → 走查在 ${
      walkBefore.failedAt ?? 'PT'
    } 处发现表项不存在 → 内核${
      installed.newTableCount > 0
        ? `补齐 ${installed.newTableCount} 个页表页`
        : '复用已有页表页（只新增一个页表项）'
    }、分配帧 #${installed.frame.index}、写入 PTE → 重试走查 → 回填 TLB → 访问成功`,
  };
}

/* ------------------------------------------------------------------ */
/* Timeline                                                            */
/* ------------------------------------------------------------------ */

export type LoaderPhase =
  | 'validate'
  | 'bias'
  | 'map-load'
  | 'map-interp'
  | 'stack'
  | 'registers'
  | 'fetch'
  | 'walk'
  | 'tlb'
  | 'run';

export type RegisterState = {
  ready: boolean;
  rip: bigint;
  rsp: bigint;
  rdx: bigint;
  ripLabel: string;
  rdxLabel: string;
};

export type AccessTrace =
  | { kind: 'tlb-miss'; va: bigint; pageVa: bigint; walk: PageWalkResult }
  | {
      kind: 'fault-handled';
      va: bigint;
      pageVa: bigint;
      frame: PhysicalFrame;
      walk: PageWalkResult;
      newTableCount: number;
    }
  | {
      kind: 'tlb-fill';
      va: bigint;
      pageVa: bigint;
      walk: PageWalkResult;
      physAddr: bigint;
      frameIndex: number;
    }
  | {
      kind: 'tlb-hit';
      va: bigint;
      pageVa: bigint;
      frameIndex: number;
      physAddr: bigint;
    };

export type LoaderSnapshot = {
  layout: LoaderLayout;
  stepId: string;
  phase: LoaderPhase;
  mappedIds: string[];
  pageState: PageState;
  stackReady: boolean;
  registers: RegisterState;
  faults: number;
  activeMappingIds: string[];
  activePageVa?: bigint;
  walk?: PageWalkResult;
  trace?: AccessTrace;
  fileFocus?: 'header' | 'phdr' | 'interp' | number;
  aslr: boolean;
  seed: number;
};

export type LoaderStep = {
  id: string;
  index: number;
  phase: LoaderPhase;
  phaseLabel: string;
  title: string;
  caption: string;
  snapshot: LoaderSnapshot;
  realRefs: string[];
};

export type TimelineResult = {
  layout: LoaderLayout;
  steps: LoaderStep[];
  finalPageState: PageState;
};

function emptyRegisters(): RegisterState {
  return { ready: false, rip: 0n, rsp: 0n, rdx: 0n, ripLabel: '—', rdxLabel: '—' };
}

function instrText(instr: EntryInstruction | undefined): string {
  if (!instr) return '（未提供 objdump 指令记录，真实字节可从文件读取）';
  return `${instr.bytesHex}  ${instr.mnemonic}`;
}

/**
 * Build the execve → map → stack/auxv → registers → first fetch → page walk → TLB timeline.
 * Program headers, permissions, entry and entry instruction bytes are real ELF facts;
 * load bias, physical frames, page tables, TLB and stack addresses are teaching simulation.
 */
export function buildLoaderTimeline(
  artifact: LoaderArtifact,
  options: LoaderOptions,
): TimelineResult {
  const layout = buildLoaderLayout(artifact, options);
  const { bases, stack, auxv, entry, interp } = layout;

  let pageState = createEmptyPageState();
  const steps: LoaderStep[] = [];
  const mappedIds: string[] = [];

  const emptyReg = emptyRegisters();
  const regMain: RegisterState = {
    ready: true,
    rip: entry.va,
    rsp: stack.rsp,
    rdx: layout.registersAtEntry.rdx,
    ripLabel: layout.isDynamic ? '主程序 e_entry（ld.so 交接后）' : '主程序 e_entry（_start）',
    rdxLabel: layout.isDynamic ? 'rtld_fini（示意）' : '0（静态：无 rtld_fini）',
  };
  const regInterp: RegisterState | undefined = interp
    ? {
        ready: true,
        rip: interp.entrySim,
        rsp: stack.rsp,
        rdx: interp.rtldFiniSim,
        ripLabel: '解释器入口（示意：AT_BASE + 0x2a000）',
        rdxLabel: 'rtld_fini（示意）',
      }
    : undefined;

  const addStep = (
    step: Omit<LoaderStep, 'index' | 'snapshot'> & {
      snapshot: Omit<LoaderSnapshot, 'layout' | 'stepId' | 'aslr' | 'seed'>;
    },
  ) => {
    steps.push({
      ...step,
      index: steps.length,
      snapshot: {
        ...step.snapshot,
        layout,
        stepId: step.id,
        aslr: bases.aslr,
        seed: bases.seed,
      },
    });
  };

  const currentPageState = () => pageState;

  /* 1) execve validation */
  const loadCount = layout.loads.length;
  const otherHeaders = layout.programHeaders.filter((header) => header.type !== PT_LOAD);
  addStep({
    id: 'validate',
    phase: 'validate',
    phaseLabel: 'execve 校验',
    title: 'execve：校验 ELF 头与程序头表',
    caption: `内核读取 ${layout.path}：魔数 7f 45 4c 46 ✓、ELF64 小端、EM_X86_64 ✓。e_type=${layout.elfTypeName}${
      layout.isPie ? '（PIE 可执行文件）' : layout.isDynamic ? '（动态可执行文件，非 PIE）' : '（静态可执行文件）'
    }，e_entry=${hexPad(layout.realEntry)}，e_phoff=${hexPad(layout.realPhoff)}，e_phnum=${layout.realPhnum}（每项 ${layout.realPhentsize} B）。发现 ${loadCount} 个 PT_LOAD 与 ${otherHeaders.length} 个其他程序头${
      layout.isDynamic ? '，其中 PT_INTERP 表示需要先运行解释器' : '，没有 PT_INTERP'
    }。此时还没有创建任何用户映射。`,
    snapshot: {
      phase: 'validate',
      mappedIds: [],
      pageState: currentPageState(),
      stackReady: false,
      registers: emptyReg,
      faults: 0,
      activeMappingIds: [],
      fileFocus: 'header',
    },
    realRefs: [`readelf -h ${layout.path}`, `e_type=${layout.elfTypeName}`, `e_entry=${hexPad(layout.realEntry)}`],
  });

  /* 2) load bias */
  addStep({
    id: 'bias',
    phase: 'bias',
    phaseLabel: '装载偏置',
    title: '决定装载偏置 load_bias',
    caption: layout.isEtDyn
      ? `e_type=ET_DYN → 运行时地址 = load_bias + p_vaddr。${
          bases.aslr
            ? `ASLR 开启（种子 #${bases.seed}）：load_bias = ${hexPad(
                bases.loadBias,
                12,
              )}（按页对齐的教学随机值）`
            : `ASLR 关闭：load_bias = ${hexPad(bases.loadBias, 12)}（固定 PIE 基址）`
        }；解释器基址 AT_BASE = ${interp ? hexPad(interp.base, 12) : '无'}；栈顶 = ${hexPad(
          stack.top,
          12,
        )}。`
      : `e_type=ET_EXEC → load_bias = 0：主程序地址固定为 p_vaddr（无法通过 PIE 随机化主程序）。${
          bases.aslr
            ? 'ASLR 仍会随机化栈、vDSO 与解释器基址（如果有）'
            : 'ASLR 关闭：本页所有基址使用固定教学值'
        }：栈顶 = ${hexPad(stack.top, 12)}${interp ? `，AT_BASE = ${hexPad(interp.base, 12)}` : ''}。`,
    snapshot: {
      phase: 'bias',
      mappedIds: [],
      pageState: currentPageState(),
      stackReady: false,
      registers: emptyReg,
      faults: 0,
      activeMappingIds: [],
      fileFocus: 'phdr',
    },
    realRefs: [`e_type=${layout.elfTypeName}`, `load_bias=${hexPad(bases.loadBias, 12)}（教学模拟）`],
  });

  /* 3) map each PT_LOAD */
  for (const load of layout.loads) {
    mappedIds.push(load.mappingId);
    const zeroText =
      load.zeroFillBytes > 0n
        ? `memsz 超出 filesz 的 ${load.zeroFillBytes.toString(10)} B 为零填充（含 .bss 与对齐间隙）`
        : '没有零填充';
    addStep({
      id: `map-${load.index}`,
      phase: 'map-load',
      phaseLabel: '映射 PT_LOAD',
      title: `映射 LOAD[${load.index}]：${load.perms} → ${hexPad(load.mapStart, 12)}`,
      caption: `p_offset=${hexPad(load.offset)} → 运行时 ${hexPad(load.runtimeStart, 12)}；映射 ${hexPad(
        load.mapStart,
        12,
      )}–${hexPad(load.mapEnd, 12)}（${load.pageCount} 页：文件页 ${load.filePageCount} 个${
        load.anonPageCount ? `、零填充页 ${load.anonPageCount} 个` : ''
      }）。p_filesz=${hexPad(load.filesz)}、p_memsz=${hexPad(load.memsz)}，${zeroText}；权限 ${load.perms}（PF flags=${load.flags}）。对齐同余 p_vaddr ≡ p_offset (mod p_align=${hexPad(
        load.align,
      )}) ${load.congruent ? '✓' : '✗ 不满足，内核可能拒绝映射'}。${
        (load.flags & 7) === 7 ? '注意：该段同时可写且可执行（RWX）！' : ''
      }`,
      snapshot: {
        phase: 'map-load',
        mappedIds: [...mappedIds],
        pageState: currentPageState(),
        stackReady: false,
        registers: emptyReg,
        faults: 0,
        activeMappingIds: [load.mappingId],
        fileFocus: load.index,
      },
      realRefs: [
        `PT_LOAD[${load.index}]`,
        `p_offset=${hexPad(load.offset)} p_vaddr=${hexPad(load.vaddr)}`,
        `p_filesz=${hexPad(load.filesz)} p_memsz=${hexPad(load.memsz)}`,
      ],
    });
  }

  /* 4) map interpreter if PT_INTERP exists */
  if (interp) {
    mappedIds.push('interp');
    addStep({
      id: 'map-interp',
      phase: 'map-interp',
      phaseLabel: '映射解释器',
      title: `PT_INTERP：映射解释器 ${interp.path}`,
      caption: `内核读取 PT_INTERP 字符串 "${interp.path}"，把动态链接器映射到 AT_BASE = ${hexPad(
        interp.base,
        12,
      )}（示意范围 ${hexPad(interp.start, 12)}–${hexPad(interp.end, 12)}，大小 ${hexPad(
        INTERP_SIM_SIZE,
      )}、权限 r-xp）。真实 ld.so 也是 ELF 文件，由内核按它自己的 PT_LOAD 映射；本页没有加载真实 ld.so 字节，所以大小、权限与入口偏移都是教学示意，第 7 章再展开 ld.so 的工作。`,
      snapshot: {
        phase: 'map-interp',
        mappedIds: [...mappedIds],
        pageState: currentPageState(),
        stackReady: false,
        registers: emptyReg,
        faults: 0,
        activeMappingIds: ['interp'],
        fileFocus: 'interp',
      },
      realRefs: [`PT_INTERP`, `AT_BASE=${hexPad(interp.base, 12)}（教学模拟）`],
    });
  }

  /* 5) initial stack + auxv */
  for (const pageVa of stack.pages) {
    const meta = pageMetaForVa(layout, pageVa);
    if (!meta) continue;
    pageState = installPage(pageState, pageVa, meta.flags, {
      label: meta.label,
      source: meta.source,
    }).state;
  }
  mappedIds.push('stack', 'vdso');
  addStep({
    id: 'stack',
    phase: 'stack',
    phaseLabel: '栈与 auxv',
    title: '建立初始栈：argc / argv / envp / auxv',
    caption: `内核创建 2 页初始栈 ${hexPad(stack.start, 12)}–${hexPad(stack.end, 12)}，把 argc/argv 指针、envp 指针、auxv 键值对与字符串（AT_EXECFN、AT_PLATFORM、AT_RANDOM 等）写入栈页。rsp = ${hexPad(
      stack.rsp,
      12,
    )}（16 字节对齐：${stack.rsp % 16n === 0n ? '✓' : '✗'}），指向 argc = ${stack.argv.length}。auxv 中 AT_ENTRY = ${hexPad(entry.va, 12)}、AT_PHDR = ${hexPad(auxv.find((item) => item.type === 3)?.value ?? 0n, 12)}、AT_BASE = ${hexPad(
      auxv.find((item) => item.type === 7)?.value ?? 0n,
      12,
    )}。栈页的 PTE 此时已存在（内核写入了内容），但 TLB 尚为空。`,
    snapshot: {
      phase: 'stack',
      mappedIds: [...mappedIds],
      pageState: currentPageState(),
      stackReady: true,
      registers: emptyReg,
      faults: 0,
      activeMappingIds: ['stack'],
      fileFocus: 'phdr',
    },
    realRefs: ['e_phnum / e_phentsize', 'AT_ENTRY', 'auxv 格式参考 Linux x86-64（地址为教学模拟）'],
  });

  /* 6) registers / interpreter handoff */
  if (layout.isDynamic && interp && regInterp) {
    addStep({
      id: 'registers',
      phase: 'registers',
      phaseLabel: '设置寄存器',
      title: '设置寄存器：先跳到解释器入口',
      caption: `有 PT_INTERP 时，内核不会直接跳到主程序 e_entry，而是先跳到解释器入口：rip = AT_BASE + 0x2a000 = ${hexPad(
        interp.entrySim,
        12,
      )}（偏移为教学示意），rsp = ${hexPad(stack.rsp, 12)}，rdx = rtld_fini（示意，供 ld.so 注册清理函数）。cr3 = ${hexPad(
        pageState.root.physBase,
      )}。接下来 ld.so 读取 PT_DYNAMIC、映射依赖库并完成重定位（第 7 章展开），然后才把控制权交给主程序 e_entry。`,
      snapshot: {
        phase: 'registers',
        mappedIds: [...mappedIds],
        pageState: currentPageState(),
        stackReady: true,
        registers: regInterp,
        faults: 0,
        activeMappingIds: ['interp'],
      },
      realRefs: [`e_entry=${hexPad(layout.realEntry)}`, 'AT_BASE / AT_ENTRY'],
    });

    addStep({
      id: 'handoff',
      phase: 'registers',
      phaseLabel: '解释器交接',
      title: 'ld.so 交接：跳到主程序 e_entry',
      caption: `把第 7 章的重定位过程折叠为一步：ld.so 完成依赖库装载与重定位后，跳到主程序入口 rip = load_bias + e_entry = ${hexPad(
        entry.va,
        12,
      )}（${entry.symbol}）；rdx 仍指向 rtld_fini（示意）。教学简化：这里不追踪 ld.so 自身的页表与缺页，只看主程序 e_entry 所在页第一次被取指。`,
      snapshot: {
        phase: 'registers',
        mappedIds: [...mappedIds],
        pageState: currentPageState(),
        stackReady: true,
        registers: regMain,
        faults: 0,
        activeMappingIds: [entry.mappingId],
        activePageVa: entry.pageVa,
      },
      realRefs: ['e_entry + load_bias', '动态重定位见第 7 章'],
    });
  } else {
    addStep({
      id: 'registers',
      phase: 'registers',
      phaseLabel: '设置寄存器',
      title: '设置寄存器，跳到入口 e_entry',
      caption: `没有 PT_INTERP：内核直接跳到主程序入口 rip = load_bias + e_entry = ${hexPad(
        entry.va,
        12,
      )}（${entry.symbol}），rsp = ${hexPad(stack.rsp, 12)}（指向 argc），rdx = 0（无 rtld_fini），cr3 = ${hexPad(
        pageState.root.physBase,
      )}（教学物理地址）。此时 e_entry 所在页的 PTE 还不存在——下一条取指会触发缺页。`,
      snapshot: {
        phase: 'registers',
        mappedIds: [...mappedIds],
        pageState: currentPageState(),
        stackReady: true,
        registers: regMain,
        faults: 0,
        activeMappingIds: [entry.mappingId],
      },
      realRefs: [`e_entry=${hexPad(layout.realEntry)}`, `load_bias=${hexPad(bases.loadBias, 12)}`],
    });
  }

  /* 7) first fetch → TLB miss → missing page table entry → page fault */
  const walkBefore = walkPageTable(pageState.root, entry.va);
  const failedAt = walkBefore.failedAt ?? 'PT';
  addStep({
    id: 'fetch-fault',
    phase: 'fetch',
    phaseLabel: '第一次取指',
    title: '第一次取指：TLB 未命中 → 页表缺失 → 缺页异常',
    caption: `CPU 用 rip = ${hexPad(entry.va, 12)}（${entry.symbol} + 页内偏移 ${hexPad(
      entry.pageOffset,
    )}）取指：TLB 为空 → 未命中 → 用 cr3 = ${hexPad(
      pageState.root.physBase,
    )} 走 4 级页表，在 ${failedAt} 处发现表项不存在（P=0）→ 触发 #PF 缺页异常（第 1 次）。真实入口指令字节：${instrText(
      entry.firstInstr,
    )}。此时还没有为它分配页表页或物理帧。`,
    snapshot: {
      phase: 'fetch',
      mappedIds: [...mappedIds],
      pageState: currentPageState(),
      stackReady: true,
      registers: regMain,
      faults: 1,
      activeMappingIds: [entry.mappingId],
      activePageVa: entry.pageVa,
      walk: walkBefore,
      trace: { kind: 'tlb-miss', va: entry.va, pageVa: entry.pageVa, walk: walkBefore },
    },
    realRefs: [
      `e_entry=${hexPad(layout.realEntry)}`,
      entry.firstInstr ? `objdump @ ${hexPad(entry.firstInstr.address)}` : 'objdump',
    ],
  });

  /* 8) page-fault handler: build tables + frame + PTE */
  const entryMeta = pageMetaForVa(layout, entry.pageVa);
  if (!entryMeta) throw new Error('入口页不在任何映射内');
  const installed = installPage(pageState, entry.pageVa, entryMeta.flags, {
    label: entryMeta.label,
    source: entryMeta.source,
  });
  pageState = installed.state;
  const walkAfter = walkPageTable(pageState.root, entry.va);
  addStep({
    id: 'walk',
    phase: 'walk',
    phaseLabel: '缺页处理',
    title: '缺页处理：补齐页表并建立 4 级映射',
    caption: `内核缺页处理（教学模拟，不是内核源码逐行回放）：沿 PML4 → PDPT → PD → PT 补齐 ${
      installed.newTableCount
    } 个页表页，分配物理帧 #${installed.frame.index}（${hexPad(
      installed.frame.physBase,
      12,
    )}），把${entryMeta.source === 'file' ? '文件页内容' : '零页'}装入帧并写入 PTE：Present=1、User=1、Writable=${
      entryMeta.flags.writable ? 1 : 0
    }、NX=${entryMeta.flags.nx ? 1 : 0}。现在 4 级走查全部命中：VPN ${hexPad(
      walkAfter.vpn,
    )} → 帧 #${installed.frame.index}，虚拟地址 ${hexPad(entry.va, 12)} → 物理地址 ${hexPad(
      walkAfter.physAddr ?? 0n,
      12,
    )}。TLB 仍为空，需要重试取指后才会回填。`,
    snapshot: {
      phase: 'walk',
      mappedIds: [...mappedIds],
      pageState: currentPageState(),
      stackReady: true,
      registers: regMain,
      faults: 1,
      activeMappingIds: [entry.mappingId],
      activePageVa: entry.pageVa,
      walk: walkAfter,
      trace: {
        kind: 'fault-handled',
        va: entry.va,
        pageVa: entry.pageVa,
        frame: installed.frame,
        walk: walkAfter,
        newTableCount: installed.newTableCount,
      },
    },
    realRefs: [`PT_LOAD[${entry.loadIndex}]`, `p_flags=${layout.loads.find((l) => l.index === entry.loadIndex)?.flags}`],
  });

  /* 9) TLB fill on retry */
  const fillAccess = accessPage(pageState, layout, entry.va, 'exec');
  pageState = fillAccess.state;
  const fillFrameIndex = fillAccess.frameIndex ?? 0;
  addStep({
    id: 'tlb-fill',
    phase: 'tlb',
    phaseLabel: 'TLB 回填',
    title: '重试取指：TLB 未命中 → 走查命中 → 回填 TLB',
    caption: `CPU 重新执行同一取指：TLB 仍未缓存该页 → 再次走查 4 级页表（这次全部 Present）→ 把 VPN ${hexPad(
      fillAccess.walkBefore.vpn,
    )} → 帧 #${fillFrameIndex} 与权限写入 TLB → 取指成功。真实指令字节 ${instrText(
      entry.firstInstr,
    )} 来自文件偏移 ${entry.fileOffset !== null ? hexPad(entry.fileOffset) : '—'}（运行时物理地址 ${hexPad(
      fillAccess.physAddr ?? 0n,
      12,
    )}）。`,
    snapshot: {
      phase: 'tlb',
      mappedIds: [...mappedIds],
      pageState: currentPageState(),
      stackReady: true,
      registers: regMain,
      faults: 1,
      activeMappingIds: [entry.mappingId],
      activePageVa: entry.pageVa,
      walk: fillAccess.walkBefore,
      trace: {
        kind: 'tlb-fill',
        va: entry.va,
        pageVa: entry.pageVa,
        walk: fillAccess.walkAfter ?? fillAccess.walkBefore,
        physAddr: fillAccess.physAddr ?? 0n,
        frameIndex: fillFrameIndex,
      },
    },
    realRefs: [entry.firstInstr ? `入口指令：${entry.firstInstr.mnemonic}` : 'e_entry'],
  });

  /* 10) next fetch on the same page → TLB hit */
  const nextVa = entry.va + BigInt(entry.firstInstrSize);
  const hitAccess = accessPage(pageState, layout, nextVa, 'exec');
  pageState = hitAccess.state;
  const nextOffset = nextVa & PAGE_MASK;
  addStep({
    id: 'tlb-hit',
    phase: 'run',
    phaseLabel: 'TLB 命中',
    title: '后续取指：仍在同一页 → TLB 命中',
    caption: `rip 前进到 ${hexPad(nextVa, 12)}（仍在同一个 4 KiB 页：VPN ${hexPad(
      nextVa >> 12n,
    )} 不变）→ TLB 命中，物理地址 = 帧 #${hitAccess.frameIndex ?? fillFrameIndex} 基址 + 页内偏移 ${hexPad(
      nextOffset,
    )} = ${hexPad(hitAccess.physAddr ?? 0n, 12)}。这次 CPU 根本不访问页表。真实下一条指令：${instrText(
      entry.nextInstr,
    )}。如需看未命中或权限错误，请用下方“页表走查与 TLB 实验室”访问其它页。`,
    snapshot: {
      phase: 'run',
      mappedIds: [...mappedIds],
      pageState: currentPageState(),
      stackReady: true,
      registers: {
        ...regMain,
        rip: nextVa,
        ripLabel: '下一条指令（同页）',
      },
      faults: 1,
      activeMappingIds: [entry.mappingId],
      activePageVa: entry.pageVa,
      walk: hitAccess.walkBefore,
      trace: {
        kind: 'tlb-hit',
        va: nextVa,
        pageVa: entry.pageVa,
        frameIndex: hitAccess.frameIndex ?? fillFrameIndex,
        physAddr: hitAccess.physAddr ?? 0n,
      },
    },
    realRefs: [entry.nextInstr ? `下一条指令：${entry.nextInstr.mnemonic}` : '同页下一条指令'],
  });

  return { layout, steps, finalPageState: pageState };
}

/* ------------------------------------------------------------------ */
/* Page-table lab targets                                              */
/* ------------------------------------------------------------------ */

export type PageLabTargetId = 'entry' | 'rodata' | 'data' | 'stack';

export type PageLabTarget = {
  id: PageLabTargetId;
  label: string;
  shortLabel: string;
  desc: string;
  va: bigint;
  pageVa: bigint;
  mappingId: string;
  defaultAccess: PageAccessKind;
};

export function buildPageLabTargets(layout: LoaderLayout): PageLabTarget[] {
  const targets: PageLabTarget[] = [];
  const usedPages = new Set<string>();

  const addTarget = (target: PageLabTarget) => {
    const key = target.pageVa.toString();
    if (usedPages.has(key)) return;
    usedPages.add(key);
    targets.push(target);
  };

  addTarget({
    id: 'entry',
    shortLabel: 'e_entry 代码页',
    label: `e_entry 代码页 · ${layout.entry.symbol}`,
    desc: `rip = ${hexPad(layout.entry.va, 12)}，属于 LOAD[${layout.entry.loadIndex}]（${hexPad(
      layout.entry.pageVa,
      12,
    )} 页）`,
    va: layout.entry.va,
    pageVa: layout.entry.pageVa,
    mappingId: layout.entry.mappingId,
    defaultAccess: 'exec',
  });

  const alloc = layout.sections.filter(
    (section) => section.alloc && section.size > 0n && section.runtimeStart !== null,
  );
  const rodataSection = alloc.find((section) => section.category === 'rodata');
  if (rodataSection && rodataSection.runtimeStart !== null) {
    const pageVa = alignDown(rodataSection.runtimeStart, PAGE_SIZE);
    const names = sectionNamesInPage(layout, pageVa);
    addTarget({
      id: 'rodata',
      shortLabel: '只读数据页',
      label: `只读数据页 · ${names.slice(0, 3).join(' / ')}`,
      desc: `例如 ${rodataSection.name}（${rodataSection.size.toString(10)} B），PTE 为只读且 NX`,
      va: rodataSection.runtimeStart,
      pageVa,
      mappingId: layout.mappings.find((m) => pageVa >= m.start && pageVa < m.end)?.id ?? '',
      defaultAccess: 'read',
    });
  }

  const dataSection =
    alloc.find((section) => section.name === '.data') ??
    alloc.find((section) => section.category === 'data') ??
    alloc.find((section) => section.category === 'bss');
  if (dataSection && dataSection.runtimeStart !== null) {
    const pageVa = alignDown(dataSection.runtimeStart, PAGE_SIZE);
    const names = sectionNamesInPage(layout, pageVa);
    addTarget({
      id: 'data',
      shortLabel: '数据 / .bss 页',
      label: `可写数据页 · ${names.slice(0, 3).join(' / ')}${names.length > 3 ? ' …' : ''}`,
      desc: `.data${names.includes('.bss') ? ' / .bss（位于文件页尾部，超出 filesz 的字节被零填充）' : ''}；PTE 可写但 NX`,
      va: dataSection.runtimeStart,
      pageVa,
      mappingId: layout.mappings.find((m) => pageVa >= m.start && pageVa < m.end)?.id ?? '',
      defaultAccess: 'write',
    });
  }

  addTarget({
    id: 'stack',
    shortLabel: '初始栈页',
    label: '初始栈页 · rsp（argc / argv / auxv）',
    desc: `rsp = ${hexPad(layout.stack.rsp, 12)}；PTE 已存在（内核写入了初始栈），可写且 NX`,
    va: layout.stack.rsp,
    pageVa: alignDown(layout.stack.rsp, PAGE_SIZE),
    mappingId: 'stack',
    defaultAccess: 'write',
  });

  return targets;
}

/* ------------------------------------------------------------------ */
/* Formatting helpers for the UI                                       */
/* ------------------------------------------------------------------ */

export function formatMappingRange(mapping: LoaderMapping): string {
  return `${hexPad(mapping.start, 12)}–${hexPad(mapping.end, 12)}`;
}

export function formatMapsLine(mapping: LoaderMapping): string {
  const path = mapping.filePath ?? mapping.label;
  const suffix =
    mapping.kind === 'load'
      ? ` (${mapping.shortLabel})`
      : mapping.simulated
        ? '（示意）'
        : '';
  return `${hexPad(mapping.start, 12)}-${hexPad(mapping.end, 12)} ${mapping.perms} ${hexPad(
    mapping.offset,
  )} ${path}${suffix}`;
}

export function mappingKindLabel(kind: MappingKind): string {
  switch (kind) {
    case 'load':
      return 'PT_LOAD';
    case 'interp':
      return '解释器';
    case 'stack':
      return '栈';
    case 'vdso':
      return 'vDSO';
  }
}
