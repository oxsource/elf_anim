import type { SourceMapFile, SourceMapItem, SourceMapTone } from '../../components/SourceMap';
import { hexPad } from '../../lib/format';
import { findRealSection } from './loadFacts';
import {
  buildLoaderLayout,
  type LoaderLayout,
  type LoaderLoad,
  type SectionLensEntry,
} from './loaderModel';
import type { LoaderArtifactSpec } from './useLoaderData';

const TINY_SOURCE_PATH = 'src/tiny/tiny.S';

type TinySourceItemSpec = {
  id: string;
  title: string;
  lineStart: number;
  lineEnd: number;
  tone: SourceMapTone;
  sectionName: string | null;
  note: (ctx: { section?: SectionLensEntry; load?: LoaderLoad; layout: LoaderLayout }) => string;
};

function runtimeVa(section: SectionLensEntry | undefined): string {
  return section && section.runtimeStart !== null ? hexPad(section.runtimeStart, 12) : '—';
}

function sectionPlace(section: SectionLensEntry | undefined, name: string): string {
  if (!section) return `${name}（未找到真实节）`;
  return `${name} ${hexPad(section.addr)} · ${hexPad(section.size)}（${section.size.toString(10)} B）`;
}

function segmentLine(section: SectionLensEntry | undefined, load: LoaderLoad | undefined): string {
  if (!section || !load) return '不在任何 PT_LOAD 内';
  return `PT_LOAD[${load.index}] ${load.perms} · 文件偏移 ${
    section.nobits ? 'NOBITS（不占文件字节）' : hexPad(section.offset)
  } · 运行时 VA ${runtimeVa(section)}`;
}

const ITEM_SPECS: TinySourceItemSpec[] = [
  {
    id: 'note-stack',
    title: '.note.GNU-stack',
    lineStart: 1,
    lineEnd: 1,
    tone: 'debug',
    sectionName: null,
    note: () =>
      '真实 tiny.S 声明的栈属性注释节；link_flat.ld 的 /DISCARD/ 把它丢弃，tiny_flat 中既没有这个输出节，也不属于任何 PT_LOAD。',
  },
  {
    id: 'rodata-message',
    title: 'message 字符串',
    lineStart: 3,
    lineEnd: 6,
    tone: 'rodata',
    sectionName: '.rodata',
    note: ({ section, load }) =>
      `汇编器把 "hello from tiny\\n" ${section?.size.toString(10) ?? '—'} 字节放进 .rodata；link_flat.ld 放置它，内核映射为 ${load?.perms ?? 'R--'} PT_LOAD[${load?.index ?? '—'}]，运行时 VA 为 ${runtimeVa(section)}。`,
  },
  {
    id: 'data-magic',
    title: 'magic 常量',
    lineStart: 8,
    lineEnd: 11,
    tone: 'data',
    sectionName: '.data',
    note: ({ section, load }) =>
      `8 字节小端常量 0x1122334455667788 落在 .data，文件偏移 ${section ? hexPad(section.offset) : '—'}；它与 .bss 共用可写 ${load?.perms ?? 'RW-'} PT_LOAD[${load?.index ?? '—'}]，运行时 VA 为 ${runtimeVa(section)}。`,
  },
  {
    id: 'bss-scratch',
    title: 'scratch 变量',
    lineStart: 13,
    lineEnd: 16,
    tone: 'bss',
    sectionName: '.bss',
    note: ({ section, load }) =>
      `${section?.size.toString(10) ?? '—'} 字节 .zero 只占内存大小：.bss 是 SHT_NOBITS，不占文件字节；内核把 PT_LOAD[${load?.index ?? '—'}] 的 p_memsz 超出 p_filesz 的部分（含对齐间隙）在内存中零填充。`,
  },
  {
    id: 'text-start',
    title: '_start 代码',
    lineStart: 18,
    lineEnd: 31,
    tone: 'code',
    sectionName: '.text',
    note: ({ section, load, layout }) =>
      `link_flat.ld 把 .text 放在 ${hexPad(section?.addr ?? 0n)} 并给 ${load?.perms ?? 'R-E'} 权限；e_entry = ${hexPad(layout.realEntry)} 指向 _start 首条真实指令 ${layout.entry.firstInstr?.bytesHex ?? '—'}（${layout.entry.firstInstr?.mnemonic ?? '—'}），内核映射为可执行 PT_LOAD[${load?.index ?? '—'}]。`,
  },
];

export function buildLoaderSourceMap(spec: LoaderArtifactSpec): SourceMapFile {
  const layout = buildLoaderLayout(spec.loader, { aslr: false, seed: 1 });
  const sectionOf = (name: string | null): SectionLensEntry | undefined => {
    if (!name) return undefined;
    const parsed = findRealSection(spec.elf, name);
    if (!parsed) return undefined;
    return layout.sections.find((section) => section.index === parsed.index);
  };

  const items: SourceMapItem[] = ITEM_SPECS.map((item) => {
    const section = sectionOf(item.sectionName);
    const load =
      section && section.segmentIndex !== null
        ? layout.loads.find((candidate) => candidate.index === section.segmentIndex)
        : undefined;
    const titleName = item.sectionName ?? '.note.GNU-stack';
    return {
      id: item.id,
      title: item.title,
      lineStart: item.lineStart,
      lineEnd: item.lineEnd,
      tone: item.tone,
      place: item.sectionName ? sectionPlace(section, titleName) : '.note.GNU-stack 被丢弃',
      segment: item.sectionName
        ? segmentLine(section, load)
        : '不进入 tiny_flat · 不占任何 PT_LOAD',
      note: item.note({ ...(section ? { section } : {}), ...(load ? { load } : {}), layout }),
    };
  });

  return {
    id: 'tiny.S',
    path: TINY_SOURCE_PATH,
    language: 'asm',
    source: '',
    items,
  };
}

/** Attach real source text loaded from public/samples/src/tiny/tiny.S. */
export function buildLoaderSourceFile(spec: LoaderArtifactSpec, sourceText: string): SourceMapFile {
  return { ...buildLoaderSourceMap(spec), source: sourceText };
}
