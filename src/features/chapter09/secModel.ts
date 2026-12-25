import {
  describeElfType,
  describeMachine,
  type ElfNote,
  type ElfProgramHeader,
  type ElfSectionHeader,
  type ElfSymbol,
  type ParsedElf,
} from '../../core/elf';
import type { SampleReadelfContexts } from '../../data/samples';
import { bytesHex, hexPad } from '../../lib/format';

/* ------------------------------------------------------------------ */
/* Shared helpers                                                      */
/* ------------------------------------------------------------------ */

const PT_LOAD = 1;
const PT_INTERP = 3;
const PT_GNU_STACK = 0x6474e551;
const PT_GNU_RELRO = 0x6474e552;
const SHT_NOBITS = 8;
const DT_NEEDED = 1;
const DT_SONAME = 14;

/** A parsed ELF together with its raw file bytes. */
export type SecElf = { id: string; path: string; label?: string; elf: ParsedElf; bytes: Uint8Array };

function viewOf(bytes: Uint8Array): DataView {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
}

function allSymbols(elf: ParsedElf): ElfSymbol[] {
  return elf.symbolTables.flatMap((table) => table.entries);
}

function symbolTableKind(elf: ParsedElf, symbol: ElfSymbol): string {
  const table = elf.symbolTables.find((candidate) => candidate.sectionIndex === symbol.tableSectionIndex);
  return table?.kind ?? 'symbol';
}

function rawSlice(bytes: Uint8Array, offset: number, length: number): string {
  if (!Number.isFinite(offset) || !Number.isFinite(length) || offset < 0 || length <= 0) return '';
  return bytesHex(bytes.subarray(offset, Math.min(bytes.length, offset + length)));
}

function pickLines(text: string | undefined, regex: RegExp, limit = 5): string[] {
  if (!text) return [];
  return text
    .split('\n')
    .filter((line) => regex.test(line))
    .slice(0, limit);
}

function programHeaderRaw(elf: ParsedElf, bytes: Uint8Array, program: ElfProgramHeader): string {
  const start = Number(elf.header.phoff) + program.index * elf.header.phentsize;
  return rawSlice(bytes, start, elf.header.phentsize);
}

/* ------------------------------------------------------------------ */
/* Hardening heuristics (all evidence-based, explicitly heuristic)     */
/* ------------------------------------------------------------------ */

export type HardeningCheckId = 'pie' | 'nx' | 'relro' | 'wx' | 'canary' | 'fortify' | 'cet' | 'buildId';
export type HardeningStatus = 'pass' | 'warn' | 'info';

export const HARDENING_CHECKS: Array<{ id: HardeningCheckId; label: string; short: string }> = [
  { id: 'pie', label: 'PIE（位置无关可执行）', short: 'PIE' },
  { id: 'nx', label: 'NX 栈（PT_GNU_STACK）', short: 'NX' },
  { id: 'relro', label: 'RELRO / BIND_NOW', short: 'RELRO' },
  { id: 'wx', label: 'W^X（无可写可执行段）', short: 'W^X' },
  { id: 'canary', label: '栈保护（__stack_chk_fail）', short: 'Canary' },
  { id: 'fortify', label: 'FORTIFY（*_chk）', short: 'FORTIFY' },
  { id: 'cet', label: 'CET（IBT / SHSTK）', short: 'CET' },
  { id: 'buildId', label: 'Build ID', short: 'Build ID' },
];

export type HardeningEvidence = {
  label: string;
  value: string;
  bytes?: string;
  source: string;
};

export type HardeningCheck = {
  id: HardeningCheckId;
  label: string;
  status: HardeningStatus;
  summary: string;
  detail: string;
  evidence: HardeningEvidence[];
  readelf: string[];
};

export type HardeningReport = {
  id: string;
  path: string;
  label: string;
  checks: HardeningCheck[];
  counts: { pass: number; warn: number; info: number };
};

function certPropFlags(entry: ElfNote): string[] {
  const property = entry.properties?.find((candidate) => candidate.type === 0xc0000002);
  return property?.flags ?? [];
}

