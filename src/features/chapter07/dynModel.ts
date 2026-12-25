import type { ElfSectionHeader, ElfSymbol, ElfSymbolTable, ParsedElf } from '../../core/elf';
import { bytesHex, hexPad } from '../../lib/format';

export const PAGE_SIZE = 0x1000;
export const PT_LOAD = 1;
export const PT_GNU_RELRO = 0x6474e552;

function alignDown(value: number, align: number): number {
  return Math.floor(value / align) * align;
}

function alignUp(value: number, align: number): number {
  return Math.ceil(value / align) * align;
}

function readI32(bytes: Uint8Array, offset: number): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getInt32(offset, true);
}

function readU32(bytes: Uint8Array, offset: number): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getUint32(offset, true);
}

function readU64(bytes: Uint8Array, offset: number): bigint {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return view.getBigUint64(offset, true);
}

/** A parsed ELF together with its raw file bytes (the two inputs of every model here). */
export type DynElfInput = {
  id: string;
  path: string;
  elf: ParsedElf;
  bytes: Uint8Array;
};

export function findSection(elf: ParsedElf, name: string): ElfSectionHeader | undefined {
  return elf.sections.find((section) => section.name === name);
}

/** Map a virtual address inside an allocated section back to its file offset. */
export function vaToFileOffset(elf: ParsedElf, va: number): number | null {
  for (const section of elf.sections) {
    if (section.type === 8 /* SHT_NOBITS */) continue;
    const start = Number(section.addr);
    const size = Number(section.size);
    if (size === 0) continue;
    if (va >= start && va < start + size) {
      return Number(section.offset) + (va - start);
    }
  }
  return null;
}

export function sectionBytes(_elf: ParsedElf, bytes: Uint8Array, section: ElfSectionHeader): Uint8Array {
  const start = Number(section.offset);
  const size = Number(section.size);
  return bytes.subarray(start, start + size);
}

/* ------------------------------------------------------------------ */
/* .dynamic summary                                                    */
/* ------------------------------------------------------------------ */

export type DynamicSummary = {
  needed: string[];
  soname?: string;
  runpath?: string;
  rpath?: string;
  bindNow: boolean;
  bindNowReasons: string[];
  flags: string[];
  flags1: string[];
  pltGot?: number;
  jmprel?: number;
  pltRelSz?: number;
  entries: Array<{
    tagName: string;
    value?: bigint;
    string?: string;
    flagTokens: string[];
    fileOffset: number;
  }>;
};

const TAG_NEEDED = 1;
const TAG_PLTRELSZ = 2;
const TAG_PLTGOT = 3;
const TAG_SONAME = 14;
const TAG_RPATH = 15;
const TAG_JMPREL = 23;
const TAG_BIND_NOW = 24;
const TAG_RUNPATH = 29;
const TAG_FLAGS = 30;
const TAG_FLAGS_1 = 0x6ffffffb;

export function summarizeDynamic(elf: ParsedElf): DynamicSummary {
  const raw = elf.dynamic?.entries ?? [];
  const entries = raw.map((entry) => ({
    tagName: entry.tagName.replace(/^DT_/, ''),
    ...(entry.string !== undefined ? { string: entry.string } : { value: entry.value }),
    flagTokens: entry.flagTokens,
    fileOffset: entry.fileOffset,
  }));
  const needed = raw
    .filter((entry) => entry.tag === TAG_NEEDED)
    .map((entry) => entry.string)
    .filter((value): value is string => value !== undefined);
  const findString = (tag: number) => raw.find((entry) => entry.tag === tag)?.string;
  const flagsEntry = raw.find((entry) => entry.tag === TAG_FLAGS);
  const flags1Entry = raw.find((entry) => entry.tag === TAG_FLAGS_1);
  const flags = flagsEntry?.flagTokens ?? [];
  const flags1 = flags1Entry?.flagTokens ?? [];
  const bindNowReasons: string[] = [];
  if (raw.some((entry) => entry.tag === TAG_BIND_NOW)) bindNowReasons.push('DT_BIND_NOW');
  if (flags.includes('BIND_NOW')) bindNowReasons.push('DT_FLAGS: BIND_NOW');
  if (flags1.includes('NOW')) bindNowReasons.push('DT_FLAGS_1: NOW');
  const valueOf = (tag: number): number | undefined => {
    const entry = raw.find((candidate) => candidate.tag === tag);
    return entry ? Number(entry.value) : undefined;
  };
  const soname = findString(TAG_SONAME);
  const runpath = findString(TAG_RUNPATH);
  const rpath = findString(TAG_RPATH);
  const pltGot = valueOf(TAG_PLTGOT);
  const jmprel = valueOf(TAG_JMPREL);
  const pltRelSz = valueOf(TAG_PLTRELSZ);
  return {
    needed,
    ...(soname !== undefined ? { soname } : {}),
    ...(runpath !== undefined ? { runpath } : {}),
    ...(rpath !== undefined ? { rpath } : {}),
    bindNow: bindNowReasons.length > 0,
    bindNowReasons,
    flags,
    flags1,
    ...(pltGot !== undefined ? { pltGot } : {}),
    ...(jmprel !== undefined ? { jmprel } : {}),
    ...(pltRelSz !== undefined ? { pltRelSz } : {}),
    entries,
  };
}

/* ------------------------------------------------------------------ */
/* Runtime page permissions and RELRO                                  */
/* ------------------------------------------------------------------ */

export type PagePerm = {
  start: number;
  end: number;
  loadIndex: number;
  /** Permissions straight from the PT_LOAD flags (r-xp / rw-p / …). */
  before: string;
  /** Permissions after ld.so applies PT_GNU_RELRO (r--p on RELRO pages). */
  after: string;
  inRelro: boolean;
};

