import type { SourceMapFile, SourceMapTone } from '../../components/SourceMap';
import { hexPad } from '../../lib/format';
import {
  PRESETS,
  compareSimulationWithReal,
  sectionOf,
  simulateLayout,
  type SimulationResult,
} from './sandboxModel';
import {
  findRealSection,
  findTinyTextRelocation,
  realLoadForSection,
  realLoadSegments,
  tinyRelocationExpression,
  tinyTextPatchHex,
} from './tinyFacts';
import type { TinyScriptData } from './useTinyScriptData';

const fmtAddr = (value: number | bigint) => hexPad(value, 8);

export type ScriptFlowStage = {
  id: 'compile' | 'link' | 'layout' | 'elf';
  step: string;
  title: string;
  tag: string;
  summary: string;
  facts: string[];
};

/**
 * Same script-driven pipeline shown in the overview animation. Every number
 * comes from the real tiny.o / tiny_flat artifacts; the stage wording is a
 * reference flow, not a claim about an ELF being executed in the browser.
 */
export function buildLinkingFlow(data: TinyScriptData): ScriptFlowStage[] {
  const flat = data.reals.flat;
  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const flatLoads = realLoadSegments(flat.facts);
  const flatRW = realLoadForSection(flat.facts, '.data');
  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';
  const inputSizes = data.input
    .map((section) => `${section.name} ${hexPad(section.size)}`)
    .join(' · ');

  return [
    {
      id: 'compile',
      step: '01',
      title: '编译：tiny.S → tiny.o',
      tag: '脚本不参与这一步',
      summary: 'gcc -c 只把源码汇编成 ET_REL 目标文件；链接脚本不改编译结果，也不改 tiny.o 的字节。',
      facts: [
        `输入节：${inputSizes}`,
        inputReloc
          ? `重定位：${tinyRelocationExpression(inputReloc)} @ ${hexPad(inputReloc.offset)}`
          : '重定位：—',
        'tiny.o：无程序头、sh_addr = 0',
      ],
    },
    {
      id: 'link',
      step: '02',
      title: '链接开始：tiny.o + link_flat.ld',
      tag: 'GNU ld 读脚本',
      summary: '-Wl,-T,src/tiny/link_flat.ld 把脚本交给 GNU ld；脚本规定区域、输出节与段，不改输入节内容。',
      facts: [
        'MEMORY：ROM 0x400000 / 0x2000 · RAM 0x402000 / 0x2000',
        'PHDRS：text FLAGS(5) · rodata FLAGS(4) · data FLAGS(6)',
        'SECTIONS：> ROM :text · ALIGN(0x1000) · > RAM :data',
      ],
    },
    {
      id: 'layout',
      step: '03',
      title: '布局计算：位置计数器逐节前移',
      tag: '. 与 ALIGN 决定地址',
      summary: '脚本把四个输入节收进输出节，决定 VMA、文件偏移、所属区域与段；重定位目标地址也随之确定。',
      facts: [
        `.text ${fmtAddr(flatText?.addr ?? 0)} → .rodata ${fmtAddr(flatRodata?.addr ?? 0)} → .data ${fmtAddr(flatData?.addr ?? 0)} → .bss ${fmtAddr(flatBss?.addr ?? 0)}`,
        '文件偏移 0x1000 / 0x2000 / 0x3000（.bss NOBITS 不占文件字节）',
        `重定位目标 S = .rodata ${fmtAddr(flatRodata?.addr ?? 0)}`,
      ],
    },
    {
      id: 'elf',
      step: '04',
      title: '输出 ELF：字段被脚本写定',
      tag: '真实产物 tiny_flat',
      summary: '脚本的布局落成节头与程序头；同一条重定位按新地址写出不同字节，真实产物可逐字段复验。',
      facts: [
        `tiny_flat ${flat.artifact.size} B · ET_EXEC · e_entry ${fmtAddr(flatText?.addr ?? 0)}（_start）`,
        `${flatLoads.length} 个 PT_LOAD：R-E / R-- / RW-（RW filesz ${hexPad(flatRW?.filesz ?? 0)} / memsz ${hexPad(flatRW?.memsz ?? 0)}）`,
        `重定位补丁 ${flatPatch} · 真实运行 "hello from tiny" 退出码 ${flat.artifact.run?.exitCode ?? '—'}`,
      ],
    },
  ];
}

export type ScriptFeatureId =
  | 'layout-vars'
  | 'sections-align'
  | 'data-bss'
  | 'phdrs'
  | 'entry-discard';

