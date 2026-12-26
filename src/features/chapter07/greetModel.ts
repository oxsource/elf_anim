import type { ElfSymbol, ParsedElf } from '../../core/elf';
import type { SampleArtifact, SampleReadelfContexts } from '../../data/samples';
import { bytesHex, hexPad } from '../../lib/format';
import {
  buildPltModel,
  computePagePerms,
  extractDynExports,
  findPltCallSites,
  findSection,
  summarizeDynamic,
  vaToFileOffset,
  type CallSite,
  type DynamicSummary,
  type DynElfInput,
  type ExportInfo,
  type PagePermResult,
  type PltEntry,
  type PltModel,
} from './dynModel';

export const GREET_LIBRARY_MODULE = 'libgreet.so.1';

const fmt = (value: number | bigint) => hexPad(value);
const fmt8 = (value: number | bigint) => hexPad(value, 8);

export type GreetElfArtifact = DynElfInput & {
  artifact: SampleArtifact;
  readelf?: SampleReadelfContexts;
};

export type GreetPltFlow = {
  consumer: GreetElfArtifact;
  library: GreetElfArtifact;
  model: PltModel;
  entry: PltEntry;
  callSites: CallSite[];
  callSite?: CallSite;
  libraryModel: PltModel;
  libraryEntry?: PltEntry;
  libraryCallSite?: CallSite;
  libraryExports: Record<string, ExportInfo>;
  perms: PagePermResult;
  libraryPerms: PagePermResult;
  dynamic: DynamicSummary;
  libraryDynamic: DynamicSummary;
  interp?: string;
  mainVa?: number;
  mainSize?: number;
};

export type GreetFlowStep = {
  id: string;
  number: number;
  title: string;
  place: string;
  detail: string;
  bytes?: string;
  evidence: '真实 ELF 字节' | '真实运行' | '参考实现' | '教学模拟';
};

export function readInterp(elf: ParsedElf, bytes: Uint8Array): string | undefined {
  const program = elf.programHeaders.find((header) => header.type === 3);
  if (program) {
    const start = Number(program.offset);
    const size = Number(program.filesz);
    const raw = bytes.subarray(start, start + size);
    const text = new TextDecoder().decode(raw).replace(/\0+$/, '');
    if (text) return text;
  }
  const section = findSection(elf, '.interp');
  if (!section) return undefined;
  const raw = bytes.subarray(Number(section.offset), Number(section.offset + section.size));
  const text = new TextDecoder().decode(raw).replace(/\0+$/, '');
  return text || undefined;
}

export function findSymbol(elf: ParsedElf, name: string): ElfSymbol | undefined {
  const symtab = elf.symbolTables.find((table) => table.kind === 'symtab');
  const dynsym = elf.symbolTables.find((table) => table.kind === 'dynsym');
  return (
    symtab?.entries.find((symbol) => symbol.name === name) ??
    dynsym?.entries.find((symbol) => symbol.name === name)
  );
}

/** Derive the single-sample PLT/GOT facts for greet_lazy + libgreet.so.1 from real ELF bytes. */
export function buildGreetPltFlow(
  consumer: GreetElfArtifact,
  library: GreetElfArtifact,
): GreetPltFlow {
  const libraryExports = extractDynExports(library.elf);
  const model = buildPltModel(consumer.elf, consumer.bytes, {
    libExports: libraryExports,
    libModule: GREET_LIBRARY_MODULE,
  });
  const entry =
    model.entries.find((candidate) => candidate.symbolName === 'greet') ?? model.entries[0];
  if (!entry) throw new Error('greet_lazy 的 .rela.plt 中没有可解析的 greet 条目');
  const callSites = findPltCallSites(consumer.elf, consumer.bytes, model.entries);
  const callSite = callSites.find((site) => site.targetSymbol === 'greet');

  const libraryModel = buildPltModel(library.elf, library.bytes, {
    libModule: GREET_LIBRARY_MODULE,
  });
  const libraryEntry = libraryModel.entries.find((candidate) => candidate.symbolName === 'printf');
  const libraryCallSite = findPltCallSites(library.elf, library.bytes, libraryModel.entries).find(
    (site) => site.targetSymbol === 'printf',
  );
  const main = findSymbol(consumer.elf, 'main');

  return {
    consumer,
    library,
    model,
    entry,
    callSites,
    ...(callSite ? { callSite } : {}),
    libraryModel,
    ...(libraryEntry ? { libraryEntry } : {}),
    ...(libraryCallSite ? { libraryCallSite } : {}),
    libraryExports,
    perms: computePagePerms(consumer.elf),
    libraryPerms: computePagePerms(library.elf),
    dynamic: summarizeDynamic(consumer.elf),
    libraryDynamic: summarizeDynamic(library.elf),
    ...(readInterp(consumer.elf, consumer.bytes)
      ? { interp: readInterp(consumer.elf, consumer.bytes) }
      : {}),
    ...(main ? { mainVa: Number(main.value), mainSize: Number(main.size) } : {}),
  };
}