export type RelroInfo = {
  present: boolean;
  /** Raw PT_GNU_RELRO p_vaddr / p_memsz. */
  vaddr?: number;
  memsz?: number;
  rawStart?: number;
  rawEnd?: number;
  /** Page range ld.so passes to mprotect(PROT_READ): both ends aligned down. */
  protectStart?: number;
  protectEnd?: number;
};

export type PagePermResult = {
  pages: PagePerm[];
  relro: RelroInfo;
};

export function formatLoadPerms(flags: number): string {
  return `${flags & 4 ? 'r' : '-'}${flags & 2 ? 'w' : '-'}${flags & 1 ? 'x' : '-'}p`;
}

function removeWrite(perms: string): string {
  return `${perms[0]}${perms[1] === 'w' ? '-' : perms[1]}${perms[2]}p`;
}

export function computePagePerms(elf: ParsedElf): PagePermResult {
  const relroHeader = elf.programHeaders.find((header) => header.type === PT_GNU_RELRO);
  let relro: RelroInfo = { present: false };
  if (relroHeader) {
    const rawStart = Number(relroHeader.vaddr);
    const rawEnd = rawStart + Number(relroHeader.memsz);
    relro = {
      present: true,
      vaddr: rawStart,
      memsz: Number(relroHeader.memsz),
      rawStart,
      rawEnd,
      protectStart: alignDown(rawStart, PAGE_SIZE),
      protectEnd: alignDown(rawEnd, PAGE_SIZE),
    };
  }

  const pages: PagePerm[] = [];
  for (const header of elf.programHeaders) {
    if (header.type !== PT_LOAD || Number(header.memsz) === 0) continue;
    const before = formatLoadPerms(header.flags);
    const start = Number(header.vaddr);
    const end = start + Number(header.memsz);
    for (let page = alignDown(start, PAGE_SIZE); page < alignUp(end, PAGE_SIZE); page += PAGE_SIZE) {
      const inRelro =
        relro.present &&
        relro.protectStart !== undefined &&
        relro.protectEnd !== undefined &&
        page >= relro.protectStart &&
        page + PAGE_SIZE <= relro.protectEnd &&
        (header.flags & 2) !== 0;
      pages.push({
        start: page,
        end: page + PAGE_SIZE,
        loadIndex: header.index,
        before,
        after: inRelro ? removeWrite(before) : before,
        inRelro,
      });
    }
  }
  return { pages, relro };
}

export function pagePermFor(pagePerms: PagePermResult, va: number): PagePerm | undefined {
  const page = alignDown(va, PAGE_SIZE);
  return pagePerms.pages.find((candidate) => candidate.start === page);
}

/* ------------------------------------------------------------------ */
/* Dynamic exports and symbol versions                                 */
/* ------------------------------------------------------------------ */

export type ExportInfo = {
  name: string;
  displayName: string;
  valueOffset: number;
  size: number;
  version?: string;
  type: number;
  bind: number;
};

export function findDynsym(elf: ParsedElf): ElfSymbolTable | undefined {
  return elf.symbolTables.find((table) => table.kind === 'dynsym');
}

export function extractDynExports(elf: ParsedElf): Record<string, ExportInfo> {
  const dynsym = findDynsym(elf);
  const result: Record<string, ExportInfo> = {};
  if (!dynsym) return result;
  for (const symbol of dynsym.entries) {
    if (symbol.index === 0) continue;
    if (symbol.shndx === 0) continue;
    if (symbol.bind !== 1 && symbol.bind !== 2 && symbol.bind !== 10) continue;
    if (symbol.type === 3 || symbol.type === 4) continue;
    if (result[symbol.name]) continue;
    result[symbol.name] = {
      name: symbol.name,
      displayName: symbol.displayName,
      valueOffset: Number(symbol.value),
      size: Number(symbol.size),
      ...(symbol.version ? { version: symbol.version.name } : {}),
      type: symbol.type,
      bind: symbol.bind,
    };
  }
  return result;
}

export type VersionNeedRecord = { file: string; versions: string[] };
export type VersionDefRecord = { index: number; flags: number; isBase: boolean; names: string[] };

export function versionNeeds(elf: ParsedElf): VersionNeedRecord[] {
  const entries = elf.versions.verneed?.entries ?? [];
  return entries.map((entry) => ({
    file: entry.file,
    versions: entry.entries.map((version) => version.name),
  }));
}

export function versionDefs(elf: ParsedElf): VersionDefRecord[] {
  const entries = elf.versions.verdef?.entries ?? [];
  return entries.map((entry) => ({
    index: entry.index,
    flags: entry.flags,
    isBase: (entry.flags & 1) !== 0,
    names: entry.names,
  }));
}

/** Version node names exported by a library (excluding the VER_FLG_BASE soname node). */
export function exportedVersionNodes(elf: ParsedElf): string[] {
  const nodes: string[] = [];
  for (const def of versionDefs(elf)) {
    if (def.isBase) continue;
    for (const name of def.names) {
      if (!nodes.includes(name)) nodes.push(name);
    }
  }
  return nodes;
}

export function requiredVersionsFor(elf: ParsedElf, fileName: string): string[] {
  const match = versionNeeds(elf).find((need) => need.file === fileName);
  return match ? match.versions : [];
}

export type VersionMatch = {
  status: 'match' | 'missing' | 'unversioned';
  candidateVersions: string[];
  required: string[];
  missing: string[];
};

/** Compare the versions a consumer requires from libgreet.so.1 with a candidate library's VERDEF nodes. */
export function evaluateVersionMatch(required: string[], candidateElf: ParsedElf): VersionMatch {
  const defs = versionDefs(candidateElf);
  const candidateVersions = exportedVersionNodes(candidateElf);
  if (defs.length === 0) {
    return { status: 'unversioned', candidateVersions, required, missing: [] };
  }
  const missing = required.filter((name) => !candidateVersions.includes(name));
  return {
    status: missing.length === 0 ? 'match' : 'missing',
    candidateVersions,
    required,
    missing,
  };
}

