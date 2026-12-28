import {
  describeElfType,
  describeMachine,
  type ElfProgramHeader,
  type ElfSectionHeader,
  type ElfSymbol,
  type ParsedElf,
} from '../../core/elf';
import { bytesHex, hexPad } from '../../lib/format';
import { buildPltModel } from '../chapter07/dynModel';
import { extractRuntimeFacts, readBytesAtVa, type RuntimeFacts } from '../chapter08/runtimeModel';
import { analyzeHardening, type HardeningReport } from '../chapter09/secModel';

/* ------------------------------------------------------------------ */
/* Types                                                               */
/* ------------------------------------------------------------------ */

export type CapstoneElfInput = {
  id: string;
  path: string;
  bytes: Uint8Array;
  elf: ParsedElf;
  run?: { stdout: string; exitCode: number };
};

export type CapstoneInputs = {
  sourceText: string;
  pipelineI: string;
  pipelineAsm: string;
  linkScript: string;
  helloPie: CapstoneElfInput;
  helloO: CapstoneElfInput;
  tinyFlat: CapstoneElfInput;
  helloRun: { stdout: string; exitCode: number };
};

export type CapstoneLensId = 'file' | 'linker' | 'loader' | 'dynamic' | 'runtime' | 'security';

export type CapstoneLens = {
  id: CapstoneLensId;
  label: string;
  role: string;
  description: string;
  focus: Array<'file' | 'address' | 'stack'>;
  tone: string;
};

export const CAPSTONE_LENSES: CapstoneLens[] = [
  {
    id: 'file',
    label: '文件 / 字节',
    role: '文件视角',
    description: 'e_ident、原始字节、节头表偏移与文件大小。',
    focus: ['file'],
    tone: 'text-code',
  },
  {
    id: 'linker',
    label: '链接器',
    role: '链接器视角',
    description: '节、符号、重定位与链接控制脚本如何决定布局。',
    focus: ['file'],
    tone: 'text-rodata',
  },
  {
    id: 'loader',
    label: '装载器',
    role: '装载器 / 内核视角',
    description: 'PT_LOAD、虚拟地址、权限、e_entry 与初始栈。',
    focus: ['address'],
    tone: 'text-data',
  },
  {
    id: 'dynamic',
    label: '动态链接器',
    role: '动态链接器视角',
    description: 'DT_NEEDED、PLT/GOT、RELA 与 RELRO 收尾。',
    focus: ['file', 'address'],
    tone: 'text-dyn',
  },
  {
    id: 'runtime',
    label: '运行时',
    role: '运行时视角',
    description: '调用栈、寄存器、.init_array 与退出路径。',
    focus: ['stack'],
    tone: 'text-bss',
  },
  {
    id: 'security',
    label: '安全 / 调试',
    role: '安全 / 调试器视角',
    description: 'PIE、RELRO、NX、CET、Build ID 与符号 / 调试信息。',
    focus: ['file', 'stack'],
    tone: 'text-data',
  },
];

export type CapstoneLayer = 'real' | 'mixed' | 'reference' | 'sim';

export const CAPSTONE_LAYER_LABEL: Record<CapstoneLayer, string> = {
  real: '真实 ELF 数据',
  mixed: '真实数据 + 参考 / 模拟',
  reference: '参考实现',
  sim: '教学模拟',
};

export type CapstoneRowTone =
  | 'default'
  | 'code'
  | 'rodata'
  | 'data'
  | 'bss'
  | 'dyn'
  | 'warn'
  | 'muted';

export type CapstoneRow = {
  label: string;
  value: string;
  note?: string;
  tone?: CapstoneRowTone;
};

export type CapstonePanel = {
  heading: string;
  subtitle: string;
  rows: CapstoneRow[];
  chips?: string[];
  code?: { title: string; lines: string[] };
  footer?: string;
};

export type CapstoneStackFrame = {
  fn: string;
  kind: 'binary' | 'libc' | 'loader' | 'kernel' | 'source';
  addr?: string;
  note?: string;
};

export type CapstoneStackPanel = {
  heading: string;
  subtitle: string;
  frames: CapstoneStackFrame[];
  registers: Array<{ reg: string; value: string }>;
  note?: string;
};

export type CapstonePhase =
  | 'source'
  | 'compile'
  | 'link'
  | 'elf'
  | 'load'
  | 'dynamic'
  | 'runtime'
  | 'exit'
  | 'security'
  | 'review';

export const CAPSTONE_PHASE_LABEL: Record<CapstonePhase, string> = {
  source: '源码',
  compile: '编译',
  link: '链接与布局',
  elf: 'ELF 文件',
  load: '装载',
  dynamic: '动态链接',
  runtime: '运行',
  exit: '退出',
  security: '安全与调试',
  review: '回望',
};

export type CapstoneEvent = {
  id: string;
  index: number;
  phase: CapstonePhase;
  phaseLabel: string;
  chapterId: string;
  chapterLabel: string;
  chapterHref?: string;
  title: string;
  layer: CapstoneLayer;
  layerNote: string;
  summary: string;
  realBasis: string;
  chapterPrompt: string;
  file: CapstonePanel;
  address: CapstonePanel;
  stack: CapstoneStackPanel;
  lens: Record<CapstoneLensId, string>;
  output: string[];
  newOutput?: string[];
};

export type CapstoneTimeline = {
  events: CapstoneEvent[];
  stdoutLines: string[];
};

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

/** Fixed teaching base for PIE RVAs. Real ASLR bases vary at runtime. */
export const CAPSTONE_PIE_BASE = 0x5555_5555_4000;

const PAGE_SIZE = 0x1000;

function hx(value: bigint | number): string {
  return `0x${toBigInt(value).toString(16)}`;
}

function toBigInt(value: bigint | number): bigint {
  return typeof value === 'bigint' ? value : BigInt(value);
}

function alignDown(value: number, align: number): number {
  return Math.floor(value / align) * align;
}

function alignUp(value: number, align: number): number {
  return Math.ceil(value / align) * align;
}

function perms(flags: number): string {
  return `${flags & 4 ? 'r' : '-'}${flags & 2 ? 'w' : '-'}${flags & 1 ? 'x' : '-'}p`;
}

function section(elf: ParsedElf, name: string): ElfSectionHeader | undefined {
  return elf.sections.find((candidate) => candidate.name === name);
}

function allSymbols(elf: ParsedElf): ElfSymbol[] {
  return elf.symbolTables.flatMap((table) => table.entries);
}

function findSymbol(elf: ParsedElf, name: string): ElfSymbol | undefined {
  const candidates = allSymbols(elf).filter((symbol) => symbol.name === name);
  return (
    candidates.find((symbol) => symbol.type === 2 && symbol.sectionIndex !== 0) ??
    candidates.find((symbol) => symbol.sectionIndex !== 0) ??
    candidates[0]
  );
}

function symbolCount(elf: ParsedElf, kind: 'symtab' | 'dynsym'): number {
  return elf.symbolTables.find((table) => table.kind === kind)?.entries.length ?? 0;
}

function debugSections(elf: ParsedElf): string[] {
  return elf.sections
    .filter((candidate) => candidate.name?.startsWith('.debug_'))
    .map((candidate) => candidate.name as string);
}

function sliceLines(text: string, startMarker: string, maxLines: number): string[] {
  const lines = text.split('\n');
  const start = lines.findIndex((line) => line.includes(startMarker));
  return lines.slice(Math.max(0, start), Math.max(0, start) + maxLines);
}

function mainAsmLines(asmText: string): string[] {
  const lines = asmText.split('\n');
  const start = lines.findIndex((line) => line.trim() === 'main:');
  if (start < 0) return lines.slice(0, 16);
  const result: string[] = [];
  for (let i = start; i < lines.length && result.length < 18; i += 1) {
    const line = lines[i];
    if (/^\s*\.(loc|cfi|LFB|LFE)/.test(line)) continue;
    result.push(line);
    if (result.length > 1 && line.trim() === 'call\tcompute') break;
  }
  return result;
}

function programCoverage(elf: ParsedElf, program: ElfProgramHeader): string {
  const start = Number(program.vaddr);
  const end = start + Number(program.memsz);
  const names = elf.sections
    .filter((candidate) => {
      if ((candidate.flags & 0x2n) === 0n) return false;
      const addr = Number(candidate.addr);
      return Number(candidate.size) > 0 && addr >= start && addr + Number(candidate.size) <= end;
    })
    .map((candidate) => candidate.name ?? `section[${candidate.index}]`);
  if (names.length === 0) return '无可归属节（页对齐覆盖区）';
  return names.length > 6
    ? `${names.slice(0, 6).join(' · ')} … +${names.length - 6}`
    : names.join(' · ');
}

function bytesAtVa(elf: ParsedElf, bytes: Uint8Array, va: number, length: number): Uint8Array {
  return readBytesAtVa(elf, bytes, va, length);
}

function describeLayer(layer: CapstoneLayer): string {
  if (layer === 'real') return '真实 ELF 字段、字节与运行输出';
  if (layer === 'mixed') return '真实字段 / 字节为主；涉及内核或 glibc 内部、或固定演示基址的部分会逐项标注';
  if (layer === 'reference') return '简化流程，不代表某版本 glibc 的逐指令行为';
  return '教学演示值';
}

/* ------------------------------------------------------------------ */
/* Timeline builder                                                    */
/* ------------------------------------------------------------------ */

