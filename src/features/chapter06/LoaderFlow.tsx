import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw, Shuffle } from 'lucide-react';
import { hexPad } from '../../lib/format';
import { MemoryTheater } from './MemoryTheater';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';
import {
  formatMapsLine,
  type AuxvSource,
  type LoaderSnapshot,
  type TimelineResult,
} from './loaderModel';
import type { LoaderArtifactSpec, LoaderData } from './useLoaderData';

type Props = {
  data: LoaderData;
  current: LoaderArtifactSpec;
  timeline: TimelineResult;
  aslr: boolean;
  seed: number;
  onSelectArtifact: (id: string) => void;
  onToggleAslr: () => void;
  onReseed: () => void;
};

const AUXV_SOURCE_META: Record<AuxvSource, { label: string; className: string }> = {
  real: { label: '真实 ELF', className: 'border-rodata/35 bg-rodata/10 text-rodata' },
  reference: { label: '参考实现', className: 'border-code/35 bg-code/10 text-code' },
  sim: { label: '教学模拟', className: 'border-data/35 bg-data/10 text-data' },
};

export function LoaderFlow({
  data,
  current,
  timeline,
  aslr,
  seed,
  onSelectArtifact,
  onToggleAslr,
  onReseed,
}: Props) {
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selectedMappingId, setSelectedMappingId] = useState<string | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  const layout = timeline.layout;
  const lastStepIndex = timeline.steps.length - 1;
  const safeStepIndex = Math.min(stepIndex, lastStepIndex);
  const step = timeline.steps[safeStepIndex];
  const snapshot = step.snapshot;

  useEffect(() => {
    setStepIndex(0);
    setPlaying(false);
    setSelectedMappingId(null);
  }, [current.id]);

  const mappingIds = useMemo(() => new Set(layout.mappings.map((mapping) => mapping.id)), [layout]);
  const effectiveMappingId =
    selectedMappingId && mappingIds.has(selectedMappingId)
      ? selectedMappingId
      : layout.entry.mappingId;

  useEffect(() => {
    if (!playing) return;
    if (reducedMotion) {
      setPlaying(false);
      return;
    }
    if (safeStepIndex >= lastStepIndex) {
      setPlaying(false);
      return;
    }
    const timer = window.setInterval(() => {
      setStepIndex((previous) => Math.min(previous + 1, lastStepIndex));
    }, 1600);
    return () => window.clearInterval(timer);
  }, [playing, reducedMotion, safeStepIndex, lastStepIndex]);

  const stopAndSetStep = (index: number) => {
    setPlaying(false);
    setStepIndex(Math.max(0, Math.min(index, lastStepIndex)));
  };

  const togglePlay = () => {
    if (reducedMotion) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (safeStepIndex >= lastStepIndex) setStepIndex(0);
    setPlaying(true);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null;
    if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      stopAndSetStep(safeStepIndex + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      stopAndSetStep(safeStepIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      stopAndSetStep(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      stopAndSetStep(lastStepIndex);
    }
  };

  return (
    <section
      className="panel overflow-hidden"
      aria-label="装载时间线与内存剧场"
      data-testid="loader-timeline"
      onKeyDown={handleKeyDown}
    >
      <div className="border-b border-line/70 bg-surface-2/60 px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">02 · Loading timeline & memory theater</p>
            <h2 className="mt-1.5 text-lg font-semibold leading-snug text-paper">
              跟着 {current.label} 装载：从 ELF 到第一次取指
            </h2>
            <p className="mt-1.5 max-w-3xl text-[12.5px] leading-6 text-muted">
              按 execve 的真实步骤逐步查看：校验 ELF 头与程序头表 → 决定 load_bias → 逐 PT_LOAD 映射
              → PT_INTERP / 初始栈与 auxv → 第一次取指缺页 → 页表走查与 TLB
              回填。程序头、权限、e_entry 与入口指令字节来自真实
              ELF；load_bias、栈地址、页表、物理帧与 TLB 为教学模拟。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mono-chip" data-testid="step-counter">
              步骤 {safeStepIndex + 1} / {timeline.steps.length}
            </span>
            <span className="mono-chip">
              {layout.elfTypeName} · load_bias {hexPad(layout.loadBias, 12)}
            </span>
          </div>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <button
            type="button"
            data-testid="step-prev"
            disabled={safeStepIndex === 0}
            onClick={() => stopAndSetStep(safeStepIndex - 1)}
            className="inline-flex items-center gap-1 rounded-xl border border-line bg-ink/50 px-3 py-1.5 text-[12px] text-paper transition-colors hover:border-code/40 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            上一步
          </button>
          <button
            type="button"
            data-testid="step-next"
            disabled={safeStepIndex === lastStepIndex}
            onClick={() => stopAndSetStep(safeStepIndex + 1)}
            className="inline-flex items-center gap-1 rounded-xl border border-code/45 bg-code/10 px-3 py-1.5 text-[12px] font-medium text-code transition-colors hover:bg-code/15 disabled:cursor-not-allowed disabled:opacity-40"
          >
            下一步
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
          <button
            type="button"
            data-testid="step-play"
            disabled={reducedMotion}
            onClick={togglePlay}
            title={reducedMotion ? '已开启减少动效，禁用自动播放' : '自动播放（约 1.6 秒 / 步）'}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-ink/50 px-3 py-1.5 text-[12px] text-paper transition-colors hover:border-data/40 hover:text-data disabled:cursor-not-allowed disabled:opacity-40"
          >
            {playing ? (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {playing ? '暂停' : '播放'}
          </button>
          <button
            type="button"
            data-testid="step-reset"
            onClick={() => {
              setPlaying(false);
              setStepIndex(0);
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-ink/50 px-3 py-1.5 text-[12px] text-muted transition-colors hover:border-line-strong hover:text-paper"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            重置
          </button>
          <span className="ml-auto hidden font-mono text-[10px] text-muted sm:inline">
            ← / → 切换步骤{reducedMotion ? ' · 已遵循减少动效' : ''}
          </span>
        </div>

        <div className="mt-3 flex flex-wrap gap-1.5" role="group" aria-label="时间线步骤">
          {timeline.steps.map((item, index) => (
            <button
              key={item.id}
              type="button"
              data-testid={`step-dot-${index}`}
              aria-label={`跳到步骤 ${index + 1}：${item.title}`}
              aria-current={index === safeStepIndex ? 'step' : undefined}
              title={`${index + 1}. ${item.phaseLabel} · ${item.title}`}
              onClick={() => stopAndSetStep(index)}
              className={clsx(
                'inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[10.5px] transition-colors',
                index === safeStepIndex
                  ? 'border-code/60 bg-code/15 text-code'
                  : index < safeStepIndex
                    ? 'border-line-strong bg-surface-2 text-paper/75 hover:text-paper'
                    : 'border-line bg-ink/50 text-muted hover:text-paper',
              )}
            >
              <span className="font-mono">{index + 1}</span>
              <span className="hidden xl:inline">{item.phaseLabel}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        <div
          className="rounded-xl border border-line/70 bg-ink/45 p-3.5"
          data-testid="sample-controls"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">
              样本与 ASLR
            </p>
            <span className="font-mono text-[10px] text-muted">
              {data.specs.length} 个真实 ELF · tiny 主路径 / hello 动态对照
            </span>
          </div>

          <div className="mt-2.5 grid gap-2 sm:grid-cols-2" role="group" aria-label="选择真实 ELF">
            {data.specs.map((spec) => {
              const active = spec.id === current.id;
              const loadCount = spec.elf.programHeaders.filter(
                (program) => program.type === 1,
              ).length;
              const typeLabel =
                spec.elf.header.type === 3
                  ? 'ET_DYN'
                  : spec.elf.header.type === 2
                    ? 'ET_EXEC'
                    : 'ET_?';
              return (
                <button
                  key={spec.id}
                  type="button"
                  data-testid={`artifact-${spec.id}`}
                  aria-pressed={active}
                  onClick={() => onSelectArtifact(spec.id)}
                  className={clsx(
                    'min-w-0 rounded-xl border px-3 py-2.5 text-left transition-colors',
                    active
                      ? 'border-code/55 bg-code/10'
                      : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
                  )}
                >
                  <span className="flex items-center justify-between gap-2">
                    <span
                      className={clsx(
                        'font-mono text-[12.5px] font-semibold',
                        active ? 'text-code' : 'text-paper',
                      )}
                    >
                      {spec.label}
                    </span>
                    <span className="font-mono text-[9.5px] text-muted">{typeLabel}</span>
                  </span>
                  <span className="mt-1 block text-[11px] leading-4 text-muted">{spec.blurb}</span>
                  <span className="mt-1.5 block font-mono text-[10px] text-muted/80">
                    {loadCount} PT_LOAD · {spec.loader.interp ? 'PT_INTERP' : '无解释器'}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              role="switch"
              aria-checked={aslr}
              data-testid="aslr-toggle"
              onClick={onToggleAslr}
              className={clsx(
                'inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[12px] font-medium transition-colors',
                aslr
                  ? 'border-code/45 bg-code/10 text-code'
                  : 'border-line bg-ink/50 text-muted hover:text-paper',
              )}
            >
              <span
                aria-hidden="true"
                className={clsx(
                  'relative h-4 w-7 rounded-full border transition-colors',
                  aslr ? 'border-code/60 bg-code/30' : 'border-line-strong bg-surface-2',
                )}
              >
                <span
                  className={clsx(
                    'absolute top-0.5 h-2.5 w-2.5 rounded-full transition-all',
                    aslr ? 'left-3.5 bg-code' : 'left-0.5 bg-muted',
                  )}
                />
              </span>
              ASLR {aslr ? '开' : '关'}
            </button>
            <button
              type="button"
              data-testid="reseed-button"
              disabled={!aslr}
              onClick={onReseed}
              className={clsx(
                'inline-flex items-center gap-1.5 rounded-xl border border-line bg-ink/50 px-3 py-1.5 text-[12px] transition-colors',
                aslr
                  ? 'text-paper hover:border-code/40 hover:text-code'
                  : 'cursor-not-allowed text-muted/50',
              )}
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              重新随机基址
            </button>
            <span className="mono-chip" data-testid="seed-chip">
              种子 #{seed}
            </span>
            <span className="text-[11.5px] leading-5 text-muted">
              {aslr
                ? 'ASLR 开：ET_DYN 的 load_bias、解释器基址、栈顶与 vDSO 随种子变化；ET_EXEC 主程序仍固定。'
                : 'ASLR 关：使用固定教学基址（PIE_FIXED_BASE / STACK_FIXED_TOP 等常量，不是内核精确地址）。'}
            </span>
          </div>
        </div>

        <div
          className="min-h-[300px] rounded-xl border border-code/25 bg-code/[0.06] px-3.5 py-3 sm:min-h-[236px] md:min-h-[216px] xl:min-h-[190px]"
          data-testid="step-card"
        >
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-md border border-data/35 bg-data/10 px-2 py-0.5 font-mono text-[10px] text-data">
              {step.phaseLabel}
            </span>
            <h3
              className="text-[15px] font-semibold leading-snug text-paper"
              data-testid="step-title"
            >
              {step.title}
            </h3>
          </div>
          <p
            className="mt-2 max-w-5xl text-[12.5px] leading-6 text-paper/85"
            data-testid="step-caption"
          >
            {step.caption}
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[9.5px] uppercase tracking-wider text-muted">
              真实依据
            </span>
            {step.realRefs.map((reference) => (
              <span
                key={reference}
                className="rounded border border-line/80 bg-ink/50 px-1.5 py-0.5 font-mono text-[9.5px] text-muted"
              >
                {reference}
              </span>
            ))}
          </div>
        </div>

        <MemoryTheater
          snapshot={snapshot}
          selectedMappingId={effectiveMappingId}
          onSelectMapping={setSelectedMappingId}
          animate={playing && !reducedMotion}
        />
      </div>

      <div className="grid gap-4 border-t border-line/70 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <MapsTable
          snapshot={snapshot}
          selectedMappingId={effectiveMappingId}
          onSelectMapping={setSelectedMappingId}
        />
        <RegistersCard snapshot={snapshot} />
      </div>

      <div className="grid gap-3 border-t border-line/70 px-4 py-4 sm:px-5 lg:grid-cols-2">
        <ProgramHeadersDetails snapshot={snapshot} />
        <StackAuxvDetails snapshot={snapshot} />
      </div>
    </section>
  );
}

function MapsTable({
  snapshot,
  selectedMappingId,
  onSelectMapping,
}: {
  snapshot: LoaderSnapshot;
  selectedMappingId: string | null;
  onSelectMapping: (id: string) => void;
}) {
  const { layout, mappedIds } = snapshot;
  const visible = layout.mappings.filter((mapping) => mappedIds.includes(mapping.id));
  return (
    <div className="min-w-0" data-testid="maps-table">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-paper">/proc/&lt;pid&gt;/maps 风格视图</h3>
        <span className="font-mono text-[10px] text-muted">当前步骤已建立的 VMA · 点击行聚焦</span>
      </div>
      <div className="mt-2 overflow-x-auto rounded-xl border border-line/70 bg-ink/45">
        <div className="min-w-[560px] font-mono text-[10px]">
          <div className="grid grid-cols-[minmax(170px,1.25fr)_46px_62px_minmax(140px,1fr)] gap-2 border-b border-line/60 bg-surface-2/70 px-3 py-1.5 text-[9.5px] uppercase tracking-wider text-muted">
            <span>地址范围</span>
            <span>权限</span>
            <span>偏移</span>
            <span>路径 / 说明</span>
          </div>
          {visible.length === 0 ? (
            <p className="px-3 py-3 text-muted">尚无映射（继续下一步）</p>
          ) : (
            visible.map((mapping) => {
              const selected = selectedMappingId === mapping.id;
              return (
                <button
                  key={mapping.id}
                  type="button"
                  data-testid={`map-row-${mapping.id}`}
                  aria-pressed={selected}
                  onClick={() => onSelectMapping(mapping.id)}
                  className={clsx(
                    'grid w-full grid-cols-[minmax(170px,1.25fr)_46px_62px_minmax(140px,1fr)] items-center gap-2 border-b border-line/35 px-3 py-1.5 text-left transition-colors last:border-b-0',
                    selected ? 'bg-code/10' : 'hover:bg-surface-2/50',
                  )}
                >
                  <span className={selected ? 'text-code' : 'text-paper/85'}>
                    {hexPad(mapping.start, 12)}-{hexPad(mapping.end, 12)}
                  </span>
                  <span
                    className={clsx(
                      mapping.severity === 'rwx'
                        ? 'text-danger'
                        : mapping.perms.includes('w')
                          ? 'text-data'
                          : mapping.perms.includes('x')
                            ? 'text-code'
                            : 'text-rodata',
                    )}
                  >
                    {mapping.perms}
                  </span>
                  <span className="text-muted">{hexPad(mapping.offset)}</span>
                  <span className="truncate text-muted" title={formatMapsLine(mapping)}>
                    {mapping.filePath}
                    {mapping.kind === 'load'
                      ? ` (${mapping.shortLabel})`
                      : mapping.simulated
                        ? '（示意）'
                        : ''}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
      <p className="mt-1.5 text-[11px] leading-5 text-muted">
        权限来自真实 PF_R/W/X；堆（heap）在 execve 阶段尚未创建。解释器、栈、vDSO
        的地址与大小为教学模拟。
      </p>
    </div>
  );
}

function RegistersCard({ snapshot }: { snapshot: LoaderSnapshot }) {
  const { registers, layout, pageState, faults } = snapshot;
  const atEntry = layout.auxv.find((entry) => entry.name === 'AT_ENTRY')?.value ?? 0n;
  return (
    <div data-testid="registers" className="min-w-0">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-paper">寄存器与当前快照</h3>
        <span className="font-mono text-[10px] text-muted">{layout.path}</span>
      </div>
      <div className="mt-2 rounded-xl border border-line/70 bg-ink/45 p-3">
        {registers.ready ? (
          <dl className="space-y-2 font-mono text-[11px]">
            {[
              { label: 'rip', value: registers.rip, note: registers.ripLabel },
              { label: 'rsp', value: registers.rsp, note: '指向 argc（16 字节对齐）' },
              { label: 'rdx', value: registers.rdx, note: registers.rdxLabel },
            ].map((row) => (
              <div key={row.label} className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <dt className="w-8 shrink-0 text-muted">{row.label}</dt>
                <dd className="text-paper">{hexPad(row.value, 12)}</dd>
                <dd className="text-[10px] text-muted">{row.note}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <p className="text-[12px] leading-5 text-muted">
            寄存器尚未设置：内核还在校验 ELF、映射段或建立初始栈。
          </p>
        )}
        <div className="mt-3 grid gap-1.5 border-t border-line/50 pt-2.5 font-mono text-[10.5px] text-muted sm:grid-cols-2">
          <span>
            cr3 = <span className="text-dyn">{hexPad(pageState.root.physBase)}</span>（教学）
          </span>
          <span>
            缺页次数 = <span className={faults > 0 ? 'text-danger' : 'text-paper'}>{faults}</span>
          </span>
          <span>
            TLB 条目 = <span className="text-rodata">{pageState.tlb.length}</span>
          </span>
          <span>
            物理帧 = <span className="text-data">{pageState.frames.length}</span>
          </span>
          <span>
            AT_ENTRY = <span className="text-paper">{hexPad(atEntry, 12)}</span>
          </span>
          <span>
            运行时入口 = <span className="text-paper">{hexPad(layout.entry.va, 12)}</span>
          </span>
        </div>
      </div>
    </div>
  );
}

function ProgramHeadersDetails({ snapshot }: { snapshot: LoaderSnapshot }) {
  const { layout } = snapshot;
  return (
    <details
      className="min-w-0 rounded-xl border border-line/70 bg-ink/45"
      data-testid="loader-program-headers"
    >
      <summary className="cursor-pointer select-none px-3.5 py-2.5 text-[12px] font-medium text-paper marker:text-code">
        程序头表 · 真实 readelf -l（{layout.programHeaders.length} 项，点击展开）
      </summary>
      <div className="border-t border-line/60 p-3">
        <div className="overflow-x-auto rounded-lg border border-line/60">
          <table className="w-full min-w-[680px] border-collapse text-left font-mono text-[10px]">
            <thead className="bg-surface-2/70 text-[9px] uppercase tracking-wider text-muted">
              <tr>
                <th className="px-2.5 py-2 font-medium">#</th>
                <th className="px-2.5 py-2 font-medium">类型</th>
                <th className="px-2.5 py-2 font-medium">p_offset</th>
                <th className="px-2.5 py-2 font-medium">p_vaddr</th>
                <th className="px-2.5 py-2 font-medium">p_filesz</th>
                <th className="px-2.5 py-2 font-medium">p_memsz</th>
                <th className="px-2.5 py-2 font-medium">权限</th>
                <th className="px-2.5 py-2 font-medium">p_align</th>
              </tr>
            </thead>
            <tbody>
              {layout.programHeaders.map((header) => (
                <tr
                  key={header.index}
                  data-testid={`loader-ph-row-${header.index}`}
                  className="border-t border-line/35"
                >
                  <td className="px-2.5 py-1.5 text-muted">{header.index}</td>
                  <td
                    className={clsx(
                      'whitespace-nowrap px-2.5 py-1.5 font-semibold',
                      header.role === 'load'
                        ? 'text-data'
                        : header.role === 'interp'
                          ? 'text-dyn'
                          : 'text-paper/85',
                    )}
                  >
                    {header.typeName}
                  </td>
                  <td className="px-2.5 py-1.5 text-paper/85">{hexPad(header.offset)}</td>
                  <td className="px-2.5 py-1.5 text-paper/85">{hexPad(header.vaddr)}</td>
                  <td className="px-2.5 py-1.5 text-paper/85">{hexPad(header.filesz)}</td>
                  <td className="px-2.5 py-1.5 text-paper/85">{hexPad(header.memsz)}</td>
                  <td
                    className={clsx(
                      'whitespace-nowrap px-2.5 py-1.5',
                      header.role === 'load' && (header.flags & 7) === 7
                        ? 'text-danger'
                        : header.flags & 1
                          ? 'text-code'
                          : header.flags & 2
                            ? 'text-data'
                            : 'text-rodata',
                    )}
                  >
                    {header.perms}
                  </td>
                  <td className="px-2.5 py-1.5 text-muted">{hexPad(header.align)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11px] leading-5 text-muted">
          p_offset / p_vaddr / p_filesz / p_memsz / p_flags / p_align 均来自真实 ELF
          {layout.interp ? `；PT_INTERP = ${layout.interp.path}` : '；无 PT_INTERP'}
          。内核映射时按当前 load_bias {hexPad(layout.loadBias, 12)} 换算运行时 VA（教学模拟）。
        </p>
      </div>
    </details>
  );
}

function StackAuxvDetails({ snapshot }: { snapshot: LoaderSnapshot }) {
  const { layout } = snapshot;
  const { stack, auxv } = layout;
  const atEntry = auxv.find((entry) => entry.name === 'AT_ENTRY')?.value ?? 0n;
  return (
    <details
      className="min-w-0 rounded-xl border border-line/70 bg-ink/45"
      data-testid="loader-stack-auxv"
    >
      <summary className="cursor-pointer select-none px-3.5 py-2.5 text-[12px] font-medium text-paper marker:text-code">
        初始栈与 auxv · 真实字段 + 教学模拟（rsp {hexPad(stack.rsp, 12)}，点击展开）
      </summary>
      <div className="space-y-3 border-t border-line/60 p-3">
        <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
          <span className="rounded border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
            stack {hexPad(stack.start, 12)}–{hexPad(stack.end, 12)}
          </span>
          <span className="rounded border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
            rsp {hexPad(stack.rsp, 12)} · 16 B 对齐 {stack.rsp % 16n === 0n ? '✓' : '✗'}
          </span>
          <span className="rounded border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
            argc {stack.argv.length} · envp {stack.envp.length}
          </span>
          <span className="rounded border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
            AT_ENTRY {hexPad(atEntry, 12)}
          </span>
        </div>

        <div className="grid gap-2 xl:grid-cols-2">
          <div className="min-w-0 overflow-auto rounded-lg border border-line/60 bg-ink/50">
            <table
              className="w-full min-w-[430px] border-collapse text-left font-mono text-[9.5px]"
              data-testid="auxv-table"
            >
              <thead className="sticky top-0 bg-surface-2/90 text-[9px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-2.5 py-1.5 font-medium">auxv</th>
                  <th className="px-2.5 py-1.5 font-medium">值</th>
                  <th className="px-2.5 py-1.5 font-medium">来源</th>
                </tr>
              </thead>
              <tbody>
                {auxv.map((entry, index) => {
                  const meta = AUXV_SOURCE_META[entry.source];
                  return (
                    <tr
                      key={`${entry.type}-${index}`}
                      className="border-t border-line/35 align-top"
                      data-auxv={entry.name}
                    >
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-paper/90">
                        {entry.type} · {entry.name}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5 text-code">
                        {entry.format === 'dec'
                          ? entry.value.toString(10)
                          : hexPad(entry.value, 12)}
                      </td>
                      <td className="whitespace-nowrap px-2.5 py-1.5">
                        <span
                          className={clsx(
                            'rounded border px-1 py-0.5 text-[8.5px]',
                            meta.className,
                          )}
                        >
                          {meta.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div
            className="max-h-[300px] min-w-0 overflow-auto rounded-lg border border-line/60 bg-ink/50 p-1.5"
            data-testid="stack-frame"
          >
            {stack.words.map((word) => (
              <div
                key={word.offset.toString()}
                className="grid grid-cols-[74px_100px_minmax(0,1fr)] gap-1.5 rounded px-1 py-[2px] font-mono text-[9.5px] leading-4"
              >
                <span className="text-muted">[rsp+{hexPad(word.offset)}]</span>
                <span
                  className={clsx(
                    word.kind === 'argc'
                      ? 'text-code'
                      : word.kind === 'argv'
                        ? 'text-rodata'
                        : word.kind === 'envp'
                          ? 'text-data'
                          : word.kind.startsWith('auxv')
                            ? 'text-bss'
                            : 'text-muted',
                  )}
                >
                  {hexPad(word.value, 16)}
                </span>
                <span className="truncate text-muted" title={word.label}>
                  {word.label}
                </span>
              </div>
            ))}
          </div>
        </div>

        <p className="text-[11px] leading-5 text-muted">
          真实 ELF 字段给出 AT_ENTRY / AT_PHENT / AT_PHNUM 与
          AT_BASE；初始栈布局、字符串地址、随机数与其余 auxv 键值按 Linux x86-64
          常见布局简化（教学模拟）。AT_PHDR 优先取真实 PT_PHDR，其次取覆盖程序头表的 PT_LOAD。
        </p>
      </div>
    </details>
  );
}