export type VersionSymbolRow = {
  index: number;
  name: string;
  displayName: string;
  rawVersion: number;
  versionName: string;
  hidden: boolean;
  kindLabel: 'local' | 'global' | 'verdef' | 'verneed' | 'none';
  defined: boolean;
  valueOffset: number;
};

export function dynVersionRows(elf: ParsedElf): VersionSymbolRow[] {
  const dynsym = findDynsym(elf);
  if (!dynsym) return [];
  const versymEntries = elf.versions.versym?.entries ?? [];
  const rows: VersionSymbolRow[] = [];
  for (const symbol of dynsym.entries) {
    const raw = versymEntries[symbol.index]?.raw ?? 0;
    const index = raw & 0x7fff;
    let versionName = '—';
    let kindLabel: VersionSymbolRow['kindLabel'] = 'none';
    if (symbol.version) {
      versionName = symbol.version.name;
      kindLabel = symbol.version.kind === 'verdef' ? 'verdef' : 'verneed';
    } else if (index === 0) {
      versionName = '*local*';
      kindLabel = 'local';
    } else if (index === 1) {
      versionName = '*global*';
      kindLabel = 'global';
    }
    rows.push({
      index: symbol.index,
      name: symbol.name,
      displayName: symbol.displayName,
      rawVersion: raw,
      versionName,
      hidden: (raw & 0x8000) !== 0,
      kindLabel,
      defined: symbol.shndx !== 0,
      valueOffset: Number(symbol.value),
    });
  }
  return rows;
}

/* ------------------------------------------------------------------ */
/* PLT / GOT model                                                     */
/* ------------------------------------------------------------------ */

export type ResolvedTarget = {
  module: string;
  symbol: string;
  version?: string;
  valueOffset?: number;
  display: string;
  kind: 'sample-library' | 'libc' | 'unknown';
};

export type PltEntry = {
  /** Relocation index inside .rela.plt (also the immediate pushed by the .plt stub). */
  index: number;
  symbolName: string;
  symbolDisplayName: string;
  version?: string;
  relocationTypeName: string;
  relOffset: number;
  relFileOffset: number;
  symbolIndex: number;
  /** .plt.sec stub (CET-style split PLT), if present. */
  pltSecStub?: number;
  pltSecBytes?: Uint8Array;
  /** Classic .plt[i+1] stub that pushes the relocation index and jumps to PLT0. */
  pltPushStub?: number;
  pltPushBytes?: Uint8Array;
  pushImmediate?: number;
  pushTarget?: number;
  gotSlotFileOffset?: number;
  initialGotValue?: bigint;
  initialGotMatchesPltPush?: boolean;
  gotSlotIndex: number;
  resolvedTarget: ResolvedTarget;
  permsBefore: string;
  permsAfter: string;
  page?: number;
  inRelro: boolean;
};

export type ReservedGotSlot = {
  index: 0 | 1 | 2;
  address: number;
  fileValue?: bigint;
  label: string;
  note: string;
  source: '真实 ELF 文件' | '参考实现（装载时由 ld.so 写入）';
};

export type PltModel = {
  bindNow: boolean;
  bindNowReasons: string[];
  plt0?: {
    address: number;
    bytes: Uint8Array;
    pushTarget: number;
    jumpTarget: number;
  };
  entries: PltEntry[];
  reservedGot: ReservedGotSlot[];
  pltGot?: number;
  pltSection?: { name: string; addr: number; size: number; fileOffset: number };
  pltSecSection?: { name: string; addr: number; size: number; fileOffset: number };
  gotSections: Array<{ name: string; addr: number; size: number; fileOffset: number }>;
  decodeWarnings: string[];
};

function sectionInfo(section: ElfSectionHeader) {
  return {
    name: section.name ?? `section[${section.index}]`,
    addr: Number(section.addr),
    size: Number(section.size),
    fileOffset: Number(section.offset),
  };
}

function resolveTarget(
  symbolName: string,
  version: string | undefined,
  libExports: Record<string, ExportInfo>,
  libModule: string,
): ResolvedTarget {
  const exported = libExports[symbolName];
  if (exported && (!version || !exported.version || exported.version === version)) {
    return {
      module: libModule,
      symbol: symbolName,
      ...(version ? { version } : {}),
      valueOffset: exported.valueOffset,
      display: `${libModule}!${symbolName} (base + ${hexPad(exported.valueOffset)})`,
      kind: 'sample-library',
    };
  }
  if (version?.startsWith('GLIBC_')) {
    return {
      module: 'libc.so.6',
      symbol: symbolName,
      version,
      display: `libc.so.6!${symbolName}@${version}（运行时地址，示意）`,
      kind: 'libc',
    };
  }
  return {
    module: '未知共享库',
    symbol: symbolName,
    ...(version ? { version } : {}),
    display: `${symbolName}${version ? `@${version}` : ''}（运行时地址，示意）`,
    kind: 'unknown',
  };
}

export type BuildPltModelOptions = {
  /** Real exported symbols of the dependency library (libgreet.so.1), keyed by symbol name. */
  libExports?: Record<string, ExportInfo>;
  libModule?: string;
};