export function buildCapstoneTimeline(inputs: CapstoneInputs): CapstoneTimeline {
  const { helloPie, helloO, tinyFlat, helloRun } = inputs;
  const elf = helloPie.elf;
  const bytes = helloPie.bytes;
  const stdoutLines = helloRun.stdout.split('\n').filter((line) => line.length > 0);
  const firstOutput = stdoutLines[0] ?? 'Hello from ELF!';

  const facts: RuntimeFacts = extractRuntimeFacts({
    id: helloPie.id,
    path: helloPie.path,
    elf: helloPie.elf,
    bytes: helloPie.bytes,
  });
  const plt = buildPltModel(elf, bytes);
  const putsPlt = plt.entries.find((entry) => entry.symbolName === 'puts') ?? plt.entries[0];
  const putsGot = elf.relocations
    .flatMap((rel) => rel.entries)
    .find((rel) => rel.typeName === 'R_X86_64_JUMP_SLOT' && (rel.symbolName ?? '').startsWith('puts'));
  const putsGotSlot = putsGot ? Number(putsGot.offset) : 0;
  const putsGotFileOffset = vaToFileOffsetNumber(elf, putsGotSlot);
  const putsGotInitial =
    putsGotFileOffset !== null ? bytesAtVa(elf, bytes, putsGotSlot, 8) : new Uint8Array();
  const putsGotInitialValue =
    putsGotInitial.length === 8
      ? new DataView(putsGotInitial.buffer, putsGotInitial.byteOffset, 8).getBigUint64(0, true)
      : 0n;
  const stubVa = putsPlt?.pltSecStub ?? 0;
  const stubBytes = stubVa ? bytesAtVa(elf, bytes, stubVa, 10) : new Uint8Array();
  const loadStubs = elf.programHeaders.filter((program) => program.type === 1);
  const interp = (() => {
    const interpSection = section(elf, '.interp');
    if (!interpSection) return undefined;
    const raw = bytes.subarray(Number(interpSection.offset), Number(interpSection.offset) + Number(interpSection.size));
    return new TextDecoder().decode(raw).replace(/\0.*$/, '');
  })();
  const hardening: HardeningReport = analyzeHardening({
    id: 'hello_pie',
    path: 'hello/hello_pie',
    elf,
    bytes,
  });
  const hardeningById = Object.fromEntries(hardening.checks.map((check) => [check.id, check]));
  const startSym = findSymbol(elf, '_start');
  const mainSym = findSymbol(elf, 'main');
  const initSym = findSymbol(elf, '_init');
  const finiSym = findSymbol(elf, '_fini');
  const startVa = Number(startSym?.value ?? elf.header.entry);
  const mainVa = Number(mainSym?.value ?? 0);
  const startBytes = bytesAtVa(elf, bytes, startVa, 38);
  const mainBytes = bytesAtVa(elf, bytes, mainVa, 30);
  const putsCallSite = facts.putsCallSites[0];
  const rodata = section(elf, '.rodata');
  const rodataText = rodata
    ? new TextDecoder().decode(bytes.subarray(Number(rodata.offset), Number(rodata.offset) + Number(rodata.size)))
    : '';
  const rodataStringOffset = rodataText.indexOf(firstOutput);
  const rodataStringVa = rodata && rodataStringOffset >= 0 ? Number(rodata.addr) + rodataStringOffset : 0;
  const dynamicEntries = elf.dynamic?.entries ?? [];
  const needed = dynamicEntries.filter((entry) => entry.tag === 1).map((entry) => entry.string ?? '');
  const relaPlt = elf.relocations.find((rel) => rel.sectionName === '.rela.plt');
  const relaPltSection = section(elf, '.rela.plt');

  const helloOSections = ['.text', '.rodata', '.rela.text', '.symtab', '.strtab', '.shstrtab']
    .map((name) => section(helloO.elf, name))
    .filter((value): value is ElfSectionHeader => value !== undefined);
  const helloORelocs = helloO.elf.relocations.find((rel) => rel.sectionName === '.rela.text');
  const putsObjectReloc = helloORelocs?.entries.find((entry) =>
    (entry.symbolName || entry.symbolDisplayName || '').includes('puts'),
  );
  const rodataObjectReloc = helloORelocs?.entries.find((entry) =>
    (entry.symbolName || entry.symbolDisplayName || '').includes('.rodata'),
  );
  const putsObjectSymbol = findSymbol(helloO.elf, 'puts');

  const tinyLoads = tinyFlat.elf.programHeaders.filter((program) => program.type === 1);
  const tinySections = ['.text', '.rodata', '.data', '.bss']
    .map((name) => section(tinyFlat.elf, name))
    .filter((value): value is ElfSectionHeader => value !== undefined);
  const linkScriptSnippet = sliceLines(inputs.linkScript, 'ENTRY(_start)', 32);
  const pipelineSource = sliceLines(
    inputs.pipelineI,
    '# 1 "public/samples/src/pipeline/pipeline.c"',
    10,
  ).map((line) => line.replaceAll('public/samples/', ''));

  const helloPieRanges = loadStubs.map((program) => {
    const start = alignDown(Number(program.vaddr), PAGE_SIZE);
    const end = alignUp(Number(program.vaddr) + Number(program.memsz), PAGE_SIZE);
    return {
      program,
      start: CAPSTONE_PIE_BASE + start,
      end: CAPSTONE_PIE_BASE + end,
    };
  });
  const loadMappingRow = (index: number): CapstoneRow => {
    const mapping = helloPieRanges[index];
    return {
      label: `${hexPad(mapping.start)} – ${hexPad(mapping.end)}`,
      value: `${perms(mapping.program.flags)} · PT_LOAD[${mapping.program.index}]`,
      note: `映射 ${mapping.end - mapping.start} B（页对齐）；RVA ${hx(mapping.program.vaddr)} + 0x${toBigInt(mapping.program.memsz).toString(16)}（memsz）`,
      tone: mapping.program.flags & 2 ? 'data' : mapping.program.flags & 1 ? 'code' : 'rodata',
    };
  };

  const events: CapstoneEvent[] = [];
  const push = (
    draft: Omit<CapstoneEvent, 'index' | 'phaseLabel' | 'layerNote' | 'output'> & {
      layerNote?: string;
      output?: string[];
    },
  ) => {
    const output = draft.output ?? events.at(-1)?.output ?? [];
    const previousOutput = events.at(-1)?.output ?? [];
    const newOutput = output.slice(previousOutput.length);
    const { layerNote: customLayerNote, ...rest } = draft;
    events.push({
      ...rest,
      index: events.length,
      phaseLabel: CAPSTONE_PHASE_LABEL[draft.phase],
      layerNote: customLayerNote ?? describeLayer(draft.layer),
      output,
      ...(newOutput.length > 0 ? { newOutput } : {}),
    });
  };

  /* 1. source ------------------------------------------------------- */
  push({
    id: 'source',
    phase: 'source',
    chapterId: '03',
    chapterLabel: '第 3 章 · 编译',
    chapterHref: '/ch/03',
    title: '一行 C：puts("Hello from ELF!")',
    layer: 'real',
    summary:
      '故事的起点只有 6 行源码：main 调用 puts 打印一行字符串，然后 return 0。此时还没有 ELF、没有地址，也没有进程。',
    realBasis:
      'src/hello/hello.c 的真实源码；manifest 中 hello 的构建命令（gcc -g -O0 … -Wl,--build-id=sha1）',
    chapterPrompt:
      '第 3 章用独立样本 src/pipeline/pipeline.c 展示四栏编译对照；hello 源码 src/hello/hello.c 的编译产物是 hello/hello.o。',
    file: {
      heading: '文件面板 · 源码文本',
      subtitle: 'src/hello/hello.c',
      code: { title: 'hello.c', lines: inputs.sourceText.replace(/\n$/, '').split('\n') },
      rows: [
        { label: '路径', value: 'src/hello/hello.c', tone: 'muted' },
        { label: '语言', value: 'C（ISO C17，glibc 头文件）', tone: 'muted' },
        { label: '关键调用', value: 'puts("Hello from ELF!")', tone: 'rodata' },
        { label: '返回值', value: 'return 0 → 退出码 0', tone: 'muted' },
      ],
      footer: '源码是被编译器读的文本，不是内核能装载的 ELF；第 1 章说“文件前 64 字节”，要到编译之后才成立。',
    },
    address: {
      heading: '地址空间 · 还没有',
      subtitle: '文本文件没有 section / segment / 虚拟地址',
      rows: [
        { label: 'e_entry', value: '不存在（不是 ELF）', tone: 'muted' },
        { label: 'PT_LOAD', value: '不存在', tone: 'muted' },
        { label: '进程', value: '尚未 execve，没有地址空间', tone: 'muted' },
      ],
    },
    stack: {
      heading: '调用栈 · 空',
      subtitle: '没有进程，也没有调用帧',
      frames: [],
      registers: [],
      note: '源码只是静态文本；调用栈从 execve 之后才开始存在。',
    },
    lens: {
      file: '文件视角：现在读到的只是 6 行文本；ELF 头、节、段都还不存在。',
      linker: '链接器视角：编译后 puts 会变成未定义符号，并在调用处留下重定位占位。',
      loader: '装载器视角：内核只认识 ELF，不认识 C 源文件。',
      dynamic: '动态链接器视角：puts 最终由 libc.so.6 提供，这要到运行时才发生。',
      runtime: '运行时视角：没有进程，控制流尚未开始。',
      security: '安全视角：加固属性由编译器 / 链接器参数决定，源码本身不含任何字段证据。',
    },
  });

  /* 2. preprocess + assembly (pipeline sample) ---------------------- */
  push({
    id: 'compile',
    phase: 'compile',
    chapterId: '03',
    chapterLabel: '第 3 章 · 编译',
    chapterHref: '/ch/03?artifact=pipeline%2Fpipeline_O0.s',
    title: '预处理与汇编：宏消失，call 留下占位',
    layer: 'real',
    summary:
      '用同章的真实 pipeline 样本看流水线中间产物：gcc -E 把 #include 与 #define 展开成 pipeline.i；gcc -S 生成的 pipeline_O0.s 里，main 以 endbr64 开头，调用 compute 仍是一条等待链接器填地址的 call。',
    realBasis:
      'pipeline/pipeline.i（586 B）与 pipeline/pipeline_O0.s（8,877 B，-O0 -masm=intel）真实产物；src/hello/hello.c 的编译命令为 gcc -g -O0 -c src/hello/hello.c -o hello/hello.o',
    chapterPrompt: '第 3 章完整对比 -O0 与 -O2：宏展开、.rodata 字符串、call 重定位占位与指令字节。',
    file: {
      heading: '文件面板 · .i 与 .s（pipeline 样本）',
      subtitle: '源码 → 预处理 .i → 汇编 .s；下一步才汇编成 .o',
      code: {
        title: 'pipeline.i 节选（第 7 行起）→ pipeline_O0.s · main:',
        lines: [...pipelineSource, '…', ...mainAsmLines(inputs.pipelineAsm)],
      },
      rows: [
        { label: 'pipeline.i', value: '586 B · 头文件声明与宏展开', tone: 'code' },
        { label: 'pipeline_O0.s', value: '8,877 B · Intel 语法汇编（-masm=intel，-O0）', tone: 'code' },
        { label: 'main 序言', value: 'endbr64 · push rbp · mov rbp,rsp · sub rsp,16', tone: 'muted' },
        { label: 'call compute', value: '目标地址未定：汇编器只留下重定位项', tone: 'warn' },
      ],
      footer:
        '示例工程根目录下的等价命令：gcc -g -O0 -c src/hello/hello.c -o hello/hello.o（-ffile-prefix-map 等可复现参数见 manifest）；-g 让 .o 带调试节，稍后会被链接进 hello/hello_pie。',
    },
    address: {
      heading: '地址空间 · 还没有最终地址',
      subtitle: '.s 中的 .text 只有节内偏移；重定位使地址保持空白',
      rows: [
        { label: '.text 内偏移', value: '相对节起点，链接时才确定', tone: 'muted' },
        { label: 'call compute', value: '汇编器留占位，由 (S + A - P) 计算 PC32', tone: 'muted' },
        { label: '虚拟地址', value: '尚未分配', tone: 'muted' },
      ],
    },
    stack: {
      heading: '调用栈 · 空',
      subtitle: '还是编译期，没有进程',
      frames: [],
      registers: [],
    },
    lens: {
      file: '文件视角：.i / .s 都是文本；真正带节头、符号表与重定位的是下一步的 .o。',
      linker: '链接器视角：call 后面的位移先留空，汇编器把“要改哪个字节、指向谁”写进重定位表。',
      loader: '装载器视角：.s 没有程序头；内核不会直接看它。',
      dynamic: '动态链接器视角：pipeline 是静态风格样本；hello 对 puts 的调用会在链接后进入 .rela.plt。',
      runtime: '运行时视角：这些指令将来会在 .text 页里执行，现在还没被映射。',
      security: '安全视角：main 开头的 endbr64 是 CET IBT 的落地标记；具体是否声明还要看链接后的 .note.gnu.property。',
    },
  });

  /* 3. object hello.o ------------------------------------------------ */
  push({
    id: 'object',
    phase: 'compile',
    chapterId: '03',
    chapterLabel: '第 3 章 · 编译',
    chapterHref: '/ch/03?artifact=hello%2Fhello.o',
    title: 'hello.o：ET_REL 与 .rela.text 两条重定位',
    layer: 'real',
    summary:
      '可重定位目标文件 hello.o 有节、符号表和重定位，但没有程序头：e_type=ET_REL、e_entry=0、e_phnum=0。main 已定义在 .text；puts 是未定义符号（SHN_UNDEF）；.rela.text 留下两条待打补丁：.rodata 的 PC32 引用与 puts 的 PLT32 调用。',
    realBasis: `hello.o：e_type ${hexPad(helloO.elf.header.type)}（${describeElfType(helloO.elf.header.type)}）· e_entry ${hexPad(helloO.elf.header.entry)} · e_phnum ${helloO.elf.header.phnum} · e_shnum ${helloO.elf.header.shnum}；.rela.text 中 ${rodataObjectReloc?.typeName ?? '—'} ${rodataObjectReloc?.symbolDisplayName ?? '.rodata'} 与 ${putsObjectReloc?.typeName ?? '—'} ${putsObjectReloc?.symbolDisplayName ?? 'puts'}；符号表包含 main 与 UND puts`,
    chapterPrompt: '第 4 章会在静态链接工作台里逐条执行这些重定位“打补丁”。',
    file: {
      heading: '文件面板 · hello.o 的节',
      subtitle: `${helloO.path} · ${helloO.bytes.length} B · e_shoff ${hexPad(helloO.elf.header.shoff)}`,
      rows: [
        { label: 'ELF 头', value: `ET_REL · ${describeMachine(helloO.elf.header.machine)} · e_entry 0x0`, note: `e_phoff 0x0 · phnum 0 · shnum ${helloO.elf.header.shnum}`, tone: 'muted' },
        ...helloOSections.map((item) => ({
          label: item.name ?? `section[${item.index}]`,
          value: `${hexPad(item.offset)} · ${Number(item.size).toString()} B · ${item.type === 1 ? 'PROGBITS' : item.type === 2 ? 'SYMTAB' : item.type === 3 ? 'STRTAB' : item.type === 4 ? 'RELA' : `type ${item.type}`}`,
          note: `sh_addr ${hexPad(item.addr)}（未分配） · sh_addralign ${item.addralign.toString()}`,
          tone: item.name === '.text' ? ('code' as const) : item.name === '.rodata' ? ('rodata' as const) : ('default' as const),
        })),
        {
          label: '符号 puts',
          value: `${putsObjectSymbol?.displayName ?? 'puts'} · sectionIndex ${putsObjectSymbol?.sectionIndex ?? '—'}（SHN_UNDEF）`,
          note: '未定义符号：本文件只声明“我需要 puts”，不提供实现',
          tone: 'warn',
        },
        {
          label: '符号 main',
          value: `value ${hexPad(findSymbol(helloO.elf, 'main')?.value ?? 0)} · sectionIndex ${findSymbol(helloO.elf, 'main')?.sectionIndex ?? '—'} · ${helloORelocs?.sectionName ?? '.rela.text'}`,
          note: `main 已在本文件 .text 中定义；大小 ${findSymbol(helloO.elf, 'main')?.size.toString() ?? '—'} B`,
          tone: 'code',
        },
      ],
      chips: ['ET_REL', 'e_entry 0x0', 'e_phnum 0', '.rela.text 2 项'],
    },
    address: {
      heading: '地址空间 · 尚未分配',
      subtitle: 'ET_REL 的 sh_addr 全为 0，等待链接器合并与布局',
      rows: [
        { label: 'section .text', value: 'sh_addr 0x0 → 链接后合并进输出 .text', note: '第 5 章链接脚本决定最终 VMA', tone: 'muted' },
        { label: '重定位目标', value: '节内偏移 0x13（call puts 的 rel32 字段）', tone: 'muted' },
        { label: '重定位公式', value: 'R_X86_64_PLT32：L + A - P（L 是 puts@plt 地址）', tone: 'muted' },
      ],
    },
    stack: {
      heading: '调用栈 · 空',
      subtitle: '目标文件还不能运行',
      frames: [],
      registers: [],
      note: '只有把 .o 链接成可执行文件、再由内核装载之后，调用栈才有意义。',
    },
    lens: {
      file: '文件视角：hello.o 只有 3,704 B；节头表在文件末尾，字符串表负责节名与符号名。',
      linker: '链接器视角：符号解析要把 puts 的 UND 引用和 libc 提供的定义对上，再给 .rela.text 打补丁。',
      loader: '装载器视角：e_phnum=0，内核不会装载 ET_REL；它只是链接器的输入。',
      dynamic: '动态链接器视角：链接器会为 puts 生成 .plt.sec 桩与 .rela.plt 的 JUMP_SLOT；这就是 .rela.text 的 PLT32 所指向的 L。',
      runtime: '运行时视角：还没有入口 e_entry；main 目前只是 .text 里的节内偏移。',
      security: '安全视角：-g 让 .o 带 .debug_*；未定义符号 puts 将在最终可执行文件里变成动态导入。',
    },
  });

  /* 4. linker script layout (tiny_flat) ----------------------------- */
  push({
    id: 'layout',
    phase: 'link',
    chapterId: '05',
    chapterLabel: '第 5 章 · 链接脚本',
    chapterHref: '/ch/05',
    title: '链接脚本：MEMORY / SECTIONS / PHDRS 决定地址',
    layer: 'real',
    summary:
      '无 libc 的 tiny_flat 用 link_flat.ld 把 .text 放在 ROM 0x400000（RX）、.rodata 在 0x401000（R）、.data 放在 RAM 0x402000（RW），.bss 紧随 .data 之后但 NOLOAD；脚本里的 3 个 PHDRS 直接对应 3 个 PT_LOAD。hello_pie 则由 GNU ld 默认脚本排成 4 个 PT_LOAD。',
    realBasis: `link_flat.ld 的 MEMORY / PHDRS / SECTIONS 与 tiny_flat 的真实节地址、程序头：${tinySections.map((item) => `${item.name} VMA ${hx(item.addr)} / off ${hx(item.offset)}`).join('，')}；PT_LOAD × ${tinyLoads.length}`,
    chapterPrompt: '第 5 章“布局沙盘”可以改 MEMORY、SECTIONS 与 AT>，观察溢出、合并与 LMA 变化。',
    file: {
      heading: '文件面板 · link_flat.ld 与 tiny_flat',
      subtitle: '链接控制脚本（-T）≠ 符号版本脚本（--version-script）',
      code: { title: 'src/tiny/link_flat.ld · 节选', lines: linkScriptSnippet },
      rows: [
        { label: '入口', value: 'ENTRY(_start) → e_entry 0x400000', note: 'tiny_flat 的真实入口', tone: 'code' },
        ...tinySections.map((item) => ({
          label: item.name ?? `section[${item.index}]`,
          value: `VMA ${hx(item.addr)} · 文件偏移 ${hx(item.offset)} · ${Number(item.size).toString(10)} B${item.type === 8 ? '（NOBITS，不占文件）' : ''}`,
          note:
            item.name === '.data'
              ? '脚本没有 AT>，所以 LMA = VMA = 0x402000；tiny_lma 用 AT> 把 LMA 放到 ROM'
              : item.name === '.bss'
                ? '.bss (NOLOAD)：文件里没有内容，装载时清零'
                : `输出节来自 *(${item.name} .${item.name?.slice(1) ?? ''}.*)`,
          tone: item.name === '.text' ? ('code' as const) : item.name === '.rodata' ? ('rodata' as const) : item.name === '.bss' ? ('bss' as const) : ('data' as const),
        })),
      ],
      chips: ['MEMORY ROM/RAM', 'PHDRS × 3', 'NOLOAD .bss', 'VMA = LMA'],
    },
    address: {
      heading: '地址空间 · tiny_flat 的 3 个 PT_LOAD',
      subtitle: 'PT_LOAD 与脚本 PHDRS 一一对应；tiny_flat 是固定地址 ET_EXEC',
      rows: [
        ...tinyLoads.map((program) => ({
          label: `PT_LOAD[${program.index}] · ${perms(program.flags)}`,
          value: `vaddr ${hx(program.vaddr)} · offset ${hx(program.offset)} · filesz ${hx(program.filesz)} · memsz ${hx(program.memsz)}`,
          note: programCoverage(tinyFlat.elf, program),
          tone: program.flags & 2 ? ('data' as const) : program.flags & 1 ? ('code' as const) : ('rodata' as const),
        })),
        {
          label: '.bss',
          value: 'VMA 0x402010 · 文件大小 0 · 内存 0x40 B',
          note: 'NOBITS：只增加第 2 个 PT_LOAD 的 memsz（0x8 → 0x50），不占文件空间',
          tone: 'bss',
        },
      ],
    },
    stack: {
      heading: '调用栈 · 空',
      subtitle: '布局阶段还没有运行',
      frames: [],
      registers: [],
    },
    lens: {
      file: '文件视角：脚本是文本文件；它不进入 ELF，只指挥链接器如何摆放输入节。',
      linker: '链接器视角：MEMORY 定义 ROM/RAM 的 ORIGIN 与 LENGTH，SECTIONS 决定输出节 VMA，PHDRS 决定生成哪些段。',
      loader: '装载器视角：内核只看脚本生成的 PT_LOAD（vaddr / offset / filesz / memsz / flags）以及 ELF 头里的 e_entry。',
      dynamic: '动态链接器视角：tiny_flat 没有 PT_DYNAMIC / PT_INTERP，是静态程序；动态链接器不会参与。',
      runtime: '运行时视角：入口 _start 直接使用 write/exit 系统调用；没有 libc 的 _start→__libc_start_main 流程。',
      security: '安全视角：把可写数据与代码分到不同页/段（RX vs RW）才是 W^X；tiny_merge 把两者合并进同一个 RWX PT_LOAD，正是反例。',
    },
  });

  /* 5. static link → hello_pie -------------------------------------- */
  push({
    id: 'link',
    phase: 'link',
    chapterId: '04',
    chapterLabel: '第 4 章 · 静态链接',
    chapterHref: '/ch/04',
    title: '链接成 hello_pie：4 个 PT_LOAD 与 4 类权限',
    layer: 'real',
    summary:
      'ld 把 hello.o、crt 启动文件与动态依赖链接成 ET_DYN PIE hello_pie：入口变成 _start 的 0x1060。GNU ld 默认脚本把内容按页对齐分成 4 个 PT_LOAD：R（头/动态表/只读数据）、RX（.init/.plt/.text/.fini）、R（.rodata/.eh_frame*）与 RW（.init_array/.dynamic/.got/.data/.bss）。',
    realBasis: `hello_pie：${helloPie.bytes.length} B、e_type ${describeElfType(elf.header.type)}、e_entry ${hexPad(elf.header.entry)}、PT_LOAD × ${loadStubs.length}；真实 readelf -lW 的 offset/vaddr/filesz/memsz/flags 与 build 命令`,
    chapterPrompt: '第 4 章会展开符号决议、归档抽取与 R_X86_64_PC32 / PLT32 的补丁计算。',
    file: {
      heading: '文件面板 · hello_pie 的程序头（PT_LOAD）',
      subtitle: 'GNU ld 默认脚本的输出；减号来自文件字节解析',
      rows: [
        ...loadStubs.map((program) => ({
          label: `PT_LOAD[${program.index}] · ${perms(program.flags)}`,
          value: `offset ${hexPad(program.offset)} · vaddr ${hexPad(program.vaddr)} · filesz ${hexPad(program.filesz)} · memsz ${hexPad(program.memsz)}`,
          note: programCoverage(elf, program),
          tone: program.flags & 2 ? ('data' as const) : program.flags & 1 ? ('code' as const) : ('rodata' as const),
        })),
        {
          label: '入口',
          value: `e_entry ${hexPad(elf.header.entry)} = _start`,
          note: '链接器从 crt1.o / Scrt1.o 里找到 _start；不是 main 的地址',
          tone: 'code',
        },
      ],
      chips: ['ET_DYN PIE', 'PT_LOAD × 4', 'GNU ld 2.42', 'e_entry 0x1060'],
      footer:
        '示例工程根目录下的等价命令：gcc -g -O0 -Wl,--build-id=sha1 src/hello/hello.c -o hello/hello_pie（-ffile-prefix-map 等可复现参数略）。',
    },
    address: {
      heading: '地址空间 · 链接后的虚拟地址（未加 load_bias）',
      subtitle: 'PIE 的 vaddr 是相对 load_bias 的 RVA',
      rows: [
        ...loadStubs.map((program) => ({
          label: `PT_LOAD[${program.index}]`,
          value: `vaddr ${hexPad(program.vaddr)} – ${hexPad(program.vaddr + program.memsz)} · ${perms(program.flags)}`,
          note: programCoverage(elf, program),
          tone: program.flags & 2 ? ('data' as const) : program.flags & 1 ? ('code' as const) : ('rodata' as const),
        })),
        { label: '.bss', value: 'vaddr 0x4010 · 8 B · NOBITS', note: '位于 PT_LOAD[5] 尾部：memsz 0x260 > filesz 0x258', tone: 'bss' },
      ],
    },
    stack: {
      heading: '调用栈 · 空',
      subtitle: '文件已经链接完成，但还没有进程',
      frames: [],
      registers: [],
    },
    lens: {
      file: '文件视角：hello_pie 是 17,160 B 的 ET_DYN；节头表在文件末尾，程序头表从 0x40 开始。',
      linker: '链接器视角：输入节被合并进输出节 .text/.rodata/.data；.rela.text 的两条重定位已经兑现（PC32 变成 rodata 真实偏移，PLT32 变成到 .plt.sec 0x1050 的位移）。',
      loader: '装载器视角：4 个 PT_LOAD 的 offset 与 vaddr 同余（模 0x1000），所以内核可以直接按页映射并 mmap。',
      dynamic: '动态链接器视角：RW 段里出现 .dynamic（DT_NEEDED libc.so.6）与 .rela.plt（puts 的 JUMP_SLOT）；ld.so 的工作在装载后开始。',
      runtime: '运行时视角：入口 0x1060 指向 _start；.init_array 与 .fini_array 已就位，等待 glibc 调用。',
      security: '安全视角：RX 代码页与 RW 数据页分离（W^X）；PT_GNU_RELRO 覆盖 0x3db8–0x4000 的 GOT/初始化数组；PT_GNU_STACK 无 X 位。',
    },
  });

  /* 6. ELF file map -------------------------------------------------- */
  push({
    id: 'elf',
    phase: 'elf',
    chapterId: '02',
    chapterLabel: '第 2 章 · 节、段与符号',
    chapterHref: '/ch/02',
    title: 'ELF 成品：文件偏移、虚拟地址与不占文件的 .bss',
    layer: 'real',
    summary:
      '同一个 hello_pie 换读者看坐标：ELF 头 64 B（e_type=ET_DYN、e_machine=x86-64、e_entry=0x1060、e_phoff=0x40、e_shoff=0x39c8）；节表描述文件里的内容，.bss 标记为 SHT_NOBITS，只占内存不占文件；同一批字节在程序头里又被归进 4 个 PT_LOAD。',
    realBasis: `hello_pie ELF 头真实字段与节头：magic ${bytesHex(bytes.subarray(0, 16))}；.text vaddr ${hx(section(elf, '.text')?.addr ?? 0)} offset ${hx(section(elf, '.text')?.offset ?? 0)}；.data offset ${hx(section(elf, '.data')?.offset ?? 0)} → vaddr ${hx(section(elf, '.data')?.addr ?? 0)}；.bss type ${section(elf, '.bss')?.type}（SHT_NOBITS）`,
    chapterPrompt: '第 1 章用字节显微镜逐字段拆 ELF 头；第 2 章的文件地图把节、段、符号与重定位叠在一起。',
    file: {
      heading: '文件面板 · ELF 头与关键节',
      subtitle: `${helloPie.path} · ${helloPie.bytes.length} B`,
      code: {
        title: '前 64 字节（ELF 头）',
        lines: [
          bytesHex(bytes.subarray(0, 16)),
          bytesHex(bytes.subarray(16, 32)),
          bytesHex(bytes.subarray(32, 48)),
          bytesHex(bytes.subarray(48, 64)),
        ],
      },
      rows: [
        { label: 'e_ident', value: `7f 45 4c 46 · ELF64 · little-endian · version 1 · OS/ABI ${elf.header.ident.osabi}`, tone: 'code' },
        { label: 'e_type / e_machine', value: `${hexPad(elf.header.type)} ${describeElfType(elf.header.type)} · ${hexPad(elf.header.machine)} ${describeMachine(elf.header.machine)}`, tone: 'muted' },
        { label: 'e_entry', value: hexPad(elf.header.entry), note: '_start 的 RVA', tone: 'code' },
        { label: '表位置', value: `e_phoff ${hexPad(elf.header.phoff)}（${elf.header.phnum} 项 × ${elf.header.phentsize} B）· e_shoff ${hexPad(elf.header.shoff)}（${elf.header.shnum} 项 × ${elf.header.shentsize} B）`, tone: 'muted' },
        ...[
          section(elf, '.text'),
          section(elf, '.rodata'),
          section(elf, '.data'),
          section(elf, '.bss'),
          section(elf, '.dynamic'),
          section(elf, '.got'),
        ]
          .filter((item): item is ElfSectionHeader => item !== undefined)
          .map((item) => ({
            label: item.name ?? `section[${item.index}]`,
            value: `vaddr ${hexPad(item.addr)} · 文件偏移 ${item.type === 8 ? '—（NOBITS）' : hexPad(item.offset)} · ${Number(item.size).toString(10)} B`,
            note: item.type === 8 ? 'SHT_NOBITS：只占 memsz，装载时清零，不占文件空间' : `Elf64_Shdr @ 文件偏移 ${hexPad(Number(elf.header.shoff) + item.index * elf.header.shentsize)}`,
            tone: item.name === '.text' ? ('code' as const) : item.name === '.rodata' ? ('rodata' as const) : item.name === '.bss' ? ('bss' as const) : item.name === '.data' ? ('data' as const) : ('dyn' as const),
          })),
      ],
      chips: ['ELF64 LSB', 'ET_DYN', '64 B header', 'SHT_NOBITS .bss'],
    },
    address: {
      heading: '地址空间 · 文件偏移 ≠ 虚拟地址（但在 PT_LOAD 内同余）',
      subtitle: '文件里用 offset，装载后用 vaddr；.bss 只存在于后者',
      rows: [
        {
          label: 'PT_LOAD[2] 内',
          value: `offset ${hexPad(loadStubs[0]?.offset ?? 0)} → vaddr ${hexPad(loadStubs[0]?.vaddr ?? 0)}`,
          note: '第一段偏移与虚拟地址相同：差 0',
          tone: 'rodata',
        },
        {
          label: 'PT_LOAD[5] 内',
          value: `offset 0x2db8 → vaddr 0x3db8（相差 0x1000）`,
          note: '.init_array / .dynamic / .got / .data 都落在这一页；文件偏移与虚拟地址模 0x1000 同余',
          tone: 'dyn',
        },
        {
          label: '.bss',
          value: 'vaddr 0x4010 – 0x4018（8 B）',
          note: '文件里没有字节；属于 PT_LOAD[5] 的 [filesz, memsz) 尾部，装载时补零',
          tone: 'bss',
        },
      ],
    },
    stack: {
      heading: '调用栈 · 空',
      subtitle: '文件结构已经完整，但还没有被 execve',
      frames: [],
      registers: [],
    },
    lens: {
      file: '文件视角：文件头给出表的位置与大小；节头表本身也在文件里（所以 .bss 的元数据占空间，内容不占）。',
      linker: '链接器视角：.symtab（36 项）与 .strtab 还在文件里；strip 时会删，而 .dynsym（7 项）必须留给 ld.so。',
      loader: '装载器视角：装载器优先读程序头而不是节头表；节头表对已加载进程来说可以完全不存在。',
      dynamic: '动态链接器视角：.dynamic 在 vaddr 0x3dc8（文件偏移 0x2dc8），由 DT_STRTAB 等虚拟地址定位，而不是用节头。',
      runtime: '运行时视角：.bss 清零发生在建立 RW 映射时；completed.0 这类变量位于 .bss。',
      security: '安全视角：.note.gnu.property（CET）与 .note.gnu.build-id 都在第一段只读页里；.got 位于 RELRO 覆盖页。',
    },
  });

  /* 7. execve / load ------------------------------------------------ */
  push({
    id: 'load',
    phase: 'load',
    chapterId: '06',
    chapterLabel: '第 6 章 · 装载与内存剧场',
    chapterHref: '/ch/06',
    title: 'execve：PT_LOAD 变成地址空间里的 4 段映射',
    layer: 'mixed',
    layerNote: 'PT_LOAD 字段、入口与 .interp 来自真实 hello_pie；PIE 基址 0x555555554000、栈与 vDSO 地址是固定演示值（教学模拟），真实运行时由 ASLR 决定。',
    summary:
      '内核读程序头：把 4 个 PT_LOAD 映射到 load_bias + RVA，权限依次 r--、r-x、r--、rw-；入口写成 0x555555555060 = 基址 + e_entry 0x1060。PT_LOAD[5] 的 memsz 比 filesz 多 8 字节（0x260 > 0x258），正好把 .bss 清零。因为存在 PT_INTERP，内核先跳到 ld-linux-x86-64.so.2，而不是直接执行 _start。',
    realBasis: `hello_pie 真实 PT_LOAD（offset/vaddr/filesz/memsz/flags）、PT_INTERP ${interp ?? '/lib64/ld-linux-x86-64.so.2'}、e_entry 0x1060；基址 0x${CAPSTONE_PIE_BASE.toString(16)} 为页内 loaderModel 的固定演示基址`,
    chapterPrompt: '第 6 章内存剧场用 tiny_flat 一次看全 11 步装载与 2D/3D 内存布局，并保留 ASLR / 种子控制。',
    file: {
      heading: '文件面板 · 程序头（内核读这张表）',
      subtitle: '程序头表 @ 文件偏移 0x40 · 13 项',
      rows: [
        { label: 'PT_INTERP[1]', value: interp ?? '/lib64/ld-linux-x86-64.so.2', note: `p_offset ${hx(elf.programHeaders.find((p) => p.type === 3)?.offset ?? 0)} · p_filesz ${elf.programHeaders.find((p) => p.type === 3)?.filesz.toString() ?? '—'} B；内核先装载 ld.so`, tone: 'dyn' },
        ...loadStubs.map((program) => ({
          label: `PT_LOAD[${program.index}] · ${perms(program.flags)}`,
          value: `offset ${hexPad(program.offset)} · vaddr ${hexPad(program.vaddr)} · filesz ${hexPad(program.filesz)} · memsz ${hexPad(program.memsz)} · align ${hexPad(program.align)}`,
          note: programCoverage(elf, program),
          tone: program.flags & 2 ? ('data' as const) : program.flags & 1 ? ('code' as const) : ('rodata' as const),
        })),
        { label: 'PT_GNU_STACK[11]', value: `p_flags ${hexPad(elf.programHeaders.find((p) => p.type === 0x6474e551)?.flags ?? 0)}（RW，无 X）`, note: '内核据此把栈映射为不可执行', tone: 'muted' },
        { label: 'PT_GNU_RELRO[12]', value: 'vaddr 0x3db8 · memsz 0x248', note: '装载后由 ld.so mprotect 成只读', tone: 'muted' },
      ],
      chips: ['PT_LOAD × 4', 'PT_INTERP', 'PT_GNU_RELRO', 'PT_GNU_STACK RW'],
    },
    address: {
      heading: `地址空间 · load_bias = ${hexPad(CAPSTONE_PIE_BASE)}（教学模拟）`,
      subtitle: '真实 ASLR 会换基址；RVA 与权限不变',
      rows: [
        ...helloPieRanges.map((_, index) => loadMappingRow(index)),
        {
          label: '入口',
          value: `${hexPad(CAPSTONE_PIE_BASE + Number(elf.header.entry))} = 基址 + 0x${elf.header.entry.toString(16)}`,
          note: '对应真实 _start RVA 0x1060；先到 ld.so，再由 ld.so 交棒',
          tone: 'code',
        },
        { label: 'ld-linux-x86-64.so.2', value: '0x7ffff7fc0000 起（示意）', note: '解释器基址固定仅用于演示；真实值随机', tone: 'dyn' },
        { label: '[stack]', value: '高地址区（示意）', note: '内核构造 argc / argv / envp / auxv；栈上限附近随机化', tone: 'muted' },
        { label: '[vdso]', value: '高地址区（示意）', note: 'AT_SYSINFO_EHDR 指向它；clock_gettime 可走快路径', tone: 'muted' },
      ],
      footer: '教学模拟部分：基址、解释器/栈/vDSO 的具体地址。真实字段：4 个 PT_LOAD 的 RVA、filesz/memsz、权限与入口 RVA。',
    },
    stack: {
      heading: '调用栈 · 内核 → 解释器入口',
      subtitle: 'execve 尚未返回到用户态执行 _start',
      frames: [
        { fn: 'execve（内核）', kind: 'kernel', note: '建立映射、填初始栈、设置 rip = ld.so 入口' },
        { fn: `ld-linux-x86-64.so.2 入口`, kind: 'loader', addr: '0x7ffff7fc0000 + 偏移（示意）', note: '之后才跳到 hello_pie 的 e_entry' },
      ],
      registers: [
        { reg: 'rip', value: '解释器入口（示意）' },
        { reg: 'rsp', value: '指向初始栈（argc、argv、envp、auxv）' },
        { reg: 'rdx', value: 'rtld_fini（由 ld.so 交给 _start）' },
      ],
      note: '内核与 ld.so 的交接是参考实现；初始栈布局遵循 x86-64 psABI。',
    },
    lens: {
      file: '文件视角：被映射的是文件里的字节；offset 与 vaddr 同余使 mmap 能直接按页映射。',
      linker: '链接器视角：4 个 PT_LOAD 是链接脚本与段规则的结果；把 .bss 放进 memsz>filesz 的 RW 段可以避免文件里存零。',
      loader: '装载器视角：内核按 PT_LOAD 建 VMA、设置权限；带 PT_INTERP 时先执行解释器；ASLR 让 load_bias 每次不同。',
      dynamic: '动态链接器视角：ld.so 以自己的固定基址映射，再读取 hello_pie 的 PT_DYNAMIC 做重定位。',
      runtime: '运行时视角：_start 的 rsp 指向内核准备好的初始栈；_start 会 pop argc 并把 argv 传给 __libc_start_main。',
      security: '安全视角：PIE 让代码基址随机化（=0x5555… 只是演示）；NX 栈来自 PT_GNU_STACK；RELRO 页即将被改为只读。',
    },
  });

  /* 8. dynamic linking ---------------------------------------------- */
  push({
    id: 'dynamic',
    phase: 'dynamic',
    chapterId: '07',
    chapterLabel: '第 7 章 · 动态链接',
    chapterHref: '/ch/07',
    title: 'ld.so：DT_NEEDED 与第一次 puts 的 PLT/GOT 接力',
    layer: 'mixed',
    layerNote: 'PLT/GOT 字节、.rela.plt、DT_NEEDED、RELRO/BIND_NOW 标志来自真实 hello_pie；ld.so 内部解析与 GOT 运行时地址归为参考实现。',
    summary:
      'hello_pie 的动态段写着 DT_NEEDED=libc.so.6、DT_FLAGS=BIND_NOW、DT_FLAGS_1=NOW|PIE（full RELRO）。ld.so 装载 libc、核对 puts@GLIBC_2.2.5 版本，并在装载时解析全部 JUMP_SLOT：GOT 0x3fd0 从文件初值 0x1030（.plt 的 push 桩）被改写为 libc puts 的真实地址，随后 .got 所在 RELRO 页变为只读。main 的 call 0x115b（e8 f0 fe ff ff）经 .plt.sec 桩 0x1050 的 jmp [rip+0x2f76] 直接跳到 GOT 0x3fd0。',
    realBasis: `hello_pie 真实 .dynamic：DT_NEEDED=${needed.join(', ') || 'libc.so.6'}、PLTGOT ${hexPad(plt.pltGot ?? 0)}、${dynamicEntries.find((entry) => entry.tag === 30)?.flagTokens.join('/') ?? 'BIND_NOW'}、${dynamicEntries.find((entry) => entry.tag === 0x6ffffffb)?.flagTokens.join('/') ?? 'NOW/PIE'}；.rela.plt：${putsGot ? `${putsGot.typeName} ${putsGot.symbolDisplayName} @ ${hexPad(putsGot.offset)}` : '—'}；.plt.sec 桩 ${hexPad(stubVa)} 字节 ${bytesHex(stubBytes)}；GOT 文件初值 ${hexPad(putsGotInitialValue)}；main 调用点 ${putsCallSite ? `${hexPad(putsCallSite.va)}: ${putsCallSite.bytesHex}` : '—'}`,
    chapterPrompt: '第 7 章只用一组真实样本 greet_lazy + libgreet.so.1，用静态连线展示 9 步 PLT/GOT 调用，并把 greet.c / libgreet.c 对应到节、符号、重定位与 SONAME / RUNPATH / VERNEED ↔ VERDEF。',
    file: {
      heading: '文件面板 · .plt.sec / .got / .rela.plt / .dynamic',
      subtitle: 'PLT 是跳板，GOT 是地址表，ld.so 是接线员',
      rows: [
        { label: 'DT_NEEDED', value: 'libc.so.6', note: '没有 DT_SONAME / DT_RUNPATH（hello_pie 只依赖系统 libc）', tone: 'dyn' },
        { label: 'DT_FLAGS / FLAGS_1', value: 'BIND_NOW · NOW | PIE', note: 'BIND_NOW：装载时解析全部重定位；配合 PT_GNU_RELRO 得到 full RELRO', tone: 'dyn' },
        {
          label: '.plt.sec 桩',
          value: `${hexPad(stubVa)} · ${bytesHex(stubBytes)}`,
          note: 'endbr64 · jmp QWORD PTR [rip+0x2f76] → GOT 0x3fd0（真实字节）',
          tone: 'code',
        },
        {
          label: '.plt 公共桩 / push 桩',
          value: '.plt[0] 0x1020 公共桩 · .plt 桩 0x1030：endbr64; push 0; jmp 0x1020',
          note: `GOT 0x3fd0 文件初值 ${hexPad(putsGotInitialValue)} 指向 0x1030（.plt 的 push 0 桩）；lazy 模式下首次调用会经它进入 PLT0 → resolver，但 hello_pie 是 BIND_NOW，装载时已被回填`,
          tone: 'muted',
        },
        {
          label: 'R_X86_64_JUMP_SLOT',
          value: putsGot ? `${putsGot.symbolDisplayName ?? 'puts@GLIBC_2.2.5'} → GOT ${hexPad(putsGot.offset)}` : '—',
          note: `.rela.plt @ 文件偏移 ${hexPad(relaPltSection?.offset ?? 0)}（vaddr ${hexPad(relaPltSection?.addr ?? 0)}）· ${relaPlt?.entries.length ?? 0} 项`,
          tone: 'dyn',
        },
        {
          label: 'main 调用点',
          value: putsCallSite ? `${hexPad(putsCallSite.va)}: ${putsCallSite.bytesHex}` : '—',
          note: putsCallSite ? `e8 rel32：下一条指令 ${hexPad(putsCallSite.va + 5)} + 位移 = ${hexPad(putsCallSite.target)}（.plt.sec 桩）` : '',
          tone: 'code',
        },
        {
          label: '.rodata 字符串',
          value: `${hexPad(rodataStringVa)}: "${firstOutput}"`,
          note: '.rodata 与 .text 分开页；字符串只读',
          tone: 'rodata',
        },
      ],
      chips: ['DT_NEEDED libc.so.6', 'full RELRO + BIND_NOW', 'PLT0 0x1020', 'GOT 0x3fd0'],
      footer: '运行时 GOT 槽里 libc puts 的具体地址由 ASLR 决定，这里只写“由 ld.so 写入”，不编造数值。SONAME / RUNPATH 与 GREET_1.0 的单样本连线请到第 7 章看 greet_lazy + libgreet.so.1。',
    },
    address: {
      heading: '地址空间 · GOT 0x3fd0 → libc puts（运行时解析）',
      subtitle: 'PLT 桩与 GOT 同在 RX/RW 映射中；RELRO 页即将变只读',
      rows: [
        { label: 'GOT 槽 0x3fd0', value: `文件初值 ${hexPad(putsGotInitialValue)}（.plt push 桩） → 运行时 libc!puts`, note: 'BIND_NOW：装载时写入；真实地址 = libc 基址 + puts 偏移（随 ASLR 变化）', tone: 'dyn' },
        { label: '.plt.sec 0x1050', value: 'endbr64 · jmp [rip+0x2f76] → [0x3fd0]', note: 'CET 风格 PLT：.plt.sec 负责跳转，.plt 只保留 lazy 回退桩', tone: 'code' },
        { label: 'RELRO 范围', value: '0x3db8 + 0x248 → 0x4000', note: '覆盖 .init_array/.fini_array/.dynamic/.got/.data；mprotect 后为 r--p（参考实现时机）', tone: 'muted' },
        { label: 'libc.so.6 映射', value: '高地址区（示意）', note: '真实基址随机；puts 实现地址由符号版本 GLIBC_2.2.5 解析', tone: 'muted' },
      ],
    },
    stack: {
      heading: '调用栈 · ld.so → main',
      subtitle: '重定位与 RELRO 完成后，ld.so 交棒给 e_entry（0x1060）',
      frames: [
        { fn: '_dl_start / 重定位', kind: 'loader', note: 'ld.so 内部（参考实现）：装载 libc → 版本检查 → 写 GOT → mprotect RELRO' },
        { fn: 'hello_pie!_start', kind: 'binary', addr: `base + ${hexPad(startVa)}`, note: 'ld.so 跳回程序入口' },
      ],
      registers: [
        { reg: 'rip', value: `base + ${hexPad(startVa)}（_start）` },
        { reg: 'rsp', value: '初始栈（argc / argv / envp / auxv）' },
        { reg: 'rdx', value: 'rtld_fini' },
      ],
      note: 'ld.so 内部函数名与调用顺序是参考实现；_start 地址、GOT 槽、字节与 PLT 桩来自真实文件。',
    },
    lens: {
      file: '文件视角：.rela.plt 只有 1 项（puts JUMP_SLOT @ 0x3fd0）；.got 文件初值指向 .plt 的 push 桩 0x1030。',
      linker: '链接器视角：链接器为 puts 生成 .plt.sec 桩与 JUMP_SLOT，并把 call 的 PLT32 重定位解析到桩地址 0x1050。',
      loader: '装载器视角：PT_INTERP 先装载 ld.so；ld.so 读取 PT_DYNAMIC（而不是节头）来定位 .rela.plt 与 .got。',
      dynamic: '动态链接器视角：DT_NEEDED 决定装载 libc.so.6；GLIBC_2.2.5 版本匹配；BIND_NOW 让 GOT 在 main 之前就绪，RELRO 页随后只读。',
      runtime: '运行时视角：main 第一次调用 puts 不需要再进 resolver，直接走 .plt.sec → GOT → libc puts。',
      security: '安全视角：full RELRO + BIND_NOW 让 GOT 在装载后不可写，降低 GOT 覆盖攻击面；对比 greet_lazy 的 partial RELRO。',
    },
  });

  /* 9. _start → __libc_start_main ---------------------------------- */
  push({
    id: 'start',
    phase: 'runtime',
    chapterId: '08',
    chapterLabel: '第 8 章 · 运行时接力',
    chapterHref: '/ch/08',
    title: '_start：从 e_entry 走到 __libc_start_main',
    layer: 'mixed',
    layerNote: '_start 字节、lea 目标、GOT 槽与 hlt 位置来自真实 hello_pie；__libc_start_main 内部流程以参考实现表示。',
    summary:
      `e_entry=0x1060 正是 _start：前 4 字节 endbr64，随后整理 argc/argv 并保存 rtld_fini；lea rdi,[rip+0xca] 算出 main=0x1149，call QWORD PTR [GOT ${facts.startCheck.callGotSlot ? hexPad(facts.startCheck.callGotSlot) : '0x3fd8'}] 进入 libc 的 __libc_start_main。` +
      `调用之后的 hlt（${chipOrDash(facts.startCheck.hltAt)}）只是防止意外返回。glibc 接管后先跑 .init_array，再把 main 当作函数调用。`,
    realBasis: `hello_pie：_start @ ${hexPad(startVa)}（大小 ${startSym?.size.toString() ?? '—'} B，字节 ${bytesHex(startBytes.subarray(0, 16))}…）；startCheck.leaMain=${hexPad(facts.startCheck.leaMain ?? mainVa)}、callGotSlot=${chipOrDash(facts.startCheck.callGotSlot)}、hltAt=${chipOrDash(facts.startCheck.hltAt)}；GOT ${chipOrDash(facts.got.libcStartMain?.slot)} → ${facts.got.libcStartMain?.symbol ?? '__libc_start_main@GLIBC_2.34'}`,
    chapterPrompt: '第 8 章用 18 步时间线逐条指令、逐个寄存器走完 _start → __libc_start_main → main → exit。',
    file: {
      heading: '文件面板 · _start 与 GOT',
      subtitle: '入口字节（.text @ 0x1060）',
      code: {
        title: `_start @ ${hexPad(startVa)}（38 B 真实字节）`,
        lines: [bytesHex(startBytes.subarray(0, 19)), bytesHex(startBytes.subarray(19, 38))],
      },
      rows: [
        { label: '_start', value: `${hexPad(startVa)} · ${startSym?.size.toString() ?? '38'} B`, note: 'e_entry 与符号 _start 相同', tone: 'code' },
        { label: 'lea rdi → main', value: hexPad(facts.startCheck.leaMain ?? mainVa), note: '真实 lea 位移计算；rsi=argc、rdx=argv、rcx/r8=0、r9=rtld_fini', tone: 'code' },
        { label: 'GOT __libc_start_main', value: `${chipOrDash(facts.got.libcStartMain?.slot)} → ${facts.got.libcStartMain?.symbol ?? '__libc_start_main@GLIBC_2.34'}`, note: 'R_X86_64_GLOB_DAT；运行时由 ld.so 写入 libc 地址', tone: 'dyn' },
        { label: 'call 之后', value: `hlt @ ${chipOrDash(facts.startCheck.hltAt)}`, note: '正常流程不会返回到这里', tone: 'muted' },
        { label: 'DT_INIT / DT_FINI', value: `${hexPad(initSym?.value ?? 0x1000)} / ${hexPad(finiSym?.value ?? 0x1168)}`, note: '真实符号 _init / _fini；由 glibc 调用（参考实现）', tone: 'muted' },
      ],
      chips: ['e_entry 0x1060', 'lea rdi → 0x1149', 'GOT 0x3fd8', `hlt ${chipOrDash(facts.startCheck.hltAt)}`],
      footer: '栈指针只写含义，不写死 ASLR 地址；rsp 在 _start 里由内核构造的初始栈决定。',
    },
    address: {
      heading: '地址空间 · 初始栈与 GOT',
      subtitle: '内核按 x86-64 psABI 布局初始栈（示意）',
      rows: [
        { label: '[rsp]', value: 'argc（整数）', note: 'pop rsi 之后 rsp 指向 argv[0]', tone: 'muted' },
        { label: 'argv[0]', value: '程序路径字符串', note: '后跟 NULL、envp[]、auxv[]（AT_ENTRY / AT_PHDR / AT_SYSINFO_EHDR…）', tone: 'muted' },
        { label: 'GOT 0x3fd8', value: 'libc!__libc_start_main 的真实地址', note: '在 .got（RELRO 页）里，由 ld.so 装载时写入', tone: 'dyn' },
        { label: '返回地址', value: 'call 指令自动压栈', note: '之后才是 _start 的 hlt 位置', tone: 'muted' },
      ],
    },
    stack: {
      heading: '调用栈 · __libc_start_main → _start',
      subtitle: '进入 glibc 初始化流程',
      frames: [
        { fn: '__libc_start_main', kind: 'libc', note: 'glibc 内部（参考实现）' },
        { fn: '_start', kind: 'binary', addr: hexPad(startVa), note: 'e_entry；call 之后是 hlt' },
      ],
      registers: [
        { reg: 'rip', value: 'libc!__libc_start_main（参考实现）' },
        { reg: 'rdi', value: `${hexPad(facts.startCheck.leaMain ?? mainVa)}（main）` },
        { reg: 'rsi', value: 'argc' },
        { reg: 'rdx', value: 'argv（栈上指针）' },
        { reg: 'rcx / r8', value: '0 / 0（init / fini）' },
        { reg: 'r9', value: 'rtld_fini' },
      ],
      note: 'glibc 内部函数名与顺序随版本变化；真实寄存器赋值来自 _start 字节。',
    },
    lens: {
      file: '文件视角：_start 的 38 个字节全部在 .text @ 0x1060；call rel32 的位移指向 GOT 0x3fd8。',
      linker: '链接器视角：crt1.o 提供 _start，链接器把 GOT 槽登记为 R_X86_64_GLOB_DAT __libc_start_main@GLIBC_2.34。',
      loader: '装载器视角：e_entry 指向的是 _start，不是 main；kernel 把控制权交给 ld.so，ld.so 再跳到这里。',
      dynamic: '动态链接器视角：GOT 0x3fd8 的 GLOB_DAT 槽在装载时被写入 libc 的 __libc_start_main 地址；版本为 GLIBC_2.34。',
      runtime: '运行时视角：rdi=main、rsi=argc、rdx=argv、r9=rtld_fini；glibc 用这些参数建立 libc 运行环境后调用 main。',
      security: '安全视角：_start 以 endbr64 开头（CET IBT 的间接跳转落点）；GOT 槽位于 RELRO 保护范围内。',
    },
  });

  /* 10. init / fini arrays ------------------------------------------ */
  const initEntry = facts.initArray[0];
  const finiEntry = facts.finiArray[0];
  push({
    id: 'init',
    phase: 'runtime',
    chapterId: '08',
    chapterLabel: '第 8 章 · 运行时接力',
    chapterHref: '/ch/08',
    title: '.init_array / .fini_array：main 前后的隐藏函数',
    layer: 'mixed',
    layerNote: '数组内容、槽地址、R_X86_64_RELATIVE addend 与符号来自真实 hello_pie；glibc 调用时机用参考实现表示。',
    summary:
      `hello_pie 的 .init_array 只有一项：槽 0x3db8 经 R_X86_64_RELATIVE（addend 0x${(initEntry?.addend ?? 0x1140).toString(16)}）指向 frame_dummy（${hexPad(initEntry?.functionVa ?? 0x1140)}）；.fini_array 只有 __do_global_dtors_aux（${hexPad(finiEntry?.functionVa ?? 0x1100)}）。它们没有输出；对比第 8 章 runtime 样本还有 before_main / after_main 与两个 atexit，且只有 runtime 带 PT_TLS。`,
    realBasis: `.init_array @ ${hexPad(initEntry?.slot ?? 0x3db8)} → ${initEntry?.displayName ?? 'frame_dummy'} @ ${hexPad(initEntry?.functionVa ?? 0x1140)}（${initEntry?.relocationType ?? 'R_X86_64_RELATIVE'}，addend 0x${(initEntry?.addend ?? 0x1140).toString(16)}）；.fini_array @ ${hexPad(finiEntry?.slot ?? 0x3dc0)} → ${finiEntry?.displayName ?? '__do_global_dtors_aux'} @ ${hexPad(finiEntry?.functionVa ?? 0x1100)}（addend 0x${(finiEntry?.addend ?? 0x1100).toString(16)}）；PT_TLS ${facts.tls ? '存在' : '不存在'}；DT_INIT ${hexPad(initSym?.value ?? 0x1000)}、DT_FINI ${hexPad(finiSym?.value ?? 0x1168)}`,
    chapterPrompt: '第 8 章的 RuntimeRelay 对比 runtime（18 步）与 runtime_order（21 步）：构造/析构优先级、atexit LIFO 与真实 stdout。',
    file: {
      heading: '文件面板 · 数组槽与重定位',
      subtitle: '数组里存的是 64 位指针；PIE 装载后由 R_X86_64_RELATIVE 写入真实地址',
      rows: [
        { label: '.init_array', value: `${hexPad(initEntry?.slot ?? 0x3db8)} → ${initEntry?.displayName ?? 'frame_dummy'} @ ${hexPad(initEntry?.functionVa ?? 0x1140)}`, note: `文件初值 ${hexPad(initEntry?.fileValue ?? 0x1140)} = addend；${initEntry?.relocationType ?? 'R_X86_64_RELATIVE'}`, tone: 'code' },
        { label: '.fini_array', value: `${hexPad(finiEntry?.slot ?? 0x3dc0)} → ${finiEntry?.displayName ?? '__do_global_dtors_aux'} @ ${hexPad(finiEntry?.functionVa ?? 0x1100)}`, note: `文件初值 ${hexPad(finiEntry?.fileValue ?? 0x1100)} = addend；${finiEntry?.relocationType ?? 'R_X86_64_RELATIVE'}`, tone: 'code' },
        { label: '数组元素', value: `${facts.initArray.length} 个 init / ${facts.finiArray.length} 个 fini`, note: '都是 crt 辅助函数（role=crt），静默运行', tone: 'muted' },
        { label: 'DT_INIT / _init', value: `${hexPad(initSym?.value ?? 0x1000)} · ${bytesHex(bytesAtVa(elf, bytes, Number(initSym?.value ?? 0x1000), 4))}…`, note: '在 .init_array 之前运行；检查弱符号 __gmon_start__', tone: 'muted' },
        { label: 'PT_TLS', value: 'hello_pie 没有 PT_TLS', note: 'TLS 在 runtime / libtls.so.1 里才有：PT_TLS vaddr 0x3d94、.tdata 34 12 00 00', tone: 'warn' },
      ],
      chips: ['init_array 1 项', 'fini_array 1 项', 'R_X86_64_RELATIVE', '无 PT_TLS'],
    },
    address: {
      heading: '地址空间 · 数组槽 → 函数（已加基址）',
      subtitle: 'RELATIVE 重定位：写入 B + A',
      rows: [
        { label: `.init_array @ base+0x3db8`, value: `→ base + ${hexPad(initEntry?.functionVa ?? 0x1140)}（${initEntry?.displayName ?? 'frame_dummy'}）`, note: `A = 0x${(initEntry?.addend ?? 0x1140).toString(16)}；演示基址下为 ${hexPad(CAPSTONE_PIE_BASE + (initEntry?.functionVa ?? 0x1140))}`, tone: 'code' },
        { label: `.fini_array @ base+0x3dc0`, value: `→ base + ${hexPad(finiEntry?.functionVa ?? 0x1100)}（${finiEntry?.displayName ?? '__do_global_dtors_aux'}）`, note: `A = 0x${(finiEntry?.addend ?? 0x1100).toString(16)}；demo base 下为 ${hexPad(CAPSTONE_PIE_BASE + (finiEntry?.functionVa ?? 0x1100))}`, tone: 'code' },
        { label: '.init / .fini', value: `0x1000 / 0x1168`, note: '位于 RX 代码页，DT_INIT / DT_FINI 直接给出 RVA', tone: 'muted' },
      ],
    },
    stack: {
      heading: '调用栈 · 初始化接力',
      subtitle: '__libc_start_main 先调用初始化函数，再调用 main',
      frames: [
        { fn: 'call_init（glibc 参考实现）', kind: 'libc', note: '依次跑 DT_INIT 与 .init_array' },
        { fn: '_init', kind: 'binary', addr: hexPad(initSym?.value ?? 0x1000), note: 'DT_INIT' },
        { fn: initEntry?.displayName ?? 'frame_dummy', kind: 'binary', addr: hexPad(initEntry?.functionVa ?? 0x1140), note: '.init_array[0]（crt，静默）' },
      ],
      registers: [{ reg: 'rip', value: `${hexPad(initEntry?.functionVa ?? 0x1140)}（frame_dummy，RVA）` }],
      note: 'glibc 的调用循环是参考实现；数组槽、addend 与函数地址是真实 ELF 数据。',
    },
    lens: {
      file: '文件视角：.init_array @ 文件偏移 0x2db8（vaddr 0x3db8）8 字节；文件初值 0x1140 是 RELATIVE addend。',
      linker: '链接器视角：crtbegin/crtend 与 frame_dummy 贡献数组项；链接器生成 .rela.dyn 的 R_X86_64_RELATIVE 让 PIE 在装载时把 RVA 加上基址。',
      loader: '装载器视角：数组页在 RW PT_LOAD 中，装载后、mprotect RELRO 前由 ld.so 写入重定位值。',
      dynamic: '动态链接器视角：DT_INIT_ARRAY / DT_INIT_ARRAYSZ（0x3db8 / 8）与 DT_INIT（0x1000）是动态段里真实存在的标签。',
      runtime: '运行时视角：构造函数正序、析构函数逆序；hello_pie 只有 crt 的静默项，runtime_order 才有 ctor/dtor 优先级与 atexit LIFO。',
      security: '安全视角：函数指针数组 .init_array 位于 RELRO 页内，full RELRO 下装载后只读；否则它也是控制流劫持目标。',
    },
  });

  /* 11. main + output ----------------------------------------------- */
  push({
    id: 'main',
    phase: 'runtime',
    chapterId: '08',
    chapterLabel: '第 8 章 · 运行时接力',
    chapterHref: '/ch/08',
    title: 'main：一次调用，stdout 出现 “Hello from ELF!”',
    layer: 'real',
    summary:
      `__libc_start_main 调用 main（${hexPad(mainVa)}）。main 把 .rodata 中的 "${firstOutput}" 地址放进 rdi，在 ${putsCallSite ? hexPad(putsCallSite.va) : '0x115b'} 调用 puts@plt；经 .plt.sec 桩与 GOT 进入 libc 的 puts，返回 0。真实运行结果：stdout 一行，退出码 ${helloRun.exitCode}。`,
    realBasis: `hello_pie：main @ ${hexPad(mainVa)}（${mainSym?.size.toString() ?? '30'} B，字节 ${bytesHex(mainBytes.subarray(0, 12))}…）；puts 调用点 ${putsCallSite ? `${hexPad(putsCallSite.va)}: ${putsCallSite.bytesHex}` : '—'}；.rodata 字符串 @ ${hexPad(rodataStringVa)}；真实 run.stdout = ${JSON.stringify(helloRun.stdout)}，exitCode=${helloRun.exitCode}`,
    chapterPrompt: '第 8 章继续走完 main 返回之后的 exit → atexit → fini_array → _exit；runtime 样本还会展示 TLS 读写与多条真实输出。',
    file: {
      heading: '文件面板 · main 与 .rodata',
      subtitle: '真实指令字节与字符串',
      code: {
        title: `main @ ${hexPad(mainVa)}（${mainSym?.size.toString() ?? '30'} B）`,
        lines: [bytesHex(mainBytes.subarray(0, 15)), bytesHex(mainBytes.subarray(15))],
      },
      rows: [
        { label: 'main', value: `${hexPad(mainVa)} · ${mainSym?.size.toString() ?? '30'} B`, note: '符号表真实项；被 _start 的 lea rdi 指向', tone: 'code' },
        { label: 'puts 调用点', value: putsCallSite ? `${hexPad(putsCallSite.va)}: ${putsCallSite.bytesHex}` : '0x115b', note: `rel32 目标 = .plt.sec ${hexPad(putsCallSite?.target ?? 0x1050)}（RVA）`, tone: 'code' },
        { label: '.rodata 字符串', value: `${hexPad(rodataStringVa)}: "${firstOutput}"`, note: '.rodata 真实内容（文件偏移 0x2004 起，NUL 结尾）', tone: 'rodata' },
        { label: 'return', value: 'eax = 0（return 0）', note: '回到 __libc_start_main，随后调用 exit(0)', tone: 'muted' },
      ],
      chips: ['main 0x1149', 'puts@plt 0x1050', 'stdout 1 行', 'exit 0'],
    },
    address: {
      heading: '地址空间 · 代码页与只读数据页',
      subtitle: '执行流跨 .text 与 .plt.sec；字符串在 .rodata 只读页',
      rows: [
        { label: '基址 + 0x1149', value: `main（RX 页 base + 0x1000）`, note: '演示基址下 RIP 从 0x555555555149 开始', tone: 'code' },
        { label: '基址 + 0x1050', value: '.plt.sec 桩（同一 RX 页）', note: 'jmp [GOT 0x3fd0] 跳到 libc', tone: 'code' },
        { label: '基址 + 0x2004', value: '"Hello from ELF!"（R 页 base + 0x2000）', note: 'rdi 指向这里；.rodata 不可写', tone: 'rodata' },
        { label: 'libc puts', value: '高地址区（示意）', note: 'GOT 0x3fd0 已在装载时解析为 libc puts 地址', tone: 'dyn' },
      ],
    },
    stack: {
      heading: '调用栈 · puts 返回 main',
      subtitle: '调用栈深度 2（外加 glibc 启动帧）',
      frames: [
        { fn: 'puts', kind: 'libc', note: 'glibc 实现（参考实现）：向 stdout 写字符串并换行' },
        { fn: 'main', kind: 'binary', addr: hexPad(mainVa), note: 'call @ 0x115b；返回 0' },
        { fn: '__libc_start_main', kind: 'libc', note: '参考实现' },
      ],
      registers: [
        { reg: 'rip', value: `${hexPad(putsCallSite?.va ?? 0x115b)}（调用点，RVA）` },
        { reg: 'rdi', value: `→ ${hexPad(rodataStringVa)} "${firstOutput}"` },
        { reg: 'rax', value: '0（main 返回值）' },
        { reg: 'rsp', value: '栈上返回地址与 main 栈帧（示意）' },
      ],
      note: 'libc puts 内部实现是参考实现；调用点字节、字符串地址与 stdout 是真实数据。',
    },
    lens: {
      file: '文件视角：main 只有 30 字节；关键两处是 lea rdi 指向 .rodata 0x2004 与 call 0x115b 的 rel32（e8 f0 fe ff ff）。',
      linker: '链接器视角：main 对 puts 的 PLT32 引用在最终 ELF 里变成 visit .plt.sec 0x1050 的 PC 相对调用；对 .rodata 的引用变成 RIP 相对 lea。',
      loader: '装载器视角：执行 main 时，.text 在 RX 页，.rodata 在 R 页；页表权限阻止写 .rodata。',
      dynamic: '动态链接器视角：main 调用的是 .plt.sec 跳板，不是硬编码的 libc 地址；GOT 0x3fd0 由 ld.so 填充。',
      runtime: '运行时视角：stdout 写入真实 "Hello from ELF!"（一行）；main 返回 0 后控制权回到 __libc_start_main。',
      security: '安全视角：puts 调用间接经过 GOT；full RELRO 保证 GOT 在运行时不可被改写。.rodata 只读防止字符串被篡改。',
    },
    output: [firstOutput],
  });

  /* 12. exit -------------------------------------------------------- */
  push({
    id: 'exit',
    phase: 'exit',
    chapterId: '08',
    chapterLabel: '第 8 章 · 运行时接力',
    chapterHref: '/ch/08',
    title: 'main 返回 0：exit → _fini → _exit',
    layer: 'mixed',
    layerNote: '退出码、stdout、.fini_array、_fini 地址来自真实 ELF / 运行记录；exit 内部调用顺序是参考实现。',
    summary:
      `main 的 return 0 回到 __libc_start_main，它调用 exit(${helloRun.exitCode})：执行退出处理器（hello_pie 没有 atexit，因此没有额外输出），再按逆序跑 .fini_array（${finiEntry?.displayName ?? '__do_global_dtors_aux'} @ ${hexPad(finiEntry?.functionVa ?? 0x1100)}）与 DT_FINI _fini（${hexPad(finiSym?.value ?? 0x1168)}），最后 _exit(${helloRun.exitCode}) 把退出码交还内核。真实运行 stdout 仍只有一行。`,
    realBasis: `hello_pie：退出码 ${helloRun.exitCode}、stdout ${JSON.stringify(helloRun.stdout)}；.fini_array @ ${hexPad(finiEntry?.slot ?? 0x3dc0)} → ${finiEntry?.displayName ?? '__do_global_dtors_aux'}；DT_FINI ${hexPad(finiSym?.value ?? 0x1168)}；没有 atexit 注册点（第 8 章 runtime 样本才有 on_exit_handler）`,
    chapterPrompt: '第 8 章完整展示 atexit LIFO 与多构造函数 / 析构函数的真实顺序；第 9 章的 strip 实验室里，三个变体运行 stdout 与此完全一致。',
    file: {
      heading: '文件面板 · 退出相关字段',
      subtitle: 'main 之后仍要清理 .fini_array 与 _fini',
      rows: [
        { label: '退出码', value: `${helloRun.exitCode}`, note: '真实 run.exitCode；shell 里可用 echo $? 观察', tone: 'code' },
        { label: '.fini_array', value: `${hexPad(finiEntry?.slot ?? 0x3dc0)} → ${finiEntry?.displayName ?? '__do_global_dtors_aux'} @ ${hexPad(finiEntry?.functionVa ?? 0x1100)}`, note: '逆序执行（这里只有 1 项）', tone: 'code' },
        { label: '_fini', value: `${hexPad(finiSym?.value ?? 0x1168)} · DT_FINI`, note: `字节 ${bytesHex(bytesAtVa(elf, bytes, Number(finiSym?.value ?? 0x1168), 13))}`, tone: 'code' },
        { label: 'atexit', value: 'hello_pie 未注册退出处理器', note: 'runtime 样本注册 on_exit_handler 后会按 LIFO 输出 [atexit] handler', tone: 'muted' },
        { label: 'stdout', value: `"${firstOutput}"`, note: '一行，末尾 \\n；没有其他输出', tone: 'muted' },
      ],
      chips: ['exit code 0', 'stdout 1 行', '.fini_array 1 项', 'DT_FINI 0x1168'],
    },
    address: {
      heading: '地址空间 · 进程收尾',
      subtitle: '_exit 之后，内核回收地址空间与页表',
      rows: [
        { label: '_exit(0)', value: '系统调用：终止当前线程 / 进程', note: '内核释放 VMA、页表与物理页；不再返回用户态', tone: 'muted' },
        { label: '剩余的映射', value: 'hello_pie 4 段 + ld.so + libc + 栈 + vdso', note: '随进程退出全部撤销', tone: 'muted' },
        { label: '退出状态', value: 'exit status = 0', note: '父进程 waitpid 可读到 0', tone: 'code' },
      ],
    },
    stack: {
      heading: '调用栈 · 退出路径（参考实现）',
      subtitle: 'glibc 收尾与内核终止',
      frames: [
        { fn: '_exit / exit_group（内核）', kind: 'kernel', note: '终止进程；不返回' },
        { fn: '_fini', kind: 'binary', addr: hexPad(finiSym?.value ?? 0x1168), note: 'DT_FINI' },
        { fn: finiEntry?.displayName ?? '__do_global_dtors_aux', kind: 'binary', addr: hexPad(finiEntry?.functionVa ?? 0x1100), note: '.fini_array[0]（逆序）' },
        { fn: 'exit（glibc 参考实现）', kind: 'libc', note: '退出处理器 → fini_array → _fini' },
        { fn: '__libc_start_main', kind: 'libc', note: 'main 返回后调用 exit(ret)' },
      ],
      registers: [{ reg: 'rdi', value: '0（exit status）' }, { reg: 'rip', value: '内核态（参考实现）' }],
      note: 'glibc 内部函数名与顺序是参考实现；退出码与 stdout 来自真实运行记录。',
    },
    lens: {
      file: '文件视角：main 结束后，文件字节不再变化；.fini_array 与 _fini 只是代码/数据页上的最后两站。',
      linker: '链接器视角：.fini_array 与 DT_FINI 在链接时写入；crtn.o 提供 _fini，crtend 贡献数组边界。',
      loader: '装载器视角：进程退出时内核拆除页表与 VMA；所有映射消失。',
      dynamic: '动态链接器视角：真实 glibc 还会通过 rtld_fini 调用 _dl_fini（参考实现），卸载共享库并运行其析构函数。',
      runtime: '运行时视角：exit → 退出处理器（LIFO）→ fini_array（逆序）→ _fini → _exit；hello_pie 只有后两步有内容但无输出。',
      security: '安全视角：退出码 0 只是状态；strip 后的 runtime_stripped 仍输出同样的 stdout，说明删符号/调试信息不影响行为。',
    },
  });

  /* 13. security ---------------------------------------------------- */
  const hardeningRow = (id: string, tone: CapstoneRowTone): CapstoneRow => {
    const check = hardeningById[id];
    const symbol = check.status === 'pass' ? '✓ 通过' : check.status === 'warn' ? '! 注意' : 'i 信息';
    return {
      label: check.label,
      value: `${symbol} · ${check.summary}`,
      note: check.evidence[0]?.value,
      tone,
    };
  };
  push({
    id: 'security',
    phase: 'security',
    chapterId: '09',
    chapterLabel: '第 9 章 · 安全与调试',
    chapterHref: '/ch/09',
    title: '安全视角：hello_pie 的加固证据链',
    layer: 'real',
    summary:
      '不靠“看起来安全”，而是逐项找字段：hello_pie 是 ET_DYN + PT_INTERP + DF_1_PIE（PIE）、PT_GNU_STACK 无 X（NX）、DT_FLAGS/FLAGS_1 + PT_GNU_RELRO（full RELRO）、无 RWX PT_LOAD（W^X）、.note.gnu.property 声明 IBT + SHSTK（CET）；未检测到 __stack_chk_fail 与 *_chk（-O0 构建没有触发栈保护 / FORTIFY）。徽章是启发式，不是完整安全评估。',
    realBasis: `analyzeHardening(hello_pie)：通过 ${hardening.counts.pass} / 注意 ${hardening.counts.warn} / 信息 ${hardening.counts.info}；PIE e_type=${hexPad(elf.header.type)} + PT_INTERP + DF_1_PIE；RELRO PT_GNU_RELRO 0x3db8 + 0x248、DT_FLAGS=${dynamicEntries.find((e) => e.tag === 30)?.value.toString() ?? '0x8'}（BIND_NOW）、DT_FLAGS_1=${dynamicEntries.find((e) => e.tag === 0x6ffffffb)?.value.toString() ?? '—'}（NOW | PIE）；CET note 原文含 IBT/SHSTK；Build ID ${hardeningById.buildId.evidence[0]?.value.slice(0, 16) ?? '—'}…`,
    chapterPrompt: '第 9 章对比 greet_lazy（partial RELRO）、greet_norelro、greet_nopie、greet_hardened（真实 canary + FORTIFY）与 tiny_merge（RWX），每个徽章都能展开原始字节证据。',
    file: {
      heading: '文件面板 · 八项加固启发式',
      subtitle: '每项都对应真实字段 / 字节 / 符号；非安全扫描器',
      rows: [
        hardeningRow('pie', 'code'),
        hardeningRow('nx', 'muted'),
        hardeningRow('relro', 'dyn'),
        hardeningRow('wx', 'muted'),
        hardeningRow('canary', 'warn'),
        hardeningRow('fortify', 'warn'),
        hardeningRow('cet', 'code'),
        hardeningRow('buildId', 'muted'),
      ],
      chips: [
        `通过 ${hardening.counts.pass}`,
        `注意 ${hardening.counts.warn}`,
        `信息 ${hardening.counts.info}`,
        '启发式',
      ],
      footer: '边界：徽章只说明 ELF 中是否存在相应字段 / 符号 / 标记，不判断内核 / CPU 是否真正启用 CET，也不构成完整安全评估。',
    },
    address: {
      heading: '地址空间 · 装载后的权限与保护（参考实现时机）',
      subtitle: '真实 PT_LOAD / PT_GNU_RELRO / PT_GNU_STACK 字段决定权限',
      rows: [
        { label: 'RX 代码页', value: 'base + 0x1000 – base + 0x2000 · r-xp', note: '不能写；代码不可自修改', tone: 'code' },
        { label: 'RELRO 页', value: 'base + 0x3db8 – base + 0x4000 · r--p', note: 'ld.so 完成重定位后 mprotect 只读；覆盖 .got（0x3fb8–0x4000）、.dynamic、.init_array', tone: 'dyn' },
        { label: 'RW 数据页', value: 'base + 0x4000 – base + 0x5000 · rw-p', note: '.data 与 .bss（completed.0）；不含可执行权限', tone: 'data' },
        { label: '栈', value: '高地址区（示意）· rw-p（NX）', note: 'PT_GNU_STACK p_flags 0x6 没有 PF_X', tone: 'muted' },
        { label: 'CET', value: 'IBT + SHSTK 已声明', note: '是否启用取决于内核 / CPU / 加载器（参考实现）', tone: 'muted' },
      ],
    },
    stack: {
      heading: '调用栈 · 控制流保护',
      subtitle: '安全视角关心“控制流能被谁改写”',
      frames: [
        { fn: 'main → puts@plt', kind: 'binary', addr: '0x1050 / 0x115b', note: '间接跳转落在 endbr64（CET IBT）' },
        { fn: 'GOT 0x3fd0', kind: 'loader', note: 'full RELRO 下只读，运行时不能改写跳转目标' },
      ],
      registers: [],
      note: 'CET 运行时启用条件与 mprotect 时机是参考说明；徽章证据来自真实 ELF 字段。',
    },
    lens: {
      file: '文件视角：e_type 原始字节 03 00、PT_INTERP、DT_FLAGS_1 0x08000001、PT_GNU_STACK flags 0x6、PT_GNU_RELRO 0x3db8+0x248 都是可逐字节核对的证据。',
      linker: '链接器视角：-z relro、-z now、--build-id=sha1 与 CET 属性由链接参数写入；hello_pie 默认带 full RELRO，而 greet_lazy 没有 -z now。',
      loader: '装载器视角：内核按 PT_GNU_STACK 决定栈 NX；ld.so 按 DT_FLAGS/FLAGS_1 与 PT_GNU_RELRO 决定何时解析、何时只读化。',
      dynamic: '动态链接器视角：BIND_NOW 是 full RELRO 的前提；如果去掉它，GOT.PLT 留在 RELRO 页外保持可写（greet_lazy 的 partial RELRO）。',
      runtime: '运行时视角：-O0 的 hello_pie 没有 canary / FORTIFY；是否启用 CET 运行时保护还要看内核、CPU 与加载器。',
      security: '安全视角：PIE 让基址随机化、NX 保护栈、W^X 分离代码与数据、full RELRO 冻结 GOT、CET 标记间接分支；但 canary/FORTIFY 未命中，仍需看编译选项。',
    },
  });

  /* 14. debug / strip ----------------------------------------------- */
  push({
    id: 'debug',
    phase: 'security',
    chapterId: '09',
    chapterLabel: '第 9 章 · 安全与调试',
    chapterHref: '/ch/09',
    title: '调试与剥离：.symtab、.debug_* 与 .dynsym',
    layer: 'real',
    summary:
      `带 -g 的 hello_pie 保留 .symtab（${symbolCount(elf, 'symtab')} 项，含局部与调试符号）和 ${debugSections(elf).length} 个 .debug_* 节；调试器据此把 ${hexPad(mainVa)} 映射回 hello.c 的 main。运行时真正需要的是 .dynsym（${symbolCount(elf, 'dynsym')} 项）。strip --strip-all 会删除 .symtab 与 .debug_* 但保留 .dynsym；objcopy --only-keep-debug 把调试信息外置为 .debug 文件，再用 .gnu_debuglink 关联（第 9 章 runtime 四变体实测）。`,
    realBasis: `hello_pie：.symtab ${symbolCount(elf, 'symtab')} 项、.dynsym ${symbolCount(elf, 'dynsym')} 项、.debug_* ${debugSections(elf).length} 个（${debugSections(elf).join('、')}）；Build ID ${hardeningById.buildId.evidence[0]?.value.slice(0, 16) ?? '—'}…；对比第 9 章真实变体 runtime_stripped / runtime_debuglink / runtime.debug`,
    chapterPrompt: '第 9 章 strip 实验室逐字节解析 .gnu_debuglink 并实算 CRC32；家族图鉴对比 ET_REL / ET_EXEC / ET_DYN / 调试文件。',
    file: {
      heading: '文件面板 · 符号表与调试节',
      subtitle: '文件里有什么、运行时需要什么',
      rows: [
        { label: '.symtab', value: `${symbolCount(elf, 'symtab')} 项 · 文件偏移 ${hexPad(section(elf, '.symtab')?.offset ?? 0)}`, note: '含局部符号、节/文件符号、main、_start；strip --strip-all 会删除', tone: 'code' },
        { label: '.dynsym', value: `${symbolCount(elf, 'dynsym')} 项 · vaddr ${hexPad(section(elf, '.dynsym')?.addr ?? 0)}`, note: '动态链接必需：__libc_start_main@GLIBC_2.34、puts@GLIBC_2.2.5 等；strip 后仍保留', tone: 'dyn' },
        { label: '.debug_*', value: `${debugSections(elf).length} 个 · ${debugSections(elf).join(' · ')}`, note: 'DWARF：main @ 0x1149 ↔ hello.c 源码行；不装入内存（SHF_ALLOC=0）', tone: 'rodata' },
        { label: '.gnu_debuglink', value: 'hello_pie 里没有', note: '第 9 章 runtime_debuglink 真实含 20 B：runtime.debug + 补齐 0 + 小端 CRC32 0x53af29e9', tone: 'muted' },
        { label: 'Build ID', value: hardeningById.buildId.evidence[0]?.value.slice(0, 24) ?? '—', note: 'GDB / debuginfod 用它匹配调试文件', tone: 'muted' },
      ],
      chips: [`symtab ${symbolCount(elf, 'symtab')}`, `dynsym ${symbolCount(elf, 'dynsym')}`, `debug ${debugSections(elf).length}`, 'Build ID'],
      footer: 'strip 的对照实验在 runtime/：runtime_stripped 用 strip --strip-all，runtime_debuglink 用 strip --strip-debug + --add-gnu-debuglink，runtime.debug 用 --only-keep-debug（装入节变 NOBITS）。',
    },
    address: {
      heading: '地址空间 · 调试节不在映射里',
      subtitle: '符号与源码行只帮助人读文件，不占运行时内存',
      rows: [
        { label: '.symtab / .debug_*', value: 'SHF_ALLOC = 0 → 没有虚拟地址', note: '不进入任何 PT_LOAD；被 strip 后程序行为不变', tone: 'muted' },
        { label: 'main @ 0x1149', value: '调试器：0x1149 → hello.c:main', note: '带 -g 的 DWARF .debug_info / .debug_line 提供映射', tone: 'code' },
        { label: '运行时地址', value: 'base + 0x1149', note: 'GDB 用运行时 PC 减去 load_bias 得到 0x1149，再查符号 / DWARF', tone: 'muted' },
      ],
    },
    stack: {
      heading: '调用栈 · 调试器视角',
      subtitle: 'GDB 回溯把真实地址翻成函数名与源码行',
      frames: [
        { fn: 'main', kind: 'binary', addr: 'base + 0x1149', note: 'hello.c:main（.debug_info / .symtab）' },
        { fn: '__libc_start_main', kind: 'libc', note: 'libc 符号由 libc6-dbg / debuginfod 提供（参考实现）' },
      ],
      registers: [],
      note: '浏览器里不运行 GDB；此处展示符号表与调试节如何支撑调试器视角。',
    },
    lens: {
      file: '文件视角：.symtab 与 .debug_* 都是普通节；删掉它们不改代码字节，只改调试信息与符号可见性。',
      linker: '链接器视角：链接器把输入 .o 的 .debug_* 合并进输出；strip 是链接后对文件做的“瘦身”。',
      loader: '装载器视角：非 ALLOC 节不会进入 PT_LOAD，内核与 ld.so 都不看 .symtab / .debug_*。',
      dynamic: '动态链接器视角：ld.so 只认 .dynsym / .dynstr / .gnu.hash；所以 strip --strip-all 之后 hello_pie / runtime 仍能正常运行。',
      runtime: '运行时视角：没有调试节不影响 _start、main 与退出路径；运行时栈回溯可能只能依赖 .eh_frame 或帧指针。',
      security: '安全视角：strip 减少信息泄露（函数名、源码路径）；独立调试文件配合 Build ID / .gnu_debuglink 让生产二进制保持可调试性。',
    },
  });

  /* 15. review ------------------------------------------------------ */
  push({
    id: 'review',
    phase: 'review',
    chapterId: '09',
    chapterLabel: '第 9 章 · 安全与调试',
    chapterHref: '/ch/09',
    title: '一生回放：同一个 ELF，六种读法对上了',
    layer: 'real',
    summary:
      '从 hello.c 到退出码 0，每个阶段都留下了可验证的痕迹：hello.o 的 .rela.text、tiny_flat 的脚本布局、hello_pie 的 4 个 PT_LOAD、.plt.sec 0x1050 与 GOT 0x3fd0、_start 0x1060 的 lea rdi→main 0x1149、.init_array 0x3db8→frame_dummy 0x1140、8 项加固证据与 .symtab/.debug_* 的取舍。接下来把这一路上的命令收进命令速查，在自己的终端里逐项复验。',
    realBasis:
      '整条时间线的事实均来自同一批真实产物：hello.c、hello.o、hello_pie、tiny_flat、pipeline.i / pipeline_O0.s，以及第 6–9 章的真实实验与样本；固定基址与 glibc 流程已逐项标注。',
    chapterPrompt: '想回看某一站？每个事件卡片都有对应章节链接；也可以继续往下用命令速查在本地复验。',
    file: {
      heading: '文件面板 · 15 站留下的坐标',
      subtitle: 'hello 家族为主角，tiny / pipeline 为对照样本',
      rows: [
        { label: 'source', value: 'src/hello/hello.c · 6 行 · puts("Hello from ELF!")', tone: 'code' },
        { label: 'compile', value: `hello.o · ET_REL · e_entry 0 · .rela.text ${helloORelocs?.entries.length ?? 2} 项`, note: 'R_X86_64_PC32 .rodata · R_X86_64_PLT32 puts', tone: 'rodata' },
        { label: 'link / layout', value: `hello_pie 4 个 PT_LOAD · tiny_flat 3 个 PT_LOAD（link_flat.ld）`, tone: 'data' },
        { label: 'elf', value: `ELF64 LSB · ET_DYN · e_entry ${hexPad(elf.header.entry)} · shnum ${elf.header.shnum}`, tone: 'code' },
        { label: 'dynamic', value: `DT_NEEDED ${needed.join(', ') || 'libc.so.6'} · .plt.sec ${hexPad(stubVa)} · GOT ${hexPad(putsGotSlot)}`, tone: 'dyn' },
        { label: 'runtime', value: `_start ${hexPad(startVa)} → main ${hexPad(mainVa)} → .init_array ${hexPad(initEntry?.slot ?? 0x3db8)} → exit ${helloRun.exitCode}`, tone: 'bss' },
        { label: 'security / debug', value: `加固 ${hardening.counts.pass}✓ ${hardening.counts.warn}! ${hardening.counts.info}i · symtab ${symbolCount(elf, 'symtab')} · dynsym ${symbolCount(elf, 'dynsym')} · debug ${debugSections(elf).length}`, tone: 'muted' },
      ],
      chips: ['15 站', '真实字段可追溯', '参考 / 模拟已标注', '继续：命令速查'],
    },
    address: {
      heading: '地址空间 · 演示基址下的一生',
      subtitle: `load_bias = ${hexPad(CAPSTONE_PIE_BASE)}（教学模拟）`,
      rows: [
        { label: '入口', value: `${hexPad(CAPSTONE_PIE_BASE + Number(elf.header.entry))}（_start）`, note: '真实 RVA 0x1060', tone: 'code' },
        { label: 'PLT / GOT', value: `base + ${hexPad(stubVa)} → GOT ${hexPad(putsGotSlot)} → libc puts`, note: 'full RELRO 冻结 GOT', tone: 'dyn' },
        { label: 'rodata / data / bss', value: `"${firstOutput}" @ base + ${hexPad(rodataStringVa)} · .data base+0x4000 · .bss base+0x4010`, tone: 'rodata' },
        { label: '退出', value: '_exit(0) → 内核回收地址空间', tone: 'muted' },
      ],
    },
    stack: {
      heading: '调用栈 · 从 _start 到 _exit',
      subtitle: '真实入口 / 真实输出；glibc 内部为参考实现',
      frames: [
        { fn: '_start', kind: 'binary', addr: hexPad(startVa), note: 'e_entry' },
        { fn: '__libc_start_main', kind: 'libc', note: '参考实现' },
        { fn: '_init → frame_dummy', kind: 'binary', addr: hexPad(initEntry?.functionVa ?? 0x1140), note: '.init_array' },
        { fn: 'main → puts', kind: 'binary', addr: hexPad(mainVa), note: `真实 stdout: ${firstOutput}` },
        { fn: 'exit → __do_global_dtors_aux → _fini', kind: 'binary', addr: hexPad(finiSym?.value ?? 0x1168), note: '.fini_array → DT_FINI' },
      ],
      registers: [{ reg: 'exit', value: String(helloRun.exitCode) }, { reg: 'stdout', value: `${stdoutLines.length} 行` }],
      note: '现在轮到你：下载示例包，用命令速查里的 readelf / objdump / nm 逐项复验。',
    },
    lens: {
      file: '文件视角：从源码文本到 ELF 字节流；节头、符号表与调试节让文件可读，程序头让文件可装载。',
      linker: '链接器视角：.o + 链接脚本 + 归档/共享库 → 输出节、符号决议、重定位与段。',
      loader: '装载器视角：execve 按 PT_LOAD 建 VMA、设权限、处理 PIE 基址与解释器，再把控制权交给 e_entry。',
      dynamic: '动态链接器视角：DT_NEEDED → 版本检查 → RELRO 页里的 GOT 回填 → e_entry；PLT/GOT 是调用与解析的接缝。',
      runtime: '运行时视角：_start 整理参数 → __libc_start_main 初始化 → .init_array → main → exit → .fini_array → _exit。',
      security: '安全视角：PIE/NX/RELRO/W^X/CET 是字段事实，canary/FORTIFY 是启发式；strip 保留 .dynsym、外置 .debug_*。',
    },
  });

  return { events, stdoutLines };
}

function chipOrDash(value: number | undefined): string {
  return value === undefined ? '—' : hexPad(value);
}

function vaToFileOffsetNumber(elf: ParsedElf, va: number): number | null {
  for (const item of elf.sections) {
    if (item.type === 8) continue;
    const start = Number(item.addr);
    const size = Number(item.size);
    if (size === 0) continue;
    if (va >= start && va < start + size) return Number(item.offset) + (va - start);
  }
  return null;
}