function collectHints(contexts: SampleReadelfContexts | undefined, id: HardeningCheckId): string[] {
  if (!contexts) return [];
  switch (id) {
    case 'pie':
      return [
        ...pickLines(contexts.header, /Type:|Entry point/, 2),
        ...pickLines(contexts.programHeaders, /INTERP|Requesting program interpreter/, 2),
        ...pickLines(contexts.dynamic, /FLAGS_1|FLAGS\b/, 2),
      ];
    case 'nx':
      return pickLines(contexts.programHeaders, /GNU_STACK/, 2);
    case 'relro':
      return [
        ...pickLines(contexts.programHeaders, /GNU_RELRO/, 2),
        ...pickLines(contexts.dynamic, /BIND_NOW|FLAGS_1|FLAGS\b/, 3),
      ];
    case 'wx':
      return pickLines(contexts.programHeaders, /\bLOAD\b/, 8);
    case 'canary':
      return [
        ...pickLines(contexts.symbols, /__stack_chk_fail/, 4),
        ...pickLines(contexts.relocations, /__stack_chk_fail/, 3),
      ];
    case 'fortify':
      return [
        ...pickLines(contexts.symbols, /_chk(@|\s|$)/, 6),
        ...pickLines(contexts.relocations, /_chk(@|\s|$)/, 4),
      ];
    case 'cet':
      return pickLines(contexts.notes, /\.note\.gnu\.property|NT_GNU_PROPERTY|x86 feature|IBT|SHSTK/, 5);
    case 'buildId':
      return pickLines(contexts.notes, /Build ID|\.note\.gnu\.build-id/, 3);
  }
}

function makeCheck(
  id: HardeningCheckId,
  status: HardeningStatus,
  summary: string,
  detail: string,
  evidence: HardeningEvidence[],
  contexts?: SampleReadelfContexts,
): HardeningCheck {
  const meta = HARDENING_CHECKS.find((check) => check.id === id)!;
  return {
    id,
    label: meta.label,
    status,
    summary,
    detail,
    evidence,
    readelf: collectHints(contexts, id),
  };
}

function symbolEvidence(elf: ParsedElf, bytes: Uint8Array, symbol: ElfSymbol): HardeningEvidence {
  return {
    label: `${symbolTableKind(elf, symbol)}[${symbol.index}] ${symbol.displayName}`,
    value: `st_value ${hexPad(symbol.value)} · size ${symbol.size.toString()} · bind/type ${symbol.bind}/${symbol.type} · shndx ${symbol.sectionIndex}`,
    bytes: rawSlice(bytes, symbol.entryFileOffset, symbol.entryByteLength),
    source: `${symbolTableKind(elf, symbol)} 项原始字节（Elf64_Sym，24 B）`,
  };
}

function relocationEvidence(
  elf: ParsedElf,
  bytes: Uint8Array,
  baseName: string,
): { evidence: HardeningEvidence[]; count: number } {
  const entries = elf.relocations
    .flatMap((section) => section.entries.map((entry) => ({ section, entry })))
    .filter(({ entry }) => (entry.symbolName ?? '').split('@')[0] === baseName);
  return {
    count: entries.length,
    evidence: entries.slice(0, 2).map(({ section, entry }) => ({
      label: `${section.sectionName} ${entry.typeName} → ${hexPad(entry.offset)}`,
      value: `${entry.symbolDisplayName ?? entry.symbolName ?? baseName} · GOT/目标槽 ${hexPad(entry.offset)}，运行时由 ld.so 解析`,
      bytes: rawSlice(bytes, entry.fileOffset, entry.entryByteLength),
      source: 'Elf64_Rela（24 B）原始字节',
    })),
  };
}

