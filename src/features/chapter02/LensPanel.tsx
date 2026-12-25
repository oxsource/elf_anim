import { useMemo } from 'react';
import clsx from 'clsx';
import { BookOpen, Compass, Info } from 'lucide-react';
import type { ParsedElf } from '../../core/elf';
import {
  describeDynamicFlags,
  describeProgramHeaderType,
  describeSectionFlags,
  describeSectionType,
  dynamicTagName,
  formatProgramFlags,
  SECTION_TYPES,
} from '../../core/elf';
import { hexPad } from '../../lib/format';
import { HexSlice } from './HexSlice';
import {
  describeSectionTypeShort,
  dynamicTargetSection,
  findDynamicEntryAtFileOffset,
  findSectionAtFileOffset,
  formatDynamicValue,
  LENS_MODES,
  programDisplayName,
  sectionDisplayName,
  sectionsForProgram,
  type LensMode,
  type ResolvedSelection,
  type Selection,
} from './viewModel';

const LENS_READERS: Record<LensMode, { reader: string; tables: string; why: string }> = {
  file: {
    reader: '链接器 / 汇编器 / 调试器 / objdump',
    tables: '文件偏移 + 原始字节',
    why: '文件视角不关心“段”或“运行地址”，只回答某个字节在文件的什么位置、属于哪张表或哪个节。',
  },
  section: {
    reader: '链接器与调试器',
    tables: '节头表（e_shoff）/ .symtab / .rela.* / .strtab',
    why: '节是给链接与调试使用的视图：合并同名节、解析符号、应用重定位都按节处理；未分配节（如 .debug_*、.symtab）不会被装载。',
  },
  segment: {
    reader: 'Linux 内核装载器与 ld.so',
    tables: '程序头表（e_phoff）/ PT_LOAD / PT_DYNAMIC / PT_INTERP',
    why: '内核按程序头表把 PT_LOAD 映射进进程地址空间并设置权限；memsz 可以大于 filesz，多出来的部分用 0 填充（例如 .bss）。',
  },
  dynamic: {
    reader: '动态链接器 ld.so',
    tables: 'PT_DYNAMIC → .dynamic / .dynsym / .dynstr / .rela.dyn / .rela.plt',
    why: '动态链接器通过 DT_STRTAB、DT_SYMTAB、DT_RELA、DT_JMPREL 等表项找到运行时需要的字符串、符号与重定位表。这里只展示真实表项与关联，不模拟解析流程。',
  },
};

type LensPanelProps = {
  elf: ParsedElf;
  bytes: Uint8Array;
  fileSize: number;
  resolved: ResolvedSelection;
  mode: LensMode;
  onModeChange: (mode: LensMode) => void;
  onSelect: (selection: Selection) => void;
};

