import {
  describeElfType,
  describeMachine,
  describeOsAbi,
  describeProgramHeaderType,
  describeSectionFlags,
  describeSectionType,
  symbolBindName,
  symbolTypeName,
  type ElfDynamicEntry,
  type ParsedElf,
} from '../../core/elf';
import { bytesHex, hexPad } from '../../lib/format';
import {
  dynVersionRows,
  summarizeDynamic,
  versionDefs,
  versionNeeds,
} from '../chapter07/dynModel';
import {
  FAMILY_CATEGORY_LABEL,
  analyzeHardening,
  buildFamilyCards,
  type FamilyCategory,
  type HardeningReport,
} from '../chapter09/secModel';

/* ------------------------------------------------------------------ */
/* Constants & preflight                                               */
/* ------------------------------------------------------------------ */

/** Hard limit for local-only upload analysis. */
export const MAX_UPLOAD_BYTES = 64 * 1024 * 1024;
/** Files larger than this are parsed in a Web Worker (when available). */
export const WORKER_THRESHOLD_BYTES = 1024 * 1024;
export const SUPPORTED_MACHINE = 62; // EM_X86_64

export type UploadRejectCode =
  | 'too-large'
  | 'empty'
  | 'too-short'
  | 'not-elf'
  | 'elf32'
  | 'big-endian'
  | 'other-arch'
  | 'unsupported-class'
  | 'unsupported-data';

export type UploadPreflight =
  | { ok: true; size: number; requiresWorker: boolean }
  | {
      ok: false;
      code: UploadRejectCode;
      title: string;
      message: string;
      hint: string;
      bytesHex?: string;
    };

export function shouldAnalyzeInWorker(size: number): boolean {
  return size > WORKER_THRESHOLD_BYTES;
}

function reject(
  code: UploadRejectCode,
  title: string,
  message: string,
  hint: string,
  bytes?: Uint8Array,
): UploadPreflight {
  return {
    ok: false,
    code,
    title,
    message,
    hint,
    ...(bytes ? { bytesHex: bytesHex(bytes.subarray(0, Math.min(bytes.length, 16))) } : {}),
  };
}

/**
 * Cheap header-level validation before parsing. Returns friendly, structured errors for
 * non-ELF, ELF32, big-endian and non-x86-64 files so the UI can explain the supported scope.
 */