export function analyzeHardening(input: SecElf, contexts?: SampleReadelfContexts): HardeningReport {
  const { elf, bytes, id, path } = input;
  const label = input.label ?? id;
  const checks: HardeningCheck[] = [];

  /* PIE ------------------------------------------------------------ */
  {
    const type = elf.header.type;
    const typeBytes = rawSlice(bytes, 16, 2);
    const interp = elf.programHeaders.find((program) => program.type === PT_INTERP);
    const flags1 = elf.dynamic?.entries.find((entry) => entry.tag === 0x6ffffffb);
    const hasPieFlag = flags1 !== undefined && (Number(flags1.value) & 0x08000000) !== 0;
    const evidence: HardeningEvidence[] = [
      {
        label: 'ELF 头 e_type（偏移 16，2 B）',
        value: `${hexPad(type)} · ${describeElfType(type)}`,
        bytes: typeBytes,
        source: 'ELF 头原始字节（小端）',
      },
    ];
    if (interp) {
      evidence.push({
        label: `PT_INTERP · 程序头 [${interp.index}]`,
        value: `p_type PT_INTERP · p_offset ${hexPad(interp.offset)} · p_filesz ${hexPad(interp.filesz)} · p_vaddr ${hexPad(interp.vaddr)}`,
        bytes: programHeaderRaw(elf, bytes, interp),
        source: 'Elf64_Phdr（56 B）原始字节',
      });
    }
    if (flags1) {
      evidence.push({
        label: `DT_FLAGS_1 @ 文件偏移 ${hexPad(flags1.fileOffset)}`,
        value: `d_val ${hexPad(flags1.value)}（${flags1.flagTokens.join(' | ') || '无已知标志'}）${hasPieFlag ? ' · 含 DF_1_PIE (0x08000000)' : ' · 不含 DF_1_PIE'}`,
        bytes: rawSlice(bytes, flags1.fileOffset, flags1.entryByteLength),
        source: 'Elf64_Dyn（16 B）原始字节',
      });
    }
    if (type === 3 && interp) {
      checks.push(
        makeCheck(
          'pie',
          'pass',
          hasPieFlag ? 'PIE（ET_DYN + PT_INTERP + DF_1_PIE）' : 'PIE（ET_DYN + PT_INTERP）',
          '可执行文件类型为 ET_DYN 且带 PT_INTERP，内核把它当作位置无关可执行文件加载：入口 = load_bias + e_entry，load_bias 由 ASLR 决定（见第 6 章）。DF_1_PIE 标记这是 PIE 而不是共享库。',
          evidence,
          contexts,
        ),
      );
    } else if (type === 3) {
      checks.push(
        makeCheck(
          'pie',
          'info',
          '共享库（ET_DYN，无 PT_INTERP）',
          '共享对象本身按位置无关代码加载（e_entry 通常是 0，由 dlopen 或 DT_NEEDED 映射），但不是带入口的 PIE 可执行文件，所以这里不把 PIE 徽章套在 .so 上。',
          evidence,
          contexts,
        ),
      );
    } else if (type === 2) {
      checks.push(
        makeCheck(
          'pie',
          'warn',
          'no-PIE（ET_EXEC）',
          `固定虚拟地址的可执行文件（e_entry ${hexPad(elf.header.entry)}）。代码/数据的虚拟地址不随 ASLR 改变；PIE 却是 ET_DYN + PT_INTERP，入口写成 base + e_entry。注意：no-PIE 不代表其他地址（栈、共享库）不随机化。`,
          evidence,
          contexts,
        ),
      );
    } else {
      checks.push(
        makeCheck(
          'pie',
          'info',
          '不适用（非可执行 / 非共享对象）',
          `${describeElfType(type)} 还没有装入地址的概念，PIE 检查只适用于 ET_EXEC / ET_DYN。`,
          evidence,
          contexts,
        ),
      );
    }
  }

  /* NX stack ------------------------------------------------------- */
  {
    const stack = elf.programHeaders.find((program) => program.type === PT_GNU_STACK);
    if (!stack) {
      checks.push(
        makeCheck(
          'nx',
          'warn',
          '未声明 PT_GNU_STACK',
          '没有 PT_GNU_STACK 程序头，因此缺少显式栈权限声明；能否得到不可执行栈取决于内核/ABI 默认处理，这里按启发式标记为“缺少显式 NX 声明”。',
          [
            {
              label: '程序头表扫描',
              value: `${elf.programHeaders.length} 个程序头中没有 PT_GNU_STACK (0x6474e551)`,
              bytes: rawSlice(bytes, Number(elf.header.phoff), Math.min(elf.header.phentsize, 8)),
              source: 'ELF 头 e_phoff/e_phnum + 首个程序头前 8 字节',
            },
          ],
          contexts,
        ),
      );
    } else {
      const executable = (stack.flags & 1) !== 0;
      const perms = `${stack.flags & 4 ? 'R' : '-'}${stack.flags & 2 ? 'W' : '-'}${stack.flags & 1 ? 'X' : '-'}`;
      checks.push(
        makeCheck(
          'nx',
          executable ? 'warn' : 'pass',
          executable ? '可执行栈（PT_GNU_STACK 含 PF_X）' : 'NX 栈（PT_GNU_STACK 无 PF_X）',
          executable
            ? 'PT_GNU_STACK 的 p_flags 含 PF_X，栈被标记为可执行，攻击者若能注入 shellcode 可直接在栈上执行。'
            : `PT_GNU_STACK p_flags=${hexPad(stack.flags)}（${perms}），没有执行位；内核据此把栈映射为不可执行（NX）。这只是栈权限，不覆盖堆或 JIT。`,
          [
            {
              label: `PT_GNU_STACK · 程序头 [${stack.index}]`,
              value: `p_flags ${hexPad(stack.flags)}（${perms}） · p_memsz ${stack.memsz.toString()} · p_align ${stack.align.toString()}`,
              bytes: programHeaderRaw(elf, bytes, stack),
              source: 'Elf64_Phdr（56 B）原始字节',
            },
          ],
          contexts,
        ),
      );
    }
  }

  /* RELRO ---------------------------------------------------------- */
  {
    const relro = elf.programHeaders.find((program) => program.type === PT_GNU_RELRO);
    const dyn = elf.dynamic?.entries ?? [];
    const bindReasons: string[] = [];
    const bindEvidence: HardeningEvidence[] = [];
    for (const entry of dyn) {
      if (entry.tag === 24) {
        bindReasons.push('DT_BIND_NOW');
        bindEvidence.push({
          label: `DT_BIND_NOW @ 文件偏移 ${hexPad(entry.fileOffset)}`,
          value: 'flag-only 动态标签（tag 24）：要求装载时解析全部重定位',
          bytes: rawSlice(bytes, entry.fileOffset, entry.entryByteLength),
          source: 'Elf64_Dyn（16 B）原始字节',
        });
      } else if (entry.tag === 30 && (Number(entry.value) & 0x8) !== 0) {
        bindReasons.push('DT_FLAGS: BIND_NOW');
        bindEvidence.push({
          label: `DT_FLAGS @ 文件偏移 ${hexPad(entry.fileOffset)}`,
          value: `d_val ${hexPad(entry.value)} · 含 DF_BIND_NOW (0x8)`,
          bytes: rawSlice(bytes, entry.fileOffset, entry.entryByteLength),
          source: 'Elf64_Dyn（16 B）原始字节',
        });
      } else if (entry.tag === 0x6ffffffb && (Number(entry.value) & 0x1) !== 0) {
        bindReasons.push('DT_FLAGS_1: NOW');
        bindEvidence.push({
          label: `DT_FLAGS_1 @ 文件偏移 ${hexPad(entry.fileOffset)}`,
          value: `d_val ${hexPad(entry.value)} · 含 DF_1_NOW (0x1)`,
          bytes: rawSlice(bytes, entry.fileOffset, entry.entryByteLength),
          source: 'Elf64_Dyn（16 B）原始字节',
        });
      }
    }
    const relroEvidence: HardeningEvidence[] = relro
      ? [
          {
            label: `PT_GNU_RELRO · 程序头 [${relro.index}]`,
            value: `vaddr ${hexPad(relro.vaddr)} + memsz ${hexPad(relro.memsz)} · p_flags ${hexPad(relro.flags)}（只读页范围，mprotect 在装载时收尾）`,
            bytes: programHeaderRaw(elf, bytes, relro),
            source: 'Elf64_Phdr（56 B）原始字节',
          },
        ]
      : [];
    const evidence = [...relroEvidence, ...bindEvidence];
    if (!relro) {
      checks.push(
        makeCheck(
          'relro',
          'warn',
          '无 RELRO（没有 PT_GNU_RELRO）',
          `程序头表里没有 PT_GNU_RELRO；GOT / 初始化函数指针数组所在页在装载后保持可写（若同时也没有 BIND_NOW：${bindReasons.length > 0 ? bindReasons.join('、') : '未发现 BIND_NOW 标签'}）。`,
          evidence,
          contexts,
        ),
      );
    } else if (bindReasons.length > 0) {
      checks.push(
        makeCheck(
          'relro',
          'pass',
          'full RELRO + BIND_NOW',
          `PT_GNU_RELRO 覆盖 ${hexPad(relro.vaddr)} + ${hexPad(relro.memsz)}，并且存在 ${bindReasons.join('、')}：装载时就解析全部重定位，随后 RELRO 页被 mprotect 成只读（第 6/7 章）。`,
          evidence,
          contexts,
        ),
      );
    } else {
      checks.push(
        makeCheck(
          'relro',
          'warn',
          'partial RELRO（无 BIND_NOW）',
          `有 PT_GNU_RELRO（${hexPad(relro.vaddr)} + ${hexPad(relro.memsz)}），但没有 DT_BIND_NOW / DF_BIND_NOW / DF_1_NOW：.got.plt 仍留在 RELRO 页之外保持可写，以支持惰性绑定（greet_lazy 正是这种形态）。`,
          evidence,
          contexts,
        ),
      );
    }
  }

  /* W^X ------------------------------------------------------------ */
  {
    const loads = elf.programHeaders.filter((program) => program.type === PT_LOAD);
    const rwx = loads.filter((program) => (program.flags & 3) === 3);
    if (loads.length === 0) {
      checks.push(
        makeCheck(
          'wx',
          'info',
          '没有 PT_LOAD（不可直接装载）',
          `${describeElfType(elf.header.type)} 没有可装载段；W^X 检查针对带 PT_LOAD 的可执行文件 / 共享库。`,
          [
            {
              label: '程序头表',
              value: `${elf.programHeaders.length} 个程序头，无 PT_LOAD`,
              source: 'ELF 头 + 程序头表',
            },
          ],
          contexts,
        ),
      );
    } else if (rwx.length > 0) {
      checks.push(
        makeCheck(
          'wx',
          'warn',
          `存在 ${rwx.length} 个 RWX PT_LOAD`,
          `PT_LOAD[${rwx[0].index}] 的 p_flags=${hexPad(rwx[0].flags)}（RWE）：同一段同时可写可执行，攻击者若获得任意写就能注入并执行代码。这通常来自把代码与可写数据塞进同一页的链接脚本（如 tiny_merge）。`,
          rwx.slice(0, 3).map((program) => ({
            label: `PT_LOAD[${program.index}] · 程序头 [${program.index}]`,
            value: `p_flags ${hexPad(program.flags)}（RWE） · vaddr ${hexPad(program.vaddr)} · memsz ${hexPad(program.memsz)}`,
            bytes: programHeaderRaw(elf, bytes, program),
            source: 'Elf64_Phdr（56 B）原始字节',
          })),
          contexts,
        ),
      );
    } else {
      checks.push(
        makeCheck(
          'wx',
          'pass',
          'W^X（无 RWX PT_LOAD）',
          `${loads.length} 个 PT_LOAD 中没有同时可写（PF_W=0x2）且可执行（PF_X=0x1）的段；代码页与可写数据页分离。`,
          loads.slice(0, 4).map((program) => ({
            label: `PT_LOAD[${program.index}]`,
            value: `vaddr ${hexPad(program.vaddr)} · memsz ${hexPad(program.memsz)} · p_flags ${hexPad(program.flags)}（${program.flags & 4 ? 'R' : '-'}${program.flags & 2 ? 'W' : '-'}${program.flags & 1 ? 'X' : '-'}）`,
            source: '程序头字段（来自真实 readelf -lW）',
          })),
          contexts,
        ),
      );
    }
  }

  /* Stack canary --------------------------------------------------- */
  {
    const canarySymbols = allSymbols(elf).filter(
      (symbol) => symbol.name === '__stack_chk_fail' || symbol.name === '__stack_chk_fail_local',
    );
    if (canarySymbols.length > 0) {
      const first = canarySymbols[0];
      const rel = relocationEvidence(elf, bytes, first.name);
      checks.push(
        makeCheck(
          'canary',
          'pass',
          `检测到 ${first.displayName} 引用`,
          '启发式：符号表 / 动态符号表中出现 __stack_chk_fail（编译器在函数序言写入 canary、返回前比较并在失败时调用它）。只能说明二进制里有栈保护检查，不代表每个函数都被保护；-O0 构建的样本通常没有。',
          [...canarySymbols.slice(0, 2).map((symbol) => symbolEvidence(elf, bytes, symbol)), ...rel.evidence],
          contexts,
        ),
      );
    } else {
      checks.push(
        makeCheck(
          'canary',
          'warn',
          '未检测到栈保护符号',
          '符号表与动态符号表中都没有 __stack_chk_fail / __stack_chk_fail_local；可能没有启用 -fstack-protector*，或样本里的函数不需要 canary（例如 -O0 或没有局部数组）。这是启发式判断。',
          [],
          contexts,
        ),
      );
    }
  }

  /* FORTIFY -------------------------------------------------------- */
  {
    const seen = new Set<string>();
    const fortifySymbols = allSymbols(elf).filter((symbol) => {
      if (!/^__[A-Za-z0-9_]+_chk$/.test(symbol.name)) return false;
      if (seen.has(symbol.name)) return false;
      seen.add(symbol.name);
      return true;
    });
    if (fortifySymbols.length > 0) {
      const names = fortifySymbols.map((symbol) => symbol.name);
      const evidence: HardeningEvidence[] = [];
      for (const symbol of fortifySymbols.slice(0, 3)) {
        evidence.push(symbolEvidence(elf, bytes, symbol));
        evidence.push(...relocationEvidence(elf, bytes, symbol.name).evidence.slice(0, 1));
      }
      checks.push(
        makeCheck(
          'fortify',
          'pass',
          `检测到 FORTIFY 符号：${names.join('、')}`,
          '启发式：*_chk 符号（如 __printf_chk）通常是 _FORTIFY_SOURCE 在优化构建中把 printf 等重定向到带边界/格式检查的变体；-O0 构建通常不会触发（greet_hardened 用 -O2 -D_FORTIFY_SOURCE=2 得到真实正例）。',
          evidence,
          contexts,
        ),
      );
    } else {
      checks.push(
        makeCheck(
          'fortify',
          'warn',
          '未检测到 *_chk（FORTIFY）符号',
          '符号表中没有 __*_chk 形式的函数引用；可能没有启用 _FORTIFY_SOURCE，或编译时没有优化（-O0）导致宏没有展开到检查版本。这是启发式判断。',
          [],
          contexts,
        ),
      );
    }
  }

  /* CET ------------------------------------------------------------ */
  {
    const cetSections = elf.notes.filter((section) => section.entries.some((entry) => certPropFlags(entry).length > 0));
    const features = [...new Set(cetSections.flatMap((section) => section.entries.flatMap((entry) => certPropFlags(entry))))];
    if (features.length > 0) {
      const sectionName = cetSections[0].sectionName;
      const section = elf.sections.find((candidate) => candidate.name === sectionName);
      const entry = cetSections[0].entries.find((candidate) => certPropFlags(candidate).length > 0)!;
      checks.push(
        makeCheck(
          'cet',
          'pass',
          `CET 属性：${features.join(' + ')}`,
          'PT_GNU_PROPERTY / .note.gnu.property 的 GNU_PROPERTY_X86_FEATURE_1_AND 声明了 IBT（间接分支跟踪，函数以 endbr64 开头）和/或 SHSTK（影子栈）。这是编译器的标记，实际启用还需要内核、CPU 与加载器共同支持。',
          [
            {
              label: `NT_GNU_PROPERTY_TYPE_0 · ${sectionName}`,
              value: `x86 feature 1 AND = ${features.join(' | ')}（${entry.typeName}，descriptor ${entry.descSize} B）`,
              bytes: section ? rawSlice(bytes, Number(section.offset), Number(section.size)) : undefined,
              source: '.note.gnu.property 原始字节',
            },
          ],
          contexts,
        ),
      );
    } else {
      checks.push(
        makeCheck(
          'cet',
          'warn',
          '未检测到 CET 属性',
          '没有带 IBT / SHSTK 的 GNU_PROPERTY_X86_FEATURE_1_AND 标记；可能没有用 -fcf-protection 编译，或目标架构不同。',
          [],
          contexts,
        ),
      );
    }
  }

  /* Build ID ------------------------------------------------------- */
  {
    const buildIdSections = elf.notes.filter((section) => section.entries.some((entry) => entry.buildId));
    if (buildIdSections.length > 0) {
      const section = buildIdSections[0];
      const entry = section.entries.find((candidate) => candidate.buildId)!;
      const sectionHeader = elf.sections.find((candidate) => candidate.name === section.sectionName);
      checks.push(
        makeCheck(
          'buildId',
          'info',
          `Build ID · ${entry.buildId!.slice(0, 16)}…`,
          'NT_GNU_BUILD_ID（本仓库用 -Wl,--build-id=sha1 生成）唯一标识一次构建，用于 GDB、debuginfod 与独立调试信息匹配；它不是安全加固项，所以标为信息。',
          [
            {
              label: `NT_GNU_BUILD_ID · ${section.sectionName}`,
              value: entry.buildId!,
              bytes: sectionHeader ? rawSlice(bytes, Number(sectionHeader.offset), Number(sectionHeader.size)) : undefined,
              source: '.note.gnu.build-id 原始字节',
            },
          ],
          contexts,
        ),
      );
    } else {
      checks.push(
        makeCheck(
          'buildId',
          'info',
          '未找到 Build ID',
          '没有 NT_GNU_BUILD_ID note（例如 tiny 样本使用 -Wl,--build-id=none 保持最小布局）；不影响运行，只是少了一个构建标识。',
          [],
          contexts,
        ),
      );
    }
  }

  const counts = { pass: 0, warn: 0, info: 0 };
  for (const check of checks) counts[check.status] += 1;
  return { id, path, label, checks, counts };
}

