import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { ArrowDownToLine, Braces, Search, Waypoints } from 'lucide-react';
import type {
  ParsedElf,
  ElfRelocation,
  ElfRelocationSection,
  ElfSymbol,
  ElfSymbolTable,
} from '../../core/elf';
import {
  describeSymbolBind,
  describeSymbolType,
  describeSymbolVisibility,
  sectionIndexShortName,
  symbolBindName,
  symbolTypeName,
  symbolVisibilityName,
} from '../../core/elf';
import { asciiForByte, bytesHex, formatSignedHex, hexPad, hexRaw } from '../../lib/format';
import { sectionDisplayName, type Selection } from './viewModel';

export type SymbolRef = { tableSectionIndex: number; symbolIndex: number };

const RELOCATION_HINTS: Record<string, string> = {
  R_X86_64_64: 'S + A：把一个 64 位绝对地址写入目标位置（常用于数据指针）。',
  R_X86_64_PC32: 'S + A − P：写入 32 位 PC 相对偏移，常用于同一模块内的数据/代码引用。',
  R_X86_64_PLT32:
    'L + A − P：调用外部或全局函数时留下 32 位相对占位，链接器/PLT 负责补上最终目标。',
  R_X86_64_32: 'S + A：写入 32 位绝对地址（不检查符号扩展）。',
  R_X86_64_GLOB_DAT: 'S：动态链接时把符号地址填入 GOT 槽。',
  R_X86_64_JUMP_SLOT: 'S：填入 .got.plt 跳转槽，供 PLT 间接跳转使用（lazy 时首次调用才解析）。',
  R_X86_64_RELATIVE: 'B + A：基址加加数，PIE/共享库重定位自身地址时使用（不需要符号查找）。',
  R_X86_64_IRELATIVE: 'indirect(B + A)：间接函数（IFUNC）解析器地址。',
};

type SymbolRelocationPanelProps = {
  elf: ParsedElf;
  bytes: Uint8Array;
  selection: Selection;
  hoveredSymbol: SymbolRef | null;
  onHoverSymbol: (ref: SymbolRef | null) => void;
  onSelect: (selection: Selection) => void;
};

function sameSymbol(a: SymbolRef | null, b: SymbolRef | null): boolean {
  return Boolean(
    a && b && a.tableSectionIndex === b.tableSectionIndex && a.symbolIndex === b.symbolIndex,
  );
}

function findSymbol(
  elf: ParsedElf,
  ref: SymbolRef,
): { table: ElfSymbolTable; symbol: ElfSymbol } | null {
  const table = elf.symbolTables.find(
    (candidate) => candidate.sectionIndex === ref.tableSectionIndex,
  );
  const symbol = table?.entries[ref.symbolIndex];
  if (!table || !symbol) return null;
  return { table, symbol };
}

function relocationsForSymbol(
  elf: ParsedElf,
  ref: SymbolRef,
): Array<{ section: ElfRelocationSection; relocation: ElfRelocation }> {
  const result: Array<{ section: ElfRelocationSection; relocation: ElfRelocation }> = [];
  for (const section of elf.relocations) {
    const header = elf.sections[section.sectionIndex];
    if (!header || header.link !== ref.tableSectionIndex) continue;
    for (const relocation of section.entries) {
      if (relocation.symbolIndex === ref.symbolIndex) result.push({ section, relocation });
    }
  }
  return result;
}