export function preflightElfUpload(bytes: Uint8Array, size: number = bytes.length): UploadPreflight {
  if (size > MAX_UPLOAD_BYTES) {
    return reject(
      'too-large',
      '文件超过 64 MB 上限',
      `所选文件 ${(size / (1024 * 1024)).toFixed(1)} MiB，超过本地解析上限 64 MB。`,
      '浏览器里只做本地解析，超大文件会占用大量内存；可以在本机用 readelf / objdump 继续分析，或换一个更小的 ELF。',
    );
  }
  if (size === 0) {
    return reject('empty', '空文件', '文件长度为 0，没有任何字节可以解析。', '请选择真实的 ELF 文件（前 4 个字节应为 7f 45 4c 46）。');
  }
  if (bytes.length < 4) {
    return reject('too-short', '文件太短', `文件只有 ${bytes.length} 字节，连 4 字节的 ELF 魔数都不够。`, '请确认文件没有在传输或下载过程中被截断。', bytes);
  }
  const magicOk =
    bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46;
  if (!magicOk) {
    return reject(
      'not-elf',
      '不是 ELF 文件',
      `前 4 个字节是 ${bytesHex(bytes.subarray(0, 4))}，而 ELF 魔数必须是 7f 45 4c 46（\\x7fELF）。`,
      '如果这是压缩包、脚本、文本或其它格式，请先解包 / 找到真正的 ELF；也可以在自由探索里选一个内置真实样本。',
      bytes,
    );
  }
  if (bytes.length < 20) {
    return reject(
      'too-short',
      'ELF 头不完整',
      `文件只有 ${bytes.length} 字节；至少要能读到 e_ident 与 e_machine（20 字节），ELF64 头需要 64 字节。`,
      '文件可能被截断。解析器不会崩溃，但需要完整的 ELF 头才能继续。',
      bytes,
    );
  }

  const rawClass = bytes[4];
  if (rawClass === 1) {
    return reject(
      'elf32',
      '这是 ELF32 文件，不在当前支持范围',
      `e_ident[EI_CLASS]=1（ELF32）。本项目的解析器与所有教学模型先支持 ELF64（EI_CLASS=2）。`,
      'ELF32 常见于 32 位 x86 / ARM 程序。你可以在本机运行 `readelf -h <文件>` 查看头字段；本页只接受 Linux x86-64 的 ELF64 小端文件。',
      bytes,
    );
  }
  if (rawClass !== 2) {
    return reject(
      'unsupported-class',
      `未知的 ELF 类别（EI_CLASS=${rawClass}）`,
      'e_ident[EI_CLASS] 只能是 1（ELF32）或 2（ELF64）。',
      '文件可能损坏或不是标准 ELF；请用 `readelf -h <文件>` 核对。',
      bytes,
    );
  }

  const rawData = bytes[5];
  if (rawData === 2) {
    return reject(
      'big-endian',
      '这是大端 ELF，不在当前支持范围',
      'e_ident[EI_DATA]=2（ELFDATA2MSB，大端）。本页只解析小端（ELFDATA2LSB，EI_DATA=1）的 x86-64 ELF。',
      '大端 ELF 常见于 s390x、PowerPC 大端或某些 MIPS / 网络设备固件。可以在本机用 `readelf -h <文件>` 查看；本页只做 x86-64 小端。',
      bytes,
    );
  }
  if (rawData !== 1) {
    return reject(
      'unsupported-data',
      `未知的字节序标记（EI_DATA=${rawData}）`,
      'e_ident[EI_DATA] 只能是 1（小端）或 2（大端）。',
      '文件可能损坏；请用 `readelf -h <文件>` 核对。',
      bytes,
    );
  }

  const machine = bytes[18] | (bytes[19] << 8);
  if (machine !== SUPPORTED_MACHINE) {
    return reject(
      'other-arch',
      `其它架构：${describeMachine(machine)}（e_machine=${machine}）`,
      `本页只支持 x86-64（EM_X86_64=62）。这个文件是 ${describeMachine(machine)}，对应的重定位类型、PLT / TLS 形态与加固启发式都不同。`,
      'Linux AArch64、RISC-V、ARM、MIPS 等 ELF 可以在本机用 `readelf -h -r <文件>` 查看；本教学站的解析与模型聚焦 x86-64。',
      bytes,
    );
  }
  if (bytes.length < 64) {
    return reject(
      'too-short',
      'ELF64 头被截断',
      `ELF64 头需要 64 字节，但文件只有 ${bytes.length} 字节。`,
      '请确认文件完整；解析器对截断输入返回结构化错误，不会让页面崩溃。',
      bytes,
    );
  }

  return { ok: true, size, requiresWorker: shouldAnalyzeInWorker(size) };
}

/* ------------------------------------------------------------------ */
/* Analysis view model (serializable, can be produced in a Worker)     */
/* ------------------------------------------------------------------ */

export type UploadHeaderFact = { label: string; value: string; bytes?: string; note?: string };
export type UploadSectionRow = {
  index: number;
  name: string;
  typeName: string;
  flags: string;
  addr: string;
  offset: string;
  size: string;
  note?: string;
};
export type UploadProgramRow = {
  index: number;
  typeName: string;
  perms: string;
  rawFlags: string;
  offset: string;
  vaddr: string;
  filesz: string;
  memsz: string;
  align: string;
  note?: string;
};
export type UploadSymbolRow = {
  table: 'dynsym' | 'symtab';
  index: number;
  name: string;
  value: string;
  size: string;
  bind: string;
  type: string;
  section: string;
  version?: string;
};
export type UploadRelocationRow = {
  section: string;
  offset: string;
  typeName: string;
  symbol: string;
  addend: string;
};
export type UploadDynamicRow = {
  tag: string;
  value: string;
  flags: string;
};
export type UploadNoteRow = {
  section: string;
  owner: string;
  typeName: string;
  descSize: number;
  descHex: string;
  buildId?: string;
  abi?: string;
  properties?: string[];
};
export type UploadVersionNeed = { file: string; versions: string[] };
export type UploadVersionDef = { index: number; flags: string; base: boolean; names: string[] };