export function buildPltModel(
  elf: ParsedElf,
  bytes: Uint8Array,
  options: BuildPltModelOptions = {},
): PltModel {
  const libExports = options.libExports ?? {};
  const libModule = options.libModule ?? 'libgreet.so.1';
  const dynamic = summarizeDynamic(elf);
  const perms = computePagePerms(elf);
  const warnings: string[] = [];
  const pltGot = dynamic.pltGot;

  const pltSection = findSection(elf, '.plt');
  const pltSecSection = findSection(elf, '.plt.sec');
  const gotSection = findSection(elf, '.got');
  const gotPltSection = findSection(elf, '.got.plt');
  const gotSections = [gotSection, gotPltSection]
    .filter((section): section is ElfSectionHeader => section !== undefined)
    .map(sectionInfo);

  let plt0: PltModel['plt0'];
  const pltPushByIndex = new Map<number, { va: number; bytes: Uint8Array; target: number }>();
  if (!pltSection) {
    warnings.push('没有 .plt 段');
  } else {
    const raw = sectionBytes(elf, bytes, pltSection);
    const base = Number(pltSection.addr);
    if (raw.length < 16) {
      warnings.push('.plt 段小于 16 字节，无法解析 PLT0');
    } else if (raw[0] === 0xff && raw[1] === 0x35 && raw[6] === 0xff && raw[7] === 0x25) {
      const pushRel = readI32(raw, 2);
      const jumpRel = readI32(raw, 8);
      plt0 = {
        address: base,
        bytes: raw.subarray(0, 16),
        pushTarget: base + 6 + pushRel,
        jumpTarget: base + 12 + jumpRel,
      };
      for (let offset = 16, index = 0; offset + 16 <= raw.length; offset += 16, index += 1) {
        if (raw[offset] === 0xf3 && raw[offset + 1] === 0x0f && raw[offset + 2] === 0x1e && raw[offset + 3] === 0xfa && raw[offset + 4] === 0x68 && raw[offset + 9] === 0xe9) {
          const immediate = readI32(raw, offset + 5);
          const va = base + offset;
          const jumpRel = readI32(raw, offset + 10);
          pltPushByIndex.set(immediate, {
            va,
            bytes: raw.subarray(offset, offset + 16),
            target: va + 14 + jumpRel,
          });
        } else if (raw[offset] === 0x68 && raw[offset + 5] === 0xe9) {
          // Non-CET classic PLT entry (push imm32; jmp rel32).
          const immediate = readI32(raw, offset + 1);
          const va = base + offset;
          const jumpRel = readI32(raw, offset + 6);
          pltPushByIndex.set(immediate, {
            va,
            bytes: raw.subarray(offset, offset + 16),
            target: va + 10 + jumpRel,
          });
        } else {
          warnings.push(`无法识别 .plt 第 ${index + 1} 项（偏移 ${hexPad(offset)}）`);
        }
      }
    } else {
      warnings.push('.plt 首 16 字节不是 push/jmp GOT 的 PLT0 形态');
    }
  }

  const pltSecByTarget = new Map<number, { va: number; bytes: Uint8Array }>();
  if (pltSecSection) {
    const raw = sectionBytes(elf, bytes, pltSecSection);
    const base = Number(pltSecSection.addr);
    for (let offset = 0, index = 0; offset + 16 <= raw.length; offset += 16, index += 1) {
      const va = base + offset;
      const isEndbr = raw[offset] === 0xf3 && raw[offset + 1] === 0x0f && raw[offset + 2] === 0x1e && raw[offset + 3] === 0xfa;
      const isJmp = raw[offset + 4] === 0xff && raw[offset + 5] === 0x25;
      if (!isEndbr && !isJmp) {
        warnings.push(`无法识别 .plt.sec 第 ${index + 1} 项（偏移 ${hexPad(offset)}）`);
        continue;
      }
      const rel = readI32(raw, offset + 6);
      const target = va + 10 + rel;
      const bytesSlice = raw.subarray(offset, offset + 16);
      const existing = pltSecByTarget.get(target);
      if (existing) warnings.push(`.plt.sec 多个桩指向同一 GOT 槽 ${hexPad(target)}`);
      pltSecByTarget.set(target, { va, bytes: bytesSlice });
    }
  }

  const pltRelSection = elf.relocations.find((section) => section.sectionName === '.rela.plt');
  const dynsym = findDynsym(elf);
  const entries: PltEntry[] = [];

  if (!pltRelSection) {
    warnings.push('没有 .rela.plt 重定位节');
  } else {
    for (const relocation of pltRelSection.entries) {
      const relOffset = Number(relocation.offset);
      const relocIndex = relocation.index;
      const symbol: ElfSymbol | undefined = dynsym?.entries[relocation.symbolIndex];
      const symbolName = symbol?.name ?? relocation.symbolName ?? `sym#${relocation.symbolIndex}`;
      const version = symbol?.version?.name;
      const symbolDisplayName =
        symbol?.displayName ??
        relocation.symbolDisplayName ??
        `${symbolName}${version ? `@${version}` : ''}`;
      const pltSec = pltSecByTarget.get(relOffset);
      const pltPush = pltPushByIndex.get(relocIndex);
      const gotSlotFileOffset = vaToFileOffset(elf, relOffset);
      let initialGotValue: bigint | undefined;
      if (gotSlotFileOffset !== null) {
        initialGotValue = readU64(bytes, gotSlotFileOffset);
      } else {
        warnings.push(`找不到 GOT 槽 ${hexPad(relOffset)} 的文件偏移`);
      }
      const perm = pagePermFor(perms, relOffset);
      if (pltGot !== undefined && relOffset !== pltGot + 24 + relocIndex * 8) {
        warnings.push(
          `.rela.plt[${relocIndex}] 的 r_offset ${hexPad(relOffset)} 与 PLTGOT+24+${relocIndex}×8 不一致`,
        );
      }
      if (pltPush && pltPush.target !== plt0?.address) {
        warnings.push(`.plt 第 ${relocIndex + 1} 项的 jmp 目标不是 PLT0`);
      }
      entries.push({
        index: relocIndex,
        symbolName,
        symbolDisplayName,
        ...(version ? { version } : {}),
        relocationTypeName: relocation.typeName,
        relOffset,
        relFileOffset: relocation.fileOffset,
        symbolIndex: relocation.symbolIndex,
        ...(pltSec ? { pltSecStub: pltSec.va, pltSecBytes: pltSec.bytes } : {}),
        ...(pltPush
          ? { pltPushStub: pltPush.va, pltPushBytes: pltPush.bytes, pushImmediate: relocIndex, pushTarget: pltPush.target }
          : {}),
        ...(gotSlotFileOffset !== null ? { gotSlotFileOffset } : {}),
        ...(initialGotValue !== undefined ? { initialGotValue } : {}),
        ...(initialGotValue !== undefined && pltPush
          ? { initialGotMatchesPltPush: initialGotValue === BigInt(pltPush.va) }
          : {}),
        gotSlotIndex: 3 + relocIndex,
        resolvedTarget: resolveTarget(symbolName, version, libExports, libModule),
        permsBefore: perm?.before ?? '—',
        permsAfter: perm?.after ?? '—',
        ...(perm ? { page: perm.start } : {}),
        inRelro: perm?.inRelro ?? false,
      });
    }
  }

  const reservedGot: ReservedGotSlot[] = [];
  if (pltGot !== undefined) {
    const dynamicAddress = elf.dynamic ? Number(elf.dynamic.address) : undefined;
    const fileOffset0 = vaToFileOffset(elf, pltGot);
    const value0 = fileOffset0 !== null ? readU64(bytes, fileOffset0) : undefined;
    const fileOffset1 = vaToFileOffset(elf, pltGot + 8);
    const value1 = fileOffset1 !== null ? readU64(bytes, fileOffset1) : undefined;
    const fileOffset2 = vaToFileOffset(elf, pltGot + 16);
    const value2 = fileOffset2 !== null ? readU64(bytes, fileOffset2) : undefined;
    reservedGot.push({
      index: 0,
      address: pltGot,
      ...(value0 !== undefined ? { fileValue: value0 } : {}),
      label: '_DYNAMIC',
      note:
        dynamicAddress !== undefined && value0 !== undefined && value0 === BigInt(dynamicAddress)
          ? `GOT[0] 指向 .dynamic 段（${hexPad(dynamicAddress)}），与文件字节一致`
          : 'GOT[0] 通常指向 .dynamic 段',
      source: '真实 ELF 文件',
    });
    reservedGot.push({
      index: 1,
      address: pltGot + 8,
      ...(value1 !== undefined ? { fileValue: value1 } : {}),
      label: 'link_map',
      note: '文件里通常为 0；ld.so 装载时写入本方 link_map 指针，供解析器查找符号',
      source: '参考实现（装载时由 ld.so 写入）',
    });
    reservedGot.push({
      index: 2,
      address: pltGot + 16,
      ...(value2 !== undefined ? { fileValue: value2 } : {}),
      label: '_dl_runtime_resolve',
      note: '文件里通常为 0；ld.so 装载时写入解析器入口地址',
      source: '参考实现（装载时由 ld.so 写入）',
    });
  } else {
    warnings.push('动态段缺少 DT_PLTGOT');
  }

  return {
    bindNow: dynamic.bindNow,
    bindNowReasons: dynamic.bindNowReasons,
    ...(plt0 ? { plt0 } : {}),
    entries,
    reservedGot,
    ...(pltGot !== undefined ? { pltGot } : {}),
    ...(pltSection ? { pltSection: sectionInfo(pltSection) } : {}),
    ...(pltSecSection ? { pltSecSection: sectionInfo(pltSecSection) } : {}),
    gotSections,
    decodeWarnings: warnings,
  };
}