export function SymbolRelocationPanel({
  elf,
  bytes,
  selection,
  hoveredSymbol,
  onHoverSymbol,
  onSelect,
}: SymbolRelocationPanelProps) {
  const selectedSymbol: SymbolRef | null =
    selection.kind === 'symbol'
      ? { tableSectionIndex: selection.tableSectionIndex, symbolIndex: selection.symbolIndex }
      : null;
  const activeRef = hoveredSymbol ?? selectedSymbol;
  const active = activeRef ? findSymbol(elf, activeRef) : null;
  const activeTrace = activeRef ? relocationsForSymbol(elf, activeRef) : [];
  const activeIsPinned = sameSymbol(selectedSymbol, activeRef);

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'und' | 'defined'>('all');
  const preferredTable =
    elf.symbolTables.find((table) => table.kind === 'dynsym') ?? elf.symbolTables[0];
  const [tableSectionIndex, setTableSectionIndex] = useState<number | undefined>(
    preferredTable?.sectionIndex,
  );
  const table =
    elf.symbolTables.find((candidate) => candidate.sectionIndex === tableSectionIndex) ??
    preferredTable;
  const normalizedQuery = query.trim().toLowerCase();
  const filteredSymbols = useMemo(() => {
    if (!table) return [];
    return table.entries.filter((symbol) => {
      if (statusFilter === 'und' && symbol.sectionIndex !== 0) return false;
      if (statusFilter === 'defined' && symbol.sectionIndex === 0) return false;
      if (!normalizedQuery) return true;
      return (
        symbol.displayName.toLowerCase().includes(normalizedQuery) ||
        symbol.name.toLowerCase().includes(normalizedQuery)
      );
    });
  }, [table, statusFilter, normalizedQuery]);

  const primaryRelocations = elf.relocations.filter(
    (section) =>
      !section.sectionName.startsWith('.rela.debug') &&
      !section.sectionName.startsWith('.rel.debug'),
  );
  const debugRelocations = elf.relocations.filter(
    (section) =>
      section.sectionName.startsWith('.rela.debug') || section.sectionName.startsWith('.rel.debug'),
  );
  const [showDebugRelocations, setShowDebugRelocations] = useState(false);
  const [relocationSectionIndex, setRelocationSectionIndex] = useState<number | undefined>(
    primaryRelocations[0]?.sectionIndex ?? elf.relocations[0]?.sectionIndex,
  );
  const visibleRelocationSections = showDebugRelocations
    ? [...primaryRelocations, ...debugRelocations]
    : primaryRelocations;
  const activeRelocationSection =
    visibleRelocationSections.find((section) => section.sectionIndex === relocationSectionIndex) ??
    visibleRelocationSections[0];
  const [selectedRelocationKey, setSelectedRelocationKey] = useState<string | null>(null);
  const selectedRelocation = activeRelocationSection?.entries.find(
    (entry) => `${activeRelocationSection.sectionIndex}-${entry.index}` === selectedRelocationKey,
  );
  const selectedRelocationSection = activeRelocationSection;
  const selectedRelocationOffsetSection = selectedRelocation
    ? elf.sections.find(
        (section) =>
          section.index !== 0 &&
          section.addr !== 0n &&
          section.size > 0n &&
          selectedRelocation.offset >= section.addr &&
          selectedRelocation.offset < section.addr + section.size,
      )
    : undefined;

  const activeStringBytes =
    active && active.symbol.nameByteLength > 0
      ? bytes.subarray(
          active.symbol.nameFileOffset,
          active.symbol.nameFileOffset + active.symbol.nameByteLength + 1,
        )
      : undefined;
  const activeDefSection =
    active && active.symbol.sectionIndex > 0 && active.symbol.sectionIndex < elf.sections.length
      ? elf.sections[active.symbol.sectionIndex]
      : undefined;

  return (
    <div className="space-y-5" data-testid="symbols-relocations-panel">
      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(300px,0.65fr)]">
        {/* Symbol tables */}
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="符号表">
              {elf.symbolTables.map((candidate) => (
                <button
                  key={candidate.sectionIndex}
                  type="button"
                  role="tab"
                  aria-selected={table?.sectionIndex === candidate.sectionIndex}
                  onClick={() => setTableSectionIndex(candidate.sectionIndex)}
                  className={clsx(
                    'rounded-lg border px-2.5 py-1.5 font-mono text-[11px] transition-colors',
                    table?.sectionIndex === candidate.sectionIndex
                      ? 'border-code/40 bg-code/10 text-code'
                      : 'border-line bg-ink/50 text-muted hover:text-paper',
                  )}
                >
                  {candidate.sectionName}
                  <span className="ml-1.5 text-[10px] opacity-75">{candidate.entries.length}</span>
                </button>
              ))}
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="搜索符号…"
                  aria-label="搜索符号"
                  className="w-[140px] rounded-lg border border-line bg-ink/60 py-1.5 pl-7 pr-2 text-[11.5px] text-paper outline-none placeholder:text-muted/70 focus:border-code"
                />
              </div>
              <select
                aria-label="按定义状态筛选符号"
                value={statusFilter}
                onChange={(event) =>
                  setStatusFilter(event.target.value as 'all' | 'und' | 'defined')
                }
                className="rounded-lg border border-line bg-ink/60 px-2 py-1.5 text-[11.5px] text-paper outline-none focus:border-code"
              >
                <option value="all">全部</option>
                <option value="und">仅未定义 UND</option>
                <option value="defined">仅已定义</option>
              </select>
            </div>
          </div>

          {table && (
            <div className="mt-3 overflow-x-auto rounded-xl border border-line/70">
              <div className="min-w-[620px]">
                <div className="grid grid-cols-[34px_104px_44px_52px_58px_62px_86px_minmax(110px,1fr)] gap-1.5 border-b border-line/70 bg-surface-2/70 px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-muted">
                  <span>#</span>
                  <span>st_value</span>
                  <span>size</span>
                  <span>type</span>
                  <span>bind</span>
                  <span>vis</span>
                  <span>st_shndx</span>
                  <span>name（st_name）</span>
                </div>
                <div className="max-h-[300px] overflow-y-auto">
                  {filteredSymbols.map((symbol) => {
                    const ref: SymbolRef = {
                      tableSectionIndex: table.sectionIndex,
                      symbolIndex: symbol.index,
                    };
                    const isSelected = sameSymbol(selectedSymbol, ref);
                    const isHovered = sameSymbol(hoveredSymbol, ref);
                    const isActive = sameSymbol(activeRef, ref);
                    const ndxLabel = sectionIndexShortName(
                      symbol.sectionIndex,
                      elf.sections.map((section) => section.name),
                    );
                    return (
                      <button
                        key={symbol.index}
                        type="button"
                        data-symbol-row={`${table.sectionIndex}-${symbol.index}`}
                        data-active={isActive ? 'true' : undefined}
                        data-selected={isSelected ? 'true' : undefined}
                        aria-pressed={isSelected}
                        onMouseEnter={() => onHoverSymbol(ref)}
                        onMouseLeave={() => onHoverSymbol(null)}
                        onFocus={() => onHoverSymbol(ref)}
                        onBlur={() => onHoverSymbol(null)}
                        onClick={() => onSelect({ kind: 'symbol', ...ref })}
                        className={clsx(
                          'grid w-full grid-cols-[34px_104px_44px_52px_58px_62px_86px_minmax(110px,1fr)] items-center gap-1.5 border-b border-line/40 px-3 py-1.5 text-left font-mono text-[10.5px] transition-colors last:border-b-0',
                          isSelected
                            ? 'bg-code/15 text-paper'
                            : isHovered
                              ? 'bg-data/10 text-paper'
                              : symbol.sectionIndex === 0
                                ? 'text-muted hover:bg-surface-2/70'
                                : 'text-paper/85 hover:bg-surface-2/70',
                        )}
                      >
                        <span className="text-muted">{symbol.index}</span>
                        <span>{hexPad(symbol.value, 8)}</span>
                        <span>{symbol.size.toString()}</span>
                        <span>{symbolTypeName(symbol.type)}</span>
                        <span>{symbolBindName(symbol.bind)}</span>
                        <span>{symbolVisibilityName(symbol.visibility)}</span>
                        <span
                          className={clsx(
                            'truncate',
                            symbol.sectionIndex === 0 ? 'text-danger/90' : 'text-muted',
                          )}
                          title={
                            symbol.sectionIndex === 0
                              ? '未定义 UND'
                              : symbol.sectionIndex === 0xfff1
                                ? 'ABS 绝对地址（不随装载调整）'
                                : undefined
                          }
                        >
                          {ndxLabel}
                        </span>
                        <span
                          className={clsx(
                            'truncate',
                            symbol.sectionIndex === 0 ? 'text-danger/90' : 'text-paper',
                          )}
                          title={symbol.displayName}
                        >
                          {symbol.displayName || '（空）'}
                          {symbol.version && (
                            <span className="ml-1.5 rounded border border-dyn/30 bg-dyn/10 px-1 py-0.5 text-[9px] text-dyn">
                              {symbol.version.hidden ? 'hidden' : symbol.version.kind}
                            </span>
                          )}
                        </span>
                      </button>
                    );
                  })}
                  {filteredSymbols.length === 0 && (
                    <p className="px-3 py-4 text-[12px] text-muted">没有匹配的符号。</p>
                  )}
                </div>
              </div>
            </div>
          )}
          <p className="mt-2 font-mono text-[10px] leading-5 text-muted">
            悬停符号：只高亮它的 <span className="text-paper/80">st_name</span> 字符串字节（在{' '}
            {table?.stringTableName ?? '.strtab'}{' '}
            中）与定义所在节；未定义符号用虚线连接到重定位条目。点击符号可固定追踪。
          </p>
        </div>

        {/* Symbol trace / bytes */}
        <div className="min-w-0" data-testid="symbol-trace">
          <div className="rounded-xl border border-line/80 bg-ink/50 p-3.5">
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-code">
                <Waypoints className="h-3.5 w-3.5" aria-hidden="true" />
                符号追踪
              </p>
              {activeRef && (
                <span
                  className={clsx(
                    'rounded-full border px-2 py-0.5 font-mono text-[9.5px]',
                    activeIsPinned
                      ? 'border-code/35 bg-code/10 text-code'
                      : 'border-data/35 bg-data/10 text-data',
                  )}
                >
                  {activeIsPinned ? '已固定' : '悬停预览'}
                </span>
              )}
            </div>

            {!active || !activeRef ? (
              <p className="mt-3 text-[12px] leading-6 text-muted">
                把鼠标移到左侧符号表的一行上，或在文件地图里悬停 /
                点击符号：这里会显示它的字符串字节、定义节与引用它的重定位条目。
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                <div>
                  <p className="break-all font-mono text-[14px] font-semibold text-paper">
                    {active.symbol.displayName || '（空符号名）'}
                  </p>
                  <p className="mt-1 font-mono text-[10px] text-muted">
                    {active.table.sectionName} #{active.symbol.index} · value{' '}
                    {hexPad(active.symbol.value)} · size {active.symbol.size.toString()}
                  </p>
                </div>

                <dl className="grid grid-cols-2 gap-1.5 text-[11px]">
                  <div className="rounded-lg border border-line/60 bg-surface/50 px-2 py-1.5">
                    <dt className="font-mono text-[9.5px] uppercase tracking-wider text-muted">
                      类型 / 绑定
                    </dt>
                    <dd className="mt-0.5 text-paper/90">
                      {describeSymbolType(active.symbol.type)}
                    </dd>
                    <dd className="text-[10px] text-muted">
                      {describeSymbolBind(active.symbol.bind)}
                    </dd>
                  </div>
                  <div className="rounded-lg border border-line/60 bg-surface/50 px-2 py-1.5">
                    <dt className="font-mono text-[9.5px] uppercase tracking-wider text-muted">
                      可见性 / 节
                    </dt>
                    <dd className="mt-0.5 text-paper/90">
                      {describeSymbolVisibility(active.symbol.visibility)}
                    </dd>
                    <dd className="text-[10px] text-muted">
                      st_shndx = {active.symbol.shndx} →{' '}
                      {sectionIndexShortName(
                        active.symbol.sectionIndex,
                        elf.sections.map((s) => s.name),
                      )}
                    </dd>
                  </div>
                </dl>

                {active.symbol.version && (
                  <p className="rounded-lg border border-dyn/30 bg-dyn/5 px-2.5 py-2 font-mono text-[10.5px] text-dyn">
                    版本索引 {active.symbol.version.index} · {active.symbol.version.name} ·{' '}
                    {active.symbol.version.kind}
                    {active.symbol.version.hidden ? ' · hidden bit' : ''}
                  </p>
                )}

                <div
                  className="rounded-lg border border-data/30 bg-data/5 p-2.5"
                  data-testid="symbol-string-bytes"
                >
                  <p className="font-mono text-[10px] uppercase tracking-wider text-data">
                    st_name 字符串字节
                  </p>
                  {activeStringBytes && active.symbol.nameByteLength > 0 ? (
                    <>
                      <p className="mt-1 break-all font-mono text-[10.5px] leading-5 text-paper">
                        {bytesHex(activeStringBytes)}
                      </p>
                      <p className="font-mono text-[10.5px] text-muted">
                        ASCII：&quot;
                        {Array.from(activeStringBytes, (byte) => asciiForByte(byte))
                          .join('')
                          .replace(/\.$/, '')}
                        &quot;（含结尾 NUL）
                      </p>
                      <p className="mt-1 font-mono text-[9.5px] text-muted">
                        st_name = {active.symbol.nameOffset} → {active.table.stringTableName}{' '}
                        文件偏移 {hexPad(active.symbol.nameFileOffset)}，
                        {active.symbol.nameByteLength + 1} 字节
                      </p>
                    </>
                  ) : (
                    <p className="mt-1 text-[11px] leading-5 text-muted">
                      st_name = {active.symbol.nameOffset}：空字符串（STT_SECTION
                      符号的显示名由所在节名合成）。
                    </p>
                  )}
                </div>

                <div className="rounded-lg border border-line/70 bg-surface/50 p-2.5">
                  <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                    定义所在节
                  </p>
                  {activeDefSection ? (
                    <button
                      type="button"
                      onClick={() => onSelect({ kind: 'section', index: activeDefSection.index })}
                      className="mt-1 flex w-full items-center justify-between gap-2 rounded-md border border-line/60 bg-ink/45 px-2 py-1.5 text-left font-mono text-[10.5px] text-paper transition-colors hover:border-code/40"
                    >
                      <span>
                        {activeDefSection.name} #{activeDefSection.index}
                      </span>
                      <span className="text-muted">
                        {hexPad(activeDefSection.addr)} · {activeDefSection.size.toString()} B
                      </span>
                    </button>
                  ) : (
                    <p className="mt-1 text-[11px] leading-5 text-danger/90">
                      {active.symbol.sectionIndex === 0
                        ? 'UND 未定义：本文件只声明了引用，定义在其它目标文件或共享库中。'
                        : active.symbol.sectionIndex === 0xfff1
                          ? 'ABS：绝对符号，不随节或装载基址变化。'
                          : active.symbol.sectionIndex === 0xfff2
                            ? 'COM：公共块（COMMON）。'
                            : `特殊节索引 ${active.symbol.sectionIndex}。`}
                    </p>
                  )}
                </div>

                <div>
                  <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">
                    <ArrowDownToLine className="h-3 w-3" aria-hidden="true" />
                    引用它的重定位条目（{activeTrace.length}）
                  </p>
                  {activeTrace.length > 0 ? (
                    <ul className="mt-1.5 space-y-1.5">
                      {activeTrace.slice(0, 6).map(({ section, relocation }) => (
                        <li
                          key={`${section.sectionIndex}-${relocation.index}`}
                          className={clsx(
                            'rounded-lg border bg-surface/50 px-2.5 py-2',
                            active.symbol.sectionIndex === 0
                              ? 'border-dashed border-danger/45'
                              : 'border-line/70',
                          )}
                        >
                          <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
                            <span className="text-paper">{section.sectionName}</span>
                            <span className="text-muted">→ {section.targetSectionName}</span>
                          </div>
                          <div className="mt-1 break-all font-mono text-[10.5px] text-paper/90">
                            {relocation.typeName} @ +{hexPad(relocation.offset, 4)} · addend{' '}
                            {formatSignedHex(relocation.addend)}
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              onSelect({ kind: 'section', index: relocation.targetSectionIndex })
                            }
                            className="mt-1 font-mono text-[9.5px] text-code underline decoration-dotted underline-offset-2"
                          >
                            点击目标节查看字节
                          </button>
                        </li>
                      ))}
                      {activeTrace.length > 6 && (
                        <li className="font-mono text-[10px] text-muted">
                          … 还有 {activeTrace.length - 6} 条，见下方重定位表。
                        </li>
                      )}
                    </ul>
                  ) : (
                    <p className="mt-1.5 rounded-lg border border-line/60 bg-surface/50 px-2.5 py-2 font-mono text-[10px] leading-5 text-muted">
                      未找到引用该符号的重定位：可能定义已经解析完毕，或它的引用不在当前文件的重定位节里。
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Relocation tables */}
      <div className="border-t border-line/60 pt-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.16em] text-dyn">
              <Braces className="h-3.5 w-3.5" aria-hidden="true" />
              Relocation tables
            </p>
            <h3 className="mt-1 text-[15px] font-semibold text-paper">
              重定位表：r_offset / r_info / r_addend
            </h3>
          </div>
          {debugRelocations.length > 0 && (
            <label className="inline-flex cursor-pointer items-center gap-2 text-[11px] text-muted">
              <input
                type="checkbox"
                data-testid="debug-reloc-toggle"
                checked={showDebugRelocations}
                onChange={(event) => setShowDebugRelocations(event.target.checked)}
                className="h-3.5 w-3.5 accent-[#45c6f0]"
              />
              显示调试节重定位（.rela.debug_* × {debugRelocations.length}）
            </label>
          )}
        </div>

        {elf.relocations.length === 0 ? (
          <p className="mt-3 rounded-xl border border-line/70 bg-ink/45 p-3.5 text-[12px] leading-6 text-muted">
            这个 ELF
            没有重定位节（例如已经完成静态链接的固定地址可执行文件）。需要重定位的记录在可重定位目标文件
            .o 或 PIE / 共享库中。
          </p>
        ) : (
          <>
            <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="重定位节">
              {visibleRelocationSections.map((section) => (
                <button
                  key={section.sectionIndex}
                  type="button"
                  data-reloc-section={section.sectionName}
                  aria-pressed={activeRelocationSection?.sectionIndex === section.sectionIndex}
                  onClick={() => {
                    setRelocationSectionIndex(section.sectionIndex);
                    setSelectedRelocationKey(null);
                  }}
                  className={clsx(
                    'rounded-lg border px-2.5 py-1.5 font-mono text-[10.5px] transition-colors',
                    activeRelocationSection?.sectionIndex === section.sectionIndex
                      ? 'border-dyn/45 bg-dyn/10 text-dyn'
                      : 'border-line bg-ink/50 text-muted hover:text-paper',
                  )}
                >
                  {section.sectionName}
                  <span className="ml-1.5 opacity-75">{section.entries.length}</span>
                  <span className="ml-1 text-[9px] opacity-60">→ {section.targetSectionName}</span>
                </button>
              ))}
            </div>

            {activeRelocationSection && (
              <div className="mt-3 overflow-x-auto rounded-xl border border-line/70">
                <div className="min-w-[780px]">
                  <div className="grid grid-cols-[40px_112px_minmax(150px,1.15fr)_minmax(130px,1fr)_108px_112px] gap-2 border-b border-line/70 bg-surface-2/70 px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-muted">
                    <span>#</span>
                    <span>r_offset</span>
                    <span>类型（解析 / r_info 低位）</span>
                    <span>符号（r_info 高位）</span>
                    <span>r_addend</span>
                    <span>sh_info / 目标</span>
                  </div>
                  <div className="max-h-[280px] overflow-y-auto">
                    {activeRelocationSection.entries.map((entry) => {
                      const key = `${activeRelocationSection.sectionIndex}-${entry.index}`;
                      const selected = selectedRelocationKey === key;
                      return (
                        <button
                          key={entry.index}
                          type="button"
                          data-relocation-row={key}
                          aria-pressed={selected}
                          onClick={() => {
                            setSelectedRelocationKey(key);
                            const targetIndex =
                              entry.targetSectionIndex > 0 &&
                              entry.targetSectionIndex < elf.sections.length
                                ? entry.targetSectionIndex
                                : activeRelocationSection.sectionIndex;
                            onSelect({ kind: 'section', index: targetIndex });
                          }}
                          className={clsx(
                            'grid w-full grid-cols-[40px_112px_minmax(150px,1.15fr)_minmax(130px,1fr)_108px_112px] items-center gap-2 border-b border-line/40 px-3 py-1.5 text-left font-mono text-[10.5px] transition-colors last:border-b-0',
                            selected
                              ? 'bg-dyn/15 text-paper'
                              : 'text-muted hover:bg-surface-2/60 hover:text-paper',
                          )}
                        >
                          <span>{entry.index}</span>
                          <span>{hexPad(entry.offset, 8)}</span>
                          <span className="truncate text-dyn" title={entry.typeName}>
                            {entry.typeName}
                          </span>
                          <span className="truncate" title={entry.symbolDisplayName}>
                            {entry.symbolIndex === 0 && entry.typeName.includes('RELATIVE')
                              ? '—（相对重定位）'
                              : `${entry.symbolDisplayName} #${entry.symbolIndex}`}
                          </span>
                          <span>{formatSignedHex(entry.addend)}</span>
                          <span>{entry.targetSectionName}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            <div className="mt-3 rounded-xl border border-line/70 bg-ink/45 p-3.5 font-mono text-[10.5px] leading-5 text-muted">
              {selectedRelocation && selectedRelocationSection ? (
                <>
                  <p className="text-paper">
                    {selectedRelocationSection.sectionName}[{selectedRelocation.index}] ·{' '}
                    {selectedRelocation.typeName}
                  </p>
                  <p className="mt-1 break-all">
                    r_offset = {hexPad(selectedRelocation.offset, 8)}（
                    {selectedRelocationOffsetSection
                      ? `虚拟地址，落在 ${sectionDisplayName(selectedRelocationOffsetSection)}`
                      : selectedRelocation.targetSectionIndex > 0
                        ? `相对目标节 ${selectedRelocation.targetSectionName} 的偏移`
                        : '动态地址，没有单一目标节'}
                    ） · sh_info = {selectedRelocation.targetSectionIndex}（
                    {selectedRelocation.targetSectionName}） · r_info ={' '}
                    {hexPad(selectedRelocation.info, 16)} → symbol #{selectedRelocation.symbolIndex}{' '}
                    + type {selectedRelocation.type} · r_addend ={' '}
                    {formatSignedHex(selectedRelocation.addend)}
                  </p>
                  <p className="mt-1 text-paper/80">
                    {RELOCATION_HINTS[selectedRelocation.typeName] ??
                      '重定位告诉链接器 / 动态链接器：在目标节的哪个偏移、按什么公式打补丁。'}
                  </p>
                  <p className="mt-1 text-[9.5px] text-muted">
                    r_info 的编码取决于 ELF 类别：ELF64 为 sym &lt;&lt; 32 | type（0x
                    {hexRaw(selectedRelocation.info, 16)}）；点击一行会把主选择切换到目标节（sh_info
                    = 0 时选重定位节自身）。
                  </p>
                </>
              ) : (
                <p>
                  点击任意重定位行：查看 r_info
                  的拆解与重定位公式提示，并把视角透镜的选择同步到被修补的目标节
                  {activeRelocationSection
                    ? `（当前显示 ${activeRelocationSection.sectionName} → ${activeRelocationSection.targetSectionName}）`
                    : ''}
                  。
                </p>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
