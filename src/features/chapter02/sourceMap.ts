import type { SourceMapFile, SourceMapItem } from '../../components/SourceMap';
import type { ParsedElf } from '../../core/elf';
import {
  addrHex,
  findSection,
  findSymbol,
  sectionPlace,
  sectionSegment,
} from '../../lib/elfSource';
import { buildHelloSourceMap } from '../chapter01/helloSourceMap';

function firstSectionPlace(elf: ParsedElf, names: string[]): { place: string; segment: string } {
  for (const name of names) {
    const section = findSection(elf, name);
    if (section) {
      return { place: sectionPlace(section), segment: sectionSegment(elf, section) };
    }
  }
  return { place: `${names[0] ?? '节'} 节缺失`, segment: '当前样本没有对应节' };
}

function symbolPlace(elf: ParsedElf, names: string[], fallbackNames: string[]): string {
  const base = firstSectionPlace(elf, fallbackNames);
  const symbols = names
    .map((name) => findSymbol(elf, name))
    .filter((symbol): symbol is NonNullable<typeof symbol> => Boolean(symbol))
    .map((symbol) => `${symbol.displayName} @ ${addrHex(symbol.value)}${symbol.size > 0n ? ` · ${symbol.size} B` : ''}`);
  return symbols.length > 0 ? `${base.place} · ${symbols.join(' · ')}` : base.place;
}

/** Source file that physically corresponds to the selected CH02 artifact. */
export function chapter02SourcePath(artifactPath: string): string | null {
  if (artifactPath.startsWith('hello/')) return 'src/hello/hello.c';
  if (artifactPath.startsWith('pipeline/')) return 'src/pipeline/pipeline.c';
  if (artifactPath.startsWith('tiny/')) return 'src/tiny/tiny.S';
  if (artifactPath === 'calc/main.o' || artifactPath === 'calc/calc' || artifactPath === 'calc/calc_weak' || artifactPath === 'calc/calc_strong' || artifactPath === 'calc/calc_whole') {
    return 'src/calc/main.c';
  }
  if (artifactPath === 'calc/start.o') return 'src/calc/start.S';
  if (artifactPath === 'calc/add.o') return 'src/calc/add.c';
  if (artifactPath === 'calc/mul.o') return 'src/calc/mul.c';
  if (artifactPath === 'calc/log.o') return 'src/calc/log.c';
  if (artifactPath === 'calc/weak.o') return 'src/calc/weak.c';
  if (artifactPath === 'calc/strong.o') return 'src/calc/strong.c';
  if (artifactPath === 'calc/strong2.o') return 'src/calc/strong2.c';
  if (artifactPath === 'calc/pick_main.o') return 'src/calc/pick_main.c';
  if (artifactPath === 'greet/libgreet.so.1') return 'src/greet/libgreet.c';
  if (artifactPath.startsWith('greet/greet_') && artifactPath !== 'greet/greet_dlopen' && artifactPath !== 'greet/ifunc_demo') {
    return 'src/greet/greet.c';
  }
  if (artifactPath === 'greet/greet') return 'src/greet/greet.c';
  if (
    artifactPath === 'runtime/runtime' ||
    artifactPath === 'runtime/runtime_stripped' ||
    artifactPath === 'runtime/runtime_debuglink' ||
    artifactPath === 'runtime/runtime.debug'
  ) {
    return 'src/runtime/runtime.c';
  }
  return null;
}

/**
 * Minimal, honest source → ELF map for the selected CH02 sample. Line ranges
 * point at the actual lines of the fetched source file; ELF addresses, sizes
 * and segments come from the parsed artifact.
 */