export type UploadAnalysis = {
  fileName: string;
  size: number;
  summary: {
    kind: string;
    classLabel: string;
    byteOrder: string;
    typeName: string;
    machineName: string;
    osabi: string;
    entry: string;
    phoff: string;
    shoff: string;
    phnum: number;
    shnum: number;
    interp?: string;
    needed: string[];
    soname?: string;
    runpath?: string;
    rpath?: string;
    buildId?: string;
    symtabCount: number;
    dynsymCount: number;
    debugCount: number;
    relocCount: number;
    sectionCount: number;
    segmentCount: number;
    hasSectionTable: boolean;
  };
  headerFacts: UploadHeaderFact[];
  headerBytesHex: string[]; // four rows of 16 bytes
  sections: UploadSectionRow[];
  sectionsTotal: number;
  programs: UploadProgramRow[];
  symbols: UploadSymbolRow[];
  symbolsTotal: number;
  relocations: UploadRelocationRow[];
  relocationsTotal: number;
  dynamic?: {
    needed: string[];
    soname?: string;
    runpath?: string;
    rpath?: string;
    bindNow: boolean;
    bindNowReasons: string[];
    entries: UploadDynamicRow[];
  };
  versions: {
    needs: UploadVersionNeed[];
    defs: UploadVersionDef[];
    rowCount: number;
  };
  notes: UploadNoteRow[];
  hardening: HardeningReport;
  family: { category: FamilyCategory; label: string };
  warnings: string[];
};

const SECTION_LIMIT = 200;
const SYMBOL_LIMIT = 240;
const RELOCATION_LIMIT = 220;

function safeHex(value: bigint | number): string {
  return hexPad(value);
}

function sectionIndexLabel(elf: ParsedElf, sectionIndex: number): string {
  if (sectionIndex === 0) return 'UND';
  if (sectionIndex === 0xfff1) return 'ABS';
  if (sectionIndex === 0xfff2) return 'COMMON';
  if (sectionIndex >= 0xff00) return `SHN_0x${sectionIndex.toString(16)}`;
  return elf.sections[sectionIndex]?.name ?? `section[${sectionIndex}]`;
}

function rangeBytesHex(bytes: Uint8Array, offset: number, length: number): string {
  if (offset < 0 || offset >= bytes.length) return '';
  return bytesHex(bytes.subarray(offset, Math.min(bytes.length, offset + length)));
}

function decodeInterp(elf: ParsedElf, bytes: Uint8Array): string | undefined {
  const interp = elf.sections.find((candidate) => candidate.name === '.interp');
  if (!interp) return undefined;
  const raw = bytes.subarray(Number(interp.offset), Number(interp.offset) + Number(interp.size));
  const text = new TextDecoder().decode(raw).replace(/\0.*$/, '');
  return text.length > 0 ? text : undefined;
}

function describeDynamicRow(entry: ElfDynamicEntry): UploadDynamicRow {
  const value =
    entry.string !== undefined
      ? entry.string
      : entry.flagTokens.length > 0
        ? `${safeHex(entry.value)}（${entry.flagTokens.join(' | ')}）`
        : safeHex(entry.value);
  return {
    tag: entry.tagName,
    value,
    flags: entry.flagTokens.join(' | '),
  };
}

function describeNoteAbi(abi: NonNullable<ParsedElf['notes'][number]['entries'][number]['abiTag']>): string {
  return `${abi.osName} ${abi.version}`;
}

