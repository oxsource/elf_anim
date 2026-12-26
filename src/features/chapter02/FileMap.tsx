import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import clsx from 'clsx';
import { Crosshair, Layers, RotateCcw, Search, ZoomIn, ZoomOut } from 'lucide-react';
import type { ParsedElf } from '../../core/elf';
import { describeSectionFlags, formatProgramFlags, SECTION_TYPES } from '../../core/elf';
import { hexPad, formatDecimal } from '../../lib/format';
import {
  classifySection,
  computeFileLayout,
  describeSectionTypeShort,
  overlapsForSection,
  SECTION_CATEGORY_STYLES,
  sectionDisplayName,
  type ResolvedSelection,
  type Selection,
  type SectionCategory,
} from './viewModel';

type FilterId = 'all' | 'alloc' | 'code-data' | 'dynamic' | 'metadata';
const FILTERS: Array<{
  id: FilterId;
  label: string;
  test: (category: SectionCategory, flags: bigint) => boolean;
}> = [
  { id: 'all', label: '全部节', test: () => true },
  { id: 'alloc', label: '已分配 ALLOC', test: (_category, flags) => (flags & 0x2n) !== 0n },
  {
    id: 'code-data',
    label: '代码 / 数据',
    test: (category) => ['code', 'rodata', 'data', 'bss'].includes(category),
  },
  { id: 'dynamic', label: '动态 / 重定位', test: (category) => category === 'dynamic' },
  {
    id: 'metadata',
    label: '符号 / 调试',
    test: (category) => ['symbols', 'debug', 'other'].includes(category),
  },
];

const LEGEND_CATEGORIES: SectionCategory[] = [
  'code',
  'rodata',
  'data',
  'bss',
  'dynamic',
  'symbols',
  'debug',
];

const MIN_ZOOM = 1;
const MAX_ZOOM = 32;
const ZOOM_FACTOR = 1.5;
const AXIS_FRACTIONS = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1];

function clampZoom(value: number): number {
  const rounded = Math.round(value * 100) / 100;
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, rounded));
}

function formatZoom(value: number): string {
  return Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
}

function KeyCap({ children }: { children: ReactNode }) {
  return (
    <kbd className="inline-flex h-4 min-w-[1.15rem] items-center justify-center rounded border border-line bg-surface px-1 font-mono text-[9px] text-paper/85">
      {children}
    </kbd>
  );
}

type FileMapProps = {
  elf: ParsedElf;
  fileSize: number;
  resolved: ResolvedSelection;
  onSelect: (selection: Selection) => void;
  symbolHighlight?: {
    nameRange?: { offset: number; size: number };
    stringTableIndex?: number;
    defSectionIndex?: number;
    label: string;
  } | null;
};

type SegmentTone = {
  text: string;
  bar: string;
  active: string;
  card: string;
  cardActive: string;
};

function segmentTone(flags: number): SegmentTone {
  if ((flags & 1) !== 0) {
    return {
      text: 'text-code',
      bar: 'border-code/60 bg-code/35',
      active: 'border-code bg-code/60 ring-1 ring-code/40',
      card: 'border-code/30 bg-code/5 hover:border-code/45 hover:bg-code/10',
      cardActive: 'border-code/60 bg-code/10',
    };
  }
  if ((flags & 2) !== 0) {
    return {
      text: 'text-data',
      bar: 'border-data/60 bg-data/35',
      active: 'border-data bg-data/60 ring-1 ring-data/40',
      card: 'border-data/30 bg-data/5 hover:border-data/45 hover:bg-data/10',
      cardActive: 'border-data/60 bg-data/10',
    };
  }
  return {
    text: 'text-rodata',
    bar: 'border-rodata/60 bg-rodata/35',
    active: 'border-rodata bg-rodata/60 ring-1 ring-rodata/40',
    card: 'border-rodata/30 bg-rodata/5 hover:border-rodata/45 hover:bg-rodata/10',
    cardActive: 'border-rodata/60 bg-rodata/10',
  };
}