/* ------------------------------------------------------------------ */
/* Real call sites (`call stub`) inside .text                          */
/* ------------------------------------------------------------------ */

export type CallSite = {
  address: number;
  fileOffset: number;
  bytesHex: string;
  target: number;
  targetSymbol: string;
};

export function findPltCallSites(
  elf: ParsedElf,
  bytes: Uint8Array,
  entries: PltEntry[],
): CallSite[] {
  const text = findSection(elf, '.text');
  if (!text) return [];
  const stubByTarget = new Map<number, string>();
  for (const entry of entries) {
    if (entry.pltSecStub !== undefined) stubByTarget.set(entry.pltSecStub, entry.symbolName);
  }
  const start = Number(text.offset);
  const size = Number(text.size);
  const base = Number(text.addr);
  const sites: CallSite[] = [];
  for (let offset = 0; offset + 5 <= size; offset += 1) {
    if (bytes[start + offset] !== 0xe8) continue;
    const rel = readI32(bytes, start + offset + 1);
    const target = base + offset + 5 + rel;
    const symbol = stubByTarget.get(target);
    if (!symbol) continue;
    sites.push({
      address: base + offset,
      fileOffset: start + offset,
      bytesHex: bytesHex(bytes.subarray(start + offset, start + offset + 5)),
      target,
      targetSymbol: symbol,
    });
  }
  return sites;
}

/** Read a 32-bit immediate of a `push imm32` inside .plt (used by tests and the byte panel). */
export function readPltPushImmediate(bytes: Uint8Array, offsetInPlt: number): number {
  return readU32(bytes, offsetInPlt + 5);
}

/* ------------------------------------------------------------------ */
/* PLT/GOT call-flow timeline                                          */
/* ------------------------------------------------------------------ */

export type PltStepKind =
  | 'now-load'
  | 'relro-protect'
  | 'call'
  | 'plt-sec'
  | 'got-jump'
  | 'plt-push'
  | 'plt0'
  | 'resolve'
  | 'write-got'
  | 'enter-lib'
  | 'return'
  | 'got-direct'
  | 'second-direct';

export type PltNodeId = 'loader' | 'main' | 'pltsec' | 'got' | 'plt' | 'plt0' | 'resolver' | 'lib' | 'relro';

export type StepLayer = '真实 ELF 字节' | '参考实现' | '教学模拟';

