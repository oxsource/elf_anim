import type { SourceMapFile, SourceMapItem } from '../../components/SourceMap';
import type { ParsedElf } from '../../core/elf';
import {
  addrHex,
  findSection,
  findSymbol,
  sectionPlace,
  sectionSegment,
} from '../../lib/elfSource';

function symbolLoc(elf: ParsedElf, name: string): string | null {
  const symbol = findSymbol(elf, name);
  if (!symbol) return null;
  return `${symbol.displayName} @ ${addrHex(symbol.value)}${symbol.size > 0n ? ` · ${symbol.size} B` : ''}`;
}

function sectionWith(elf: ParsedElf, sectionName: string, symbolNames: string[]): { place: string; segment: string } {
  const section = findSection(elf, sectionName);
  if (!section) {
    return { place: `${sectionName} 节缺失`, segment: '当前样本没有对应节' };
  }
  const syms = symbolNames
    .map((name) => symbolLoc(elf, name))
    .filter((value): value is string => Boolean(value));
  return {
    place: `${sectionPlace(section)}${syms.length > 0 ? ` · ${syms.join(' · ')}` : ''}`,
    segment: sectionSegment(elf, section),
  };
}

/** Real calc sources (start.S / main.c / add.c / mul.c / log.c) mapped to final calc ELF. */
export function buildCalcSourceMaps(elf: ParsedElf, sources: Record<string, string>): SourceMapFile[] {
  const rodata = findSection(elf, '.rodata');
  const rodataPlace = rodata ? sectionPlace(rodata) : '.rodata 节缺失';
  const data = sectionWith(elf, '.data', ['names']);
  const bss = sectionWith(elf, '.bss', ['calc_accumulator']);
  const textStart = sectionWith(elf, '.text', ['_start']);
  const textMain = sectionWith(elf, '.text', ['main']);
  const textAdd = sectionWith(elf, '.text', ['calc_add']);
  const textMul = sectionWith(elf, '.text', ['calc_mul']);
  const files: SourceMapFile[] = [];

  const startSource = sources['src/calc/start.S'];
  if (startSource) {
    files.push({
      id: 'start',
      path: 'src/calc/start.S',
      language: 'asm',
      source: startSource,
      items: [
        {
          id: 'start-entry',
          title: '_start：call main → exit(60)',
          lineStart: 3,
          lineEnd: 12,
          tone: 'code',
          place: textStart.place,
          segment: textStart.segment,
          note: `e_entry ${addrHex(elf.header.entry)} 指向 _start；call main 的重定位由链接器回填成相对调用，main 的返回值放进 edi 后执行 syscall 60（exit）。`,
        },
      ],
    });
  }

  const mainSource = sources['src/calc/main.c'];
  if (mainSource) {
    const items: SourceMapItem[] = [
      {
        id: 'names',
        title: 'names[3] 与 "zero" / "one" / "two"',
        lineStart: 4,
        lineEnd: 8,
        tone: 'data',
        place: data.place,
        segment: data.segment,
        note: `指针数组 names[3]（3 × 8 B）放进 .data；三个字符串字面量放进 .rodata（${rodataPlace}），链接器用 3 条 R_X86_64_64 重定位把字符串地址写进每个指针。`,
      },
      {
        id: 'accumulator',
        title: 'calc_accumulator',
        lineStart: 10,
        lineEnd: 10,
        tone: 'bss',
        place: bss.place,
        segment: bss.segment,
        note: '未初始化全局变量：只记录 .bss 大小（NOBITS，不占文件字节），装载时随 RW LOAD 在内存中清零（memsz − filesz = 0x8）。',
      },
      {
        id: 'main',
        title: 'main()：calc_add / calc_mul / calc_accumulator',
        lineStart: 12,
        lineEnd: 24,
        tone: 'code',
        place: textMain.place,
        segment: textMain.segment,
        note: 'main 编译成 .text 里的机器码；对 calc_add / calc_mul / names / calc_accumulator 的引用在链接时通过 PLT32 / PC32 / 64 位重定位回填，返回值 126 成为进程退出码。',
      },
    ];
    files.push({
      id: 'main',
      path: 'src/calc/main.c',
      language: 'c',
      source: mainSource,
      items,
    });
  }

  const addSource = sources['src/calc/add.c'];
  if (addSource) {
    files.push({
      id: 'add',
      path: 'src/calc/add.c',
      language: 'c',
      source: addSource,
      items: [
        {
          id: 'add',
          title: 'calc_add(int a, int b)',
          lineStart: 1,
          lineEnd: 4,
          tone: 'code',
          place: textAdd.place,
          segment: textAdd.segment,
          note: 'add.c 单独编译成 add.o 的 .text，链接器按命令行顺序把它合并进输出 .text；调用位置由 main.o 的 PLT32 重定位找到这里。',
        },
      ],
    });
  }

  const mulSource = sources['src/calc/mul.c'];
  if (mulSource) {
    files.push({
      id: 'mul',
      path: 'src/calc/mul.c',
      language: 'c',
      source: mulSource,
      items: [
        {
          id: 'mul',
          title: 'calc_mul(int a, int b)',
          lineStart: 1,
          lineEnd: 10,
          tone: 'code',
          place: textMul.place,
          segment: textMul.segment,
          note: 'mul.c 被归档进 libcalc.a；因为 -lcalc 出现时 calc_mul 仍未定义，归档成员 mul.o 被抽取并合并进输出 .text（第 04 章 ARCHIVE）。',
        },
      ],
    });
  }

  const logSource = sources['src/calc/log.c'];
  if (logSource) {
    files.push({
      id: 'log',
      path: 'src/calc/log.c',
      language: 'c',
      source: logSource,
      items: [
        {
          id: 'log',
          title: 'calc_log_tag / calc_checksum（未进入最终 calc）',
          lineStart: 1,
          lineEnd: 6,
          tone: 'dyn',
          place: '不进入最终 calc 的节或符号表',
          segment: 'libcalc.a(log.o) 未被抽取；仅 --whole-archive 的 calc_whole 包含',
          note: `源码确实被编译成 log.o 并放进 libcalc.a，但链接 calc 时没有人引用 calc_log_tag / calc_checksum，归档成员被跳过：它没有出现在最终 ELF 的 .text、.rodata 或 .symtab 里。这正是“源码 → 最终 ELF”要问的另一半。`,
        },
      ],
    });
  }

  return files;
}