/** Build a complete, serializable explorer view from a parsed x86-64 ELF64 file. */
export function buildUploadAnalysis(input: {
  fileName: string;
  bytes: Uint8Array;
  elf: ParsedElf;
}): UploadAnalysis {
  const { fileName, bytes, elf } = input;
  const { header } = elf;
  const dynamicSummary = summarizeDynamic(elf);
  const allSymbolTables = elf.symbolTables;
  const symtab = allSymbolTables.find((table) => table.kind === 'symtab');
  const dynsym = allSymbolTables.find((table) => table.kind === 'dynsym');
  const relocationEntries = elf.relocations.flatMap((rel) =>
    rel.entries.map((entry) => ({
      section: rel.sectionName,
      offset: safeHex(entry.offset),
      typeName: entry.typeName,
      symbol: entry.symbolDisplayName || entry.symbolName || '—',
      addend:
        entry.addend === 0n ? '0' : entry.addend < 0n ? `-${safeHex(-entry.addend)}` : safeHex(entry.addend),
    })),
  );
  const debugCount = elf.sections.filter((item) => item.name?.startsWith('.debug_')).length;
  const hasSectionTable = elf.sections.length > 1 || header.shnum > 1;
  const interp = decodeInterp(elf, bytes);
  const buildId = elf.notes
    .flatMap((section) => section.entries)
    .find((entry) => entry.buildId)?.buildId;
  const familyCard = buildFamilyCards([
    { id: fileName, path: fileName, caption: '', elf, bytes },
  ])[0];
  const hardening = analyzeHardening({ id: fileName, path: fileName, elf, bytes });

  const headerFacts: UploadHeaderFact[] = [
    {
      label: 'e_ident[EI_CLASS] · Data',
      value: `${header.classLabel}（${header.ident.class}）· ${header.littleEndian ? 'little-endian' : 'big-endian'}（EI_DATA=${header.ident.data}）`,
      bytes: rangeBytesHex(bytes, 4, 2),
    },
    {
      label: 'e_type',
      value: `${hexPad(header.type)} · ${describeElfType(header.type)}`,
      bytes: rangeBytesHex(bytes, 16, 2),
    },
    {
      label: 'e_machine',
      value: `${hexPad(header.machine)} · ${describeMachine(header.machine)}`,
      bytes: rangeBytesHex(bytes, 18, 2),
    },
    {
      label: 'e_version',
      value: `${header.version}`,
      bytes: rangeBytesHex(bytes, 20, 4),
    },
    {
      label: 'e_entry',
      value: hexPad(header.entry, 16),
      bytes: rangeBytesHex(bytes, 24, 8),
      note: header.type === 1 ? 'ET_REL 尚未分配入口，通常为 0' : undefined,
    },
    { label: 'e_phoff', value: hexPad(header.phoff), bytes: rangeBytesHex(bytes, 32, 8) },
    { label: 'e_shoff', value: hexPad(header.shoff), bytes: rangeBytesHex(bytes, 40, 8) },
    {
      label: 'e_flags',
      value: hexPad(header.flags),
      bytes: rangeBytesHex(bytes, 48, 4),
    },
    {
      label: 'e_ehsize',
      value: `${header.ehsize} B（期望 ${header.expectedHeaderSize} B）`,
      bytes: rangeBytesHex(bytes, 52, 2),
    },
    {
      label: '程序头表',
      value: `e_phentsize ${header.phentsize} B × e_phnum ${header.phnum}`,
      bytes: rangeBytesHex(bytes, 54, 4),
      note: `p_offset ${hexPad(header.phoff)}`,
    },
    {
      label: '节头表',
      value: `e_shentsize ${header.shentsize} B × e_shnum ${elf.table.shnum}${elf.table.extended.shnum ? '（扩展编号）' : ''}`,
      bytes: rangeBytesHex(bytes, 58, 4),
      note: `e_shstrndx ${elf.table.shstrndx}${elf.table.extended.shstrndx ? '（扩展编号）' : ''}`,
    },
    {
      label: 'e_ident 其余',
      value: `EI_VERSION ${header.ident.version} · EI_OSABI ${header.ident.osabi}（${describeOsAbi(header.ident.osabi)}）· ABI version ${header.ident.abiVersion}`,
      bytes: rangeBytesHex(bytes, 6, 3),
    },
  ];

  const sections: UploadSectionRow[] = elf.sections.slice(0, SECTION_LIMIT).map((item) => ({
    index: item.index,
    name: item.name ?? `section[${item.index}]`,
    typeName: describeSectionType(item.type),
    flags: describeSectionFlags(item.flags).join(' | ') || '—',
    addr: safeHex(item.addr),
    offset: item.type === 8 ? '—' : safeHex(item.offset),
    size: `${item.size.toString(10)} B`,
    ...(item.type === 8
      ? { note: 'SHT_NOBITS：不占文件空间，装载时清零' }
      : item.entsize > 0n
        ? { note: `entsize ${item.entsize.toString(10)} B` }
        : {}),
  }));

  const programs: UploadProgramRow[] = elf.programHeaders.map((program) => ({
    index: program.index,
    typeName: `${describeProgramHeaderType(program.type)}（${hexPad(program.type)}）`,
    perms: `${program.flags & 4 ? 'r' : '-'}${program.flags & 2 ? 'w' : '-'}${program.flags & 1 ? 'x' : '-'}`,
    rawFlags: hexPad(program.flags),
    offset: safeHex(program.offset),
    vaddr: safeHex(program.vaddr),
    filesz: `${program.filesz.toString(10)} B`,
    memsz: `${program.memsz.toString(10)} B`,
    align: `${safeHex(program.align)} (${program.align.toString(10)})`,
    ...(program.memsz > program.filesz
      ? { note: `memsz − filesz = ${(program.memsz - program.filesz).toString(10)} B（.bss / 零填充）` }
      : {}),
  }));

  const rawSymbols = [
    ...(dynsym ? dynsym.entries.map((symbol) => ({ table: 'dynsym' as const, symbol })) : []),
    ...(symtab ? symtab.entries.map((symbol) => ({ table: 'symtab' as const, symbol })) : []),
  ];
  const symbols: UploadSymbolRow[] = rawSymbols
    .slice(0, SYMBOL_LIMIT)
    .filter(({ symbol }) => symbol.name.length > 0 || symbol.index === 0)
    .map(({ table, symbol }) => ({
      table,
      index: symbol.index,
      name: symbol.displayName || (symbol.index === 0 ? '<null symbol>' : `<unnamed #${symbol.index}>`),
      value: safeHex(symbol.value),
      size: symbol.size.toString(10),
      bind: symbolBindName(symbol.bind),
      type: symbolTypeName(symbol.type),
      section: sectionIndexLabel(elf, symbol.sectionIndex),
      ...(symbol.version ? { version: symbol.version.name } : {}),
    }));

  const notes: UploadNoteRow[] = elf.notes.flatMap((section) =>
    section.entries.map((entry) => ({
      section: section.sectionName,
      owner: entry.owner,
      typeName: entry.typeName,
      descSize: entry.descSize,
      descHex: entry.descHex,
      ...(entry.buildId ? { buildId: entry.buildId } : {}),
      ...(entry.abiTag ? { abi: describeNoteAbi(entry.abiTag) } : {}),
      ...(entry.properties && entry.properties.length > 0
        ? {
            properties: entry.properties.map((property) =>
              property.flags && property.flags.length > 0
                ? `${property.typeName}: ${property.flags.join(' | ')}`
                : `${property.typeName}（${property.dataSize} B）`,
            ),
          }
        : {}),
    })),
  );

  const needs: UploadVersionNeed[] = versionNeeds(elf).map((record) => ({
    file: record.file,
    versions: record.versions,
  }));
  const defs: UploadVersionDef[] = versionDefs(elf).map((record) => ({
    index: record.index,
    flags: `0x${record.flags.toString(16)}`,
    base: record.isBase,
    names: record.names,
  }));
  const versionRowCount = dynVersionRows(elf).length;

  const warnings: string[] = [];
  if (!hasSectionTable) {
    warnings.push('没有可用的节头表（sections 只有索引 0 或为空）：已剥离 / 精简的 ELF 仍可运行，但节、符号与重定位视图会缺少信息。');
  }
  if (!symtab && !dynsym) {
    warnings.push('没有 .symtab / .dynsym 符号表：文件可能被 strip 过，或节头表被移除。');
  }
  if (header.type === 1) {
    warnings.push('ET_REL 目标文件：e_entry 为 0、没有程序头；它是链接器的输入，不能直接被内核装载。');
  }
  if (header.type === 3 && !interp) {
    warnings.push('ET_DYN 且没有 PT_INTERP：这是共享库 / 共享对象（或调试信息文件），由 ld.so / dlopen 装载，不是带入口的 PIE 可执行文件。');
  }
  if (elf.sections.length > SECTION_LIMIT) {
    warnings.push(`节表很长：只展示前 ${SECTION_LIMIT} 个节（共 ${elf.sections.length} 个）。`);
  }
  if (rawSymbols.length > SYMBOL_LIMIT) {
    warnings.push(`符号表很长：只展示前 ${SYMBOL_LIMIT} 项符号（共 ${rawSymbols.length} 项）。`);
  }
  if (relocationEntries.length > RELOCATION_LIMIT) {
    warnings.push(`重定位表很长：只展示前 ${RELOCATION_LIMIT} 项（共 ${relocationEntries.length} 项）。`);
  }

  return {
    fileName,
    size: bytes.length,
    summary: {
      kind: familyCard.categoryLabel,
      classLabel: header.classLabel,
      byteOrder: header.littleEndian ? 'little-endian' : 'big-endian',
      typeName: describeElfType(header.type),
      machineName: describeMachine(header.machine),
      osabi: describeOsAbi(header.ident.osabi),
      entry: hexPad(header.entry, 16),
      phoff: hexPad(header.phoff),
      shoff: hexPad(header.shoff),
      phnum: header.phnum,
      shnum: elf.table.shnum,
      ...(interp ? { interp } : {}),
      needed: dynamicSummary.needed,
      ...(dynamicSummary.soname !== undefined ? { soname: dynamicSummary.soname } : {}),
      ...(dynamicSummary.runpath !== undefined ? { runpath: dynamicSummary.runpath } : {}),
      ...(dynamicSummary.rpath !== undefined ? { rpath: dynamicSummary.rpath } : {}),
      ...(buildId ? { buildId } : {}),
      symtabCount: symtab?.entries.length ?? 0,
      dynsymCount: dynsym?.entries.length ?? 0,
      debugCount,
      relocCount: relocationEntries.length,
      sectionCount: elf.sections.length,
      segmentCount: elf.programHeaders.length,
      hasSectionTable,
    },
    headerFacts,
    headerBytesHex: [
      bytesHex(bytes.subarray(0, 16)),
      bytesHex(bytes.subarray(16, 32)),
      bytesHex(bytes.subarray(32, 48)),
      bytesHex(bytes.subarray(48, 64)),
    ],
    sections,
    sectionsTotal: elf.sections.length,
    programs,
    symbols,
    symbolsTotal: rawSymbols.length,
    relocations: relocationEntries.slice(0, RELOCATION_LIMIT),
    relocationsTotal: relocationEntries.length,
    ...(elf.dynamic
      ? {
          dynamic: {
            needed: dynamicSummary.needed,
            ...(dynamicSummary.soname !== undefined ? { soname: dynamicSummary.soname } : {}),
            ...(dynamicSummary.runpath !== undefined ? { runpath: dynamicSummary.runpath } : {}),
            ...(dynamicSummary.rpath !== undefined ? { rpath: dynamicSummary.rpath } : {}),
            bindNow: dynamicSummary.bindNow,
            bindNowReasons: dynamicSummary.bindNowReasons,
            entries: elf.dynamic.entries.map(describeDynamicRow),
          },
        }
      : {}),
    versions: { needs, defs, rowCount: versionRowCount },
    notes,
    hardening,
    family: { category: familyCard.category, label: FAMILY_CATEGORY_LABEL[familyCard.category] },
    warnings,
  };
}
