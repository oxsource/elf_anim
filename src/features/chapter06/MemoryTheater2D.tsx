import { hexPad } from '../../lib/format';
import {
  ANNOTATION_TONE_CLASS,
  type LoaderAnnotation,
  type LoaderAnnotationTone,
} from './loaderAnnotations';
import { PAGE_SIZE, type LoaderMapping, type LoaderSnapshot } from './loaderModel';

type Props = {
  snapshot: LoaderSnapshot;
  selectedMappingId: string | null;
  onSelectMapping: (id: string) => void;
  annotations: LoaderAnnotation[];
};

const C = {
  ink: '#071016',
  surface: '#0c1a23',
  surface2: '#10232e',
  line: '#1e3a47',
  lineStrong: '#2b5263',
  paper: '#e8f1f2',
  muted: '#8aa3ad',
  code: '#45c6f0',
  rodata: '#67d99a',
  data: '#f2b45c',
  bss: '#a48cf7',
  dyn: '#e66fd0',
  danger: '#ff7a6b',
};

const MONO = '"SFMono-Regular", Menlo, Monaco, Consolas, monospace';
const SVG_W = 1160;
const SVG_H = 660;

const COL = {
  file: { x: 10, w: 250 },
  va: { x: 278, w: 294 },
  mmu: { x: 590, w: 280 },
  phys: { x: 888, w: 262 },
};

const PANEL_TOP = 52;
const PANEL_BOTTOM = 648;
const GUTTER = 10;
const BLOCK_LEFT = 24;

function blockX(col: { x: number }): number {
  return col.x + BLOCK_LEFT;
}
function blockW(col: { w: number }): number {
  return col.w - BLOCK_LEFT - GUTTER;
}
function badgeX(col: { x: number }): number {
  return col.x + BLOCK_LEFT / 2 + 1;
}

function mappingTone(mapping: LoaderMapping): string {
  if (mapping.kind === 'interp') return C.dyn;
  if (mapping.kind === 'stack') return C.bss;
  if (mapping.kind === 'vdso') return C.muted;
  if (mapping.severity === 'rwx') return C.danger;
  if (mapping.perms.includes('x')) return C.code;
  if (mapping.perms.includes('w')) return C.data;
  return C.rodata;
}

function loadTone(flags: number): string {
  if ((flags & 7) === 7) return C.danger;
  if (flags & 1) return C.code;
  if (flags & 2) return C.data;
  return C.rodata;
}

function ptePerms(flags: { writable: boolean; nx: boolean }): string {
  return `R${flags.writable ? 'W' : '-'}${flags.nx ? '-' : 'X'}`;
}

function toneDot(tone: LoaderAnnotationTone): string {
  return ANNOTATION_TONE_CLASS[tone].dot;
}

function Badge({ x, y, annotation }: { x: number; y: number; annotation: LoaderAnnotation }) {
  const tone = toneDot(annotation.tone);
  return (
    <g data-2d-step={annotation.index} data-step-kind={annotation.kind}>
      <title>
        {annotation.index}. {annotation.label}
      </title>
      <circle cx={x} cy={y} r="8.5" fill={C.ink} stroke={tone} strokeWidth="1.6" />
      <text
        x={x}
        y={y + 3.2}
        textAnchor="middle"
        fill={tone}
        fontSize="9"
        fontWeight="700"
        fontFamily={MONO}
      >
        {annotation.index}
      </text>
    </g>
  );
}

