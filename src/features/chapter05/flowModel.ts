import type { SourceMapFile, SourceMapTone } from '../../components/SourceMap';
import { hexPad } from '../../lib/format';
import {
  PRESETS,
  compareSimulationWithReal,
  sectionOf,
  simulateLayout,
  type SimulationResult,
  type TinySectionName,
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

export type ScriptLinkStepId =
  'regions' | 'text' | 'rodata' | 'data-bss' | 'phdrs' | 'entry-discard';

export type ScriptLinkStep = {
  id: ScriptLinkStepId;
  /** Short label for tabs and the current step line. */
  label: string;
  /** 1-based line ranges in the real src/tiny/link_flat.ld file. */
  lineRanges: Array<[number, number]>;
  tone: SourceMapTone;
  title: string;
  /** The script statement that drives this step. */
  scriptLine: string;
  note: string;
  /** Compact result written into tiny_flat at this step. */
  effect: string;
  /** Lane blocks revealed up to and including this step. */
  reveal: TinySectionName[];
  /** Newly placed sections highlighted in lanes and the ELF column. */
  focusSections: TinySectionName[];
  /** Real PT_LOAD indices highlighted in the ELF column. */
  focusSegments: number[];
  /** Highlight e_entry / discard / relocation result. */
  focusEntry: boolean;
};

export function stepCoversLine(step: ScriptLinkStep, lineNumber: number): boolean {
  return step.lineRanges.some(([start, end]) => lineNumber >= start && lineNumber <= end);
}

/**
 * One typical linker script (link_flat.ld), six steps: each step maps real
 * script statements to the position counter / region layout and then to the
 * output sections / PT_LOAD fields of the real tiny_flat ELF.
 */
export function buildScriptLinkSteps(
  data: TinyScriptData,
  simulation: SimulationResult,
): ScriptLinkStep[] {
  const flat = data.flat;
  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const flatLoads = realLoadSegments(flat.facts);
  const flatDataLoad = realLoadForSection(flat.facts, '.data');
  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';
  const check = compareSimulationWithReal(simulation, flat.facts);

  const text = sectionOf(simulation, '.text');
  const rodata = sectionOf(simulation, '.rodata');
  const dataSection = sectionOf(simulation, '.data');
  const bss = sectionOf(simulation, '.bss');
  const zeroFill = (flatDataLoad?.memsz ?? 0) - (flatDataLoad?.filesz ?? 0);

  return [
    {
      id: 'regions',
      label: '起点 / MEMORY',
      lineRanges: [
        [12, 16],
        [25, 27],
      ],
      tone: 'code',
      title: '起点与区域：`. = 0x400000`，MEMORY 划出 ROM / RAM',
      scriptLine:
        'MEMORY { ROM (rx) : ORIGIN = 0x400000, LENGTH = 0x2000; RAM (rw) : ORIGIN = 0x402000, LENGTH = 0x2000; }  ·  . = 0x400000;',
      note: 'MEMORY 先把地址空间划成两块区域；SECTIONS 开头的 . = 0x400000 把位置计数器放到 ROM 起点。后面每个输出节都从这里起算，> ROM / > RAM 决定它归哪块区域。',
      effect: 'MEMORY ROM 0x00400000 / 0x2000 · RAM 0x00402000 / 0x2000 · . 从 0x00400000 开始',
      reveal: [],
      focusSections: [],
      focusSegments: [],
      focusEntry: false,
    },
    {
      id: 'text',
      label: '.text',
      lineRanges: [[28, 30]],
      tone: 'code',
      title: '.text：代码进入 ROM 起点，组成 R-E PT_LOAD[0]',
      scriptLine: '.text : { *(.text .text.*) } > ROM :text',
      note: '*(.text .text.*) 把 tiny.o 里的代码节收进输出 .text；起点 0x400000 成为 VMA，文件偏移 0x1000，归属 :text，权限由 PHDRS 的 FLAGS(5) 写为 R-E。',
      effect: `.text ${fmtAddr(text.addr)} · size ${hexPad(text.size)} · file offset ${hexPad(text.offset)} · R-E LOAD[${flatLoads[0]?.index ?? 0}]`,
      reveal: ['.text'],
      focusSections: ['.text'],
      focusSegments: [flatLoads[0]?.index ?? 0],
      focusEntry: false,
    },
    {
      id: 'rodata',
      label: '.rodata ALIGN',
      lineRanges: [[32, 34]],
      tone: 'rodata',
      title: 'ALIGN(0x1000)：.rodata 另起一页，组成 R-- PT_LOAD[1]',
      scriptLine: '.rodata ALIGN(0x1000) : { *(.rodata .rodata.*) } > ROM :rodata',
      note: `ALIGN(0x1000) 把位置计数器从 .text 末尾推到下一页 ${fmtAddr(rodata.addr)}；字符串进 .rodata，文件偏移 ${hexPad(rodata.offset)}，归属 :rodata，权限 R--，因此独占只读 LOAD。`,
      effect: `.rodata ${fmtAddr(rodata.addr)} · size ${hexPad(rodata.size)} · file offset ${hexPad(rodata.offset)} · R-- LOAD[${flatLoads[1]?.index ?? 1}]`,
      reveal: ['.text', '.rodata'],
      focusSections: ['.rodata'],
      focusSegments: [flatLoads[1]?.index ?? 1],
      focusEntry: false,
    },
    {
      id: 'data-bss',
      label: '.data / .bss',
      lineRanges: [[36, 44]],
      tone: 'data',
      title: '. = 0x402000：.data 与 .bss 共用 RW- PT_LOAD[2]',
      scriptLine:
        '. = 0x402000; .data : { *(.data .data.*) } > RAM :data  ·  .bss (NOLOAD) : { *(.bss .bss.*) *(COMMON) } > RAM :data',
      note: `. = 0x402000 切到 RAM：.data 把 ${flatData?.size ?? dataSection.size} B 初值写进文件（偏移 ${hexPad(dataSection.offset)}）；.bss (NOLOAD) 的 ${flatBss?.size ?? bss.size} B 只占内存，使同一 LOAD filesz ${hexPad(flatDataLoad?.filesz ?? 0)} / memsz ${hexPad(flatDataLoad?.memsz ?? 0)}（${hexPad(zeroFill)} 零填充）。`,
      effect: `.data ${fmtAddr(dataSection.addr)} · .bss ${fmtAddr(bss.addr)} (NOBITS) · RW filesz ${hexPad(flatDataLoad?.filesz ?? 0)} / memsz ${hexPad(flatDataLoad?.memsz ?? 0)}`,
      reveal: ['.text', '.rodata', '.data', '.bss'],
      focusSections: ['.data', '.bss'],
      focusSegments: [flatLoads[2]?.index ?? 2],
      focusEntry: false,
    },
    {
      id: 'phdrs',
      label: 'PHDRS',
      lineRanges: [[18, 23]],
      tone: 'dyn',
      title: `PHDRS：显式写定 ${flatLoads.length} 个 PT_LOAD 的权限`,
      scriptLine: 'text PT_LOAD FLAGS(5); rodata PT_LOAD FLAGS(4); data PT_LOAD FLAGS(6);',
      note: 'PHDRS 为三个段分别填写 FLAGS：5 = R-X、4 = R--、6 = RW-；显式 PHDRS 让输出只保留这 3 个 LOAD，不再自动追加 GNU_STACK。脚本决定了代码 / 只读 / 可写数据如何分成独立段。',
      effect: `${flatLoads.length} 个 PT_LOAD：R-E @ ${fmtAddr(flatText?.addr ?? 0)} · R-- @ ${fmtAddr(flatRodata?.addr ?? 0)} · RW- @ ${fmtAddr(flatData?.addr ?? 0)}`,
      reveal: ['.text', '.rodata', '.data', '.bss'],
      focusSections: [],
      focusSegments: flatLoads.map((load) => load.index),
      focusEntry: false,
    },
    {
      id: 'entry-discard',
      label: 'ENTRY / DISCARD',
      lineRanges: [
        [10, 10],
        [46, 51],
      ],
      tone: 'symbols',
      title: 'ENTRY(_start) 与 /DISCARD/：入口、丢弃和重定位结果',
      scriptLine:
        'ENTRY(_start)  ·  /DISCARD/ : { *(.comment) *(.note.GNU-stack) *(.note.gnu.property) *(.eh_frame*) }',
      note: `ENTRY(_start) 把 e_entry 写成 .text 的 ${fmtAddr(flatText?.addr ?? 0)}；/DISCARD/ 拦下 4 类输入节。脚本把 .rodata 放到 ${fmtAddr(flatRodata?.addr ?? 0)}，输入重定位 ${inputReloc ? tinyRelocationExpression(inputReloc) : 'PC32'} 的 4 字节补丁最终写成 ${flatPatch}，真实运行输出 "hello from tiny"、退出码 ${flat.artifact.run?.exitCode ?? '—'}。`,
      effect: `e_entry ${fmtAddr(flatText?.addr ?? 0)}（_start） · /DISCARD/ 4 类节 · PC32 补丁 ${flatPatch} · readelf ${check.matched} / ${check.total}`,
      reveal: ['.text', '.rodata', '.data', '.bss'],
      focusSections: [],
      focusSegments: [],
      focusEntry: true,
    },
  ];
}

/** Full tiny.S source mapped to the four output sections / PT_LOADs of real tiny_flat. */
export function buildTinySourceMap(data: TinyScriptData): SourceMapFile {
  const flat = data.flat;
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
    source: data.sourceText ?? '/* 未加载 tiny.S 源码 */',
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

export function buildFlatSimulation(data: TinyScriptData): SimulationResult {
  return simulateLayout(PRESETS.flat, data.input);
}