export type ScriptFeature = {
  id: ScriptFeatureId;
  label: string;
  /** 1-based line ranges in the real link_flat.ld file. */
  lineRanges: Array<[number, number]>;
  tone: SourceMapTone;
  summary: string;
  evidence: string;
};

export function featureCoversLine(feature: ScriptFeature, lineNumber: number): boolean {
  return feature.lineRanges.some(
    ([start, end]) => lineNumber >= start && lineNumber <= end,
  );
}

/** One real script, five annotated feature groups (variables, regions, alignment, segments, entry). */
export function buildScriptFeatures(data: TinyScriptData): ScriptFeature[] {
  const flat = data.reals.flat;
  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const flatLoads = realLoadSegments(flat.facts);
  const flatDataLoad = realLoadForSection(flat.facts, '.data');
  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';
  const simulation = simulateLayout(PRESETS.flat, data.input);
  const check = compareSimulationWithReal(simulation, flat.facts);

  return [
    {
      id: 'layout-vars',
      label: '变量 `.` 与 MEMORY 区域',
      lineRanges: [
        [12, 16],
        [25, 27],
        [36, 36],
      ],
      tone: 'code',
      summary:
        '位置计数器变量 `.` 先指向 ROM 0x400000，再重置到 RAM 0x402000；MEMORY 声明两块区域的起点与长度，SECTIONS 用 > ROM / > RAM 把输出节放进相应区域。',
      evidence: `MEMORY：ROM 0x400000 / 0x2000 · RAM 0x402000 / 0x2000；` +
        `.text ${fmtAddr(flatText?.addr ?? 0)} 在 ROM，.data ${fmtAddr(flatData?.addr ?? 0)} 在 RAM；` +
        `真实 readelf -S -l ${check.matched} / ${check.total} 项一致。`,
    },
    {
      id: 'sections-align',
      label: 'SECTIONS 与 ALIGN(0x1000)',
      lineRanges: [[28, 34]],
      tone: 'rodata',
      summary:
        '*(.text .text.*) 把所有输入 .text 收进输出 .text；ALIGN(0x1000) 把位置计数器推到下一个 0x1000 边界，于是 .rodata 落在下一页。',
      evidence: `.text ${fmtAddr(flatText?.addr ?? 0)} · ${hexPad(flatText?.size ?? 0)}（${flatText?.size ?? 0} B）· 文件偏移 ${hexPad(flatText?.offset ?? 0)}；` +
        `.rodata ${fmtAddr(flatRodata?.addr ?? 0)} · ${hexPad(flatRodata?.size ?? 0)}（${flatRodata?.size ?? 0} B）· 文件偏移 ${hexPad(flatRodata?.offset ?? 0)}。`,
    },
    {
      id: 'data-bss',
      label: '.data 与 .bss (NOLOAD)',
      lineRanges: [[37, 44]],
      tone: 'data',
      summary:
        '.data 把初值直接写进文件；.bss 用 NOLOAD 只记录内存大小、不占文件字节，二者都用 :data 归属到 RW 段。',
      evidence: `.data ${fmtAddr(flatData?.addr ?? 0)} · ${hexPad(flatData?.size ?? 0)}（${flatData?.size ?? 0} B）；` +
        `.bss ${fmtAddr(flatBss?.addr ?? 0)} · ${hexPad(flatBss?.size ?? 0)}（${flatBss?.size ?? 0} B，NOBITS）；` +
        `RW LOAD filesz ${hexPad(flatDataLoad?.filesz ?? 0)} / memsz ${hexPad(flatDataLoad?.memsz ?? 0)}，装载时清零 memsz − filesz = ${hexPad((flatDataLoad?.memsz ?? 0) - (flatDataLoad?.filesz ?? 0))}。`,
    },
    {
      id: 'phdrs',
      label: 'PHDRS 段与权限',
      lineRanges: [[18, 23]],
      tone: 'dyn',
      summary:
        '显式声明三个 PT_LOAD 与 FLAGS：text 5 = R-E、rodata 4 = R--、data 6 = RW-；.data 与 .bss 共用 RW 段，不再由 ld 自动追加 GNU_STACK。',
      evidence: `${flatLoads.length} 个 PT_LOAD：R-E ${fmtAddr(flatLoads[0]?.vaddr ?? 0)} · R-- ${fmtAddr(flatLoads[1]?.vaddr ?? 0)} · RW- ${fmtAddr(flatLoads[2]?.vaddr ?? 0)}；` +
        `真实 tiny_flat ${flat.artifact.size} B，与真实 readelf -S -l ${check.matched} / ${check.total} 项一致。`,
    },
    {
      id: 'entry-discard',
      label: 'ENTRY 与 /DISCARD/',
      lineRanges: [
        [10, 10],
        [46, 51],
      ],
      tone: 'symbols',
      summary:
        'ENTRY(_start) 把入口地址写进 ELF 头；/DISCARD/ 丢弃输入里的 .comment、.note.GNU-stack、.note.gnu.property 与 .eh_frame*，不让它们进入输出文件。',
      evidence: `e_entry ${fmtAddr(flatText?.addr ?? 0)}（_start）；` +
        `输入重定位 ${inputReloc ? tinyRelocationExpression(inputReloc) : 'PC32'} 链接后写入 ${flatPatch}（.rodata 在 ${fmtAddr(flatRodata?.addr ?? 0)}）；` +
        `真实运行输出 "hello from tiny"、退出码 ${flat.artifact.run?.exitCode ?? '—'}。`,
    },
  ];
}