/* ------------------------------------------------------------------ */
/* Strip / .gnu_debuglink lab                                          */
/* ------------------------------------------------------------------ */

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) {
    crc ^= bytes[i];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function formatCrc32(value: number): string {
  return `0x${value.toString(16).padStart(8, '0')}`;
}

function u32leHex(value: number): string {
  return [value & 0xff, (value >>> 8) & 0xff, (value >>> 16) & 0xff, (value >>> 24) & 0xff]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join(' ');
}

function u32le(bytes: Uint8Array, offset: number): number {
  return viewOf(bytes).getUint32(offset, true);
}

export type DebuglinkInfo = {
  sectionOffset: number;
  sectionSize: number;
  rawBytes: string;
  fileName: string;
  paddingBytes: number;
  storedCrc: number;
  storedCrcText: string;
  storedCrcBytesHex: string;
  computedCrc: number;
  computedCrcText: string;
  computedCrcBytesHex: string;
  crcMatches: boolean;
  debugFileName: string;
  debugFileSize: number;
};

export type StripVariant = {
  id: string;
  path: string;
  label: string;
  description: string;
  size: number;
  symtabEntries: number | null;
  dynsymEntries: number;
  dynsymFileBacked: boolean;
  debugSections: string[];
  hasDebuglinkSection: boolean;
  preservedDynsym: string[];
  debuglink?: DebuglinkInfo;
};

export type StripLabModel = {
  variants: StripVariant[];
  debugFile: { id: string; size: number; debugSections: string[]; symtabEntries: number };
};

export type StripLabInput = {
  id: string;
  path: string;
  label: string;
  description: string;
  elf: ParsedElf;
  bytes: Uint8Array;
};

function sectionByName(elf: ParsedElf, name: string): ElfSectionHeader | undefined {
  return elf.sections.find((section) => section.name === name);
}

/** Build the strip / debuglink comparison from four real ELF files. */
export function buildStripLab(inputs: StripLabInput[]): StripLabModel {
  const debugFileInput = inputs.find((input) => input.id.endsWith('.debug'));
  const debugFileBytes = debugFileInput?.bytes ?? new Uint8Array();
  const debugFileName = debugFileInput?.path.split('/').at(-1) ?? 'unknown.debug';
  const computedCrc = crc32(debugFileBytes);

  const variants: StripVariant[] = inputs.map((input) => {
    const { elf, bytes } = input;
    const symtabSection = sectionByName(elf, '.symtab');
    const dynsymSection = sectionByName(elf, '.dynsym');
    const symtabTable = elf.symbolTables.find((table) => table.sectionIndex === symtabSection?.index);
    const dynsymTable = elf.symbolTables.find((table) => table.sectionIndex === dynsymSection?.index);
    const debugSections = elf.sections
      .filter((section) => section.name?.startsWith('.debug_'))
      .map((section) => section.name as string);
    const debuglinkSection = sectionByName(elf, '.gnu_debuglink');

    const variant: StripVariant = {
      id: input.id,
      path: input.path,
      label: input.label,
      description: input.description,
      size: bytes.length,
      symtabEntries: symtabSection && symtabTable ? symtabTable.entries.length : null,
      dynsymEntries:
        dynsymSection && Number(dynsymSection.entsize) > 0
          ? Number(dynsymSection.size) / Number(dynsymSection.entsize)
          : 0,
      dynsymFileBacked: dynsymSection !== undefined && dynsymSection.type !== SHT_NOBITS,
      debugSections,
      hasDebuglinkSection: debuglinkSection !== undefined,
      preservedDynsym: (dynsymTable?.entries ?? [])
        .map((entry) => entry.displayName)
        .filter((name) => name.trim().length > 0),
    };

    if (debuglinkSection) {
      const start = Number(debuglinkSection.offset);
      const size = Number(debuglinkSection.size);
      const raw = bytes.subarray(start, start + size);
      const nul = raw.indexOf(0);
      const fileName = nul >= 0 ? new TextDecoder().decode(raw.subarray(0, nul)) : '';
      const paddingBytes = (4 - ((nul + 1) % 4)) % 4;
      const crcOffset = nul + 1 + paddingBytes;
      const storedCrc = crcOffset + 4 <= raw.length ? u32le(raw, crcOffset) : 0;
      variant.debuglink = {
        sectionOffset: start,
        sectionSize: size,
        rawBytes: bytesHex(raw),
        fileName,
        paddingBytes,
        storedCrc,
        storedCrcText: formatCrc32(storedCrc),
        storedCrcBytesHex: u32leHex(storedCrc),
        computedCrc,
        computedCrcText: formatCrc32(computedCrc),
        computedCrcBytesHex: u32leHex(computedCrc),
        crcMatches: storedCrc === computedCrc,
        debugFileName,
        debugFileSize: debugFileBytes.length,
      };
    }
    return variant;
  });

  const debugFile = {
    id: debugFileInput?.id ?? '',
    size: debugFileBytes.length,
    debugSections: debugFileInput ? debugFileInput.elf.sections.filter((section) => section.name?.startsWith('.debug_')).map((section) => section.name as string) : [],
    symtabEntries:
      debugFileInput?.elf.symbolTables.find((table) => table.kind === 'symtab')?.entries.length ?? 0,
  };

  return { variants, debugFile };
}

/* ------------------------------------------------------------------ */
/* ELF family gallery                                                  */
/* ------------------------------------------------------------------ */

export type FamilyCategory = 'ET_REL' | 'ET_EXEC' | 'ET_DYN_PIE' | 'ET_DYN_SO' | 'ET_DYN_DEBUG' | 'OTHER';

export const FAMILY_CATEGORY_LABEL: Record<FamilyCategory, string> = {
  ET_REL: 'ET_REL · 目标文件',
  ET_EXEC: 'ET_EXEC · 固定地址可执行',
  ET_DYN_PIE: 'ET_DYN · PIE 可执行',
  ET_DYN_SO: 'ET_DYN · 共享库',
  ET_DYN_DEBUG: 'ET_DYN · 调试信息文件',
  OTHER: '其它',
};

export type FamilyCard = {
  id: string;
  path: string;
  caption: string;
  category: FamilyCategory;
  categoryLabel: string;
  typeValue: number;
  typeName: string;
  machineValue: number;
  machineName: string;
  entry: string;
  phoff: string;
  shoff: string;
  phnum: number;
  shnum: number;
  flags: number;
  interp?: string;
  hasDynamic: boolean;
  soname?: string;
  needed: string[];
  first16Hex: string;
  programTypes: string[];
};

export type FamilyInput = {
  id: string;
  path: string;
  caption: string;
  elf: ParsedElf;
  bytes: Uint8Array;
};

function classifyFamily(input: FamilyInput): FamilyCategory {
  const { elf, path } = input;
  if (elf.header.type === 1) return 'ET_REL';
  if (elf.header.type === 2) return 'ET_EXEC';
  if (elf.header.type === 3) {
    if (path.endsWith('.debug')) return 'ET_DYN_DEBUG';
    if (elf.programHeaders.some((program) => program.type === PT_INTERP)) return 'ET_DYN_PIE';
    return 'ET_DYN_SO';
  }
  return 'OTHER';
}

export function buildFamilyCards(inputs: FamilyInput[]): FamilyCard[] {
  return inputs.map((input) => {
    const { elf, bytes, id, path, caption } = input;
    const interpSection = sectionByName(elf, '.interp');
    const interpRaw = interpSection ? bytes.subarray(Number(interpSection.offset), Number(interpSection.offset) + Number(interpSection.size)) : undefined;
    const interp = interpRaw ? new TextDecoder().decode(interpRaw).replace(/\0.*$/, '') : undefined;
    const dyn = elf.dynamic?.entries ?? [];
    const category = classifyFamily(input);
    return {
      id,
      path,
      caption,
      category,
      categoryLabel: FAMILY_CATEGORY_LABEL[category],
      typeValue: elf.header.type,
      typeName: describeElfType(elf.header.type),
      machineValue: elf.header.machine,
      machineName: describeMachine(elf.header.machine),
      entry: hexPad(elf.header.entry, 16),
      phoff: hexPad(elf.header.phoff),
      shoff: hexPad(elf.header.shoff),
      phnum: elf.header.phnum,
      shnum: elf.header.shnum,
      flags: elf.header.flags,
      ...(interp ? { interp } : {}),
      hasDynamic: elf.dynamic !== undefined,
      ...(dyn.find((entry) => entry.tag === DT_SONAME)?.string
        ? { soname: dyn.find((entry) => entry.tag === DT_SONAME)!.string }
        : {}),
      needed: dyn.filter((entry) => entry.tag === DT_NEEDED && entry.string).map((entry) => entry.string as string),
      first16Hex: bytesHex(bytes.subarray(0, 16)),
      programTypes: Array.from(new Set(elf.programHeaders.map((program) => `0x${program.type.toString(16)}`))),
    };
  });
}