export function buildChapter02SourceMap(
  artifactPath: string,
  elf: ParsedElf,
  sourceText: string,
): SourceMapFile | null {
  if (artifactPath.startsWith('hello/')) {
    return buildHelloSourceMap(elf, sourceText);
  }

  if (artifactPath.startsWith('pipeline/')) {
    const text = firstSectionPlace(elf, ['.text']);
    const rodata = firstSectionPlace(elf, ['.rodata']);
    const data = firstSectionPlace(elf, ['.data']);
    const items: SourceMapItem[] = [
      {
        id: 'banner',
        title: 'banner[] = "pipeline demo"',
        lineStart: 15,
        lineEnd: 15,
        tone: 'rodata',
        place: symbolPlace(elf, ['banner'], ['.rodata']),
        segment: rodata.segment,
        note: '字符串字面量作为只读数据存入 .rodata（含结尾 NUL）；main 读取 banner[0] 判断首字母。',
      },
      {
        id: 'global-seed',
        title: 'global_seed = 7',
        lineStart: 16,
        lineEnd: 16,
        tone: 'data',
        place: symbolPlace(elf, ['global_seed'], ['.data']),
        segment: data.segment,
        note: '已初始化的全局变量，初值直接存在 .data；compute 通过 R_X86_64_PC32 重定位引用它。',
      },
      {
        id: 'helper',
        title: 'helper()：value * SCALE + BONUS',
        lineStart: 18,
        lineEnd: 21,
        tone: 'code',
        place: symbolPlace(elf, ['helper'], ['.text']),
        segment: text.segment,
        note: '函数体编译成机器码进入 .text；宏 SCALE / BONUS 在预处理阶段已经展开为 3 和 5。',
      },
      {
        id: 'compute',
        title: 'compute(Point p)',
        lineStart: 23,
        lineEnd: 27,
        tone: 'code',
        place: symbolPlace(elf, ['compute'], ['.text']),
        segment: text.segment,
        note: '函数体进入 .text；调用 helper 与引用 global_seed 的位置在 .rela.text 留下重定位，等链接器回填。',
      },
      {
        id: 'main',
        title: 'main()：组装 Point 并调用 compute',
        lineStart: 29,
        lineEnd: 35,
        tone: 'code',
        place: symbolPlace(elf, ['main'], ['.text']),
        segment: text.segment,
        note: 'main 编译成 .text 里的机器码；-O0 / -O2 的指令数与内联策略不同，但都落在同一个文本节。',
      },
    ];
    return {
      id: 'pipeline-c',
      path: 'src/pipeline/pipeline.c',
      language: 'c',
      source: sourceText,
      items,
    };
  }

  if (artifactPath.startsWith('tiny/')) {
    const rodata = firstSectionPlace(elf, ['.rodata']);
    const data = firstSectionPlace(elf, ['.data']);
    const bss = firstSectionPlace(elf, ['.bss']);
    const text = firstSectionPlace(elf, ['.text']);
    return {
      id: 'tiny-asm',
      path: 'src/tiny/tiny.S',
      language: 'asm',
      source: sourceText,
      items: [
        {
          id: 'message',
          title: 'message 字符串',
          lineStart: 3,
          lineEnd: 6,
          tone: 'rodata',
          place: symbolPlace(elf, ['message'], ['.rodata']),
          segment: rodata.segment,
          note: '.ascii "hello from tiny\\n" 存入 .rodata；_start 用 RIP 相对寻址读取它。',
        },
        {
          id: 'magic',
          title: 'magic = 0x1122334455667788',
          lineStart: 8,
          lineEnd: 11,
          tone: 'data',
          place: symbolPlace(elf, ['magic'], ['.data']),
          segment: data.segment,
          note: '.quad 初值以小端 8 字节存入 .data，运行时随可写段映射。',
        },
        {
          id: 'scratch',
          title: 'scratch[64]（.zero 64）',
          lineStart: 13,
          lineEnd: 16,
          tone: 'bss',
          place: symbolPlace(elf, ['scratch'], ['.bss']),
          segment: bss.segment,
          note: '.bss 是 NOBITS：文件里不占字节，只在装载时按 memsz − filesz 清零。',
        },
        {
          id: 'start',
          title: '_start：write 与 exit',
          lineStart: 18,
          lineEnd: 31,
          tone: 'code',
          place: symbolPlace(elf, ['_start'], ['.text']),
          segment: text.segment,
          note: '汇编指令进入 .text；_start 是入口，lea message(%rip), %rsi 的重定位在链接时回填。',
        },
      ],
    };
  }

  if (artifactPath.startsWith('calc/')) {
    const isMain =
      artifactPath === 'calc/main.o' ||
      artifactPath === 'calc/calc' ||
      artifactPath === 'calc/calc_weak' ||
      artifactPath === 'calc/calc_strong' ||
      artifactPath === 'calc/calc_whole';
    if (isMain) {
      const rodata = firstSectionPlace(elf, ['.rodata']);
      const data = firstSectionPlace(elf, ['.data']);
      const bss = firstSectionPlace(elf, ['.bss']);
      const text = firstSectionPlace(elf, ['.text']);
      return {
        id: 'calc-main-c',
        path: 'src/calc/main.c',
        language: 'c',
        source: sourceText,
        items: [
          {
            id: 'names',
            title: 'names[] 与 "zero" / "one" / "two"',
            lineStart: 4,
            lineEnd: 8,
            tone: 'data',
            place: symbolPlace(elf, ['names'], ['.data']),
            segment: data.segment,
            note: `指针数组 names[3] 写入 .data（3 × 8 B）；三个字符串字面量写入 .rodata（${rodata.place}），由 R_X86_64_64 重定位把地址填进指针。`,
          },
          {
            id: 'accumulator',
            title: 'calc_accumulator',
            lineStart: 10,
            lineEnd: 10,
            tone: 'bss',
            place: symbolPlace(elf, ['calc_accumulator'], ['.bss']),
            segment: bss.segment,
            note: '未初始化全局变量，进入 NOBITS 的 .bss；文件里不存字节，装载时清零。',
          },
          {
            id: 'main',
            title: 'main()：调用 calc_add / calc_mul',
            lineStart: 12,
            lineEnd: 24,
            tone: 'code',
            place: symbolPlace(elf, ['main'], ['.text']),
            segment: text.segment,
            note: 'main 的机器码进入 .text；调用 calc_add / calc_mul 与引用 names / calc_accumulator 的位置在 .rela.text 中留下重定位。',
          },
        ],
      };
    }
    const text = firstSectionPlace(elf, ['.text']);
    const rodata = firstSectionPlace(elf, ['.rodata']);
    const lines = sourceText.replace(/\n$/, '').split('\n').length;
    const items: SourceMapItem[] = [
      {
        id: 'object-code',
        title: '目标文件里的函数与数据',
        lineStart: 1,
        lineEnd: lines,
        tone: 'code',
        place: symbolPlace(elf, [], ['.text']),
        segment: text.segment,
        note: `这段源码汇编进 .text；若源文件含 const 字符串还会进入 .rodata（${rodata.place}）。未被归档抽取的成员不会出现在最终 calc 输出（第 04 章）。`,
      },
    ];
    if (sourceText.includes('const char')) {
      items.unshift({
        id: 'log-tag',
        title: 'calc_log_tag 字符串',
        lineStart: 1,
        lineEnd: 1,
        tone: 'rodata',
        place: symbolPlace(elf, ['calc_log_tag'], ['.rodata']),
        segment: rodata.segment,
        note: '只读字符串写入 .rodata；示例里 log.o 未被归档抽取，因此不会出现在最终 calc（--whole-archive 才会带入）。',
      });
    }
    return {
      id: 'calc-source',
      path: chapter02SourcePath(artifactPath) ?? 'src/calc/main.c',
      language: artifactPath === 'calc/start.o' ? 'asm' : 'c',
      source: sourceText,
      items,
    };
  }

  if (artifactPath.startsWith('greet/')) {
    const text = firstSectionPlace(elf, ['.text']);
    const rodata = firstSectionPlace(elf, ['.rodata']);
    const isLib = artifactPath === 'greet/libgreet.so.1';
    const items: SourceMapItem[] = isLib
      ? [
          {
            id: 'libgreet-rodata',
            title: 'libgreet_tag 与 internal_note',
            lineStart: 3,
            lineEnd: 4,
            tone: 'rodata',
            place: symbolPlace(elf, ['libgreet_tag'], ['.rodata']),
            segment: rodata.segment,
            note: '只读字符串进入 .rodata；版本脚本决定 greet / greet_version 导出，字符串符号留在本地。',
          },
          {
            id: 'libgreet-text',
            title: 'greet() 与 greet_version()',
            lineStart: 6,
            lineEnd: 14,
            tone: 'code',
            place: symbolPlace(elf, ['greet', 'greet_version'], ['.text']),
            segment: text.segment,
            note: '函数机器码进入 .text；共享库运行时由 ld.so 装载并解析动态符号（第 07 章）。',
          },
        ]
      : [
          {
            id: 'greet-main',
            title: 'main()：调用 greet 与 greet_version',
            lineStart: 6,
            lineEnd: 13,
            tone: 'code',
            place: symbolPlace(elf, ['main'], ['.text']),
            segment: text.segment,
            note: 'main 的机器码进入 .text；对 greet / greet_version / printf 的调用通过 PLT / GOT 动态解析。',
          },
        ];
    return {
      id: isLib ? 'libgreet-c' : 'greet-c',
      path: chapter02SourcePath(artifactPath) ?? (isLib ? 'src/greet/libgreet.c' : 'src/greet/greet.c'),
      language: 'c',
      source: sourceText,
      items,
    };
  }

  if (
    artifactPath === 'runtime/runtime' ||
    artifactPath === 'runtime/runtime_stripped' ||
    artifactPath === 'runtime/runtime_debuglink' ||
    artifactPath === 'runtime/runtime.debug'
  ) {
    const text = firstSectionPlace(elf, ['.text']);
    const rodata = firstSectionPlace(elf, ['.rodata']);
    const tdata = findSection(elf, '.tdata');
    const tbss = findSection(elf, '.tbss');
    const items: SourceMapItem[] = [
      {
        id: 'tls',
        title: '__thread tls_counter / tls_zero',
        lineStart: 8,
        lineEnd: 9,
        tone: 'data',
        place: tdata ? `${sectionPlace(tdata)} · ${tbss ? sectionPlace(tbss) : ''}` : 'TLS 节由 libtls.so.1 提供',
        segment: tdata ? sectionSegment(elf, tdata) : '见第 08 章 PT_TLS',
        note: '线程局部变量进入 .tdata（有初值 0x1234）与 .tbss（零初始化）；运行时经 PT_TLS 为每个线程分配副本。',
      },
      {
        id: 'runtime-text',
        title: '构造 / 析构 / main',
        lineStart: 11,
        lineEnd: 36,
        tone: 'code',
        place: symbolPlace(elf, ['main'], ['.text']),
        segment: text.segment,
        note: `函数机器码进入 .text；字符串字面量进入 .rodata（${rodata.place}），构造函数 / 析构函数登记在 .init_array / .fini_array。`,
      },
    ];
    return {
      id: 'runtime-c',
      path: 'src/runtime/runtime.c',
      language: 'c',
      source: sourceText,
      items,
    };
  }

  return null;
}