/** Full tiny.S source mapped to the four input / output sections of real tiny_flat. */
export function buildTinySourceMap(data: TinyScriptData): SourceMapFile {
  const flat = data.reals.flat;
  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const textLoad = realLoadForSection(flat.facts, '.text');
  const rodataLoad = realLoadForSection(flat.facts, '.rodata');
  const dataLoad = realLoadForSection(flat.facts, '.data');
  const bssLoad = realLoadForSection(flat.facts, '.bss');
  const zeroFill = (dataLoad?.memsz ?? 0) - (dataLoad?.filesz ?? 0);

  return {
    id: 'tiny-asm',
    path: 'src/tiny/tiny.S',
    language: 'asm',
    source:
      data.sourceText ??
      '/* 未加载 tiny.S 源码 */',
    items: [
      {
        id: 'message',
        title: 'message 字符串',
        lineStart: 3,
        lineEnd: 6,
        tone: 'rodata',
        place: `.rodata ${fmtAddr(flatRodata?.addr ?? 0)} · ${hexPad(flatRodata?.size ?? 0)}（${flatRodata?.size ?? 0} B）`,
        segment: rodataLoad
          ? `PT_LOAD[${rodataLoad.index}] R-- · 文件偏移 ${hexPad(rodataLoad.offset)}`
          : '没有程序头（ET_REL）',
        note: '.ascii "hello from tiny\\n" 写入 .rodata；_start 里的 lea message(%rip), %rsi 通过输入重定位 R_X86_64_PC32 指向它，链接后回填为 eb 0f 00 00。',
      },
      {
        id: 'magic',
        title: 'magic = 0x1122334455667788',
        lineStart: 8,
        lineEnd: 11,
        tone: 'data',
        place: `.data ${fmtAddr(flatData?.addr ?? 0)} · ${hexPad(flatData?.size ?? 0)}（${flatData?.size ?? 0} B）`,
        segment: dataLoad
          ? `PT_LOAD[${dataLoad.index}] RW- · 文件偏移 ${hexPad(dataLoad.offset)}`
          : '没有程序头（ET_REL）',
        note: '.quad 初值以 8 字节小端（88 77 66 55 44 33 22 11）存进文件，运行时随可写段映射到内存。',
      },
      {
        id: 'scratch',
        title: 'scratch[64]（.zero 64）',
        lineStart: 13,
        lineEnd: 16,
        tone: 'bss',
        place: `.bss ${fmtAddr(flatBss?.addr ?? 0)} · ${hexPad(flatBss?.size ?? 0)}（${flatBss?.size ?? 0} B，NOBITS）`,
        segment: bssLoad
          ? `PT_LOAD[${bssLoad.index}] RW- · filesz ${hexPad(bssLoad.filesz)} / memsz ${hexPad(bssLoad.memsz)}`
          : '没有程序头（ET_REL）',
        note: `.zero 64 只在节头记录大小，文件里不占字节；装载时随 RW LOAD 清零（memsz − filesz = ${hexPad(zeroFill)}，含 8 B 对齐间隙）。`,
      },
      {
        id: 'start',
        title: '_start：write 与 exit 系统调用',
        lineStart: 18,
        lineEnd: 31,
        tone: 'code',
        place: `.text ${fmtAddr(flatText?.addr ?? 0)} · ${hexPad(flatText?.size ?? 0)}（${flatText?.size ?? 0} B）· e_entry`,
        segment: textLoad
          ? `PT_LOAD[${textLoad.index}] R-E · 文件偏移 ${hexPad(textLoad.offset)} · 入口 ${fmtAddr(flatText?.addr ?? 0)}`
          : '没有程序头（ET_REL）',
        note: '汇编指令编码成 42 B 机器码；mov $1,%rax / syscall 发出 write，mov $60,%rax / syscall 发出 exit；_start 就是 ELF 头的 e_entry。',
      },
    ],
  };
}