export function MemoryTheater2D({
  snapshot,
  selectedMappingId,
  onSelectMapping,
  annotations,
}: Props) {
  const { layout, mappedIds, pageState, walk, registers } = snapshot;
  const mapped = new Set(mappedIds);
  const visibleMappings = layout.mappings.filter((mapping) => mapped.has(mapping.id));
  const interpHeader = layout.programHeaders.find((header) => header.type === 3);

  // ---- Geometry -----------------------------------------------------------
  const fileHeaderY = 74;
  const fileHeaderH = 34;
  const fileStartY = 118;
  const fileStep = 44;
  const fileRowH = 36;
  const fileLoadY = new Map<number, number>();
  layout.loads.forEach((load, index) => {
    fileLoadY.set(load.index, fileStartY + index * fileStep);
  });
  const interpY = fileStartY + layout.loads.length * fileStep;

  const vaTop = 84;
  const vaStep = 42;
  const vaRowH = 36;
  const vaRowY = new Map<string, number>();
  visibleMappings.forEach((mapping, index) => {
    vaRowY.set(mapping.id, vaTop + index * vaStep);
  });

  const mmuCr3Y = 74;
  const mmuCr3H = 30;
  const levelStartY = 116;
  const levelStep = 42;
  const levelH = 36;
  const tlbLabelY = 292;
  const tlbStartY = 304;
  const tlbRowH = 28;
  const tlbStep = 32;

  const frameStartY = 86;
  const frameStep = 40;
  const frameRowH = 34;
  const frameY = new Map<number, number>();
  pageState.frames.forEach((frame, index) => {
    frameY.set(frame.index, frameStartY + index * frameStep);
  });
  const framesEndY = frameStartY + pageState.frames.length * frameStep;
  const cpuY = Math.max(framesEndY + 12, 236);
  const cpuH = 194;

  const entryMappingIndex = visibleMappings.findIndex(
    (mapping) => mapping.id === layout.entry.mappingId,
  );
  const entryMappingY =
    entryMappingIndex >= 0 ? (vaRowY.get(visibleMappings[entryMappingIndex].id) ?? vaTop) : vaTop;
  const entryFrameIndex =
    snapshot.walk?.frameIndex ??
    pageState.tlb[pageState.tlb.length - 1]?.frameIndex ??
    pageState.frames[pageState.frames.length - 1]?.index;
  const entryFrameY =
    entryFrameIndex !== undefined ? (frameY.get(entryFrameIndex) ?? frameStartY) : frameStartY;

  const toolbarPath = (
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    tone: string,
    options: { width?: number; opacity?: number; dashed?: boolean } = {},
  ) => {
    const midX = (x1 + x2) / 2;
    return (
      <path
        d={`M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`}
        fill="none"
        stroke={tone}
        strokeWidth={options.width ?? 1.4}
        strokeOpacity={options.opacity ?? 0.62}
        strokeDasharray={options.dashed ? '5 4' : undefined}
        markerEnd={`url(#arrow-${tone.slice(1)})`}
      />
    );
  };

  // ---- Step badges mapped onto the diagrams -------------------------------
  const badgeSlots: Array<{ annotation: LoaderAnnotation; x: number; y: number }> = [];
  let cpuBadgeSlot = 0;
  for (const annotation of annotations) {
    let x = badgeX(COL.file);
    let y = fileHeaderY + fileHeaderH / 2;
    switch (annotation.kind) {
      case 'validate':
        x = badgeX(COL.file);
        y = fileHeaderY + fileHeaderH / 2;
        break;
      case 'bias':
        x = badgeX(COL.va);
        y = 71;
        break;
      case 'map-load': {
        x = badgeX(COL.file);
        y = (fileLoadY.get(annotation.loadIndex ?? 0) ?? fileStartY) + fileRowH / 2;
        break;
      }
      case 'map-interp':
        x = badgeX(COL.file);
        y = interpY + fileRowH / 2;
        break;
      case 'stack': {
        const index = visibleMappings.findIndex((mapping) => mapping.kind === 'stack');
        x = badgeX(COL.va);
        y = (index >= 0 ? (vaRowY.get(visibleMappings[index].id) ?? vaTop) : vaTop) + vaRowH / 2;
        break;
      }
      case 'fetch-fault':
        x = badgeX(COL.mmu);
        y = levelStartY + levelH / 2;
        break;
      case 'walk':
        x = badgeX(COL.phys);
        y = entryFrameY + frameRowH / 2;
        break;
      case 'tlb-fill':
        x = badgeX(COL.mmu);
        y = tlbStartY + tlbRowH / 2;
        break;
      case 'registers':
      case 'handoff':
      case 'tlb-hit':
        x = badgeX(COL.phys);
        y = cpuY + 22 + cpuBadgeSlot * 28;
        cpuBadgeSlot += 1;
        break;
      default:
        break;
    }
    badgeSlots.push({ annotation, x, y });
  }

  const summary = [
    `装载总览：${layout.path}`,
    `load_bias ${hexPad(layout.loadBias, 12)}`,
    `已映射 ${visibleMappings.length} 个 VMA`,
    `入口 ${layout.entry.symbol} @ ${hexPad(layout.entry.va, 12)}`,
    `物理帧 ${pageState.frames.length} 个 · TLB ${pageState.tlb.length} 项 · 缺页 ${snapshot.faults} 次`,
    `同时标注 ${annotations.length} 个步骤`,
  ].join('；');

  const arrowTones = ['45c6f0', '67d99a', 'f2b45c', 'a48cf7', 'e66fd0', 'ff7a6b'];

  return (
    <div data-testid="theater-2d" className="min-w-0">
      <div className="overflow-hidden rounded-2xl border border-line/80 bg-ink">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="block h-auto w-full"
          role="img"
          aria-label={summary}
        >
          <title>{summary}</title>
          <defs>
            <pattern id="theater-grid" width="24" height="24" patternUnits="userSpaceOnUse">
              <path
                d="M 24 0 L 0 0 0 24"
                fill="none"
                stroke={C.line}
                strokeOpacity="0.2"
                strokeWidth="1"
              />
            </pattern>
            {arrowTones.map((tone) => (
              <marker
                key={tone}
                id={`arrow-${tone}`}
                markerWidth="7"
                markerHeight="7"
                refX="5.5"
                refY="3.5"
                orient="auto"
                markerUnits="strokeWidth"
              >
                <path d="M 0 1 L 6 3.5 L 0 6 Z" fill={`#${tone}`} />
              </marker>
            ))}
          </defs>

          <rect x="0" y="0" width={SVG_W} height={SVG_H} rx="16" fill={C.ink} />
          <rect x="0" y="0" width={SVG_W} height={SVG_H} rx="16" fill="url(#theater-grid)" />

          {/* Column headers */}
          {[
            {
              x: COL.file.x,
              title: 'ELF 文件与段',
              sub: '真实 ELF 头 / 程序头 / 字节',
              tone: C.code,
            },
            {
              x: COL.va.x,
              title: '虚拟地址空间',
              sub: 'execve 建立的 VMA（按地址排序）',
              tone: C.rodata,
            },
            {
              x: COL.mmu.x,
              title: 'MMU · 4 级页表 / TLB',
              sub: '教学模拟 · CR3 → PML4',
              tone: C.dyn,
            },
            {
              x: COL.phys.x,
              title: '物理帧与 CPU',
              sub: '教学模拟 · 物理内存 / 寄存器',
              tone: C.data,
            },
          ].map((column) => (
            <g key={column.title}>
              <text x={column.x + 4} y="23" fill={column.tone} fontSize="12.5" fontWeight="700">
                {column.title}
              </text>
              <text x={column.x + 4} y="39" fill={C.muted} fontSize="9.2">
                {column.sub}
              </text>
            </g>
          ))}

          {/* Column panels */}
          {[COL.file, COL.va, COL.mmu, COL.phys].map((column) => (
            <rect
              key={column.x}
              x={column.x}
              y={PANEL_TOP}
              width={column.w}
              height={PANEL_BOTTOM - PANEL_TOP}
              rx="12"
              fill={C.surface}
              fillOpacity="0.78"
              stroke={C.line}
            />
          ))}

          {/* ---------- Connector lines (drawn under blocks) ---------- */}
          {layout.loads.map((load) => {
            const fileY = fileLoadY.get(load.index);
            const mapping = layout.mappings.find((candidate) => candidate.id === load.mappingId);
            const vaY = mapping ? vaRowY.get(mapping.id) : undefined;
            if (fileY === undefined || vaY === undefined) return null;
            return (
              <g key={`conn-load-${load.index}`}>
                {toolbarPath(
                  blockX(COL.file) + blockW(COL.file),
                  fileY + fileRowH / 2,
                  blockX(COL.va),
                  vaY + vaRowH / 2,
                  `#${loadTone(load.flags).slice(1)}`,
                  { width: 1.5, opacity: 0.7 },
                )}
              </g>
            );
          })}
          {interpHeader &&
            (() => {
              const mapping = layout.mappings.find((candidate) => candidate.id === 'interp');
              const vaY = mapping ? vaRowY.get(mapping.id) : undefined;
              if (vaY === undefined) return null;
              return toolbarPath(
                blockX(COL.file) + blockW(COL.file),
                interpY + fileRowH / 2,
                blockX(COL.va),
                vaY + vaRowH / 2,
                C.dyn,
                { width: 1.4, opacity: 0.65 },
              );
            })()}

          {/* VA entry → page table */}
          {toolbarPath(
            blockX(COL.va) + blockW(COL.va),
            entryMappingY + vaRowH / 2,
            blockX(COL.mmu),
            levelStartY + levelH / 2,
            C.code,
            { width: 1.7, opacity: 0.8, dashed: true },
          )}

          {/* TLB / page table → frame */}
          {toolbarPath(
            blockX(COL.mmu) + blockW(COL.mmu),
            tlbStartY + tlbRowH / 2,
            blockX(COL.phys),
            entryFrameY + frameRowH / 2,
            C.rodata,
            { width: 1.7, opacity: 0.8 },
          )}

          {/* Frame → CPU */}
          {toolbarPath(
            blockX(COL.phys) + blockW(COL.phys) - 2,
            entryFrameY + frameRowH / 2,
            blockX(COL.phys) + blockW(COL.phys) - 2,
            cpuY + 15,
            C.data,
            { width: 1.5, opacity: 0.72 },
          )}

          {/* ---------- Column A: real ELF file blocks ---------- */}
          <g>
            <rect
              x={blockX(COL.file)}
              y={fileHeaderY}
              width={blockW(COL.file)}
              height={fileHeaderH}
              rx="8"
              fill={C.surface2}
              stroke={C.lineStrong}
            />
            <text
              x={blockX(COL.file) + 10}
              y={fileHeaderY + 14}
              fill={C.paper}
              fontSize="10.8"
              fontWeight="600"
            >
              ELF 头 + 程序头表
            </text>
            <text
              x={blockX(COL.file) + 10}
              y={fileHeaderY + 27}
              fill={C.muted}
              fontSize="8.4"
              fontFamily={MONO}
            >
              {hexPad(layout.realPhoff)} · {layout.realPhnum} × {layout.realPhentsize} B · 真实
            </text>

            {layout.loads.map((load) => {
              const y = fileLoadY.get(load.index)!;
              const tone = loadTone(load.flags);
              return (
                <g key={load.index} data-2d-file-load={load.index}>
                  <rect
                    x={blockX(COL.file)}
                    y={y}
                    width={blockW(COL.file)}
                    height={fileRowH}
                    rx="8"
                    fill={`${tone}14`}
                    stroke={C.line}
                  />
                  <rect
                    x={blockX(COL.file)}
                    y={y + 6}
                    width="3"
                    height={fileRowH - 12}
                    rx="1.5"
                    fill={tone}
                  />
                  <text
                    x={blockX(COL.file) + 10}
                    y={y + 14}
                    fill={C.paper}
                    fontSize="10.5"
                    fontWeight="600"
                  >
                    LOAD[{load.index}]
                    <tspan fill={tone} fontFamily={MONO}>
                      {' '}
                      {load.perms}
                    </tspan>
                    <tspan fill={C.muted} fontSize="8.6" fontFamily={MONO}>
                      {' '}
                      · va {hexPad(load.vaddr)}
                    </tspan>
                  </text>
                  <text
                    x={blockX(COL.file) + 10}
                    y={y + 28}
                    fill={C.muted}
                    fontSize="8.2"
                    fontFamily={MONO}
                  >
                    off {hexPad(load.offset)} · filesz {hexPad(load.filesz)} / memsz{' '}
                    {hexPad(load.memsz)}
                  </text>
                </g>
              );
            })}

            {interpHeader && (
              <g data-2d-file-interp="true">
                <rect
                  x={blockX(COL.file)}
                  y={interpY}
                  width={blockW(COL.file)}
                  height={fileRowH}
                  rx="8"
                  fill={`${C.dyn}14`}
                  stroke={C.line}
                />
                <rect
                  x={blockX(COL.file)}
                  y={interpY + 6}
                  width="3"
                  height={fileRowH - 12}
                  rx="1.5"
                  fill={C.dyn}
                />
                <text
                  x={blockX(COL.file) + 10}
                  y={interpY + 14}
                  fill={C.paper}
                  fontSize="10.5"
                  fontWeight="600"
                >
                  PT_INTERP
                </text>
                <text
                  x={blockX(COL.file) + 10}
                  y={interpY + 28}
                  fill={C.dyn}
                  fontSize="7.8"
                  fontFamily={MONO}
                >
                  {interpHeader.valueText ?? '/lib64/ld-linux-x86-64.so.2'}
                </text>
              </g>
            )}

            <text x={blockX(COL.file)} y="620" fill={C.muted} fontSize="9">
              文件本体只读；内核按程序头把段映射进右侧地址空间。
            </text>
            <text x={blockX(COL.file)} y="635" fill={C.muted} fontSize="8.2" fontFamily={MONO}>
              非 SHF_ALLOC 节不进入内存
            </text>
          </g>

          {/* ---------- Column B: virtual address space ---------- */}
          <g>
            <text x={blockX(COL.va) + 2} y="72" fill={C.muted} fontSize="9" fontFamily={MONO}>
              load_bias = {hexPad(layout.loadBias, 12)} · {layout.elfTypeName}
            </text>
            {visibleMappings.length === 0 && (
              <g>
                <rect
                  x={blockX(COL.va)}
                  y={vaTop}
                  width={blockW(COL.va)}
                  height="54"
                  rx="9"
                  fill="none"
                  stroke={C.lineStrong}
                  strokeDasharray="5 5"
                />
                <text x={blockX(COL.va) + 12} y={vaTop + 22} fill={C.muted} fontSize="10">
                  尚未建立 VMA
                </text>
              </g>
            )}
            {visibleMappings.map((mapping) => {
              const y = vaRowY.get(mapping.id)!;
              const tone = mappingTone(mapping);
              const selected = selectedMappingId === mapping.id;
              return (
                <g
                  key={mapping.id}
                  data-2d-mapping={mapping.id}
                  role="button"
                  tabIndex={0}
                  aria-label={`选中映射 ${mapping.shortLabel} ${hexPad(mapping.start, 12)} 到 ${hexPad(mapping.end, 12)} ${mapping.perms}`}
                  style={{ cursor: 'pointer' }}
                  onClick={() => onSelectMapping(mapping.id)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      onSelectMapping(mapping.id);
                    }
                  }}
                >
                  <title>{`${mapping.label} · ${mapping.perms} · ${hexPad(mapping.start, 12)}–${hexPad(mapping.end, 12)}`}</title>
                  <rect
                    x={blockX(COL.va)}
                    y={y}
                    width={blockW(COL.va)}
                    height={vaRowH}
                    rx="8"
                    fill={selected ? `${tone}25` : `${tone}14`}
                    stroke={selected ? tone : C.line}
                    strokeWidth={selected ? 1.7 : 1}
                  />
                  <rect
                    x={blockX(COL.va)}
                    y={y + 6}
                    width="3"
                    height={vaRowH - 12}
                    rx="1.5"
                    fill={tone}
                  />
                  <text
                    x={blockX(COL.va) + 10}
                    y={y + 14}
                    fill={C.paper}
                    fontSize="10.2"
                    fontWeight="600"
                  >
                    {mapping.shortLabel}
                    <tspan fill={C.muted} fontWeight="400" fontSize="8.5">
                      {' '}
                      · {mapping.kind === 'load' ? 'PT_LOAD' : mapping.kind}
                    </tspan>
                    <tspan
                      x={blockX(COL.va) + blockW(COL.va) - 8}
                      y={y + 14}
                      textAnchor="end"
                      fill={tone}
                      fontSize="9.8"
                      fontFamily={MONO}
                    >
                      {mapping.perms}
                    </tspan>
                  </text>
                  <text
                    x={blockX(COL.va) + 10}
                    y={y + 28}
                    fill={C.paper}
                    fillOpacity="0.8"
                    fontSize="8.4"
                    fontFamily={MONO}
                  >
                    {hexPad(mapping.start, 12)}–{hexPad(mapping.end, 12)}
                    <tspan fill={C.muted}>
                      {' '}
                      · {Number((mapping.end - mapping.start) / PAGE_SIZE)} 页
                    </tspan>
                  </text>
                </g>
              );
            })}
            {pageState.frames.length > 0 && (
              <text x={blockX(COL.va)} y="630" fill={C.muted} fontSize="8.5">
                选中任意 VMA 可与下方 maps 表联动；栈 / vDSO 地址为教学模拟。
              </text>
            )}
          </g>

          {/* ---------- Column C: MMU / page table / TLB ---------- */}
          <g>
            <rect
              x={blockX(COL.mmu)}
              y={mmuCr3Y}
              width={blockW(COL.mmu)}
              height={mmuCr3H}
              rx="8"
              fill={C.surface2}
              stroke={C.lineStrong}
            />
            <text
              x={blockX(COL.mmu) + 10}
              y={mmuCr3Y + 13}
              fill={C.paper}
              fontSize="10.4"
              fontWeight="600"
            >
              CR3{' '}
              <tspan fontFamily={MONO} fill={C.dyn}>
                {hexPad(pageState.root.physBase)}
              </tspan>
            </text>
            <text x={blockX(COL.mmu) + 10} y={mmuCr3Y + 25} fill={C.muted} fontSize="8.4">
              页表根物理地址（教学）· 当前根表 {pageState.root.entries.length} 个 PML4 项
            </text>

            {(['PML4', 'PDPT', 'PD', 'PT'] as const).map((level, index) => {
              const y = levelStartY + index * levelStep;
              const step = walk?.steps[index];
              const entry = step?.entry;
              const skipped = step?.skipped || !step;
              const present = Boolean(entry) && !skipped;
              const tone = present ? C.code : C.muted;
              let valueText = '尚无走查';
              if (step) {
                if (step.skipped) valueText = '跳过（上层缺失）';
                else if (!entry) valueText = '✗ 表项不存在（P=0）';
                else if (entry.kind === 'branch')
                  valueText = `→ 表 ${hexPad(entry.child.physBase)}`;
                else valueText = `→ 帧 #${entry.frameIndex} · ${hexPad(entry.physBase, 12)}`;
              }
              return (
                <g key={level} data-2d-walk={level}>
                  <rect
                    x={blockX(COL.mmu)}
                    y={y}
                    width={blockW(COL.mmu)}
                    height={levelH}
                    rx="8"
                    fill={present ? `${tone}12` : C.surface2}
                    stroke={present ? C.lineStrong : C.line}
                  />
                  <text
                    x={blockX(COL.mmu) + 10}
                    y={y + 14}
                    fill={tone}
                    fontSize="10.2"
                    fontWeight="700"
                  >
                    {level}
                    {step && !step.skipped ? (
                      <tspan fill={C.muted} fontWeight="400" fontSize="8.4" fontFamily={MONO}>
                        {' '}
                        [{step.entryIndex}] · bits {step.bits}
                      </tspan>
                    ) : null}
                  </text>
                  <text
                    x={blockX(COL.mmu) + 10}
                    y={y + 28}
                    fill={present ? C.paper : C.muted}
                    fontSize="8.6"
                    fontFamily={MONO}
                  >
                    {step && !step.skipped
                      ? `${valueText} · ${hexPad(step.tablePhysBase)}`
                      : valueText}
                  </text>
                </g>
              );
            })}

            <text
              x={blockX(COL.mmu) + 2}
              y={tlbLabelY}
              fill={C.paper}
              fontSize="10"
              fontWeight="600"
            >
              TLB
              <tspan fill={C.muted} fontWeight="400" fontSize="8.6">
                {' '}
                · 统一 8 项（教学简化）· 当前 {pageState.tlb.length} 项
              </tspan>
            </text>
            {pageState.tlb.length === 0 ? (
              <g>
                <rect
                  x={blockX(COL.mmu)}
                  y={tlbStartY}
                  width={blockW(COL.mmu)}
                  height={tlbRowH}
                  rx="7"
                  fill="none"
                  stroke={C.lineStrong}
                  strokeDasharray="4 4"
                />
                <text x={blockX(COL.mmu) + 10} y={tlbStartY + 18} fill={C.muted} fontSize="9.4">
                  TLB 为空
                </text>
              </g>
            ) : (
              pageState.tlb.slice(-3).map((entry, index) => {
                const y = tlbStartY + index * tlbStep;
                return (
                  <g key={entry.pageVa.toString()}>
                    <rect
                      x={blockX(COL.mmu)}
                      y={y}
                      width={blockW(COL.mmu)}
                      height={tlbRowH}
                      rx="7"
                      fill={`${C.code}12`}
                      stroke={C.line}
                    />
                    <text
                      x={blockX(COL.mmu) + 10}
                      y={y + 18}
                      fill={C.paper}
                      fontSize="8.8"
                      fontFamily={MONO}
                    >
                      VPN {hexPad(entry.pageVa >> 12n)} → 帧 #{entry.frameIndex}
                      <tspan
                        x={blockX(COL.mmu) + blockW(COL.mmu) - 8}
                        textAnchor="end"
                        fill={C.muted}
                      >
                        {ptePerms(entry.flags)} · {entry.uses} 次
                      </tspan>
                    </text>
                  </g>
                );
              })
            )}
            <text x={blockX(COL.mmu)} y="404" fill={C.paper} fontSize="9" fontFamily={MONO}>
              缺页次数 {snapshot.faults} · 物理帧 {pageState.frames.length}
            </text>
            <text x={blockX(COL.mmu)} y="420" fill={C.muted} fontSize="8.4">
              第 8–10 步：首次取指缺页 → 补齐 4 级页表与帧 → 回填 TLB
            </text>
            <text x={blockX(COL.mmu)} y="620" fill={C.muted} fontSize="8.8">
              页表项、物理帧号、TLB 命中与缺页处理均为教学模拟。
            </text>
          </g>

          {/* ---------- Column D: physical frames & CPU ---------- */}
          <g>
            <text x={blockX(COL.phys)} y="72" fill={C.muted} fontSize="9">
              已分配物理帧（{pageState.frames.length}）· 帧号从 0 开始
            </text>
            {pageState.frames.map((frame) => {
              const y = frameY.get(frame.index)!;
              const tone =
                frame.source === 'stack' ? C.bss : frame.source === 'file' ? C.code : C.rodata;
              return (
                <g key={frame.index} data-2d-frame={frame.index}>
                  <rect
                    x={blockX(COL.phys)}
                    y={y}
                    width={blockW(COL.phys)}
                    height={frameRowH}
                    rx="8"
                    fill={`${tone}12`}
                    stroke={C.line}
                  />
                  <text
                    x={blockX(COL.phys) + 10}
                    y={y + 14}
                    fill={C.paper}
                    fontSize="9.8"
                    fontWeight="600"
                  >
                    帧 #{frame.index}
                    <tspan fill={C.muted} fontWeight="400" fontSize="8.2" fontFamily={MONO}>
                      {' '}
                      {hexPad(frame.physBase, 12)}
                    </tspan>
                    <tspan
                      x={blockX(COL.phys) + blockW(COL.phys) - 8}
                      y={y + 14}
                      textAnchor="end"
                      fill={tone}
                      fontSize="8.8"
                      fontFamily={MONO}
                    >
                      {ptePerms(frame.flags)}
                    </tspan>
                  </text>
                  <text x={blockX(COL.phys) + 10} y={y + 28} fill={C.muted} fontSize="8.2">
                    {frame.label.length > 24 ? `${frame.label.slice(0, 23)}…` : frame.label}
                  </text>
                </g>
              );
            })}

            <rect
              x={blockX(COL.phys)}
              y={cpuY}
              width={blockW(COL.phys)}
              height={cpuH}
              rx="10"
              fill={C.surface2}
              stroke={registers.ready ? C.data : C.line}
              strokeWidth={registers.ready ? 1.3 : 1}
            />
            <text
              x={blockX(COL.phys) + 10}
              y={cpuY + 18}
              fill={C.data}
              fontSize="10.5"
              fontWeight="700"
            >
              CPU 寄存器
            </text>
            {!registers.ready ? (
              <text x={blockX(COL.phys) + 10} y={cpuY + 38} fill={C.muted} fontSize="9.4">
                等待设置寄存器
              </text>
            ) : (
              <g fontFamily={MONO}>
                {[
                  { label: 'rip', value: registers.rip, note: registers.ripLabel },
                  { label: 'rsp', value: registers.rsp, note: '指向 argc（16 字节对齐）' },
                  { label: 'rdx', value: registers.rdx, note: registers.rdxLabel },
                ].map((row, index) => (
                  <g key={row.label}>
                    <text
                      x={blockX(COL.phys) + 10}
                      y={cpuY + 38 + index * 28}
                      fill={C.muted}
                      fontSize="9"
                    >
                      {row.label}
                    </text>
                    <text
                      x={blockX(COL.phys) + 34}
                      y={cpuY + 38 + index * 28}
                      fill={C.paper}
                      fontSize="9.4"
                      fontWeight="600"
                    >
                      {hexPad(row.value, 12)}
                    </text>
                    <text
                      x={blockX(COL.phys) + 10}
                      y={cpuY + 50 + index * 28}
                      fill={C.muted}
                      fontSize="8"
                    >
                      {row.note.length > 28 ? `${row.note.slice(0, 27)}…` : row.note}
                    </text>
                  </g>
                ))}
              </g>
            )}
            <text x={blockX(COL.phys) + 10} y={cpuY + 132} fill={C.muted} fontSize="8.6">
              入口 {hexPad(layout.realEntry)}（{layout.entry.symbol}）· 缺页 {snapshot.faults} 次 ·
              TLB {pageState.tlb.length} 项
            </text>
            <text
              x={blockX(COL.phys) + 10}
              y={cpuY + 146}
              fill={C.code}
              fontSize="8.2"
              fontFamily={MONO}
            >
              入口指令 {layout.entry.firstInstr?.bytesHex ?? '—'}
            </text>
            <text
              x={blockX(COL.phys) + 10}
              y={cpuY + 160}
              fill={C.muted}
              fontSize="8.2"
              fontFamily={MONO}
            >
              当前 rip = {registers.ready ? hexPad(registers.rip, 12) : '—'}
            </text>
            <text x={blockX(COL.phys) + 10} y={cpuY + 176} fill={C.muted} fontSize="8.2">
              {layout.isDynamic
                ? `解释器入口 = AT_BASE + 0x2a000（示意） · ${layout.interp?.path ?? ''}`
                : '静态程序：内核直接跳到 e_entry'}
            </text>
          </g>

          {/* ---------- Numbered step badges ---------- */}
          {badgeSlots.map(({ annotation, x, y }) => (
            <Badge key={`badge-${annotation.index}`} x={x} y={y} annotation={annotation} />
          ))}
        </svg>
      </div>
    </div>
  );
}