export type PltTimelineStep = {
  id: PltStepKind;
  title: string;
  caption: string;
  layer: StepLayer;
  activeNode?: PltNodeId;
  activeEdges: string[];
  gotWrites?: Array<{ slotIndex: number; text: string }>;
  activeSlotIndex?: number;
  log?: string[];
};

export type PltTimeline = {
  entryIndex: number;
  steps: PltTimelineStep[];
  initialGot: Record<number, string>;
  initialGotOverrides: Record<number, string>;
  callSite?: CallSite;
};

export type PltTimelineOptions = {
  symbol: string;
  call: 'first' | 'second';
  callSites: CallSite[];
  binaryLabel: string;
};

function hexValue(value: bigint | number | undefined): string {
  if (value === undefined) return '—';
  return hexPad(value, 8);
}

export function gotFileValues(model: PltModel): Record<number, string> {
  const values: Record<number, string> = {};
  for (const reserved of model.reservedGot) {
    values[reserved.index] = hexValue(reserved.fileValue);
  }
  for (const entry of model.entries) {
    values[entry.gotSlotIndex] = hexValue(entry.initialGotValue);
  }
  return values;
}

type RelroForModel = {
  rawStart: number;
  rawEnd: number;
  memsz: number;
  protectStart: number;
  protectEnd: number;
};

/**
 * Build the PLT/GOT call-flow timeline. All instruction bytes, GOT initial
 * values, relocation entries and symbol offsets come from the real ELF;
 * runtime GOT values, resolver internals and the hypothetical second call are
 * explicitly labelled 参考实现 / 教学模拟 in each step.
 */
export function buildPltTimeline(
  elf: ParsedElf,
  model: PltModel,
  options: PltTimelineOptions,
): PltTimeline {
  const permResult = computePagePerms(elf);
  const { relro } = permResult;
  const relroInfo: RelroForModel | undefined =
    relro.present &&
    relro.rawStart !== undefined &&
    relro.rawEnd !== undefined &&
    relro.memsz !== undefined &&
    relro.protectStart !== undefined &&
    relro.protectEnd !== undefined
      ? {
          rawStart: relro.rawStart,
          rawEnd: relro.rawEnd,
          memsz: relro.memsz,
          protectStart: relro.protectStart,
          protectEnd: relro.protectEnd,
        }
      : undefined;
  return buildPltTimelineCore(model, options, relroInfo);
}