export type LayoutFlowStep = {
  id: string;
  title: string;
  scriptLine: string;
  note: string;
  /** Lane block names revealed up to and including this step. */
  reveal: string[];
};

function allLaneBlockNames(simulation: SimulationResult): string[] {
  return simulation.lanes.flatMap((lane) => lane.blocks.map((block) => block.name));
}

/**
 * Step-by-step placement flow for the single real link_flat.ld script.
 * Each step mirrors a statement in the script; addresses come from the
 * deterministic simulation (and match real tiny_flat field by field).
 */
export function buildLayoutFlow(
  simulation: SimulationResult,
  data: TinyScriptData,
): LayoutFlowStep[] {
  const allBlocks = allLaneBlockNames(simulation);
  if (!simulation.ok) {
    return [
      {
        id: 'overflow',
        title: '布局失败：区域容量不足',
        scriptLine: 'MEMORY { ROM (rx) : ORIGIN = 0x400000, LENGTH = ... }',
        note: '区域容量不足，没有生成程序头表。',
        reveal: allBlocks,
      },
    ];
  }

  const text = sectionOf(simulation, '.text');
  const rodata = sectionOf(simulation, '.rodata');
  const dataSection = sectionOf(simulation, '.data');
  const bss = sectionOf(simulation, '.bss');
  const flat = data.reals.flat;
  const flatText = findRealSection(flat.facts, '.text');

  return [
    {
      id: 'origin',
      title: '变量 `. = 0x400000` 定下起点',
      scriptLine: 'SECTIONS { . = 0x400000; ... }',
      note: '位置计数器 `.` 指向 ROM 起始页；脚本从这里开始安排每个输出节。',
      reveal: [],
    },
    {
      id: 'text',
      title: '.text 收进 ROM 并归属 :text 段',
      scriptLine: '.text : { *(.text .text.*) } > ROM :text',
      note: `VMA ${fmtAddr(text.addr)} · 文件偏移 ${hexPad(text.offset)} · :text → R-E LOAD`,
      reveal: ['.text'],
    },
    {
      id: 'rodata',
      title: 'ALIGN(0x1000) 把 .rodata 推到下一页',
      scriptLine: '.rodata ALIGN(0x1000) : { *(.rodata .rodata.*) } > ROM :rodata',
      note: `VMA ${fmtAddr(rodata.addr)} · 文件偏移 ${hexPad(rodata.offset)} · :rodata → R-- LOAD`,
      reveal: ['.text', '.rodata'],
    },
    {
      id: 'data',
      title: '变量 `. = 0x402000` 切到 RAM：.data',
      scriptLine: '. = 0x402000;  .data : { *(.data .data.*) } > RAM :data',
      note: `VMA ${fmtAddr(dataSection.addr)} · 文件偏移 ${hexPad(dataSection.offset)} · :data → RW- LOAD`,
      reveal: ['.text', '.rodata', '.data'],
    },
    {
      id: 'bss',
      title: '.bss (NOLOAD) 只记录内存大小',
      scriptLine: '.bss (NOLOAD) : { *(.bss .bss.*) *(COMMON) } > RAM :data',
      note: `VMA ${fmtAddr(bss.addr)} · NOBITS 不占文件字节 · 并入 RW LOAD 的 memsz`,
      reveal: ['.text', '.rodata', '.data', '.bss'],
    },
    {
      id: 'phdrs',
      title: 'PHDRS 落成 3 个 PT_LOAD，ENTRY 写入 e_entry',
      scriptLine: 'text FLAGS(5); rodata FLAGS(4); data FLAGS(6);',
      note: `R-E / R-- / RW- 三段按页对齐；e_entry ${fmtAddr(flatText?.addr ?? 0)}；真实 tiny_flat 与 readelf -S -l 逐字段一致。`,
      reveal: allBlocks,
    },
  ];
}
