import type { SourceMapFile, SourceMapItem } from '../../components/SourceMap';
import { hexPad } from '../../lib/format';
import {
  findPlacedSymbol,
  type PipelinePlacementFacts,
  type TextRelocationFact,
} from './pipelinePlacement';

function fmtReloc(entry: TextRelocationFact | undefined): string {
  if (!entry) return '';
  const addend =
    entry.addend === 0 ? '' : entry.addend > 0 ? ` + 0x${entry.addend.toString(16)}` : ` − 0x${Math.abs(entry.addend).toString(16)}`;
  return `${entry.typeName} ${entry.symbolName}${addend} @ ${hexPad(entry.offset)}`;
}

function objectSegment(facts: PipelinePlacementFacts, offset: number): string {
  return facts.isEtRel
    ? `ET_REL：无程序头 · sh_addr = 0 · 文件偏移 ${hexPad(offset)}（等链接器分配地址）`
    : `PT_LOAD · 文件偏移 ${hexPad(offset)}`;
}

/** Real pipeline.c lines mapped to the -O0 object's sections, symbols and relocations. */
export function buildPipelineSourceMap(
  sourceText: string,
  sourcePath: string,
  facts: PipelinePlacementFacts,
): SourceMapFile {
  const text = facts.textSections[0];
  const banner = findPlacedSymbol(facts, 'banner');
  const globalSeed = findPlacedSymbol(facts, 'global_seed');
  const helper = findPlacedSymbol(facts, 'helper');
  const compute = findPlacedSymbol(facts, 'compute');
  const main = findPlacedSymbol(facts, 'main');
  const relocs = facts.textRelocations[0]?.entries ?? [];
  const globalReloc = relocs.find((entry) => entry.symbolName === 'global_seed');
  const computeReloc = relocs.find((entry) => entry.symbolName === 'compute');

  const textPlace = (symbolName: string, value: number, size: number) =>
    `${text?.section.name ?? '.text'} ${hexPad(text?.section.addr ?? 0n)} · ${hexPad(text?.section.size ?? 0)}（${text?.section.size ?? 0} B）· ${symbolName} @ 节内 ${hexPad(value)} · ${size} B`;

  const items: SourceMapItem[] = [
    {
      id: 'banner',
      title: 'banner[] = "pipeline demo"',
      lineStart: 15,
      lineEnd: 15,
      tone: 'rodata',
      place: facts.rodata
        ? `${facts.rodata.name} ${hexPad(facts.rodata.addr)} · ${hexPad(facts.rodata.size)}（${facts.rodata.size} B）· banner @ 0x${banner?.value.toString(16) ?? '—'}`
        : '.rodata 节缺失',
      segment: facts.rodata ? objectSegment(facts, facts.rodata.offset) : '没有 .rodata 节',
      note: `只读字符串 "pipeline demo"（13 字符 + NUL = 14 B）以字节 ${facts.rodata?.bytesHex ?? '—'} 存在文件里；运行时随 .rodata 进入内存，不占可写段。`,
    },
    {
      id: 'global-seed',
      title: 'global_seed = 7',
      lineStart: 16,
      lineEnd: 16,
      tone: 'data',
      place: facts.data
        ? `${facts.data.name} ${hexPad(facts.data.addr)} · ${hexPad(facts.data.size)}（${facts.data.size} B）· global_seed @ 0x${globalSeed?.value.toString(16) ?? '—'}`
        : '.data 节缺失',
      segment: facts.data ? objectSegment(facts, facts.data.offset) : '没有 .data 节',
      note: `已初始化的全局变量写入 .data，初值以小端 4 字节 ${facts.data?.bytesHex ?? '—'} 存入文件；compute 通过重定位引用它。`,
    },
    {
      id: 'helper',
      title: 'helper(int value)：value * 3 + 5',
      lineStart: 18,
      lineEnd: 21,
      tone: 'code',
      place: helper ? textPlace('helper', helper.value, helper.size) : 'helper 不在符号表',
      segment: text ? objectSegment(facts, text.section.offset) : '没有 .text 节',
      note: '函数体编译成 .text 里的机器码；宏 SCALE / BONUS 在预处理阶段已经展开成 3 和 5，不产生运行时查找。',
    },
    {
      id: 'compute',
      title: 'compute(Point p)',
      lineStart: 23,
      lineEnd: 27,
      tone: 'code',
      place: compute ? textPlace('compute', compute.value, compute.size) : 'compute 不在符号表',
      segment: text ? objectSegment(facts, text.section.offset) : '没有 .text 节',
      note: `函数机器码进入 .text；引用 global_seed 的位置留下重定位 ${fmtReloc(globalReloc)}，链接器在第 4 章按 S + A − P 回填。`,
    },
    {
      id: 'main',
      title: 'main()：组装 Point 并调用 compute',
      lineStart: 29,
      lineEnd: 35,
      tone: 'code',
      place: main ? textPlace('main', main.value, main.size) : 'main 不在符号表',
      segment: text ? objectSegment(facts, text.section.offset) : '没有 .text 节',
      note: `main 的机器码同样进入 .text；调用 compute 的位置留下重定位 ${fmtReloc(computeReloc)}，参数与返回值按 x86-64 调用约定传递。`,
    },
  ];

  return {
    id: 'pipeline-c',
    path: sourcePath,
    language: 'c',
    source: sourceText,
    items,
  };
}