function buildPltTimelineCore(
  model: PltModel,
  options: PltTimelineOptions,
  relro: RelroForModel | undefined,
): PltTimeline {
  const initialGot = gotFileValues(model);
  const initialGotOverrides: Record<number, string> = {};
  const entry = model.entries.find((candidate) => candidate.symbolName === options.symbol) ?? model.entries[0];
  if (!entry) {
    return { entryIndex: -1, steps: [], initialGot, initialGotOverrides };
  }

  const callSite =
    options.callSites.find((site) => site.targetSymbol === entry.symbolName) ??
    options.callSites.find((site) => site.target === entry.pltSecStub);
  const steps: PltTimelineStep[] = [];
  const callText = callSite
    ? `${callSite.bytesHex}（位于 ${hexPad(callSite.address)}，call ${hexPad(callSite.target)}）`
    : '（未在 .text 中找到 call 该桩的指令）';
  const slotHex = hexPad(entry.relOffset);
  const initialText = hexValue(entry.initialGotValue);
  const targetText = entry.resolvedTarget.display;
  const secondCall = options.call === 'second';

  if (model.bindNow) {
    steps.push({
      id: 'now-load',
      title: '装载时（main 之前）：BIND_NOW 一次解析全部 .rela.plt',
      caption: `${model.bindNowReasons.join(' + ')} 让 ld.so 在进入 main 前处理全部 ${model.entries.length} 个 JUMP_SLOT 重定位。${slotHex} 在文件里的真实初值 ${initialText}（指向 .plt 推索引桩）会被运行时地址覆盖；下面的目标地址是用真实符号偏移表示的参考实现，不是某次运行的固定地址。`,
      layer: '参考实现',
      activeNode: 'got',
      activeEdges: ['loader->got'],
      gotWrites: model.entries.map((candidate) => ({
        slotIndex: candidate.gotSlotIndex,
        text: candidate.resolvedTarget.display,
      })),
      activeSlotIndex: entry.gotSlotIndex,
      log: model.entries.map(
        (candidate) =>
          `.rela.plt[${candidate.index}] ${candidate.relocationTypeName} ${candidate.symbolDisplayName} @ ${hexPad(candidate.relOffset)} → ${candidate.resolvedTarget.display}`,
      ),
    });
  }

  if (relro) {
    const permPage = entry.page !== undefined ? hexPad(entry.page) : '—';
    steps.push({
      id: 'relro-protect',
      title: '装载时：ld.so 用 mprotect 保护 RELRO 页面',
      caption: model.bindNow
        ? `PT_GNU_RELRO 覆盖 [${hexPad(relro.rawStart)}, ${hexPad(relro.rawEnd)})（真实程序头），mprotect 把页 [${hexPad(relro.protectStart)}, ${hexPad(relro.protectEnd)}) 设为 r--p。full RELRO：GOT 槽 ${slotHex} 位于页 ${permPage}，绑定完成后权限为 ${entry.permsAfter}；解析必须在 mprotect 之前完成。`
        : `PT_GNU_RELRO 覆盖 [${hexPad(relro.rawStart)}, ${hexPad(relro.rawEnd)})（真实程序头），mprotect 把页 [${hexPad(relro.protectStart)}, ${hexPad(relro.protectEnd)}) 设为 r--p。partial RELRO：GOT 槽 ${slotHex} 位于页 ${permPage}，权限保持 ${entry.permsAfter}${entry.permsAfter.includes('w') ? '，所以惰性绑定还能回填它' : ''}。`,
      layer: '参考实现',
      activeNode: 'relro',
      activeEdges: ['loader->relro'],
      activeSlotIndex: entry.gotSlotIndex,
      log: [
        `PT_GNU_RELRO: vaddr=${hexPad(relro.rawStart)} memsz=${hexPad(relro.memsz)} → mprotect(${hexPad(relro.protectStart)}, ${relro.protectEnd - relro.protectStart}, PROT_READ)`,
        `GOT 槽 ${slotHex} 页面权限：${entry.permsBefore} → ${entry.permsAfter}`,
      ],
    });
  }

  if (!model.bindNow && secondCall) {
    initialGotOverrides[entry.gotSlotIndex] = targetText;
  }

  steps.push({
    id: 'call',
    title: `${secondCall ? '第二次调用' : '第一次调用'}：call 进入 ${entry.symbolName}@plt`,
    caption: secondCall
      ? `仍是 ${entry.symbolName} 的同一 GOT 槽（教学假设：样本只保留一次真实调用点，这里演示再次调用）。${callText} 把返回地址压栈，RIP 指向 ${entry.pltSecStub ? '.plt.sec 桩' : '.plt'}。`
      : `真实机器码 ${callText} 把返回地址压栈，RIP 指向 ${entry.pltSecStub ? `${hexPad(entry.pltSecStub)} <${entry.symbolName}@plt>（.plt.sec 桩）` : '.plt 桩'}。`,
    layer: '真实 ELF 字节',
    activeNode: 'main',
    activeEdges: ['main->pltsec'],
    activeSlotIndex: entry.gotSlotIndex,
  });

  steps.push({
    id: 'plt-sec',
    title: entry.pltSecStub ? '.plt.sec 桩：endbr64 + jmp [GOT 槽]' : '.plt 桩：跳转 GOT',
    caption:
      entry.pltSecStub && entry.pltSecBytes
        ? `真实字节 ${bytesHex(entry.pltSecBytes)} 位于 ${hexPad(entry.pltSecStub)}：endbr64 后执行 jmp QWORD PTR [rip+…]，读取 GOT 槽 ${slotHex}。${model.bindNow || secondCall ? `此时槽里已是 ${targetText}。` : `此时槽里还是文件初值 ${initialText}。`}`
        : `准备跳转到 GOT 槽 ${slotHex}；当前字节不足以识别 .plt.sec 桩。`,
    layer: '真实 ELF 字节',
    activeNode: 'pltsec',
    activeEdges: ['pltsec->got'],
    activeSlotIndex: entry.gotSlotIndex,
  });

  if (model.bindNow || secondCall) {
    steps.push({
      id: 'got-direct',
      title: model.bindNow
        ? 'GOT 已解析：直接跳向目标，不经过 .plt 或解析器'
        : 'GOT 已填好：第二次调用直接过去',
      caption: model.bindNow
        ? `GOT[${slotHex}] 在装载时（BIND_NOW）已写好 ${targetText}，所在页权限 ${entry.permsAfter}。jmp 直接取地址跳转；.plt 的推索引桩虽然还在文件里，但不会再被走到。`
        : `GOT[${slotHex}] 保留上一次解析结果 ${targetText}；这次 jmp 直接取出目标地址，.plt 推索引、PLT0 和 _dl_runtime_resolve 全部跳过。`,
      layer: '参考实现',
      activeNode: 'got',
      activeEdges: ['got->lib'],
      activeSlotIndex: entry.gotSlotIndex,
      log: [`GOT[${slotHex}] = ${targetText}`],
    });
  } else {
    steps.push({
      id: 'got-jump',
      title: `GOT 槽还没填好：${initialText} 指回 .plt 桩`,
      caption: `GOT 槽 ${slotHex} 的真实文件初值是 ${initialText}${entry.pltPushStub !== undefined ? `，等于 .plt 推索引入口 ${hexPad(entry.pltPushStub)}` : ''}。它还不是 ${entry.symbolName} 的运行时地址，所以 CPU 会跳到 .plt 继续。`,
      layer: '真实 ELF 字节',
      activeNode: 'got',
      activeEdges: ['got->plt'],
      activeSlotIndex: entry.gotSlotIndex,
    });

    steps.push({
      id: 'plt-push',
      title: `.plt 推索引桩：push ${entry.index} → jmp PLT0`,
      caption:
        entry.pltPushBytes && entry.pltPushStub !== undefined
          ? `真实字节 ${bytesHex(entry.pltPushBytes)} 位于 ${hexPad(entry.pltPushStub)}：push ${entry.index}（把重定位索引压栈），再跳回 PLT0 ${entry.pushTarget !== undefined ? hexPad(entry.pushTarget) : ''}。`
          : `把重定位索引 ${entry.index} 压栈后跳回 PLT0。`,
      layer: '真实 ELF 字节',
      activeNode: 'plt',
      activeEdges: ['plt->plt0'],
      activeSlotIndex: entry.gotSlotIndex,
    });

    steps.push({
      id: 'plt0',
      title: 'PLT0：push GOT[1] (link_map) → jmp GOT[2] (_dl_runtime_resolve)',
      caption: model.plt0
        ? `真实字节 ${bytesHex(model.plt0.bytes)} 位于 ${hexPad(model.plt0.address)}：push [${hexPad(model.plt0.pushTarget)}] 取 link_map，jmp [${hexPad(model.plt0.jumpTarget)}] 进入解析器。文件里 GOT[1]、GOT[2] 都是 0；装载时 ld.so 才写入两个指针（参考实现）。`
        : 'PLT0 把 link_map 压栈并跳到 _dl_runtime_resolve；本样本未解析出 PLT0 字节。',
      layer: '真实 ELF 字节',
      activeNode: 'plt0',
      activeEdges: ['plt0->resolver'],
      activeSlotIndex: entry.gotSlotIndex,
      log: model.plt0
        ? [`PLT0 @ ${hexPad(model.plt0.address)}: push [GOT+8] (${hexPad(model.plt0.pushTarget)}), jmp [GOT+16] (${hexPad(model.plt0.jumpTarget)})`]
        : undefined,
    });

    steps.push({
      id: 'resolve',
      title: `_dl_runtime_resolve（简化）：查 .rela.plt[${entry.index}] 并解析 ${entry.symbolDisplayName}`,
      caption: `解析器用刚压入的索引 ${entry.index} 找到 .rela.plt[${entry.index}]：r_offset=${slotHex}、类型 ${entry.relocationTypeName}、符号 ${entry.symbolDisplayName}。按 link_map 的 DT_NEEDED 顺序查找，在 ${entry.resolvedTarget.module} 中找到${entry.version ? `版本匹配的 ${entry.version} ` : ''}定义${entry.resolvedTarget.valueOffset !== undefined ? `（真实 st_value ${hexPad(entry.resolvedTarget.valueOffset)}）` : ''}。真实 glibc 的 _dl_runtime_resolve 还会保存/恢复大量寄存器并调用 _dl_fixup；这里只保留主线。`,
      layer: '参考实现',
      activeNode: 'resolver',
      activeEdges: ['resolver->got'],
      activeSlotIndex: entry.gotSlotIndex,
      log: [
        `重定位索引 = ${entry.index}（由 .plt 的 push ${entry.index} 传入）`,
        `.rela.plt[${entry.index}] @ ${hexPad(entry.relFileOffset)}: r_offset=${slotHex} type=${entry.relocationTypeName} sym=${entry.symbolIndex} (${entry.symbolDisplayName})`,
        ...(entry.resolvedTarget.valueOffset !== undefined
          ? [`${entry.resolvedTarget.module}.dynsym: ${entry.symbolName}${entry.version ? `@@${entry.version}` : ''} st_value=${hexPad(entry.resolvedTarget.valueOffset)}（真实）`]
          : []),
        `运行时地址 = ${entry.resolvedTarget.module} 装载基址（随机）+ ${entry.resolvedTarget.valueOffset !== undefined ? hexPad(entry.resolvedTarget.valueOffset) : '符号偏移'}（不写死数值）`,
      ],
    });

    steps.push({
      id: 'write-got',
      title: `回填 GOT：把 ${targetText} 写入 ${slotHex}`,
      caption: `解析结果覆盖 GOT 槽原来的 ${initialText}。随后 _dl_runtime_resolve 恢复寄存器并跳到目标（参考实现）；此页权限 ${entry.permsAfter}${entry.permsAfter.includes('w') ? '，所以可写' : ''}。`,
      layer: '参考实现',
      activeNode: 'got',
      activeEdges: ['resolver->lib'],
      gotWrites: [{ slotIndex: entry.gotSlotIndex, text: targetText }],
      activeSlotIndex: entry.gotSlotIndex,
      log: [`write GOT[${slotHex}] = ${targetText}`],
    });
  }

  steps.push({
    id: 'enter-lib',
    title: `进入 ${entry.resolvedTarget.module}!${entry.symbolName}`,
    caption: `函数体来自真实 ${entry.resolvedTarget.module}${entry.resolvedTarget.valueOffset !== undefined ? ` 的 .dynsym（st_value=${hexPad(entry.resolvedTarget.valueOffset)}）` : ''}，运行时地址等于该库基址加符号偏移。${
      entry.symbolName === 'greet'
        ? 'libgreet.so.1 自身以 BIND_NOW 构建：它调用 printf 的 GOT 槽在装载时就已解析，不会在库内再走一次惰性解析。'
        : '函数执行完毕后按正常调用约定返回。'
    }`,
    layer: '参考实现',
    activeNode: 'lib',
    activeEdges: ['got->lib'],
    activeSlotIndex: entry.gotSlotIndex,
  });

  steps.push({
    id: 'return',
    title: '返回调用点，继续执行',
    caption: `GOT[${slotHex}] 保留 ${targetText}。以后再次调用 ${entry.symbolName} 时不需要重新解析；想观察真实的解析日志，可以对照下方 LD_DEBUG=bindings 节选。`,
    layer: '参考实现',
    activeNode: 'main',
    activeEdges: ['lib->main'],
    activeSlotIndex: entry.gotSlotIndex,
  });

  if (!model.bindNow && !secondCall) {
    steps.push({
      id: 'second-direct',
      title: '第二次调用（教学假设）：.plt.sec → GOT → 目标，一步直达',
      caption: `样本的 main 只调用 ${entry.symbolName} 一次，所以这一步是教学假设：同一 GOT 槽再次被调用时，jmp [${slotHex}] 直接取出 ${targetText}，不经过 .plt 推索引、PLT0 或 _dl_runtime_resolve。切换到“第二次调用”可以单独看这条快速路径。`,
      layer: '教学模拟',
      activeNode: 'got',
      activeEdges: ['main->pltsec', 'pltsec->got', 'got->lib'],
      activeSlotIndex: entry.gotSlotIndex,
    });
  }

  return {
    entryIndex: entry.index,
    steps,
    initialGot,
    initialGotOverrides,
    ...(callSite ? { callSite } : {}),
  };
}

/** Replay GOT writes from the timeline up to and including `stepIndex`. */
export function gotStateAtStep(timeline: PltTimeline, stepIndex: number): Record<number, string> {
  const state: Record<number, string> = { ...timeline.initialGot, ...timeline.initialGotOverrides };
  for (let index = 0; index <= stepIndex && index < timeline.steps.length; index += 1) {
    for (const write of timeline.steps[index].gotWrites ?? []) {
      state[write.slotIndex] = write.text;
    }
  }
  return state;
}