export function FileMap({ elf, fileSize, resolved, onSelect, symbolHighlight }: FileMapProps) {
  const layout = useMemo(() => computeFileLayout(elf, fileSize), [elf, fileSize]);
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [filter, setFilter] = useState<FilterId>('all');
  const scrollRef = useRef<HTMLDivElement>(null);
  const blockRefs = useRef(new Map<number, HTMLButtonElement>());
  const listRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<number, HTMLButtonElement>());
  const pendingAnchor = useRef<{ ratio: number } | null>(null);
  const pendingReset = useRef(false);

  const activeFilter = FILTERS.find((item) => item.id === filter) ?? FILTERS[0];
  const visibleBlocks = layout.blocks.filter((block) =>
    activeFilter.test(block.category, block.section.flags),
  );
  const visibleSectionIndexes = new Set(visibleBlocks.map((block) => block.section.index));
  // NOBITS sections don't have file blocks, but they should remain reachable in the filtered list.
  const listSections = elf.sections.filter((section) => {
    if (section.index === 0) return false;
    const category = classifySection(section);
    if (!activeFilter.test(category, section.flags)) return false;
    if (visibleSectionIndexes.has(section.index)) return true;
    return section.type === SECTION_TYPES.SHT_NOBITS && section.size > 0n;
  });

  const loadPrograms = elf.programHeaders.filter((program) => program.type === 1);
  const highlightedSectionIndex = resolved.primarySectionIndex;
  const highlightedProgramIds = useMemo(() => {
    if (symbolHighlight) {
      return symbolHighlight.defSectionIndex !== undefined
        ? overlapsForSection(elf, symbolHighlight.defSectionIndex).map((item) => item.program.index)
        : [];
    }
    return resolved.programIndices;
  }, [elf, resolved.programIndices, symbolHighlight]);
  const symbolStringSection =
    symbolHighlight?.nameRange && symbolHighlight.stringTableIndex !== undefined
      ? elf.sections[symbolHighlight.stringTableIndex]
      : undefined;

  const symbolFocus = Boolean(symbolHighlight);

  // Keep the viewport centre anchored while zooming, like a profiler timeline.
  useLayoutEffect(() => {
    const container = scrollRef.current;
    if (!container) return;
    if (pendingReset.current) {
      pendingReset.current = false;
      pendingAnchor.current = null;
      container.scrollLeft = 0;
      return;
    }
    const anchor = pendingAnchor.current;
    if (!anchor) return;
    pendingAnchor.current = null;
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    container.scrollLeft = Math.min(
      maxScroll,
      Math.max(0, anchor.ratio * container.scrollWidth - container.clientWidth / 2),
    );
  }, [zoom]);

  // Auto-reveal the selected section only when the selection changes, never on keyboard zoom.
  useEffect(() => {
    if (highlightedSectionIndex === undefined) return;
    const container = scrollRef.current;
    const block = blockRefs.current.get(highlightedSectionIndex);
    if (!container || !block) return;
    if (container.scrollWidth > container.clientWidth) {
      const target = block.offsetLeft - container.clientWidth / 2 + block.offsetWidth / 2;
      const clamped = Math.min(
        Math.max(0, container.scrollWidth - container.clientWidth),
        Math.max(0, target),
      );
      container.scrollLeft = clamped;
    }
    const list = listRef.current;
    const row = rowRefs.current.get(highlightedSectionIndex);
    if (!list || !row) return;
    const rowRect = row.getBoundingClientRect();
    const listRect = list.getBoundingClientRect();
    if (rowRect.top < listRect.top) {
      list.scrollTop -= listRect.top - rowRect.top;
    } else if (rowRect.bottom > listRect.bottom) {
      list.scrollTop += rowRect.bottom - listRect.bottom;
    }
  }, [highlightedSectionIndex]);

  const applyZoom = (next: number) => {
    const clamped = clampZoom(next);
    if (clamped === zoom) return;
    const container = scrollRef.current;
    pendingReset.current = false;
    pendingAnchor.current =
      container && container.scrollWidth > 0
        ? {
            ratio: (container.scrollLeft + container.clientWidth / 2) / container.scrollWidth,
          }
        : null;
    setZoom(clamped);
  };

  const resetZoom = () => {
    if (zoom <= MIN_ZOOM) return;
    pendingAnchor.current = null;
    pendingReset.current = true;
    setZoom(MIN_ZOOM);
  };

  const panBy = (direction: -1 | 1) => {
    const container = scrollRef.current;
    if (!container) return;
    const maxScroll = Math.max(0, container.scrollWidth - container.clientWidth);
    if (maxScroll === 0) return;
    const delta = Math.max(120, Math.round(container.clientWidth * 0.2)) * direction;
    container.scrollLeft = Math.min(maxScroll, Math.max(0, container.scrollLeft + delta));
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }
    const key = event.key.toLowerCase();
    if (key === 'w' || key === 's') {
      event.preventDefault();
      applyZoom(key === 'w' ? zoom * ZOOM_FACTOR : zoom / ZOOM_FACTOR);
    } else if (key === 'a' || key === 'd') {
      event.preventDefault();
      panBy(key === 'a' ? -1 : 1);
    }
  };

  const percent = (value: number) => `${(value / fileSize) * 100}%`;

  const sectionIsDimmed = (sectionIndex: number) => {
    if (!symbolFocus) return false;
    if (symbolHighlight?.defSectionIndex === sectionIndex) return false;
    if (symbolStringSection?.index === sectionIndex) return false;
    return true;
  };

  return (
    <div data-testid="file-map" onKeyDown={handleKeyDown}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="筛选节">
          <Search className="mr-0.5 h-3.5 w-3.5 text-muted" aria-hidden="true" />
          {FILTERS.map((item) => (
            <button
              key={item.id}
              type="button"
              aria-pressed={filter === item.id}
              onClick={() => setFilter(item.id)}
              className={clsx(
                'rounded-full border px-2.5 py-1 text-[11px] transition-colors',
                filter === item.id
                  ? 'border-code/45 bg-code/10 text-code'
                  : 'border-line bg-ink/50 text-muted hover:border-line-strong hover:text-paper',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="地图缩放与移动">
          <span
            className="hidden items-center gap-1 font-mono text-[10px] text-muted lg:inline-flex"
            aria-hidden="true"
          >
            <KeyCap>W</KeyCap>
            <KeyCap>S</KeyCap>
            缩放
            <span className="mx-0.5 text-line-strong">·</span>
            <KeyCap>A</KeyCap>
            <KeyCap>D</KeyCap>
            移动
          </span>
          <span className="mono-chip" data-testid="file-map-zoom" aria-live="polite">
            缩放 {formatZoom(zoom)}×
          </span>
          <button
            type="button"
            aria-label="缩小文件地图（S）"
            title="缩小（S）"
            onClick={() => applyZoom(zoom / ZOOM_FACTOR)}
            disabled={zoom <= MIN_ZOOM}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line bg-ink/50 text-muted transition-colors hover:border-line-strong hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ZoomOut className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="放大文件地图（W）"
            title="放大（W）"
            onClick={() => applyZoom(zoom * ZOOM_FACTOR)}
            disabled={zoom >= MAX_ZOOM}
            className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line bg-ink/50 text-muted transition-colors hover:border-line-strong hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ZoomIn className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={resetZoom}
            disabled={zoom <= MIN_ZOOM}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-line bg-ink/50 px-2 font-mono text-[10px] text-muted transition-colors hover:border-line-strong hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            复位
          </button>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5" aria-label="节分类图例">
        {LEGEND_CATEGORIES.map((category) => {
          const style = SECTION_CATEGORY_STYLES[category];
          return (
            <span
              key={category}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[10px]',
                style.chip,
              )}
            >
              <span className={clsx('h-1.5 w-1.5 rounded-full', style.swatch)} aria-hidden="true" />
              {style.label}
            </span>
          );
        })}
      </div>

      <div
        ref={scrollRef}
        tabIndex={0}
        aria-label="文件地图视图：按 W / S 缩放，按 A / D 左右移动"
        className="mt-3 overflow-x-auto rounded-xl border border-line/70 bg-ink/55 p-3 outline-none transition-colors focus-visible:border-code/55 focus-visible:ring-2 focus-visible:ring-code/25"
        data-testid="file-map-scroll"
      >
        <div className="min-w-[780px]" style={{ width: `${zoom * 100}%` }} data-zoom={zoom}>
          {/* offset axis */}
          <div className="relative mb-2 h-4 font-mono text-[9.5px] text-muted">
            {AXIS_FRACTIONS.map((fraction) => (
              <span
                key={fraction}
                className="absolute top-0 -translate-x-1/2 whitespace-nowrap"
                style={{
                  left: `${fraction * 100}%`,
                  transform:
                    fraction === 0
                      ? 'none'
                      : fraction === 1
                        ? 'translateX(-100%)'
                        : 'translateX(-50%)',
                }}
              >
                {hexPad(Math.round(fileSize * fraction), 4)}
              </span>
            ))}
          </div>

          {/* file block track */}
          <div
            className="relative h-[68px] w-full overflow-hidden rounded-lg border border-line/60 bg-surface/40"
            data-testid="file-map-track"
          >
            {layout.gaps.map((gap) => (
              <div
                key={`gap-${gap.offset}`}
                className="absolute inset-y-0 border-x border-line/25 bg-[repeating-linear-gradient(135deg,rgba(138,163,173,0.09)_0,rgba(138,163,173,0.09)_4px,transparent_4px,transparent_8px)]"
                style={{ left: percent(gap.offset), width: percent(gap.size) }}
                title={`${gap.label ?? '空隙 / 非节区域'} · ${hexPad(gap.offset)} · ${gap.size} B`}
              >
                {gap.label && gap.size / fileSize > 0.12 && (
                  <span className="absolute left-1 top-1 truncate font-mono text-[9px] text-muted/80">
                    {gap.label}
                  </span>
                )}
              </div>
            ))}
            {visibleBlocks.map((block) => {
              const style = SECTION_CATEGORY_STYLES[block.category];
              const selected = highlightedSectionIndex === block.section.index && !symbolFocus;
              const dimmed = sectionIsDimmed(block.section.index);
              const name = sectionDisplayName(block.section);
              const widthPct = (block.size / fileSize) * 100;
              const scaledWidthPct = widthPct * zoom;
              const stringOverlay =
                symbolHighlight?.nameRange && symbolStringSection?.index === block.section.index
                  ? {
                      left: `${((symbolHighlight.nameRange.offset - block.offset) / block.size) * 100}%`,
                      width: `${(symbolHighlight.nameRange.size / block.size) * 100}%`,
                    }
                  : null;
              return (
                <button
                  key={block.section.index}
                  ref={(element) => {
                    if (element) blockRefs.current.set(block.section.index, element);
                    else blockRefs.current.delete(block.section.index);
                  }}
                  type="button"
                  tabIndex={-1}
                  data-map-section={block.section.index}
                  data-active={selected ? 'true' : undefined}
                  aria-label={`${name}，文件偏移 ${hexPad(block.offset)}，大小 ${block.size} 字节，分类 ${style.label}`}
                  title={`${name} · ${describeSectionTypeShort(block.section)} · offset ${hexPad(block.offset)} · ${block.size} B${block.category === 'bss' ? '（不占文件）' : ''}`}
                  onClick={() => onSelect({ kind: 'section', index: block.section.index })}
                  style={{
                    left: percent(block.offset),
                    width: percent(block.size),
                    minWidth: 3,
                  }}
                  className={clsx(
                    'group absolute inset-y-0 flex flex-col justify-start overflow-hidden border-r px-0.5 pt-1 text-left transition-all',
                    selected ? style.activeBlock : clsx(style.block, 'hover:brightness-125'),
                    dimmed ? 'opacity-25' : 'opacity-100',
                    symbolFocus && !dimmed && 'z-10 ring-2 ring-data/70',
                    selected && 'z-10',
                  )}
                >
                  {scaledWidthPct > 2.6 && (
                    <span className="truncate font-mono text-[9.5px] font-semibold leading-4">
                      {name}
                    </span>
                  )}
                  {scaledWidthPct > 8 && (
                    <span className="truncate font-mono text-[8.5px] leading-3 opacity-75">
                      {describeSectionTypeShort(block.section)}
                    </span>
                  )}
                  {stringOverlay && (
                    <span
                      data-testid="symbol-string-byte-highlight"
                      className="absolute bottom-1 top-1 z-20 rounded-sm border border-data bg-data/80 shadow-[0_0_0_2px_rgba(242,180,92,0.35)]"
                      style={{ left: stringOverlay.left, width: stringOverlay.width, minWidth: 2 }}
                      title={`st_name 字符串：${symbolHighlight?.label}`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* PT_LOAD lanes aligned to the same file offsets (no text inside, so nothing can overflow) */}
          {loadPrograms.length > 0 && (
            <div className="mt-2.5" data-testid="segment-overlay">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[9.5px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <Layers className="h-3 w-3 text-data" aria-hidden="true" />
                  PT_LOAD 文件叠层
                </span>
                <span>按文件偏移对齐；虚线段 = memsz 超出 filesz 的仅内存部分</span>
              </div>
              <div className="mt-1.5 space-y-1">
                {loadPrograms.map((program) => {
                  const activeProgram = highlightedProgramIds.includes(program.index);
                  const selected =
                    !symbolFocus &&
                    resolved.selection.kind === 'segment' &&
                    resolved.selection.index === program.index;
                  const fileSizeNum = Number(program.filesz);
                  const memSizeNum = Number(program.memsz);
                  const tail = memSizeNum - fileSizeNum;
                  const tone = segmentTone(program.flags);
                  return (
                    <button
                      key={program.index}
                      type="button"
                      data-load-segment={program.index}
                      data-active={activeProgram ? 'true' : undefined}
                      data-selected={selected ? 'true' : undefined}
                      aria-label={`PT_LOAD[${program.index}]，文件偏移 ${hexPad(program.offset)}，文件大小 ${fileSizeNum}，内存大小 ${memSizeNum}，权限 ${formatProgramFlags(program.flags).trim()}`}
                      title={`PT_LOAD[${program.index}] · offset ${hexPad(program.offset)} · filesz ${fileSizeNum} B · memsz ${memSizeNum} B · ${formatProgramFlags(program.flags).trim()}`}
                      onClick={() => onSelect({ kind: 'segment', index: program.index })}
                      className={clsx(
                        'relative block h-4 w-full overflow-hidden rounded-md bg-ink/35 text-left transition-colors hover:bg-ink/55',
                        symbolFocus && !activeProgram && 'opacity-45',
                      )}
                    >
                      <span
                        className={clsx(
                          'absolute inset-y-[3px] rounded border transition-colors',
                          selected ? tone.active : activeProgram ? tone.active : tone.bar,
                        )}
                        style={{
                          left: percent(Number(program.offset)),
                          width: percent(Math.min(fileSizeNum, fileSize - Number(program.offset))),
                          minWidth: fileSizeNum > 0 ? 5 : undefined,
                        }}
                      />
                      {tail > 0 && (
                        <span
                          className="absolute inset-y-[3px] rounded-r border border-dashed border-bss/70 bg-bss/30"
                          style={{
                            left: percent(Number(program.offset) + fileSizeNum),
                            width: percent(tail),
                            minWidth: 5,
                          }}
                          title={`memsz - filesz = ${tail} 字节：仅内存，文件里没有（.bss / 零填充）`}
                        />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* PT_LOAD legend: full background cards keep labels inside their tone even for tiny segments */}
      {loadPrograms.length > 0 && (
        <div className="mt-3 grid gap-1.5 sm:grid-cols-2" data-testid="pt-load-legend">
          {loadPrograms.map((program) => {
            const activeProgram = highlightedProgramIds.includes(program.index);
            const selected =
              !symbolFocus &&
              resolved.selection.kind === 'segment' &&
              resolved.selection.index === program.index;
            const fileSizeNum = Number(program.filesz);
            const memSizeNum = Number(program.memsz);
            const tail = memSizeNum - fileSizeNum;
            const tone = segmentTone(program.flags);
            return (
              <button
                key={program.index}
                type="button"
                data-load-legend={program.index}
                data-active={activeProgram ? 'true' : undefined}
                data-selected={selected ? 'true' : undefined}
                aria-pressed={selected}
                onClick={() => onSelect({ kind: 'segment', index: program.index })}
                className={clsx(
                  'min-w-0 rounded-xl border px-3 py-2 text-left transition-colors',
                  selected || activeProgram ? tone.cardActive : tone.card,
                  symbolFocus && !activeProgram && 'opacity-45',
                )}
              >
                <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
                  <span className={clsx('font-mono text-[11px] font-semibold', tone.text)}>
                    PT_LOAD[{program.index}] · {formatProgramFlags(program.flags).trim()}
                  </span>
                  <span className="font-mono text-[10px] text-muted">
                    offset {hexPad(program.offset)} · filesz {fileSizeNum} B · memsz {memSizeNum} B
                  </span>
                </span>
                <span
                  className={clsx(
                    'mt-1 block font-mono text-[10px] leading-4',
                    tail > 0 ? 'text-bss' : 'text-muted',
                  )}
                >
                  {tail > 0
                    ? `+${tail} B 仅内存（memsz − filesz，装载时清零）`
                    : `vaddr ${hexPad(program.vaddr)} · 文件内容全部映射`}
                </span>
              </button>
            );
          })}
        </div>
      )}

      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[10px] text-muted">
        <span>
          文件 {formatDecimal(fileSize)} B · {layout.blocks.length} 个占磁盘节
          {loadPrograms.length === 0 && ' · ET_REL 没有程序头表 / segment'}
        </span>
        <span>
          {symbolHighlight ? (
            <span className="text-data">
              符号追踪：高亮 {symbolHighlight.label} 的 st_name 字节与定义节
            </span>
          ) : (
            <>
              点击地图后 <KeyCap>W</KeyCap> / <KeyCap>S</KeyCap> 缩放 · <KeyCap>A</KeyCap> /{' '}
              <KeyCap>D</KeyCap> 移动
              {zoom > MIN_ZOOM && ' · 选中节会自动滚入视野'}
            </>
          )}
        </span>
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-line/70">
        <div className="min-w-[680px]">
          <div className="grid grid-cols-[minmax(150px,1.2fr)_90px_150px_140px_94px] gap-2 border-b border-line/70 bg-surface-2/70 px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-muted">
            <span>节</span>
            <span>类型</span>
            <span>文件偏移 / 大小</span>
            <span>虚拟地址</span>
            <span>分类</span>
          </div>
          <div
            ref={listRef}
            className="max-h-[330px] overflow-y-auto"
            data-testid="section-list-scroll"
          >
            {listSections.map((section) => {
              const category = classifySection(section);
              const style = SECTION_CATEGORY_STYLES[category];
              const selected = highlightedSectionIndex === section.index && !symbolFocus;
              const nobits = section.type === SECTION_TYPES.SHT_NOBITS;
              const flags = describeSectionFlags(section.flags);
              return (
                <button
                  key={section.index}
                  ref={(element) => {
                    if (element) rowRefs.current.set(section.index, element);
                    else rowRefs.current.delete(section.index);
                  }}
                  type="button"
                  data-section-row={section.index}
                  data-active={selected ? 'true' : undefined}
                  aria-pressed={selected}
                  onClick={() => onSelect({ kind: 'section', index: section.index })}
                  className={clsx(
                    'grid w-full grid-cols-[minmax(150px,1.2fr)_90px_150px_140px_94px] items-center gap-2 border-b border-line/40 px-3 py-1.5 text-left text-[11.5px] transition-colors last:border-b-0',
                    selected ? 'bg-code/10' : 'hover:bg-surface-2/70',
                  )}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={clsx('h-2 w-2 shrink-0 rounded-sm', style.swatch)}
                      aria-hidden="true"
                    />
                    <span
                      className={clsx(
                        'truncate font-mono',
                        selected ? 'text-paper' : 'text-paper/85',
                      )}
                    >
                      {sectionDisplayName(section)}
                    </span>
                    <span className="shrink-0 font-mono text-[9.5px] text-muted">
                      #{section.index}
                    </span>
                  </span>
                  <span
                    className="truncate font-mono text-[10px] text-muted"
                    title={flags.join(' ') || undefined}
                  >
                    {describeSectionTypeShort(section)}
                  </span>
                  <span className="font-mono text-[10.5px] text-muted">
                    {nobits ? (
                      <span className="text-bss">
                        0 B 磁盘 · {formatDecimal(section.size)} B 内存
                      </span>
                    ) : (
                      <>
                        {hexPad(section.offset)} <span className="text-muted/60">/</span>{' '}
                        {formatDecimal(section.size)} B
                      </>
                    )}
                  </span>
                  <span className="font-mono text-[10.5px] text-muted">
                    {section.addr === 0n && !nobits ? '—' : hexPad(section.addr)}
                  </span>
                  <span
                    className={clsx(
                      'justify-self-start rounded border px-1.5 py-0.5 font-mono text-[9.5px]',
                      style.chip,
                    )}
                  >
                    {style.short}
                  </span>
                </button>
              );
            })}
            {listSections.length === 0 && (
              <p className="px-3 py-4 text-[12px] text-muted">当前筛选下没有节。</p>
            )}
          </div>
        </div>
      </div>

      {!symbolFocus &&
        resolved.selection.kind === 'section' &&
        highlightedSectionIndex !== undefined && (
          <div className="mt-2 flex items-center gap-1.5 font-mono text-[10px] text-code">
            <Crosshair className="h-3 w-3" aria-hidden="true" />
            已选节 #{highlightedSectionIndex}；右侧“视角透镜”会同步文件偏移 / Section / Segment /
            Dynamic
          </div>
        )}
    </div>
  );
}
