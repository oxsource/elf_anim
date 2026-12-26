import type { SourceMapFile } from '../../components/SourceMap';
import type { ParsedElf } from '../../core/elf';
import {
  addrHex,
  findSection,
  findSymbol,
  sectionPlace,
  sectionSegment,
} from '../../lib/elfSource';

function formatAddend(addend: bigint): string {
  if (addend === 0n) return '';
  return addend < 0n ? ` − 0x${(-addend).toString(16)}` : ` + 0x${addend.toString(16)}`;
}

/** hello.c source lines mapped to the currently selected real hello* ELF artifact. */
export function buildHelloSourceMap(elf: ParsedElf, sourceText: string): SourceMapFile {
  const text = findSection(elf, '.text');
  const rodata = findSection(elf, '.rodata');
  const main = findSymbol(elf, 'main');
  const putsSymbolInfo = elf.symbolTables
    .map((table) => ({
      table,
      symbol: table.entries.find((entry) => entry.name === 'puts' || entry.displayName.startsWith('puts@')),
    }))
    .find((entry) => entry.symbol);
  const putsReloc = elf.relocations
    .flatMap((group) =>
      group.entries.map((entry) => ({
        sectionName: group.sectionName,
        targetSectionName: group.targetSectionName,
        entry,
      })),
    )
    .find(({ entry }) => (entry.symbolName ?? entry.symbolDisplayName ?? '').startsWith('puts'));
  const isRelocatable = elf.header.type === 1;

  const mainSection = main ? elf.sections[main.sectionIndex] : text;
  const mainDetail = main && mainSection
    ? `${main.displayName} 在 ${mainSection.name} @ ${addrHex(main.value)}${main.size > 0n ? ` · ${main.size} B` : ''}`
    : 'main 符号还没有地址（ET_REL 等待链接器）';

  const putsPlace = putsSymbolInfo?.symbol
    ? `${putsSymbolInfo.table.sectionName} · ${putsSymbolInfo.symbol.displayName}（未定义）`
    : '动态符号表 · puts（未定义）';
  const putsSegment = putsReloc
    ? `${putsReloc.sectionName} · ${putsReloc.entry.typeName} puts${formatAddend(putsReloc.entry.addend)} @ ${addrHex(putsReloc.entry.offset)}`
    : isRelocatable
      ? 'ET_REL：无程序头，符号等待链接'
      : '经 PLT / 动态链接器解析（第 7 章）';

  return {
    id: 'hello-c',
    path: 'src/hello/hello.c',
    language: 'c',
    source: sourceText,
    items: [
      {
        id: 'main',
        title: 'main()：调用 puts 并返回 0',
        lineStart: 3,
        lineEnd: 7,
        tone: 'code',
        place: mainSection ? `${sectionPlace(mainSection)} · ${mainDetail}` : mainDetail,
        segment: mainSection ? sectionSegment(elf, mainSection) : '没有 .text 节',
        note: isRelocatable
          ? '编译器把 main 函数翻译成 .text 里的机器指令（/usr/bin/objdump 可见）；.o 的 sh_addr = 0、e_entry = 0，地址要等第 4 章链接器分配。'
          : `main 是 .text 里的函数机器码；ELF 头的 e_entry = ${addrHex(elf.header.entry)} 指向同属 .text 的启动入口 _start（不是 main 本身），启动代码准备好参数后再调用 main。`,
      },
      {
        id: 'literal',
        title: '字符串字面量 "Hello from ELF!"',
        lineStart: 5,
        lineEnd: 5,
        tone: 'rodata',
        place: rodata ? sectionPlace(rodata) : '.rodata 节缺失',
        segment: rodata ? sectionSegment(elf, rodata) : '没有 .rodata 节',
        note: 'puts 的参数是只读字符串：15 个字符加结尾 NUL 存入 .rodata，运行时从这里读字节；可执行文件里它随只读 PT_LOAD 映射，.rodata 中的 _IO_stdin_used 等由启动/工具链一并放入。',
      },
      {
        id: 'include',
        title: '#include <stdio.h> 与外部符号 puts',
        lineStart: 1,
        lineEnd: 1,
        tone: 'dyn',
        place: putsPlace,
        segment: putsSegment,
        note: putsReloc
          ? `头文件只声明 puts；它的调用位置留下重定位 ${putsReloc.targetSectionName} 的占位，需要链接器或动态链接器填上真正的 puts 地址。`
          : '头文件只声明 puts；编译器为调用生成符号引用，等待链接器或动态链接器解析。',
      },
    ],
  };
}