function gotBytes(flow: GreetPltFlow, entry: PltEntry): string | undefined {
  if (entry.gotSlotFileOffset === undefined) return undefined;
  return bytesHex(
    flow.consumer.bytes.subarray(entry.gotSlotFileOffset, entry.gotSlotFileOffset + 8),
  );
}

function libraryFuncBytes(flow: GreetPltFlow, symbolName: string): string | undefined {
  const exported = flow.libraryExports[symbolName];
  if (!exported) return undefined;
  const offset = vaToFileOffset(flow.library.elf, exported.valueOffset);
  if (offset === null) return undefined;
  return bytesHex(flow.library.bytes.subarray(offset, offset + Math.min(16, exported.size)));
}

/** All steps of the real lazy first call, rendered together as one connected flow. */
export function buildGreetFlowSteps(flow: GreetPltFlow): GreetFlowStep[] {
  const { model, entry, callSite, libraryExports, perms } = flow;
  const greetExport = libraryExports.greet;
  const versionCall = flow.callSites.find((site) => site.targetSymbol === 'greet_version');
  const printfCall = flow.callSites.find((site) => site.targetSymbol === 'printf');
  const plt0 = model.plt0;
  const libraryEntry = flow.libraryEntry;
  const libraryCallSite = flow.libraryCallSite;
  const greetPage = entry.page !== undefined ? fmt(entry.page) : '—';
  const relro = perms.relro;

  return [
    {
      id: 'call-greet',
      number: 1,
      title: 'main：call greet@plt',
      place: callSite
        ? `${fmt(callSite.address)}: ${callSite.bytesHex} → ${fmt(callSite.target)}`
        : 'main → greet@plt',
      detail: `e8 rel32 指向 .plt.sec 桩 ${entry.pltSecStub !== undefined ? fmt(entry.pltSecStub) : '—'}；这是样本里第一次外部调用。`,
      ...(callSite ? { bytes: callSite.bytesHex } : {}),
      evidence: '真实 ELF 字节',
    },
    {
      id: 'plt-sec',
      number: 2,
      title: '.plt.sec 桩：尾跳 GOT',
      place: entry.pltSecStub !== undefined ? fmt(entry.pltSecStub) : '—',
      detail: `endbr64 + jmp QWORD PTR [rip+rel32]，直接读取 GOT 槽 ${fmt(entry.relOffset)}。`,
      ...(entry.pltSecBytes ? { bytes: bytesHex(entry.pltSecBytes) } : {}),
      evidence: '真实 ELF 字节',
    },
    {
      id: 'got-initial',
      number: 3,
      title: 'GOT 槽还是文件初值',
      place: `GOT ${fmt(entry.relOffset)}`,
      detail: `初值 ${entry.initialGotValue !== undefined ? fmt8(entry.initialGotValue) : '—'} = .plt 推索引桩 ${entry.pltPushStub !== undefined ? fmt(entry.pltPushStub) : '—'}；页 ${greetPage} 权限 ${entry.permsAfter}${entry.inRelro ? '（RELRO）' : '（不在 RELRO 内）'}。`,
      ...(gotBytes(flow, entry) ? { bytes: gotBytes(flow, entry) } : {}),
      evidence: '真实 ELF 字节',
    },
    {
      id: 'plt-push',
      number: 4,
      title: `.plt 推索引桩：push ${entry.index}`,
      place: entry.pltPushStub !== undefined ? fmt(entry.pltPushStub) : '—',
      detail: `真实指令把重定位索引 ${entry.index} 压栈，再跳到 PLT0 ${plt0 ? fmt(plt0.address) : '—'}。`,
      ...(entry.pltPushBytes ? { bytes: bytesHex(entry.pltPushBytes) } : {}),
      evidence: '真实 ELF 字节',
    },
    {
      id: 'plt0',
      number: 5,
      title: 'PLT0：push link_map → jmp resolver',
      place: plt0 ? fmt(plt0.address) : '—',
      detail: plt0
        ? `push [${fmt(plt0.pushTarget)}]（GOT[1]）+ jmp [${fmt(plt0.jumpTarget)}]（GOT[2]）；GOT[1]/[2] 由 ld.so 装载时写入（参考实现）。`
        : '未解析出 PLT0。',
      ...(plt0 ? { bytes: bytesHex(plt0.bytes) } : {}),
      evidence: '真实 ELF 字节',
    },
    {
      id: 'resolve',
      number: 6,
      title: `_dl_runtime_resolve：查 .rela.plt[${entry.index}]`,
      place: `.rela.plt[${entry.index}] @ ${fmt(entry.relFileOffset)}`,
      detail: `r_offset=${fmt(entry.relOffset)}、类型 ${entry.relocationTypeName}、符号 ${entry.symbolDisplayName}；在 ${entry.resolvedTarget.module}.dynsym 找到 ${entry.symbolName}${entry.resolvedTarget.valueOffset !== undefined ? ` @ st_value ${fmt(entry.resolvedTarget.valueOffset)}` : ''}。`,
      evidence: '参考实现',
    },
    {
      id: 'write-got',
      number: 7,
      title: '回填 GOT 槽',
      place: `GOT ${fmt(entry.relOffset)}`,
      detail: `写入“libgreet.so.1 基址 + ${entry.resolvedTarget.valueOffset !== undefined ? fmt(entry.resolvedTarget.valueOffset) : '符号偏移'}”（运行时基址由 ASLR 决定，不写死）；partial RELRO 页 ${greetPage} 保持 ${entry.permsAfter}${relro.present ? `，PT_GNU_RELRO 保护的是 [${fmt(relro.protectStart ?? 0)}, ${fmt(relro.protectEnd ?? 0)})` : ''}。`,
      evidence: '参考实现',
    },
    {
      id: 'enter-lib',
      number: 8,
      title: 'libgreet.so.1!greet',
      place: greetExport ? `base + ${fmt(greetExport.valueOffset)}` : '—',
      detail: libraryEntry
        ? `greet@@GREET_1.0 · ${greetExport ? `${greetExport.size} B` : '—'}；库内 printf@plt ${libraryEntry.pltSecStub !== undefined ? fmt(libraryEntry.pltSecStub) : '—'} → GOT ${fmt(libraryEntry.relOffset)}${libraryCallSite ? `（call ${fmt(libraryCallSite.address)}）` : ''}；libgreet 自身 BIND_NOW / full RELRO，printf 槽已是 ${libraryEntry.permsAfter}。`
        : '进入 libgreet.so.1 的 greet 实现。',
      ...(libraryFuncBytes(flow, 'greet') ? { bytes: libraryFuncBytes(flow, 'greet') } : {}),
      evidence: '参考实现',
    },
    {
      id: 'return-main',
      number: 9,
      title: '返回 main，继续执行',
      place:
        versionCall && printfCall
          ? `${fmt(versionCall.address)} → ${fmt(printfCall.address)}`
          : 'main 后续调用',
      detail:
        versionCall && printfCall
          ? `greet 返回后，main 依次 call greet_version@plt ${fmt(versionCall.target)} 与 printf@plt ${fmt(printfCall.target)}；greet_version 返回 int，printf 输出真实 stdout。`
          : 'greet 返回后继续执行 main。',
      evidence: '真实运行',
    },
  ];
}
