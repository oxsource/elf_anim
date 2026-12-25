import { hexPad } from '../../lib/format';
import {
  INTERP_SIM_ENTRY_OFFSET,
  PAGE_SIZE,
  PT_INTERP,
  type LoaderMapping,
  type LoaderSnapshot,
} from './loaderModel';

type Props = {
  snapshot: LoaderSnapshot;
  selectedMappingId: string | null;
  onSelectMapping: (id: string) => void;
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
const SVG_H = 648;

const COL = {
  file: { x: 14, w: 254 },
  va: { x: 288, w: 292 },
  mmu: { x: 600, w: 268 },
  phys: { x: 888, w: 258 },
};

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

function traceLabel(snapshot: LoaderSnapshot): { text: string; tone: string } {
  const trace = snapshot.trace;
  if (!trace) return { text: '尚无访存事件', tone: C.muted };
  switch (trace.kind) {
    case 'tlb-miss':
      return { text: '① TLB 未命中 → 走查缺页', tone: C.danger };
    case 'fault-handled':
      return { text: `PTE 已建立 → 帧 #${trace.frame.index}`, tone: C.rodata };
    case 'tlb-fill':
      return { text: `TLB 回填 → 帧 #${trace.frameIndex}`, tone: C.code };
    case 'tlb-hit':
      return { text: 'TLB 命中，不访问页表', tone: C.rodata };
  }
}

export function MemoryTheater2D({ snapshot, selectedMappingId, onSelectMapping }: Props) {
  const { layout, mappedIds, activeMappingIds, pageState, walk, trace, registers } = snapshot;
  const mapped = new Set(mappedIds);
  const active = new Set(activeMappingIds);
  const visibleMappings = layout.mappings.filter((mapping) => mapped.has(mapping.id));

  const interpHeader = layout.programHeaders.find((header) => header.type === PT_INTERP);
  const headerEnd = layout.realPhoff + BigInt(layout.realPhnum * layout.realPhentsize);

  // ---- Column A: real file blocks ------------------------------------------------
  const fileHeaderY = 78;
  const fileLoadStartY = 118;
  const fileLoadStep = 46;
  const fileLoadY = new Map<number, number>();
  layout.loads.forEach((load, index) => {
    fileLoadY.set(load.index, fileLoadStartY + index * fileLoadStep);
  });
  const interpRowY = fileLoadStartY + layout.loads.length * fileLoadStep;

  // ---- Column B: mapped VMAs -----------------------------------------------------
  const vaStartY = 78;
  const vaRowH = 44;
  const vaStep = 50;
  const vaRowY = new Map<string, number>();
  visibleMappings.forEach((mapping, index) => {
    vaRowY.set(mapping.id, vaStartY + index * vaStep);
  });

  // ---- Column D: physical frames + CPU -------------------------------------------
  const frameStartY = 78;
  const frameStep = 44;
  const frameRowH = 40;
  const frameY = new Map<number, number>();
  pageState.frames.forEach((frame, index) => {
    frameY.set(frame.index, frameStartY + index * frameStep);
  });
  const framesEndY =
    pageState.frames.length > 0 ? frameStartY + pageState.frames.length * frameStep : 100;
  const cpuY = Math.max(framesEndY + 14, 332);

  const traceFrameIndex =
    trace && trace.kind !== 'tlb-miss'
      ? trace.kind === 'fault-handled'
        ? trace.frame.index
        : trace.frameIndex
      : undefined;

  // Connectors
  const highlightFileLoad =
    typeof snapshot.fileFocus === 'number'
      ? snapshot.fileFocus
      : layout.loads.find((load) => active.has(load.mappingId) || load.mappingId === selectedMappingId)
          ?.index;
  const highlightFileY =
    highlightFileLoad !== undefined
      ? fileLoadY.get(highlightFileLoad)
      : snapshot.fileFocus === 'interp' || active.has('interp')
        ? interpRowY
        : undefined;
  const highlightVaId =
    visibleMappings.find((mapping) => active.has(mapping.id))?.id ??
    (selectedMappingId && vaRowY.has(selectedMappingId) ? selectedMappingId : undefined);
  const highlightVaY = highlightVaId ? vaRowY.get(highlightVaId) : undefined;

  const walkSteps = walk?.steps;
  const hasWalk = Boolean(walkSteps);
  const vaToMmuY = highlightVaY !== undefined ? highlightVaY + vaRowH / 2 : vaStartY + 40;
  const mmuPml4Y = 146;
  const hitFrameY =
    traceFrameIndex !== undefined ? frameY.get(traceFrameIndex) : undefined;

  const traceInfo = traceLabel(snapshot);
  const currentInstr =
    snapshot.trace?.kind === 'tlb-hit' ? layout.entry.nextInstr : layout.entry.firstInstr;

  const summary = [
    `装载视图：${layout.path}`,
    `loader bias ${hexPad(layout.loadBias, 12)}`,
    `已映射 ${visibleMappings.length} 个 VMA`,
    `页表 ${walk?.present ? '走查命中' : walk?.failedAt ? `在 ${walk.failedAt} 缺失` : '尚未走查'}`,
    `TLB ${pageState.tlb.length} 项`,
    `物理帧 ${pageState.frames.length} 个`,
    traceInfo.text,
  ].join('；');

  return (
    <div data-testid="theater-2d">
      <p className="mb-2 text-[11px] leading-5 text-muted xl:hidden">
        剧场较宽：可在下方框内左右滑动查看四个阶段；全部数值在下方 maps、寄存器与页表实验室中同步。
      </p>
      <div className="overflow-x-auto">
        <svg
          viewBox={`0 0 ${SVG_W} ${SVG_H}`}
          className="block h-auto w-full min-w-[1000px]"
          role="img"
          aria-label={summary}
        >
        <title>{summary}</title>
        <defs>
          <pattern id="theater-grid" width="24" height="24" patternUnits="userSpaceOnUse">
            <path d="M 24 0 L 0 0 0 24" fill="none" stroke={C.line} strokeOpacity="0.22" strokeWidth="1" />
          </pattern>
        </defs>
        <rect x="0" y="0" width={SVG_W} height={SVG_H} rx="16" fill={C.ink} />
        <rect x="0" y="0" width={SVG_W} height={SVG_H} rx="16" fill="url(#theater-grid)" />

        {/* Column headers */}
        {[
          { x: COL.file.x, title: 'ELF 文件与段', sub: '真实字节 · program header', tone: C.code },
          { x: COL.va.x, title: '虚拟地址空间', sub: '已映射的 VMA（按地址排序，非等比）', tone: C.rodata },
          { x: COL.mmu.x, title: 'MMU · 4 级页表 / TLB', sub: '教学模拟 · CR3 → PML4', tone: C.dyn },
          { x: COL.phys.x, title: '物理帧与 CPU', sub: '教学模拟 · 物理内存 / 寄存器', tone: C.data },
        ].map((column) => (
          <g key={column.title}>
            <text x={column.x} y="30" fill={column.tone} fontSize="13" fontWeight="700">
              {column.title}
            </text>
            <text x={column.x} y="47" fill={C.muted} fontSize="10.5">
              {column.sub}
            </text>
          </g>
        ))}
        {[276, 588, 876].map((x) => (
          <text key={x} x={x} y="34" fill={C.lineStrong} fontSize="16" textAnchor="middle">
            →
          </text>
        ))}

        {/* Column panels */}
        <rect x={COL.file.x} y="62" width={COL.file.w} height="570" rx="12" fill={C.surface} fillOpacity="0.72" stroke={C.line} />
        <rect x={COL.va.x} y="62" width={COL.va.w} height="570" rx="12" fill={C.surface} fillOpacity="0.72" stroke={C.line} />
        <rect x={COL.mmu.x} y="62" width={COL.mmu.w} height="570" rx="12" fill={C.surface} fillOpacity="0.72" stroke={C.line} />
        <rect x={COL.phys.x} y="62" width={COL.phys.w} height="570" rx="12" fill={C.surface} fillOpacity="0.72" stroke={C.line} />

        {/* ---------- Column A: file blocks ---------- */}
        <g>
          <rect
            x={COL.file.x + 10}
            y={fileHeaderY}
            width={COL.file.w - 20}
            height={32}
            rx="8"
            fill={snapshot.fileFocus === 'header' ? `${C.code}22` : C.surface2}
            stroke={snapshot.fileFocus === 'header' ? C.code : C.lineStrong}
            strokeWidth={snapshot.fileFocus === 'header' ? 1.8 : 1}
          />
          <text x={COL.file.x + 20} y={fileHeaderY + 14} fill={C.paper} fontSize="11.5" fontWeight="600">
            ELF 头 + 程序头表
          </text>
          <text x={COL.file.x + 20} y={fileHeaderY + 27} fill={C.muted} fontSize="9.5" fontFamily={MONO}>
            {hexPad(layout.realPhoff)}–{hexPad(headerEnd)} · 真实文件
          </text>

          {layout.loads.map((load) => {
            const y = fileLoadY.get(load.index)!;
            const tone = loadTone(load.flags);
            const highlighted = highlightFileLoad === load.index;
            return (
              <g key={load.index}>
                <rect
                  x={COL.file.x + 10}
                  y={y}
                  width={COL.file.w - 20}
                  height="40"
                  rx="8"
                  fill={`${tone}14`}
                  stroke={highlighted ? tone : C.line}
                  strokeWidth={highlighted ? 1.8 : 1}
                />
                <rect x={COL.file.x + 10} y={y + 7} width="3" height="26" rx="1.5" fill={tone} />
                <text x={COL.file.x + 22} y={y + 16} fill={C.paper} fontSize="11.5" fontWeight="600">
                  LOAD[{load.index}]
                  <tspan fill={tone} fontFamily={MONO}>
                    {' '}
                    {load.perms}
                  </tspan>
                </text>
                <text x={COL.file.x + 22} y={y + 31} fill={C.muted} fontSize="9.5" fontFamily={MONO}>
                  off {hexPad(load.offset)} · filesz {hexPad(load.filesz)}
                </text>
                {highlighted && (
                  <circle cx={COL.file.x + COL.file.w - 22} cy={y + 12} r="3" fill={tone} />
                )}
              </g>
            );
          })}

          {interpHeader && (
            <g>
              <rect
                x={COL.file.x + 10}
                y={interpRowY}
                width={COL.file.w - 20}
                height="40"
                rx="8"
                fill={`${C.dyn}14`}
                stroke={snapshot.fileFocus === 'interp' || active.has('interp') ? C.dyn : C.line}
                strokeWidth={snapshot.fileFocus === 'interp' || active.has('interp') ? 1.8 : 1}
              />
              <rect x={COL.file.x + 10} y={interpRowY + 7} width="3" height="26" rx="1.5" fill={C.dyn} />
              <text x={COL.file.x + 22} y={interpRowY + 16} fill={C.paper} fontSize="11.5" fontWeight="600">
                PT_INTERP
              </text>
              <text x={COL.file.x + 22} y={interpRowY + 31} fill={C.muted} fontSize="9.5" fontFamily={MONO}>
                {interpHeader.valueText ?? '未找到'}
              </text>
            </g>
          )}

          <text x={COL.file.x + 14} y="618" fill={C.muted} fontSize="9.5">
            文件本体只读；内核按程序头把段“搬”进右侧地址空间。
          </text>
        </g>

        {/* ---------- Column B: virtual address space ---------- */}
        <g>
          {visibleMappings.length === 0 && (
            <g>
              <rect
                x={COL.va.x + 10}
                y="84"
                width={COL.va.w - 20}
                height="62"
                rx="10"
                fill="none"
                stroke={C.lineStrong}
                strokeDasharray="5 5"
              />
              <text x={COL.va.x + COL.va.w / 2} y="110" fill={C.muted} fontSize="11.5" textAnchor="middle">
                尚未建立任何 VMA
              </text>
              <text x={COL.va.x + COL.va.w / 2} y="128" fill={C.muted} fontSize="10" textAnchor="middle">
                继续下一步：内核按 PT_LOAD 逐个 mmap
              </text>
            </g>
          )}

          {visibleMappings.map((mapping) => {
            const y = vaRowY.get(mapping.id)!;
            const tone = mappingTone(mapping);
            const isActive = active.has(mapping.id);
            const isSelected = selectedMappingId === mapping.id;
            const stroke = isActive ? tone : isSelected ? C.paper : C.line;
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
                {(isActive || isSelected) && (
                  <rect
                    x={COL.va.x + 8}
                    y={y - 3}
                    width={COL.va.w - 16}
                    height={vaRowH + 6}
                    rx="10"
                    fill={`${tone}22`}
                  />
                )}
                <rect
                  x={COL.va.x + 12}
                  y={y}
                  width={COL.va.w - 24}
                  height={vaRowH}
                  rx="9"
                  fill={`${tone}16`}
                  stroke={stroke}
                  strokeWidth={isActive || isSelected ? 1.8 : 1}
                />
                <rect x={COL.va.x + 12} y={y + 8} width="3" height={vaRowH - 16} rx="1.5" fill={tone} />
                <text x={COL.va.x + 24} y={y + 17} fill={C.paper} fontSize="11.5" fontWeight="600">
                  {mapping.shortLabel}
                  <tspan fill={C.muted} fontWeight="400" fontSize="10">
                    {' '}
                    · {mapping.kind === 'load' ? `LOAD[${mapping.segmentIndex}]` : mapping.label}
                  </tspan>
                </text>
                <text x={COL.va.x + COL.va.w - 24} y={y + 17} fill={tone} fontSize="11" fontWeight="700" textAnchor="end" fontFamily={MONO}>
                  {mapping.perms}
                </text>
                <text x={COL.va.x + 24} y={y + 34} fill={C.paper} fillOpacity="0.78" fontSize="9.8" fontFamily={MONO}>
                  {hexPad(mapping.start, 12)}–{hexPad(mapping.end, 12)}
                  <tspan fill={C.muted}>
                    {' '}
                    · {Number((mapping.end - mapping.start) / PAGE_SIZE)} 页
                  </tspan>
                </text>
              </g>
            );
          })}

          {visibleMappings.length > 0 && (
            <text x={COL.va.x + 14} y="618" fill={C.muted} fontSize="9.5">
              {snapshot.aslr ? `ASLR 开 · 种子 #${snapshot.seed}` : 'ASLR 关闭 · 固定教学基址'}
              {' · '}
              {layout.isEtDyn ? 'ET_DYN 有 load_bias' : 'ET_EXEC：load_bias = 0'}
            </text>
          )}
        </g>

        {/* ---------- Column C: MMU / page table / TLB ---------- */}
        <g>
          <rect
            x={COL.mmu.x + 10}
            y="76"
            width={COL.mmu.w - 20}
            height="34"
            rx="8"
            fill={C.surface2}
            stroke={C.lineStrong}
          />
          <text x={COL.mmu.x + 20} y="90" fill={C.paper} fontSize="11" fontWeight="600">
            CR3 <tspan fontFamily={MONO} fill={C.dyn}>{hexPad(pageState.root.physBase)}</tspan>
          </text>
          <text x={COL.mmu.x + 20} y="103" fill={C.muted} fontSize="9.5">
            页表根物理地址（教学）· 当前根表 {pageState.root.entries.length} 个 PML4 项
          </text>

          {(['PML4', 'PDPT', 'PD', 'PT'] as const).map((level, index) => {
            const y = 120 + index * 44;
            const step = walkSteps?.[index];
            const entry = step?.entry;
            const failed = step?.failedHere;
            const skipped = step?.skipped || !step;
            const present = Boolean(entry) && !skipped;
            const tone = failed ? C.danger : present ? C.code : C.muted;
            let valueText = '—';
            if (!step) valueText = '尚无走查';
            else if (step.skipped) valueText = '跳过（上层缺失）';
            else if (!entry) valueText = '✗ 表项不存在（P=0）';
            else if (entry.kind === 'branch') valueText = `→ 表 ${hexPad(entry.child.physBase)}`;
            else valueText = `→ 帧 #${entry.frameIndex} · ${hexPad(entry.physBase)}`;

            return (
              <g key={level} data-2d-walk={level}>
                <rect
                  x={COL.mmu.x + 10}
                  y={y}
                  width={COL.mmu.w - 20}
                  height="38"
                  rx="8"
                  fill={failed ? `${C.danger}18` : present ? `${tone}10` : C.surface2}
                  stroke={failed ? C.danger : present ? C.lineStrong : C.line}
                  strokeWidth={failed ? 1.6 : 1}
                />
                <text x={COL.mmu.x + 20} y={y + 15} fill={tone} fontSize="11" fontWeight="700">
                  {level}
                  {step && !step.skipped ? (
                    <tspan fill={C.muted} fontWeight="400" fontSize="9.5" fontFamily={MONO}>
                      {' '}
                      [{step.entryIndex}] bits {step.bits}
                    </tspan>
                  ) : null}
                </text>
                <text x={COL.mmu.x + 20} y={y + 30} fill={present || failed ? C.paper : C.muted} fontSize="9.8" fontFamily={MONO}>
                  {step && !step.skipped
                    ? `${valueText} · 表 ${hexPad(step.tablePhysBase)}`
                    : valueText}
                </text>
              </g>
            );
          })}

          <rect
            x={COL.mmu.x + 10}
            y="300"
            width={COL.mmu.w - 20}
            height="34"
            rx="8"
            fill={snapshot.trace ? `${traceInfo.tone}16` : C.surface2}
            stroke={snapshot.trace ? `${traceInfo.tone}88` : C.line}
          />
          <text x={COL.mmu.x + 20} y="315" fill={traceInfo.tone} fontSize="10.5" fontWeight="600">
            {traceInfo.text}
          </text>
          <text x={COL.mmu.x + 20} y="328" fill={C.muted} fontSize="9.3" fontFamily={MONO}>
            {walk
              ? walk.present
                ? `VPN ${hexPad(walk.vpn)} → 帧 #${walk.frameIndex}`
                : `VPN ${hexPad(walk.vpn)} · 缺在 ${walk.failedAt ?? 'PT'}`
              : `VPN ${hexPad(layout.entry.va >> 12n)} · 尚未走查`}
          </text>

          <text x={COL.mmu.x + 14} y="354" fill={C.paper} fontSize="11" fontWeight="600">
            TLB
            <tspan fill={C.muted} fontWeight="400" fontSize="9.5">
              {' '}
              · 统一 8 项（教学简化）
            </tspan>
          </text>
          {pageState.tlb.length === 0 ? (
            <g>
              <rect
                x={COL.mmu.x + 10}
                y="362"
                width={COL.mmu.w - 20}
                height="44"
                rx="8"
                fill="none"
                stroke={C.lineStrong}
                strokeDasharray="4 4"
              />
              <text x={COL.mmu.x + 20} y="380" fill={C.muted} fontSize="10">
                TLB 为空
              </text>
              <text x={COL.mmu.x + 20} y="395" fill={C.muted} fontSize="9.3">
                execve 切换地址空间后 TLB 被清空
              </text>
            </g>
          ) : (
            pageState.tlb.slice(-4).map((entry, index) => {
              const y = 362 + index * 34;
              const isTouched =
                snapshot.trace?.pageVa !== undefined && snapshot.trace.pageVa === entry.pageVa;
              return (
                <g key={entry.pageVa.toString()}>
                  <rect
                    x={COL.mmu.x + 10}
                    y={y}
                    width={COL.mmu.w - 20}
                    height="28"
                    rx="7"
                    fill={isTouched ? `${C.code}18` : C.surface2}
                    stroke={isTouched ? C.code : C.line}
                  />
                  <text x={COL.mmu.x + 18} y={y + 18} fill={C.paper} fontSize="9.8" fontFamily={MONO}>
                    VPN {hexPad(entry.pageVa >> 12n)}
                    <tspan fill={C.code}> → 帧 #{entry.frameIndex}</tspan>
                  </text>
                  <text x={COL.mmu.x + COL.mmu.w - 18} y={y + 18} fill={C.muted} fontSize="9.5" textAnchor="end" fontFamily={MONO}>
                    {ptePerms(entry.flags)} · 用 {entry.uses} 次
                  </text>
                </g>
              );
            })
          )}
          {pageState.tlb.length > 4 && (
            <text x={COL.mmu.x + 14} y="506" fill={C.muted} fontSize="9.5">
              … 共 {pageState.tlb.length} 项（时间线阶段最多 1 项）
            </text>
          )}
          <text x={COL.mmu.x + 14} y="618" fill={C.muted} fontSize="9.5">
            页表项、物理帧号、TLB 命中与缺页处理均为教学模拟。
          </text>
        </g>

        {/* ---------- Column D: physical frames & CPU ---------- */}
        <g>
          <text x={COL.phys.x + 12} y="74" fill={C.muted} fontSize="9.8">
            已分配物理帧（{pageState.frames.length}）· 帧号从 0 开始
          </text>
          {pageState.frames.length === 0 && (
            <g>
              <rect
                x={COL.phys.x + 10}
                y="82"
                width={COL.phys.w - 20}
                height="46"
                rx="8"
                fill="none"
                stroke={C.lineStrong}
                strokeDasharray="4 4"
              />
              <text x={COL.phys.x + 20} y="102" fill={C.muted} fontSize="10">
                尚未分配物理帧
              </text>
              <text x={COL.phys.x + 20} y="118" fill={C.muted} fontSize="9.3">
                缺页处理或内核写入栈页后才会出现帧
              </text>
            </g>
          )}
          {pageState.frames.map((frame) => {
            const y = frameY.get(frame.index)!;
            const highlighted = traceFrameIndex === frame.index;
            const tone =
              frame.source === 'stack' ? C.bss : frame.source === 'file' ? C.code : C.rodata;
            return (
              <g key={frame.index} data-2d-frame={frame.index}>
                <rect
                  x={COL.phys.x + 10}
                  y={y}
                  width={COL.phys.w - 20}
                  height={frameRowH}
                  rx="8"
                  fill={highlighted ? `${tone}24` : `${tone}10`}
                  stroke={highlighted ? tone : C.line}
                  strokeWidth={highlighted ? 1.8 : 1}
                />
                <text x={COL.phys.x + 20} y={y + 16} fill={C.paper} fontSize="11" fontWeight="600">
                  帧 #{frame.index}
                  <tspan fill={C.muted} fontWeight="400" fontSize="9.8" fontFamily={MONO}>
                    {' '}
                    {hexPad(frame.physBase, 12)}
                  </tspan>
                </text>
                <text x={COL.phys.x + 20} y={y + 31} fill={C.muted} fontSize="9.4">
                  {frame.label.length > 26 ? `${frame.label.slice(0, 25)}…` : frame.label}
                </text>
                <text x={COL.phys.x + COL.phys.w - 20} y={y + 17} fill={tone} fontSize="9.8" textAnchor="end" fontFamily={MONO}>
                  {ptePerms(frame.flags)}
                </text>
              </g>
            );
          })}

          <rect
            x={COL.phys.x + 10}
            y={cpuY}
            width={COL.phys.w - 20}
            height="196"
            rx="10"
            fill={C.surface2}
            stroke={registers.ready ? C.data : C.line}
            strokeWidth={registers.ready ? 1.3 : 1}
          />
          <text x={COL.phys.x + 20} y={cpuY + 19} fill={C.data} fontSize="11.5" fontWeight="700">
            CPU 寄存器
          </text>
          {!registers.ready ? (
            <text x={COL.phys.x + 20} y={cpuY + 42} fill={C.muted} fontSize="10">
              尚未设置寄存器（还在校验 / 映射 / 建栈阶段）
            </text>
          ) : (
            <g fontFamily={MONO}>
              {[
                { label: 'rip', value: registers.rip, note: registers.ripLabel },
                { label: 'rsp', value: registers.rsp, note: '指向 argc（16 字节对齐）' },
                { label: 'rdx', value: registers.rdx, note: registers.rdxLabel },
              ].map((row, index) => (
                <g key={row.label}>
                  <text x={COL.phys.x + 20} y={cpuY + 40 + index * 30} fill={C.muted} fontSize="10.5">
                    {row.label}
                  </text>
                  <text x={COL.phys.x + 48} y={cpuY + 40 + index * 30} fill={C.paper} fontSize="11" fontWeight="600">
                    {hexPad(row.value, 12)}
                  </text>
                  <text x={COL.phys.x + 20} y={cpuY + 54 + index * 30} fill={C.muted} fontSize="9.2">
                    {row.note}
                  </text>
                </g>
              ))}
            </g>
          )}
          <text x={COL.phys.x + 20} y={cpuY + 138} fill={C.muted} fontSize="9.6">
            缺页次数：<tspan fill={snapshot.faults > 0 ? C.danger : C.paper}>{snapshot.faults}</tspan>
            {' · '}TLB：{pageState.tlb.length} 项
            {interpHeader && registers.rip === layout.interp?.entrySim ? (
              <tspan fill={C.dyn}> · 位于解释器入口</tspan>
            ) : null}
          </text>
          {currentInstr && (snapshot.trace?.kind === 'tlb-fill' || snapshot.trace?.kind === 'tlb-hit') ? (
            <text x={COL.phys.x + 20} y={cpuY + 160} fill={C.code} fontSize="9.8" fontFamily={MONO}>
              真实指令 {hexPad(currentInstr.address)}: {currentInstr.bytesHex} {currentInstr.mnemonic}
            </text>
          ) : (
            <text x={COL.phys.x + 20} y={cpuY + 160} fill={C.muted} fontSize="9.6">
              真实入口 {hexPad(layout.realEntry)} · 解释器入口偏移为教学示意
            </text>
          )}
          <text x={COL.phys.x + 20} y={cpuY + 178} fill={C.muted} fontSize="9.3">
            {interpHeader
              ? `解释器入口 = AT_BASE + ${hexPad(INTERP_SIM_ENTRY_OFFSET)}（示意）`
              : '静态程序：内核直接跳到 e_entry'}
          </text>
        </g>

        {/* ---------- Connectors ---------- */}
        {highlightFileY !== undefined && highlightVaY !== undefined && (
          <path
            d={`M ${COL.file.x + COL.file.w - 6} ${highlightFileY + 20} C 282 ${highlightFileY + 20}, 272 ${highlightVaY + 22}, ${COL.va.x + 8} ${highlightVaY + 22}`}
            fill="none"
            stroke={C.code}
            strokeOpacity="0.8"
            strokeWidth="1.6"
            className="flow-line"
          />
        )}
        {hasWalk && (
          <>
            <path
              d={`M ${COL.va.x + COL.va.w - 6} ${vaToMmuY} C 592 ${vaToMmuY}, 588 ${mmuPml4Y}, ${COL.mmu.x + 6} ${mmuPml4Y}`}
              fill="none"
              stroke={trace?.kind === 'tlb-hit' ? C.lineStrong : C.dyn}
              strokeOpacity={trace?.kind === 'tlb-hit' ? 0.45 : 0.85}
              strokeWidth="1.6"
              strokeDasharray={trace?.kind === 'tlb-hit' ? '4 5' : undefined}
              className={trace?.kind === 'tlb-hit' ? undefined : 'flow-line'}
            />
          </>
        )}
        {hitFrameY !== undefined && (
          <path
            d={`M ${COL.mmu.x + COL.mmu.w - 6} 318 C 880 318, 878 ${hitFrameY + 20}, ${COL.phys.x + 6} ${hitFrameY + 20}`}
            fill="none"
            stroke={C.rodata}
            strokeOpacity="0.85"
            strokeWidth="1.6"
            className="flow-line"
          />
        )}
        </svg>
      </div>
    </div>
  );
}
