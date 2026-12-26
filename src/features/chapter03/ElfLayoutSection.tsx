import clsx from 'clsx';
import { describeSectionType, SECTION_TYPES } from '../../core/elf';
import type { ParsedElf } from '../../core/elf';
import { SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import type { PipelineData } from './usePipelineData';

type SectionTone = 'code' | 'rodata' | 'data' | 'bss' | 'dyn' | 'meta' | 'header';

const TONE_CLASS: Record<SectionTone, string> = {
  code: 'border-code/40 bg-code/8',
  rodata: 'border-rodata/35 bg-rodata/8',
  data: 'border-data/35 bg-data/8',
  bss: 'border-dashed border-bss/45 bg-bss/8',
  dyn: 'border-dyn/35 bg-dyn/8',
  meta: 'border-line/70 bg-ink/45',
  header: 'border-line-strong bg-surface-2/70',
};

const BAR_CLASS: Record<SectionTone, string> = {
  code: 'bg-code/70',
  rodata: 'bg-rodata/70',
  data: 'bg-data/70',
  bss: 'bg-bss/60',
  dyn: 'bg-dyn/65',
  meta: 'bg-muted/50',
  header: 'bg-muted/50',
};

type FileBlock = {
  key: string;
  kind: 'header' | 'section' | 'gap' | 'shdr';
  label: string;
  detail: string;
  offset: number;
  size: number;
  tone: SectionTone;
  zero?: boolean;
  sectionName?: string;
};

function sectionTone(name: string): SectionTone {
  if (name.startsWith('.text')) return 'code';
  if (name === '.rodata' || name.startsWith('.note')) return 'rodata';
  if (name === '.data') return 'data';
  if (name === '.bss') return 'bss';
  if (name.startsWith('.rela') || name.startsWith('.rel')) return 'dyn';
  return 'meta';
}

function flagLabel(flags: bigint): string {
  const labels: string[] = [];
  if ((flags & 0x2n) !== 0n) labels.push('ALLOC');
  if ((flags & 0x1n) !== 0n) labels.push('WRITE');
  if ((flags & 0x4n) !== 0n) labels.push('EXEC');
  if ((flags & 0x40n) !== 0n) labels.push('INFO_LINK');
  if ((flags & 0x20n) !== 0n) labels.push('STRINGS');
  return labels.length > 0 ? labels.join(' · ') : '非分配';
}

function buildFileBlocks(elf: ParsedElf, fileSize: number): FileBlock[] {
  const blocks: FileBlock[] = [];
  const headerSize = Number(elf.header.ehsize);
  blocks.push({
    key: 'elf-header',
    kind: 'header',
    label: 'ELF 头',
    detail: `${elf.header.classLabel} · ET_REL · e_entry 0x0 · e_phnum ${elf.header.phnum} · e_shoff ${hexPad(elf.header.shoff, 8)}`,
    offset: 0,
    size: headerSize,
    tone: 'header',
  });

  const sections = elf.sections
    .filter((section) => section.index !== 0)
    .slice()
    .sort((a, b) => Number(a.offset) - Number(b.offset) || a.index - b.index);
  let cursor = headerSize;

  const addGap = (offset: number) => {
    if (offset > cursor) {
      blocks.push({
        key: `gap-${cursor}`,
        kind: 'gap',
        label: '对齐 / 间隙',
        detail: '节之间用于满足对齐的未使用字节',
        offset: cursor,
        size: offset - cursor,
        tone: 'meta',
      });
      cursor = offset;
    }
  };

  for (const section of sections) {
    const name = section.name ?? `section[${section.index}]`;
    const offset = Number(section.offset);
    const size = Number(section.size);
    const noBits = section.type === SECTION_TYPES.SHT_NOBITS;
    addGap(offset);
    blocks.push({
      key: `section-${section.index}`,
      kind: 'section',
      label: name,
      detail: `${describeSectionType(section.type)} · ${flagLabel(section.flags)}`,
      offset,
      size,
      tone: sectionTone(name),
      zero: noBits || size === 0,
      sectionName: name,
    });
    if (!noBits && size > 0) cursor = Math.max(cursor, offset + size);
  }

  const shoff = Number(elf.header.shoff);
  const shSize = elf.header.shnum * elf.header.shentsize;
  if (shoff > 0) {
    addGap(shoff);
    blocks.push({
      key: 'shdr-table',
      kind: 'shdr',
      label: '节头表',
      detail: `${elf.header.shnum} 项 × ${elf.header.shentsize} B，包含入口 0 与全部 ${elf.header.shnum - 1} 个节头`,
      offset: shoff,
      size: shSize,
      tone: 'code',
    });
    cursor = Math.max(cursor, shoff + shSize);
  }
  if (fileSize > cursor) {
    blocks.push({
      key: `tail-${cursor}`,
      kind: 'gap',
      label: '尾部',
      detail: '文件末尾剩余字节',
      offset: cursor,
      size: fileSize - cursor,
      tone: 'meta',
    });
  }
  return blocks;
}

type MemorySection = {
  index: number;
  name: string;
  size: number;
  flags: string;
  typeName: string;
  addr: bigint;
  tone: SectionTone;
  noBits: boolean;
  symbols: string[];
};

function buildMemorySections(elf: ParsedElf): MemorySection[] {
  const symbols = elf.symbolTables.flatMap((table) => table.entries);
  const order = (section: ParsedElf['sections'][number]) => {
    if (section.name?.startsWith('.text')) return 0;
    if (section.name === '.rodata') return 1;
    if (section.name === '.data') return 2;
    if (section.name === '.bss') return 3;
    return 4;
  };
  return elf.sections
    .filter((section) => section.index !== 0 && (section.flags & 0x2n) !== 0n)
    .slice()
    .sort((a, b) => order(a) - order(b) || a.index - b.index)
    .map((section) => {
      const name = section.name ?? `section[${section.index}]`;
      const ownSymbols = symbols
        .filter(
          (symbol) =>
            symbol.sectionIndex === section.index &&
            (symbol.type === 1 || symbol.type === 2) &&
            (symbol.displayName || symbol.name).length > 0,
        )
        .map((symbol) => ({
          value: Number(symbol.value),
          label: `${symbol.displayName || symbol.name} @ 0x${Number(symbol.value).toString(16)}（${Number(symbol.size)} B）`,
        }))
        .sort((a, b) => a.value - b.value)
        .map((symbol) => symbol.label);
      return {
        index: section.index,
        name,
        size: Number(section.size),
        flags: flagLabel(section.flags),
        typeName: describeSectionType(section.type),
        addr: section.addr,
        tone: sectionTone(name),
        noBits: section.type === SECTION_TYPES.SHT_NOBITS,
        symbols: ownSymbols,
      };
    });
}

export function ElfLayoutSection({ data }: { data: PipelineData }) {
  const object = data.objects.O0;
  const elf = object.elf;
  const fileSize = object.bytes.length;
  const blocks = buildFileBlocks(elf, fileSize);
  const memorySections = buildMemorySections(elf);
  const maxMemorySize = Math.max(1, ...memorySections.map((section) => section.size));
  const nonAllocSections = elf.sections
    .filter((section) => section.index !== 0 && (section.flags & 0x2n) === 0n)
    .map((section) => section.name ?? `section[${section.index}]`);
  const allocMemory = memorySections.reduce((sum, section) => sum + section.size, 0);
  const symbolCount = elf.symbolTables.reduce((sum, table) => sum + table.entries.length, 0);

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="编译产物 ELF 文件布局"
      data-testid="elf-layout"
    >
      <SectionHeading
        eyebrow="03 · ELF layout"
        title="编译后的 ELF：完整文件布局与内存视图"
        description="以真实 pipeline_O0.o 为例，左侧按文件偏移列出从 ELF 头到节头表的全部内容；右侧看 ET_REL 的“内存”状态：没有程序头，所有节的 sh_addr 仍为 0，等待第 4 章链接器合并并分配地址。"
        right={<span className="mono-chip">pipeline_O0.o · {fileSize} B · ET_REL</span>}
      />

      <div className="mt-4 grid gap-3 xl:grid-cols-[minmax(0,1.12fr)_minmax(0,0.88fr)]">
        <div
          className="min-w-0 rounded-2xl border border-line/80 bg-ink/45 p-4"
          data-testid="elf-file-layout"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-code">
                文件布局 · pipeline_O0.o
              </p>
              <p className="mt-1 text-[12px] text-muted">
                按文件偏移排序；偏移 / 大小均读自真实 ELF 节头与 shoff。
              </p>
            </div>
            <span className="font-mono text-[10px] text-muted">
              0x0000 – 0x{fileSize.toString(16)} ·{' '}
              {blocks.filter((block) => block.kind === 'section').length} 个节
            </span>
          </div>

          <div className="mt-3 space-y-1">
            {blocks.map((block) => {
              const end = block.offset + block.size;
              const zero = block.zero === true || block.size === 0;
              return (
                <div
                  key={block.key}
                  data-elf-section={block.kind === 'section' ? block.sectionName : undefined}
                  data-elf-kind={block.kind}
                  className="grid grid-cols-[58px_minmax(0,1fr)] items-stretch gap-1.5"
                >
                  <span className="pt-1.5 text-right font-mono text-[9px] text-muted/80">
                    0x{block.offset.toString(16).padStart(4, '0')}
                  </span>
                  <div
                    className={clsx(
                      'flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 rounded-lg border px-2.5 py-1',
                      TONE_CLASS[block.tone],
                      zero && 'border-dashed',
                    )}
                  >
                    <span className="min-w-0">
                      <span
                        className={clsx(
                          'font-mono text-[10.5px] font-semibold',
                          block.kind === 'section' ? 'text-paper' : 'text-muted',
                        )}
                      >
                        {block.label}
                      </span>
                      <span className="ml-1.5 font-mono text-[9px] text-muted">{block.detail}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[9px] text-muted">
                      {zero
                        ? `${block.size} B · ${block.kind === 'section' ? '空节 / 无文件字节' : '0 B'}`
                        : `${block.size} B · 0x${block.offset.toString(16)}–0x${end.toString(16)}`}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-3" data-testid="elf-memory-layout">
          <div className="rounded-2xl border border-line/80 bg-ink/45 p-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-data">
                  内存视图 · ET_REL
                </p>
                <p className="mt-1 text-[12px] text-muted">
                  可分配节（SHF_ALLOC）的 sh_addr 全为 0，尚未装入进程内存。
                </p>
              </div>
              <span className="mono-chip">sh_addr = 0x0</span>
            </div>

            <div className="mt-3 rounded-xl border border-dashed border-code/35 bg-code/5 px-3 py-2 font-mono text-[10px] leading-5 text-muted">
              <span className="text-code">e_phoff = 0 · e_phnum = {elf.header.phnum}</span> ·
              没有程序头，也就没有 PT_LOAD / 段映射
            </div>

            <div className="mt-3 space-y-2">
              {memorySections.map((section) => {
                const width =
                  section.size > 0 ? Math.max(5, (section.size / maxMemorySize) * 100) : 0;
                return (
                  <div
                    key={section.index}
                    data-memory-section={section.name}
                    className={clsx(
                      'rounded-xl border p-2.5',
                      TONE_CLASS[section.tone],
                      section.noBits && 'border-dashed',
                    )}
                  >
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-paper">
                        {section.name}
                      </span>
                      <span className="font-mono text-[9.5px] text-muted">
                        {section.size} B · {section.flags} · sh_addr {hexPad(section.addr, 8)}
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink/60">
                      {width > 0 && (
                        <div
                          className={clsx('h-full rounded-full', BAR_CLASS[section.tone])}
                          style={{ width: `${width}%` }}
                        />
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 text-[10px] leading-4 text-muted">
                      <span>
                        {section.noBits
                          ? 'NOBITS：文件不存字节，等待装载时清零'
                          : section.symbols.length > 0
                            ? section.symbols.join(' · ')
                            : `${section.typeName} · 无符号`}
                      </span>
                      <span className="font-mono text-[9px]">节内偏移</span>
                    </div>
                  </div>
                );
              })}
            </div>

            <p className="mt-3 text-[11px] leading-5 text-muted">
              不进入内存的节（{nonAllocSections.length} 个）：
              <span className="break-words font-mono text-[10px] text-paper/75">
                {nonAllocSections.join(' / ')}
              </span>
              。它们只供链接器、符号解析与调试器读取。
            </p>
          </div>

          <div
            className="rounded-2xl border border-line/80 bg-ink/45 p-4 text-[12px] leading-6 text-muted"
            data-testid="elf-layout-summary"
          >
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-rodata">
              最后看这张图
            </p>
            <p className="mt-1.5">
              <span className="font-mono text-paper/85">pipeline_O0.o</span> 是一个{' '}
              <span className="font-mono text-paper/85">ET_REL</span> 目标文件：文件里有 ELF 头、
              {blocks.filter((block) => block.kind === 'section').length} 个节、{symbolCount}{' '}
              项符号条目和节头表；内存视图里只有 {memorySections.length} 个可分配节（共{' '}
              {allocMemory} B），
              <span className="font-mono text-paper/85">sh_addr</span> 全为 0，也没有{' '}
              <span className="font-mono text-paper/85">PT_LOAD</span>。等第 4
              章链接器合并同名节、分配地址并应用重定位。
            </p>
            <p className="mt-1.5 font-mono text-[10px] text-muted">
              e_entry {hexPad(elf.header.entry, 8)} · e_phoff {hexPad(elf.header.phoff, 8)} ·
              e_shoff {hexPad(elf.header.shoff, 8)} · {elf.header.shnum} 个节头 ·{' '}
              {elf.header.shentsize} B / 项
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