export function LensPanel({
  elf,
  bytes,
  fileSize,
  resolved,
  mode,
  onModeChange,
  onSelect,
}: LensPanelProps) {
  const primarySection =
    resolved.primarySectionIndex !== undefined
      ? elf.sections[resolved.primarySectionIndex]
      : undefined;
  const primaryProgram =
    resolved.primaryProgramIndex !== undefined
      ? elf.programHeaders[resolved.primaryProgramIndex]
      : undefined;

  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLButtonElement>, current: LensMode) => {
    if (event.key !== 'ArrowRight' && event.key !== 'ArrowLeft') return;
    event.preventDefault();
    const currentIndex = LENS_MODES.findIndex((item) => item.id === current);
    const delta = event.key === 'ArrowRight' ? 1 : -1;
    const next = LENS_MODES[(currentIndex + delta + LENS_MODES.length) % LENS_MODES.length];
    onModeChange(next.id);
    document.getElementById(`lens-tab-${next.id}`)?.focus();
  };

  const summary = useMemo(() => {
    const fileLabel = resolved.fileRange
      ? resolved.memoryOnly
        ? '仅内存 · 不占文件'
        : `${hexPad(resolved.fileRange.offset, 4)}–${hexPad(resolved.fileRange.offset + resolved.fileRange.size, 4)}`
      : '无文件字节';
    const sectionLabel =
      resolved.primarySectionIndex !== undefined
        ? sectionDisplayName(elf.sections[resolved.primarySectionIndex])
        : resolved.sectionIndices.length > 0
          ? `${resolved.sectionIndices.length} 个节`
          : resolved.selection.kind === 'symbol'
            ? 'UND · 无定义节'
            : '—';
    const segmentLabel =
      resolved.primaryProgramIndex !== undefined
        ? programDisplayName(elf.programHeaders[resolved.primaryProgramIndex])
        : resolved.programIndices.length > 0
          ? `${resolved.programIndices.length} 个段`
          : elf.programHeaders.length === 0
            ? '无段（ET_REL）'
            : '未装载';
    const dynamicLabel =
      resolved.dynamicIndices.length > 0
        ? `${resolved.dynamicIndices.length} 个关联项`
        : elf.dynamic
          ? '无直接关联'
          : '无 .dynamic';
    return { fileLabel, sectionLabel, segmentLabel, dynamicLabel };
  }, [elf, resolved]);

  return (
    <div className="panel p-5 sm:p-6" data-testid="lens-panel">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow">05 · Perspective lens</p>
          <h2 className="mt-1.5 flex flex-wrap items-center gap-2 text-lg font-semibold text-paper">
            <Compass className="h-4 w-4 text-code" aria-hidden="true" />
            视角透镜 · <span className="text-code">{resolved.title}</span>
          </h2>
          <p className="mt-1.5 text-[12.5px] leading-6 text-muted">
            同一个选中对象，在四种读者眼里分别是什么？切换透镜不会丢失选择。
          </p>
        </div>
        <span className="mono-chip">选中类型：{resolved.kindLabel}</span>
      </div>

      {/* Cross-lens summary chips */}
      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" aria-label="同一对象的四视角摘要">
        {(
          [
            ['file', '文件偏移', summary.fileLabel],
            ['section', 'Section', summary.sectionLabel],
            ['segment', 'Segment', summary.segmentLabel],
            ['dynamic', 'Dynamic', summary.dynamicLabel],
          ] as Array<[LensMode, string, string]>
        ).map(([id, label, value]) => (
          <button
            key={id}
            type="button"
            onClick={() => onModeChange(id)}
            data-lens-summary={id}
            aria-pressed={mode === id}
            className={clsx(
              'rounded-xl border px-3 py-2 text-left transition-colors',
              mode === id
                ? 'border-code/50 bg-code/10'
                : 'border-line/75 bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
            )}
          >
            <span className="block font-mono text-[9.5px] uppercase tracking-[0.15em] text-muted">
              {label}
            </span>
            <span className="mt-0.5 block truncate font-mono text-[11px] text-paper" title={value}>
              {value}
            </span>
          </button>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap gap-1.5 border-b border-line/60" role="tablist" aria-label="视角透镜">
        {LENS_MODES.map((item) => (
          <button
            key={item.id}
            id={`lens-tab-${item.id}`}
            type="button"
            role="tab"
            aria-selected={mode === item.id}
            aria-controls={`lens-panel-${item.id}`}
            tabIndex={mode === item.id ? 0 : -1}
            data-lens-tab={item.id}
            onClick={() => onModeChange(item.id)}
            onKeyDown={(event) => handleTabKeyDown(event, item.id)}
            className={clsx(
              '-mb-px rounded-t-lg border border-b-0 px-3 py-2 text-left transition-colors',
              mode === item.id
                ? 'border-line-strong bg-surface-2 text-paper'
                : 'border-transparent text-muted hover:text-paper',
            )}
          >
            <span className="block text-[12px] font-medium">{item.label}</span>
            <span className="mt-0.5 block font-mono text-[9.5px] text-muted">{item.hint}</span>
          </button>
        ))}
      </div>

      <div
        id={`lens-panel-${mode}`}
        role="tabpanel"
        aria-labelledby={`lens-tab-${mode}`}
        className="mt-4"
        data-testid="lens-content"
        data-lens-mode={mode}
      >
        {resolved.note && (
          <p className="mb-3 flex items-start gap-2 rounded-lg border border-line/70 bg-ink/45 px-3 py-2 text-[12px] leading-5 text-paper/85">
            <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-code" aria-hidden="true" />
            {resolved.note}
          </p>
        )}

        {mode === 'file' && (
          <FileLensView
            elf={elf}
            bytes={bytes}
            fileSize={fileSize}
            resolved={resolved}
            primarySection={primarySection}
          />
        )}
        {mode === 'section' && (
          <SectionLensView
            elf={elf}
            resolved={resolved}
            primarySection={primarySection}
            onSelect={onSelect}
          />
        )}
        {mode === 'segment' && (
          <SegmentLensView
            elf={elf}
            resolved={resolved}
            primaryProgram={primaryProgram}
            onSelect={onSelect}
          />
        )}
        {mode === 'dynamic' && (
          <DynamicLensView elf={elf} resolved={resolved} onSelect={onSelect} />
        )}
      </div>

      <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-3">
        <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-data" aria-hidden="true" />
        <div>
          <p className="font-mono text-[10.5px] font-semibold text-data">
            谁在读这张表？ {LENS_READERS[mode].reader}
          </p>
          <p className="mt-1 font-mono text-[10px] text-muted">{LENS_READERS[mode].tables}</p>
          <p className="mt-1.5 text-[12px] leading-5 text-muted">{LENS_READERS[mode].why}</p>
        </div>
      </div>
    </div>
  );
}

function FileLensView({
  elf,
  bytes,
  fileSize,
  resolved,
  primarySection,
}: {
  elf: ParsedElf;
  bytes: Uint8Array;
  fileSize: number;
  resolved: ResolvedSelection;
  primarySection?: ParsedElf['sections'][number];
}) {
  if (resolved.memoryOnly || (resolved.fileRange && resolved.fileRange.size === 0)) {
    return (
      <div className="rounded-xl border border-dashed border-bss/45 bg-bss/5 p-4">
        <p className="font-mono text-[12px] font-semibold text-bss">文件里没有这段字节：只存在于内存</p>
        <p className="mt-2 text-[12.5px] leading-6 text-muted">
          {primarySection
            ? `${sectionDisplayName(primarySection)} 的类型是 SHT_NOBITS，sh_size = ${hexPad(primarySection.size)}（${primarySection.size.toString()} 字节），sh_offset 只是占位。装载器根据所在 PT_LOAD 的 p_memsz 与 p_filesz 差值，在内存中分配并清零。`
            : '该段 / 对象的 filesz 为 0，但 memsz 大于 0：只存在于内存。'}
        </p>
      </div>
    );
  }

  if (!resolved.fileRange) {
    return (
      <div className="rounded-xl border border-line/70 bg-ink/45 p-4 text-[12.5px] leading-6 text-muted">
        {resolved.selection.kind === 'symbol'
          ? '该符号的 st_name 为空字符串（st_name = 0）或没有字符串字节可定位；若它是 STT_SECTION 符号，readelf 会用所在节名显示它，但文件里并没有单独的名字字符串。'
          : '当前对象在文件中没有对应的字节范围。'}
      </div>
    );
  }

  const { offset, size } = resolved.fileRange;
  const containingSection = findSectionAtFileOffset(elf, offset);
  const dynamicEntry = findDynamicEntryAtFileOffset(elf, offset);
  const containingProgram = elf.programHeaders.find((program) =>
    offset >= Number(program.offset) && offset < Number(program.offset) + Number(program.filesz),
  );
  const virtualAddress =
    containingSection && containingSection.addr !== 0n
      ? containingSection.addr + BigInt(offset - Number(containingSection.offset))
      : undefined;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 font-mono text-[10.5px]">
        <span className="rounded-md border border-code/35 bg-code/10 px-2 py-1 text-code">
          文件偏移 {hexPad(offset)} – {hexPad(Math.min(fileSize, offset + size))}（{size} B）
        </span>
        {containingSection && (
          <span className="rounded-md border border-line bg-ink/50 px-2 py-1 text-muted">
            落在 {sectionDisplayName(containingSection)}
          </span>
        )}
        {containingProgram && (
          <span className="rounded-md border border-data/30 bg-data/10 px-2 py-1 text-data">
            位于 {programDisplayName(containingProgram)} 文件范围
          </span>
        )}
        {virtualAddress !== undefined && (
          <span className="rounded-md border border-bss/30 bg-bss/10 px-2 py-1 text-bss">
            对应虚拟地址 {hexPad(virtualAddress)}
          </span>
        )}
        {dynamicEntry && (
          <span className="rounded-md border border-dyn/35 bg-dyn/10 px-2 py-1 text-dyn">
            {dynamicTagName(dynamicEntry.tag)} 的第 {dynamicEntry.entryByteLength} 字节表项
          </span>
        )}
      </div>
      <HexSlice
        bytes={bytes}
        rangeOffset={offset}
        rangeSize={size}
        label={
          resolved.selection.kind === 'symbol'
            ? `st_name 字符串字节（符号名）`
            : resolved.selection.kind === 'dynamic'
              ? `Elf64_Dyn 表项原始字节：d_tag + d_un`
              : '选中对象的原始文件字节'
        }
      />
      <p className="text-[12px] leading-6 text-muted">
        文件视角只认 <span className="font-mono text-paper">offset</span> 与字节。把文件里的偏移翻译成虚拟地址，需要查节头表或程序头表；反过来也成立——同一个地址在文件里可能落在对齐空隙或根本不存在（例如 .bss）。
      </p>
    </div>
  );
}

function SectionLensView({
  elf,
  resolved,
  primarySection,
  onSelect,
}: {
  elf: ParsedElf;
  resolved: ResolvedSelection;
  primarySection?: ParsedElf['sections'][number];
  onSelect: (selection: Selection) => void;
}) {
  if (!primarySection) {
    return (
      <div className="space-y-3">
        <div className="rounded-xl border border-line/70 bg-ink/45 p-4 text-[12.5px] leading-6 text-muted">
          {resolved.selection.kind === 'symbol'
            ? '这个符号没有定义节（例如 UND 未定义符号，或 ABS 特殊节符号）。它本身没有 section header 可展示；引用它的重定位条目指向被修补的节。'
            : resolved.sectionIndices.length > 0
              ? '当前选中的是段（或其它对象），不是某一个具体节。下面列出与它相交的节，点击可切换为节选择。'
              : '当前选中对象没有关联的节。'}
        </div>
        {resolved.sectionIndices.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {resolved.sectionIndices.map((index) => {
              const section = elf.sections[index];
              if (!section) return null;
              return (
                <button
                  key={index}
                  type="button"
                  onClick={() => onSelect({ kind: 'section', index })}
                  className="rounded-lg border border-line bg-ink/50 px-2.5 py-1 font-mono text-[11px] text-paper transition-colors hover:border-code/40"
                >
                  {sectionDisplayName(section)} <span className="text-muted">#{index}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  }

  const section = primarySection;
  const linkSection =
    section.link > 0 && section.link < elf.sections.length ? elf.sections[section.link] : undefined;
  const infoSection =
    section.info > 0 && section.info < elf.sections.length ? elf.sections[section.info] : undefined;
  const symbolTable = elf.symbolTables.find((table) => table.sectionIndex === section.index);
  const relocationTable = elf.relocations.find((table) => table.sectionIndex === section.index);
  const noteSection = elf.notes.find((note) => note.sectionIndex === section.index);
  const isDynamic = section.index === elf.dynamic?.sectionIndex;
  const flags = describeSectionFlags(section.flags);

  const infoMeaning =
    section.type === SECTION_TYPES.SHT_SYMTAB || section.type === SECTION_TYPES.SHT_DYNSYM
      ? `首个非 LOCAL 符号索引 = ${section.info}`
      : (section.type === SECTION_TYPES.SHT_RELA || section.type === SECTION_TYPES.SHT_REL) &&
          section.info === 0
        ? 'sh_info = 0：动态重定位，没有单一目标节（r_offset 是虚拟地址）'
        : section.type === SECTION_TYPES.SHT_RELA || section.type === SECTION_TYPES.SHT_REL
          ? `被重定位的目标节 = #${section.info}${infoSection ? ` ${sectionDisplayName(infoSection)}` : ''}`
          : section.type === SECTION_TYPES.SHT_GNU_VERDEF || section.type === SECTION_TYPES.SHT_GNU_VERNEED
          ? `版本表条目数量 = ${section.info}`
          : `sh_info = ${section.info}`;

  const linkMeaning = linkSection ? `#${section.link} ${sectionDisplayName(linkSection)}` : String(section.link);

  const parsedSummary: string[] = [];
  if (symbolTable) {
    parsedSummary.push(
      `符号表 ${symbolTable.sectionName}：${symbolTable.entries.length} 项，名字来自 ${symbolTable.stringTableName}`,
    );
  }
  if (relocationTable) {
    parsedSummary.push(
      `重定位表 ${relocationTable.sectionName}：${relocationTable.entries.length} 项，作用在 ${relocationTable.targetSectionName}`,
    );
  }
  if (isDynamic && elf.dynamic) {
    parsedSummary.push(`动态表：${elf.dynamic.entries.length} 项（截至第一个 DT_NULL）`);
  }
  if (noteSection) parsedSummary.push(`NOTE 节：${noteSection.entries.length} 个 note`);

  const headerRows = [
    ['sh_name', `${section.nameOffset} → "${section.name ?? ''}"`],
    ['sh_type', `${describeSectionType(section.type)}（${section.type}）`],
    ['sh_flags', `0x${section.flags.toString(16)}${flags.length ? ` · ${flags.join(' | ')}` : ''}`],
    [
      'sh_addr',
      section.type === SECTION_TYPES.SHT_NOBITS
        ? `${hexPad(section.addr)} · 仅内存`
        : section.addr === 0n
          ? '0x0 · 未映射到虚拟地址'
          : hexPad(section.addr),
    ],
    [
      'sh_offset',
      section.type === SECTION_TYPES.SHT_NOBITS
        ? `${hexPad(section.offset)} · NOBITS 不占文件字节`
        : hexPad(section.offset),
    ],
    ['sh_size', `${hexPad(section.size)}（${section.size.toString()} 字节）`],
    ['sh_link', linkMeaning],
    ['sh_info', infoMeaning],
    ['sh_addralign', section.addralign.toString()],
    ['sh_entsize', section.entsize === 0n ? '0（无固定表项）' : `${section.entsize.toString()} 字节`],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md border border-code/35 bg-code/10 px-2 py-1 font-mono text-[11px] text-code">
          {sectionDisplayName(section)} #{section.index}
        </span>
        <span className="mono-chip">{describeSectionTypeShort(section)}</span>
        {section.type === SECTION_TYPES.SHT_NOBITS && (
          <span className="rounded-md border border-dashed border-bss/50 bg-bss/10 px-2 py-1 font-mono text-[10px] text-bss">
            SHT_NOBITS · 不占文件
          </span>
        )}
      </div>
      <div className="overflow-hidden rounded-xl border border-line/70">
        <div className="grid grid-cols-[130px_minmax(0,1fr)] bg-ink/45 font-mono text-[11px]">
          {headerRows.map(([field, value]) => (
            <div key={field} className="contents">
              <span className="border-t border-line/40 bg-surface/25 px-3 py-2 text-code">{field}</span>
              <span className="break-all border-t border-line/40 bg-ink/25 px-3 py-2 font-mono text-paper/90">
                {value}
              </span>
            </div>
          ))}
        </div>
      </div>
      {parsedSummary.length > 0 && (
        <ul className="space-y-1 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-3 text-[12px] leading-6 text-muted">
          {parsedSummary.map((line) => (
            <li key={line}>• {line}</li>
          ))}
        </ul>
      )}
    </div>
  );
}

function SegmentLensView({
  elf,
  resolved,
  primaryProgram,
  onSelect,
}: {
  elf: ParsedElf;
  resolved: ResolvedSelection;
  primaryProgram?: ParsedElf['programHeaders'][number];
  onSelect: (selection: Selection) => void;
}) {
  if (elf.programHeaders.length === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line-strong bg-ink/45 p-4">
        <p className="font-mono text-[12px] font-semibold text-paper">ET_REL 没有程序头表，也就没有 segment</p>
        <p className="mt-2 text-[12.5px] leading-6 text-muted">
          可重定位目标文件是链接器的输入，不是内核直接装载的对象。e_phoff = 0、e_phnum = 0；等链接器把它和其他 .o/.a 合并成可执行文件或共享库后，才会生成 PT_LOAD / PT_DYNAMIC 等程序头供装载器使用。
        </p>
      </div>
    );
  }

  const primaryCoverage = primaryProgram ? sectionsForProgram(elf, primaryProgram) : [];
  const activeSet = new Set(resolved.programIndices);
  const fileCoveredBytes = primaryProgram
    ? (() => {
        const start = Number(primaryProgram.offset);
        const end = start + Number(primaryProgram.filesz);
        let covered = 0;
        for (const section of elf.sections) {
          if (
            section.index === 0 ||
            section.type === SECTION_TYPES.SHT_NOBITS ||
            (section.flags & 0x2n) === 0n ||
            section.size === 0n
          ) {
            continue;
          }
          const s = Number(section.offset);
          const e = s + Number(section.size);
          covered += Math.max(0, Math.min(end, e) - Math.max(start, s));
        }
        return { covered, gap: Math.max(0, Number(primaryProgram.filesz) - covered) };
      })()
    : undefined;

  return (
    <div className="space-y-4">
      {resolved.programIndices.length === 0 && (
        <p className="rounded-lg border border-line/70 bg-ink/45 px-3 py-2 text-[12px] leading-5 text-muted">
          当前选中对象没有被任何程序头覆盖。未分配节（如 .debug_*、.symtab、.strtab）不会被装载器映射进内存；UND 符号也没有定义节和装载段。
        </p>
      )}
      <div className="overflow-x-auto rounded-xl border border-line/70">
        <div className="min-w-[720px]">
          <div className="grid grid-cols-[62px_minmax(100px,1fr)_54px_88px_92px_84px_84px_64px] gap-2 border-b border-line/70 bg-surface-2/70 px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-muted">
            <span>#</span>
            <span>类型</span>
            <span>权限</span>
            <span>offset</span>
            <span>vaddr</span>
            <span>filesz</span>
            <span>memsz</span>
            <span>align</span>
          </div>
          <div className="max-h-[300px] overflow-y-auto">
            {elf.programHeaders.map((program) => {
              const selected =
                resolved.selection.kind === 'segment' && resolved.selection.index === program.index;
              const active = activeSet.has(program.index);
              const isPrimary = resolved.primaryProgramIndex === program.index;
              const tail = program.memsz - program.filesz;
              return (
                <button
                  key={program.index}
                  type="button"
                  data-program-row={program.index}
                  data-active={active ? 'true' : undefined}
                  data-primary={isPrimary ? 'true' : undefined}
                  aria-pressed={selected}
                  onClick={() => onSelect({ kind: 'segment', index: program.index })}
                  className={clsx(
                    'grid w-full grid-cols-[62px_minmax(100px,1fr)_54px_88px_92px_84px_84px_64px] items-center gap-2 border-b border-line/40 px-3 py-1.5 text-left font-mono text-[10.5px] transition-colors last:border-b-0',
                    selected
                      ? 'bg-data/15'
                      : active
                        ? 'bg-data/10 text-paper hover:bg-data/15'
                        : 'text-muted hover:bg-surface-2/60',
                  )}
                >
                  <span className={active ? 'text-data' : 'text-muted'}>{program.index}</span>
                  <span className={clsx('truncate', active ? 'text-paper' : 'text-muted')}>
                    {describeProgramHeaderType(program.type)}
                  </span>
                  <span className={clsx('whitespace-pre', active ? 'text-paper' : 'text-muted')}>
                    {formatProgramFlags(program.flags)}
                  </span>
                  <span>{hexPad(program.offset)}</span>
                  <span>{hexPad(program.vaddr)}</span>
                  <span>{hexPad(program.filesz)}</span>
                  <span className={tail > 0n ? 'text-bss' : undefined}>
                    {hexPad(program.memsz)}
                    {tail > 0n && <span className="ml-1 text-[9px]">+{tail.toString()}</span>}
                  </span>
                  <span>{program.align === 0n ? '0' : hexPad(program.align)}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {primaryProgram && (
        <div className="rounded-xl border border-line/70 bg-ink/45 p-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[11px] font-semibold text-paper">
              {programDisplayName(primaryProgram)} 覆盖的节
            </p>
            {fileCoveredBytes && primaryProgram.filesz > 0n && (
              <p className="font-mono text-[10px] text-muted">
                filesz {Number(primaryProgram.filesz)} B 中，有 {fileCoveredBytes.gap} B 不属于任何已分配节（ELF 头 / 对齐 / 空隙）
              </p>
            )}
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {primaryCoverage.map(({ section, coverage }) => (
              <button
                key={section.index}
                type="button"
                onClick={() => onSelect({ kind: 'section', index: section.index })}
                className={clsx(
                  'rounded-lg border px-2 py-1 font-mono text-[10.5px] transition-colors',
                  coverage === 'memory-only'
                    ? 'border-dashed border-bss/50 bg-bss/10 text-bss hover:bg-bss/15'
                    : 'border-line bg-surface/60 text-paper hover:border-code/40',
                )}
                title={
                  coverage === 'memory-only'
                    ? '只在内存中存在（SHT_NOBITS），文件里没有字节'
                    : '文件与内存中都存在（节字节随段读入，并被映射到虚拟地址）'
                }
              >
                {sectionDisplayName(section)}
                <span className="ml-1 text-[9px] opacity-75">
                  {coverage === 'memory-only' ? '仅内存' : '文件+内存'}
                </span>
              </button>
            ))}
            {primaryCoverage.length === 0 && (
              <span className="text-[12px] text-muted">该段没有覆盖任何已分配的节。</span>
            )}
          </div>
          {primaryProgram.memsz > primaryProgram.filesz && (
            <p className="mt-2.5 text-[12px] leading-6 text-bss">
              memsz − filesz = {hexPad(primaryProgram.memsz - primaryProgram.filesz)}（
              {(primaryProgram.memsz - primaryProgram.filesz).toString()} 字节）：文件里没有这些字节，装载器把这段内存清零；.bss 就“长”在这里。
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function DynamicLensView({
  elf,
  resolved,
  onSelect,
}: {
  elf: ParsedElf;
  resolved: ResolvedSelection;
  onSelect: (selection: Selection) => void;
}) {
  if (!elf.dynamic) {
    return (
      <div className="rounded-xl border border-dashed border-line-strong bg-ink/45 p-4">
        <p className="font-mono text-[12px] font-semibold text-paper">这个 ELF 没有 .dynamic</p>
        <p className="mt-2 text-[12.5px] leading-6 text-muted">
          {elf.header.type === 1
            ? 'ET_REL 目标文件还没有动态链接信息；它只有节、符号表与重定位表。'
            : '静态链接的可执行文件没有 PT_DYNAMIC / .dynamic，也不需要动态链接器在启动时解析依赖（第 7 章会对比动态链接）。'}
        </p>
      </div>
    );
  }

  const dynamic = elf.dynamic;
  const related = new Set(resolved.dynamicIndices);
  const relatedEntries = dynamic.entries.filter((entry) => related.has(entry.index));
  const selectedIndex = resolved.selection.kind === 'dynamic' ? resolved.selection.index : undefined;

  return (
    <div className="space-y-3">
      <p className="text-[12px] leading-6 text-muted">
        {relatedEntries.length > 0 ? (
          <>
            当前 <span className="font-mono text-paper">{resolved.title}</span> 关联{' '}
            <span className="text-dyn">{relatedEntries.length}</span> 个动态表项：
            <span className="font-mono text-paper/90">
              {relatedEntries
                .slice(0, 6)
                .map((entry) => entry.tagName)
                .join('、')}
              {relatedEntries.length > 6 ? ' …' : ''}
            </span>
          </>
        ) : (
          <>
            当前对象与 <span className="font-mono text-paper">{dynamic.sectionName}</span> 中的表项没有直接地址对应关系；动态链接器主要按表项里记录的 d_ptr 找到 .dynstr、.dynsym、.rela.* 等节。
          </>
        )}
      </p>
      <div className="overflow-x-auto rounded-xl border border-line/70">
        <div className="min-w-[640px]">
          <div className="grid grid-cols-[52px_142px_minmax(0,1fr)_130px] gap-2 border-b border-line/70 bg-surface-2/70 px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-muted">
            <span>#</span>
            <span>d_tag</span>
            <span>d_un（值 / 字符串 / 标志）</span>
            <span>指向的节</span>
          </div>
          <div className="max-h-[340px] overflow-y-auto">
            {dynamic.entries.map((entry) => {
              const active = related.has(entry.index);
              const selected = selectedIndex === entry.index;
              const target = dynamicTargetSection(elf, entry);
              const flags = describeDynamicFlags(entry.tag, entry.value);
              return (
                <button
                  key={entry.index}
                  type="button"
                  data-dynamic-row={entry.index}
                  data-active={active ? 'true' : undefined}
                  aria-pressed={selected}
                  onClick={() => onSelect({ kind: 'dynamic', index: entry.index })}
                  className={clsx(
                    'grid w-full grid-cols-[52px_142px_minmax(0,1fr)_130px] items-center gap-2 border-b border-line/40 px-3 py-1.5 text-left font-mono text-[10.5px] transition-colors last:border-b-0',
                    selected
                      ? 'bg-dyn/15 text-paper'
                      : active
                        ? 'bg-dyn/10 text-paper hover:bg-dyn/15'
                        : 'text-muted hover:bg-surface-2/60',
                  )}
                >
                  <span>{entry.index}</span>
                  <span className={active ? 'text-dyn' : 'text-muted'}>{entry.tagName}</span>
                  <span className="truncate" title={formatDynamicValue(entry)}>
                    {formatDynamicValue(entry)}
                    {flags.length > 0 && (
                      <span className="ml-1.5 text-[9px] text-muted">(0x{entry.value.toString(16)})</span>
                    )}
                  </span>
                  <span className="truncate text-muted">
                    {target ? sectionDisplayName(target) : '—'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <p className="font-mono text-[10px] text-muted">
        .dynamic 位于 {' '}
        <button
          type="button"
          className="text-code underline decoration-dotted underline-offset-2"
          onClick={() => onSelect({ kind: 'section', index: dynamic.sectionIndex })}
        >
          {dynamic.sectionName} #{dynamic.sectionIndex}
        </button>
        ，sh_addr = {hexPad(dynamic.address)}；string table = {dynamic.stringTableName}；条目数 {dynamic.entries.length}（到 DT_NULL 为止）。
      </p>
    </div>
  );
}
