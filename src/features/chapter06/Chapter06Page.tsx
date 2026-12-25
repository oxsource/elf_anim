import { useEffect, useMemo, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import clsx from 'clsx';
import {
  ArrowLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { ChapterHeader } from '../../app/ChapterHeader';
import {
  DemoBadge,
  ErrorPanel,
  LoadingPanel,
  RealBadge,
  SectionHeading,
} from '../../components/Feedback';
import { toSamplePackagePath } from '../../data/samples';
import { hexPad } from '../../lib/format';
import { SECTION_CATEGORY_STYLES } from '../chapter02/viewModel';
import { MemoryTheater } from './MemoryTheater';
import { PageTableLab } from './PageTableLab';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';
import {
  PAGE_SIZE,
  alignDown,
  buildLoaderLayout,
  buildLoaderTimeline,
  formatMapsLine,
  type AuxvSource,
  type LoaderLayout,
  type LoaderLoad,
  type LoaderSnapshot,
  type SectionLensEntry,
} from './loaderModel';
import { useLoaderData, type LoaderArtifactSpec, type LoaderData } from './useLoaderData';

const AUXV_SOURCE_META: Record<AuxvSource, { label: string; className: string }> = {
  real: { label: '真实 ELF', className: 'border-rodata/35 bg-rodata/10 text-rodata' },
  reference: { label: '参考实现', className: 'border-code/35 bg-code/10 text-code' },
  sim: { label: '教学模拟', className: 'border-data/35 bg-data/10 text-data' },
};

function hasDf1Pie(spec: LoaderArtifactSpec): boolean {
  const entries = spec.elf.dynamic?.entries ?? [];
  return entries.some(
    (entry) => entry.tag === 0x6ffffffb && (entry.value & 0x08000000n) !== 0n,
  );
}

export function Chapter06Page() {
  const state = useLoaderData();
  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="06"
        note="程序头、权限、e_entry、节与入口指令字节来自真实 ELF（readelf / objdump golden facts）；load_bias、栈与 auxv 地址、页表项、物理帧和 TLB 是页内教学模拟，不执行真实机器码，也不是内核源码回放。"
      />
      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取真实 ELF、程序头与入口指令字节…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <LoaderLab data={state.data} />}
      </div>
    </article>
  );
}

function LoaderLab({ data }: { data: LoaderData }) {
  const initialSpec = data.specs.find((spec) => spec.id === data.defaultId) ?? data.specs[0];
  const [artifactId, setArtifactId] = useState(initialSpec.id);
  const current = data.specs.find((spec) => spec.id === artifactId) ?? initialSpec;

  const [aslr, setAslr] = useState(true);
  const [seed, setSeed] = useState(1);
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selectedMappingId, setSelectedMappingId] = useState<string | null>(null);
  const [lensSegmentIndex, setLensSegmentIndex] = useState<number | null>(null);
  const [selectedSectionName, setSelectedSectionName] = useState<string | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  const timeline = useMemo(
    () => buildLoaderTimeline(current.loader, { aslr, seed }),
    [current, aslr, seed],
  );
  const layout = timeline.layout;
  const lastStepIndex = timeline.steps.length - 1;
  const safeStepIndex = Math.min(stepIndex, lastStepIndex);
  const step = timeline.steps[safeStepIndex];
  const snapshot = step.snapshot;

  const mappingIds = useMemo(() => new Set(layout.mappings.map((mapping) => mapping.id)), [layout]);
  const effectiveMappingId =
    selectedMappingId && mappingIds.has(selectedMappingId)
      ? selectedMappingId
      : layout.entry.mappingId;
  const effectiveLensIndex =
    lensSegmentIndex !== null && layout.loads.some((load) => load.index === lensSegmentIndex)
      ? lensSegmentIndex
      : layout.entry.loadIndex;
  const lensSegment =
    layout.loads.find((load) => load.index === effectiveLensIndex) ?? layout.loads[0];
  const selectedSection = selectedSectionName
    ? (layout.sections.find((section) => section.name === selectedSectionName) ?? null)
    : null;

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

  const selectArtifact = (id: string) => {
    if (id === current.id) return;
    setArtifactId(id);
    setStepIndex(0);
    setPlaying(false);
    setSelectedMappingId(null);
    setLensSegmentIndex(null);
    setSelectedSectionName(null);
  };

  const selectMapping = (id: string) => {
    setSelectedMappingId(id);
    if (id.startsWith('load-')) {
      setLensSegmentIndex(Number(id.slice(5)));
      setSelectedSectionName(null);
    }
  };

  const selectSegment = (index: number) => {
    setLensSegmentIndex(index);
    setSelectedMappingId(`load-${index}`);
    setSelectedSectionName(null);
  };

  const selectSection = (name: string) => {
    const section = layout.sections.find((candidate) => candidate.name === name);
    setSelectedSectionName(name);
    if (section && section.segmentIndex !== null) {
      setLensSegmentIndex(section.segmentIndex);
      setSelectedMappingId(`load-${section.segmentIndex}`);
    }
  };

  const handleTimelineKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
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

  const binutilsVersion = data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '—';

  return (
    <div className="space-y-5">
      {/* Intro + artifact selector */}
      <section className="panel overflow-hidden p-5 sm:p-6" aria-label="真实样例与模拟边界">
        <div className="flex flex-wrap items-center gap-2">
          <RealBadge>真实产物 · 程序头 / 节 / e_entry / 入口字节</RealBadge>
          <DemoBadge>教学模拟 · load_bias / 栈 / 页表 / 物理帧 / TLB</DemoBadge>
          <span className="mono-chip">参考实现 · auxv 与页表格式</span>
          <span className="mono-chip">GNU binutils {binutilsVersion}</span>
          <span className="mono-chip">x86-64 · 4 KiB 页 · 4 级分页</span>
        </div>
        <p className="mt-3 max-w-4xl text-[13px] leading-6 text-muted">
          本页直接读取 {data.specs.length} 个真实 ELF：程序头、权限、e_entry、节与入口指令字节都来自{' '}
          <span className="font-mono text-paper/85">示例工程根目录</span> 与 readelf / objdump golden
          facts。页面里的 load_bias、栈布局、auxv 地址、页表项、物理帧与 TLB 是纯函数
          <span className="text-data"> 教学模拟</span>——不在浏览器里运行 ELF、不执行机器码，也不是内核源码回放；真实内核的随机化范围、映射细节与页表管理都要复杂得多。
        </p>

        <div
          className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-5"
          role="group"
          aria-label="选择真实 ELF"
        >
          {data.specs.map((spec) => {
            const active = spec.id === current.id;
            const loadCount = spec.elf.programHeaders.filter((program) => program.type === 1).length;
            const typeLabel =
              spec.elf.header.type === 3 ? 'ET_DYN' : spec.elf.header.type === 2 ? 'ET_EXEC' : 'ET_?';
            return (
              <button
                key={spec.id}
                type="button"
                data-testid={`artifact-${spec.id}`}
                aria-pressed={active}
                onClick={() => selectArtifact(spec.id)}
                className={clsx(
                  'rounded-xl border px-3 py-2.5 text-left transition-colors',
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

        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            role="switch"
            aria-checked={aslr}
            data-testid="aslr-toggle"
            onClick={() => setAslr((value) => !value)}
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
            onClick={() => setSeed((value) => (value >= 99999 ? 1 : value + 1))}
            className={clsx(
              'inline-flex items-center gap-1.5 rounded-xl border border-line bg-ink/50 px-3 py-1.5 text-[12px] transition-colors',
              aslr ? 'text-paper hover:border-code/40 hover:text-code' : 'cursor-not-allowed text-muted/50',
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

        <details className="mt-4 rounded-xl border border-line/70 bg-ink/45">
          <summary className="cursor-pointer select-none px-3.5 py-2.5 text-[12px] font-medium text-paper marker:text-code">
            真实构建命令与 readelf 原文（{current.path}）
          </summary>
          <div className="space-y-2.5 border-t border-line/60 p-3.5">
            {current.command && (
              <pre className="whitespace-pre-wrap break-all rounded-lg bg-ink/60 px-3 py-2 font-mono text-[10px] leading-5 text-muted">
                $ {toSamplePackagePath(current.command)}
              </pre>
            )}
            <div className="grid gap-2.5 lg:grid-cols-2">
              {current.readelfProgramHeaders && (
                <div>
                  <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-muted">
                    readelf -lW
                  </p>
                  <pre className="max-h-64 overflow-auto rounded-lg bg-ink/60 px-3 py-2 font-mono text-[10px] leading-4 text-muted">
                    {current.readelfProgramHeaders.trim()}
                  </pre>
                </div>
              )}
              {current.readelfHeader && (
                <div>
                  <p className="mb-1 font-mono text-[10px] uppercase tracking-wider text-muted">
                    readelf -h
                  </p>
                  <pre className="max-h-64 overflow-auto rounded-lg bg-ink/60 px-3 py-2 font-mono text-[10px] leading-4 text-muted">
                    {current.readelfHeader.trim()}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </details>
      </section>

      {/* Timeline + theater */}
      <section
        className="panel overflow-hidden"
        aria-label="装载时间线"
        data-testid="loader-timeline"
        onKeyDown={handleTimelineKeyDown}
      >
        <div className="border-b border-line/70 bg-surface-2/60 px-4 py-3.5 sm:px-5">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">
                execve → memory theater
              </p>
              <h2 className="mt-1 text-[17px] font-semibold text-paper">
                装载时间线 · {current.label}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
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
              title={
                reducedMotion
                  ? '已开启减少动效，禁用自动播放'
                  : '自动播放（约 1.6 秒 / 步）'
              }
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

          <div
            className="mt-3 flex flex-wrap gap-1.5"
            role="group"
            aria-label="时间线步骤"
          >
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
            className="rounded-xl border border-code/25 bg-code/[0.06] px-3.5 py-3"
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
            onSelectMapping={selectMapping}
            animate={playing && !reducedMotion}
          />
        </div>

        <div className="grid gap-4 border-t border-line/70 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <MapsTable
            snapshot={snapshot}
            selectedMappingId={effectiveMappingId}
            onSelectMapping={selectMapping}
          />
          <RegistersCard snapshot={snapshot} />
        </div>
      </section>

      <PageTableLab layout={layout} initialState={timeline.finalPageState} />

      <ProgramHeaderSection
        layout={layout}
        selectedMappingId={effectiveMappingId}
        onSelectSegment={selectSegment}
      />

      <SegmentLens
        layout={layout}
        lensSegment={lensSegment}
        selectedSection={selectedSection}
        onSelectSegment={selectSegment}
        onSelectSection={selectSection}
      />

      <PieAslrCompare
        data={data}
        seed={seed}
        currentArtifactId={current.id}
        onSelectArtifact={selectArtifact}
      />

      <AuxvSection layout={layout} />

      <nav aria-label="相邻章节" className="grid gap-3 sm:grid-cols-2">
        <Link
          to="/ch/05"
          className="panel group flex items-center gap-3 p-4 transition-colors hover:border-code/35"
        >
          <ArrowLeft
            className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:-translate-x-0.5"
            aria-hidden="true"
          />
          <span className="min-w-0">
            <span className="block font-mono text-[10px] uppercase tracking-wider text-muted">
              上一章 · 05
            </span>
            <span className="mt-0.5 block truncate text-[13px] font-medium text-paper">
              链接脚本：谁决定地址与布局
            </span>
          </span>
        </Link>
        <Link
          to="/ch/07"
          className="panel group flex items-center justify-end gap-3 p-4 text-right transition-colors hover:border-dyn/35"
        >
          <span className="min-w-0">
            <span className="block font-mono text-[10px] uppercase tracking-wider text-muted">
              下一章 · 07
            </span>
            <span className="mt-0.5 block truncate text-[13px] font-medium text-paper">
              动态链接：第一次调用 puts 与 SONAME 链
            </span>
          </span>
          <ArrowRight
            className="h-4 w-4 shrink-0 text-muted transition-transform group-hover:translate-x-0.5"
            aria-hidden="true"
          />
        </Link>
      </nav>
    </div>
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
        <h3 className="text-[13px] font-semibold text-paper">
          /proc/&lt;pid&gt;/maps 风格视图
        </h3>
        <span className="font-mono text-[10px] text-muted">
          当前步骤已建立的 VMA · 点击行聚焦
        </span>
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

function ProgramHeaderSection({
  layout,
  selectedMappingId,
  onSelectSegment,
}: {
  layout: LoaderLayout;
  selectedMappingId: string | null;
  onSelectSegment: (index: number) => void;
}) {
  return (
    <section className="panel overflow-hidden" aria-labelledby="ch06-ph-title">
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        <SectionHeading
          eyebrow="Program headers"
          title="真实程序头表：内核只看这些段"
          description="readelf -l 的全部 p_type；PT_LOAD 的运行时范围 = load_bias + p_vaddr。点击任意 PT_LOAD 行可切换视角透镜与剧场高亮。"
          right={<RealBadge>真实产物 · readelf -l</RealBadge>}
        />
      </div>
      <div id="ch06-ph-title" className="sr-only">
        程序头表
      </div>
      <div className="mt-4 overflow-x-auto border-t border-line/70">
        <table
          className="w-full min-w-[960px] border-collapse text-left text-[11px]"
          data-testid="program-headers"
        >
          <thead className="bg-surface-2/60 font-mono text-[9.5px] uppercase tracking-wider text-muted">
            <tr>
              <th className="px-3 py-2 font-medium">#</th>
              <th className="px-3 py-2 font-medium">类型</th>
              <th className="px-3 py-2 font-medium">p_offset</th>
              <th className="px-3 py-2 font-medium">p_vaddr</th>
              <th className="px-3 py-2 font-medium">p_filesz</th>
              <th className="px-3 py-2 font-medium">p_memsz</th>
              <th className="px-3 py-2 font-medium">Flg</th>
              <th className="px-3 py-2 font-medium">p_align</th>
              <th className="px-3 py-2 font-medium">运行时范围（教学基址）</th>
              <th className="px-3 py-2 font-medium">内核 / ld.so 怎么用</th>
            </tr>
          </thead>
          <tbody>
            {layout.programHeaders.map((header) => {
              const isLoad = header.role === 'load';
              const selected = isLoad && selectedMappingId === `load-${header.index}`;
              return (
                <tr
                  key={header.index}
                  data-testid={`ph-row-${header.index}`}
                  tabIndex={isLoad ? 0 : undefined}
                  onClick={isLoad ? () => onSelectSegment(header.index) : undefined}
                  onKeyDown={
                    isLoad
                      ? (event) => {
                          if (event.key === 'Enter' || event.key === ' ') {
                            event.preventDefault();
                            onSelectSegment(header.index);
                          }
                        }
                      : undefined
                  }
                  className={clsx(
                    'border-t border-line/40 align-top',
                    isLoad && 'cursor-pointer transition-colors hover:bg-surface-2/50',
                    selected && 'bg-data/10',
                  )}
                >
                  <td className="px-3 py-2 font-mono text-muted">{header.index}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono font-semibold">
                    <span
                      className={clsx(
                        header.role === 'load'
                          ? 'text-data'
                          : header.role === 'interp'
                            ? 'text-dyn'
                            : 'text-paper/85',
                      )}
                    >
                      {header.typeName}
                    </span>
                    {selected && <span className="ml-1.5 text-[9px] text-data">● 已选</span>}
                  </td>
                  <td className="px-3 py-2 font-mono text-paper/85">{hexPad(header.offset)}</td>
                  <td className="px-3 py-2 font-mono text-paper/85">{hexPad(header.vaddr)}</td>
                  <td className="px-3 py-2 font-mono text-paper/85">{hexPad(header.filesz)}</td>
                  <td className="px-3 py-2 font-mono text-paper/85">{hexPad(header.memsz)}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono">
                    <span
                      className={clsx(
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
                    </span>
                  </td>
                  <td className="px-3 py-2 font-mono text-muted">{hexPad(header.align)}</td>
                  <td className="whitespace-nowrap px-3 py-2 font-mono text-[10px] text-muted">
                    {header.runtimeRange
                      ? `${hexPad(header.runtimeRange.start, 12)}–${hexPad(header.runtimeRange.end, 12)}`
                      : '—'}
                  </td>
                  <td className="max-w-[320px] px-3 py-2 text-[11px] leading-4 text-muted">
                    {header.explanation}
                    {header.valueText && (
                      <span className="mt-0.5 block break-all font-mono text-[10px] text-dyn">
                        {header.valueText}
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="border-t border-line/60 px-4 py-2.5 text-[11px] leading-5 text-muted sm:px-5">
        真实字段：<span className="font-mono">p_offset / p_vaddr / p_filesz / p_memsz / p_align</span>{' '}
        与权限；运行时范围使用当前 load_bias（教学模拟）。没有 PT_INTERP
        的静态样本不会加载解释器；PT_GNU_RELRO 的只读保护由 ld.so 在重定位后完成（第 7 章）。
      </p>
    </section>
  );
}

function SegmentLens({
  layout,
  lensSegment,
  selectedSection,
  onSelectSegment,
  onSelectSection,
}: {
  layout: LoaderLayout;
  lensSegment: LoaderLoad;
  selectedSection: SectionLensEntry | null;
  onSelectSegment: (index: number) => void;
  onSelectSection: (name: string) => void;
}) {
  const sections = layout.sections
    .filter((section) => section.alloc && section.segmentIndex === lensSegment.index)
    .sort((a, b) => (a.addr < b.addr ? -1 : a.addr > b.addr ? 1 : 0));
  const nonAlloc = layout.sections.filter((section) => !section.alloc);
  const tone = `${
    (lensSegment.flags & 7) === 7
      ? 'text-danger'
      : lensSegment.flags & 1
        ? 'text-code'
        : lensSegment.flags & 2
          ? 'text-data'
          : 'text-rodata'
  }`;

  const realRows: Array<{ label: string; value: string }> = [
    { label: 'p_offset', value: hexPad(lensSegment.offset) },
    { label: 'p_vaddr', value: hexPad(lensSegment.vaddr) },
    { label: 'p_filesz', value: `${hexPad(lensSegment.filesz)}（${lensSegment.filesz.toString(10)} B）` },
    { label: 'p_memsz', value: `${hexPad(lensSegment.memsz)}（${lensSegment.memsz.toString(10)} B）` },
    { label: 'p_flags', value: `${lensSegment.perms}（flags=${lensSegment.flags}）` },
    { label: 'p_align', value: hexPad(lensSegment.align) },
  ];

  return (
    <section className="panel overflow-hidden" aria-labelledby="ch06-lens-title">
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        <SectionHeading
          eyebrow="Perspective lens"
          title="视角透镜：Section ↔ Segment ↔ Mapping"
          description="同一个对象，链接器看节（sh_addr），装载器看段（PT_LOAD），CPU 看映射后的页。切换段或点选节，三处高亮始终保持同步。"
          right={
            <span className="mono-chip">load_bias {hexPad(layout.loadBias, 12)}</span>
          }
        />
      </div>
      <div id="ch06-lens-title" className="sr-only">
        视角透镜
      </div>

      <div
        className="mt-4 flex flex-wrap gap-1.5 border-t border-line/60 px-4 py-3 sm:px-5"
        role="group"
        aria-label="选择 PT_LOAD 段"
      >
        {layout.loads.map((load) => {
          const active = load.index === lensSegment.index;
          return (
            <button
              key={load.index}
              type="button"
              data-testid={`lens-segment-${load.index}`}
              aria-pressed={active}
              onClick={() => onSelectSegment(load.index)}
              className={clsx(
                'rounded-lg border px-2.5 py-1.5 font-mono text-[10.5px] transition-colors',
                active
                  ? 'border-data/55 bg-data/10 text-paper'
                  : 'border-line bg-ink/50 text-muted hover:border-line-strong hover:text-paper',
              )}
            >
              <span className={active ? 'text-data' : ''}>LOAD[{load.index}]</span>{' '}
              <span className={load.flags & 1 ? 'text-code' : load.flags & 2 ? 'text-data' : 'text-rodata'}>
                {load.perms}
              </span>{' '}
              {hexPad(load.mapStart, 12)}
            </button>
          );
        })}
      </div>

      <div className="grid gap-4 border-t border-line/70 p-4 sm:p-5 xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.08fr)]">
        <div
          className="rounded-xl border border-data/30 bg-ink/45 p-3.5"
          data-testid="lens-selected"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[11px] font-semibold text-data">
              PT_LOAD[{lensSegment.index}] · 真实 readelf 字段
            </p>
            <span className="mono-chip">映射 {hexPad(lensSegment.mapStart, 12)}</span>
          </div>
          <dl className="mt-2.5 grid gap-x-4 gap-y-1.5 font-mono text-[10.5px] sm:grid-cols-2">
            {realRows.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-2 border-b border-line/30 pb-1">
                <dt className="text-muted">{row.label}</dt>
                <dd className="text-right text-paper/90">{row.value}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 border-t border-line/50 pt-2.5 font-mono text-[10.5px] leading-5">
            <p className="text-muted">推导出的运行时 VMA（load_bias + p_vaddr，教学基址）</p>
            <p className="mt-1 text-[12px] text-paper">
              {hexPad(lensSegment.mapStart, 12)}–{hexPad(lensSegment.mapEnd, 12)}{' '}
              <span className={tone}>{lensSegment.perms}</span>
            </p>
            <p className="mt-1 text-muted">
              {lensSegment.pageCount} 页 · 文件页 {lensSegment.filePageCount}
              {lensSegment.anonPageCount ? ` · 零填充页 ${lensSegment.anonPageCount}` : ''}
              {lensSegment.zeroFillBytes > 0n
                ? ` · memsz−filesz = ${lensSegment.zeroFillBytes.toString(10)} B`
                : ''}
              {lensSegment.tailZeroSize > 0n
                ? ` · 末页尾部零填充 ${hexPad(lensSegment.tailZeroSize)} B`
                : ''}
            </p>
            <p className="mt-1 text-muted">
              对齐同余 p_vaddr ≡ p_offset (mod p_align){' '}
              {lensSegment.congruent ? (
                <span className="text-rodata">✓ 成立</span>
              ) : (
                <span className="text-danger">✗ 不成立</span>
              )}
            </p>
            {sections.length > 0 && (
              <p className="mt-1 break-words text-muted">
                包含 SHF_ALLOC 节：{sections.map((section) => section.name).join('、')}
              </p>
            )}
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-paper">这个段里的真实节</h3>
            <span className="font-mono text-[10px] text-muted">sh_addr + load_bias = 运行时 VA</span>
          </div>
          <div className="mt-2 max-h-80 overflow-auto rounded-xl border border-line/70 bg-ink/45">
            <table
              className="w-full min-w-[560px] border-collapse text-left font-mono text-[10.5px]"
              data-testid="lens-sections"
            >
              <thead className="sticky top-0 bg-surface-2/90 text-[9.5px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">节</th>
                  <th className="px-3 py-2 font-medium">sh_addr</th>
                  <th className="px-3 py-2 font-medium">运行时 VA</th>
                  <th className="px-3 py-2 font-medium">大小</th>
                  <th className="px-3 py-2 font-medium">文件偏移</th>
                </tr>
              </thead>
              <tbody>
                {sections.map((section) => {
                  const category = SECTION_CATEGORY_STYLES[section.category];
                  const selected = selectedSection?.name === section.name;
                  return (
                    <tr
                      key={section.index}
                      data-testid={`lens-section-${section.name}`}
                      tabIndex={0}
                      onClick={() => onSelectSection(section.name)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter' || event.key === ' ') {
                          event.preventDefault();
                          onSelectSection(section.name);
                        }
                      }}
                      className={clsx(
                        'cursor-pointer border-t border-line/40 transition-colors hover:bg-surface-2/50',
                        selected && 'bg-code/10',
                      )}
                    >
                      <td className="whitespace-nowrap px-3 py-1.5">
                        <span className={selected ? 'text-code' : 'text-paper/90'}>
                          {section.name}
                        </span>
                        {selected && <span className="ml-1 text-[9px] text-code">●</span>}
                        <span
                          className={clsx(
                            'ml-1.5 rounded border px-1 py-0.5 text-[9px]',
                            category.chip,
                          )}
                        >
                          {category.short}
                        </span>
                        {section.nobits && (
                          <span className="ml-1 rounded border border-dashed border-bss/50 px-1 py-0.5 text-[9px] text-bss">
                            NOBITS
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-1.5 text-paper/85">{hexPad(section.addr)}</td>
                      <td className="px-3 py-1.5 text-code">
                        {section.runtimeStart !== null ? hexPad(section.runtimeStart, 12) : '—'}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 text-paper/85">
                        {hexPad(section.size)}{' '}
                        <span className="text-muted">({section.size.toString(10)} B)</span>
                      </td>
                      <td className="px-3 py-1.5 text-muted">
                        {section.nobits ? 'NOBITS（不占文件）' : hexPad(section.offset)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div className="border-t border-line/70 px-4 py-3.5 sm:px-5">
        <div
          data-testid="lens-section-detail"
          className="rounded-xl border border-line/70 bg-ink/45 px-3.5 py-2.5 text-[11.5px] leading-5 text-muted"
        >
          {selectedSection ? (
            selectedSection.alloc &&
            selectedSection.segmentIndex !== null &&
            selectedSection.runtimeStart !== null ? (
              <>
                <span className="text-paper/90">已选 {selectedSection.name}</span> · 链接器：sh_addr{' '}
                <span className="font-mono text-paper/85">{hexPad(selectedSection.addr)}</span> →
                装载器：+ load_bias ={' '}
                <span className="font-mono text-code">
                  {hexPad(selectedSection.runtimeStart, 12)}
                </span>{' '}
                → 所在段{' '}
                <span className="font-mono text-data">LOAD[{selectedSection.segmentIndex}]</span> →
                页{' '}
                <span className="font-mono text-paper/85">
                  {hexPad(alignDown(selectedSection.runtimeStart, PAGE_SIZE), 12)}
                </span>
                （页内偏移 {hexPad(selectedSection.runtimeStart & (PAGE_SIZE - 1n))}）· 运行时大小{' '}
                {selectedSection.size.toString(10)} B
                {selectedSection.nobits
                  ? '（NOBITS：运行时零填充，不占文件字节）'
                  : ` · 文件偏移 ${hexPad(selectedSection.offset)}`}
              </>
            ) : (
              <>
                <span className="text-paper/90">已选 {selectedSection.name}</span>：没有 SHF_ALLOC
                标志，不属于任何 PT_LOAD —— 它只供链接器 / 调试器读取，装载器不会把它映射进内存，因此没有运行时地址。
              </>
            )
          ) : (
            <>
              点击上表中的节，或点击任意段标签，查看同一对象在链接器、装载器与页表三种视角下的坐标。运行时地址依赖当前
              load_bias {hexPad(layout.loadBias, 12)}。
            </>
          )}
        </div>
        {nonAlloc.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted">
              不进入内存的节
            </span>
            {nonAlloc.slice(0, 10).map((section) => (
              <button
                key={section.index}
                type="button"
                data-testid={`lens-nonalloc-${section.name}`}
                onClick={() => onSelectSection(section.name)}
                className={clsx(
                  'rounded-md border px-2 py-0.5 font-mono text-[10px] transition-colors',
                  selectedSection?.name === section.name
                    ? 'border-paper/60 bg-surface-2 text-paper'
                    : 'border-line bg-ink/50 text-muted hover:text-paper',
                )}
              >
                {section.name}
              </button>
            ))}
            {nonAlloc.length > 10 && (
              <span className="font-mono text-[10px] text-muted">+{nonAlloc.length - 10}</span>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function PieAslrCompare({
  data,
  seed,
  currentArtifactId,
  onSelectArtifact,
}: {
  data: LoaderData;
  seed: number;
  currentArtifactId: string;
  onSelectArtifact: (id: string) => void;
}) {
  const pieSpec = data.specs.find((spec) => spec.id === 'hello_pie');
  const nopieSpec = data.specs.find((spec) => spec.id === 'hello_nopie');

  const scenarios = useMemo(() => {
    if (!pieSpec || !nopieSpec) return [];
    return [
      {
        id: 'nopie-aslr',
        label: 'hello_nopie',
        sub: `no-PIE · ASLR 开 · 种子 #${seed}`,
        layout: buildLoaderLayout(nopieSpec.loader, { aslr: true, seed }),
      },
      {
        id: 'pie-aslr',
        label: 'hello_pie',
        sub: `PIE · ASLR 开 · 当前种子 #${seed}`,
        layout: buildLoaderLayout(pieSpec.loader, { aslr: true, seed }),
      },
      {
        id: 'pie-aslr-next',
        label: 'hello_pie',
        sub: `PIE · ASLR 开 · 下一个种子 #${seed + 1}`,
        layout: buildLoaderLayout(pieSpec.loader, { aslr: true, seed: seed + 1 }),
      },
      {
        id: 'pie-noaslr',
        label: 'hello_pie',
        sub: 'PIE · ASLR 关 · 固定基址',
        layout: buildLoaderLayout(pieSpec.loader, { aslr: false, seed }),
      },
    ];
  }, [pieSpec, nopieSpec, seed]);

  if (!pieSpec || !nopieSpec) return null;

  const realRows: Array<{ label: string; pie: string; nopie: string }> = [
    { label: 'e_type', pie: `${pieSpec.elf.header.type} · ET_DYN`, nopie: `${nopieSpec.elf.header.type} · ET_EXEC` },
    {
      label: 'DF_1_PIE',
      pie: hasDf1Pie(pieSpec) ? '置位（0x08000000）' : '未置位',
      nopie: hasDf1Pie(nopieSpec) ? '置位' : '未置位',
    },
    { label: 'PT_INTERP', pie: pieSpec.loader.interp ?? '—', nopie: nopieSpec.loader.interp ?? '—' },
    { label: '真实 e_entry', pie: hexPad(pieSpec.elf.header.entry), nopie: hexPad(nopieSpec.elf.header.entry) },
    {
      label: '首个 PT_LOAD p_vaddr',
      pie: hexPad(pieSpec.elf.programHeaders.find((program) => program.type === 1)?.vaddr ?? 0n),
      nopie: hexPad(nopieSpec.elf.programHeaders.find((program) => program.type === 1)?.vaddr ?? 0n),
    },
  ];

  const scenarioRows: Array<{ label: string; get: (layout: LoaderLayout) => string }> = [
    { label: '主程序 load_bias', get: (layout) => hexPad(layout.loadBias, 12) },
    { label: '运行时 e_entry', get: (layout) => hexPad(layout.entry.va, 12) },
    { label: '解释器 AT_BASE', get: (layout) => (layout.interp ? hexPad(layout.interp.base, 12) : '—') },
    { label: '栈顶 stack top', get: (layout) => hexPad(layout.stack.top, 12) },
    { label: 'vDSO 基址', get: (layout) => hexPad(layout.vdso.start, 12) },
    { label: '首次取指页', get: (layout) => hexPad(layout.entry.pageVa, 12) },
  ];

  return (
    <section className="panel overflow-hidden" aria-labelledby="ch06-pie-title">
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        <SectionHeading
          eyebrow="PIE · no-PIE · ASLR"
          title="哪些地址在变，哪些不变？"
          description="hello_pie 与 hello_nopie 是同一份源码的两个真实变体。对比它们的 e_type / DF_1_PIE，再切换 ASLR 与种子，观察主程序基址、入口、解释器、栈顶与 vDSO 的联动。"
          right={
            <div className="flex flex-wrap gap-1.5">
              <RealBadge>真实产物 · hello_pie / hello_nopie</RealBadge>
              <DemoBadge>教学模拟 · 随机基址</DemoBadge>
            </div>
          }
        />
      </div>
      <div id="ch06-pie-title" className="sr-only">
        PIE 与 ASLR 对比
      </div>

      <div className="space-y-4 border-t border-line/70 p-4 sm:p-5">
        <div data-testid="real-pie-facts" className="space-y-3">
          <div className="grid gap-2.5 md:grid-cols-2">
            {[
              { id: 'pie', title: 'hello_pie', badge: 'ET_DYN · PIE', tone: 'border-code/35 bg-code/10 text-code', values: realRows.map((row) => ({ label: row.label, value: row.pie })) },
              { id: 'nopie', title: 'hello_nopie', badge: 'ET_EXEC · no-PIE', tone: 'border-data/35 bg-data/10 text-data', values: realRows.map((row) => ({ label: row.label, value: row.nopie })) },
            ].map((card) => (
              <div key={card.id} className="rounded-xl border border-line/70 bg-ink/45 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[12px] font-semibold text-paper">{card.title}</span>
                  <span className={clsx('rounded-md border px-2 py-0.5 font-mono text-[9.5px]', card.tone)}>
                    {card.badge}
                  </span>
                </div>
                <dl className="mt-2 space-y-1 font-mono text-[10.5px]">
                  {card.values.map((row) => (
                    <div key={row.label} className="flex items-baseline justify-between gap-3 border-b border-line/30 pb-1">
                      <dt className="shrink-0 text-muted">{row.label}</dt>
                      <dd className="break-all text-right text-paper/85">{row.value}</dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="use-hello-nopie"
              disabled={currentArtifactId === 'hello_nopie'}
              onClick={() => onSelectArtifact('hello_nopie')}
              className="rounded-lg border border-data/35 bg-data/10 px-2.5 py-1.5 text-[11.5px] text-data transition-colors hover:bg-data/15 disabled:cursor-not-allowed disabled:opacity-45"
            >
              把当前模拟切到 hello_nopie
            </button>
            <button
              type="button"
              data-testid="use-hello-pie"
              disabled={currentArtifactId === 'hello_pie'}
              onClick={() => onSelectArtifact('hello_pie')}
              className="rounded-lg border border-code/35 bg-code/10 px-2.5 py-1.5 text-[11.5px] text-code transition-colors hover:bg-code/15 disabled:cursor-not-allowed disabled:opacity-45"
            >
              切到 hello_pie
            </button>
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-paper">四种情景的运行时地址（教学模拟）</h3>
            <span className="font-mono text-[10px] text-muted">地址随种子与 ASLR 开关实时重算</span>
          </div>
          <div className="mt-2 overflow-x-auto rounded-xl border border-line/70 bg-ink/45">
            <table
              className="w-full min-w-[760px] border-collapse text-left font-mono text-[10.5px]"
              data-testid="pie-aslr-table"
            >
              <thead className="bg-surface-2/70 text-[9.5px] text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">地址项</th>
                  {scenarios.map((scenario) => (
                    <th
                      key={scenario.id}
                      data-testid={`scenario-${scenario.id}`}
                      className="px-3 py-2 align-bottom font-medium"
                    >
                      <span className={clsx('block text-[11px]', scenario.id === 'pie-aslr' ? 'text-code' : scenario.id === 'pie-noaslr' ? 'text-rodata' : 'text-paper')}>
                        {scenario.label}
                      </span>
                      <span className="mt-0.5 block text-[9px] font-normal leading-3.5 text-muted">
                        {scenario.sub}
                      </span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {scenarioRows.map((row) => (
                  <tr key={row.label} className="border-t border-line/40">
                    <td className="whitespace-nowrap px-3 py-1.5 text-muted">{row.label}</td>
                    {scenarios.map((scenario) => (
                      <td
                        key={scenario.id}
                        className={clsx(
                          'whitespace-nowrap px-3 py-1.5',
                          scenario.id === 'pie-aslr' ? 'text-code' : 'text-paper/90',
                        )}
                      >
                        {row.get(scenario.layout)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className="mt-3 space-y-1.5 text-[11.5px] leading-5 text-muted">
            <li>
              <span className="text-paper/85">no-PIE：</span>e_type=ET_EXEC，load_bias 恒为 0，
              运行时 e_entry 固定在 0x401050；ASLR 只改变解释器、栈与 vDSO，不移动主程序。
            </li>
            <li>
              <span className="text-paper/85">PIE + ASLR 关：</span>e_type=ET_DYN，
              使用固定教学基址 0x555555554000，运行时 e_entry = 基址 + 0x1060。
            </li>
            <li>
              <span className="text-paper/85">PIE + ASLR 开：</span>换一个种子，主程序基址、入口、
              AT_BASE、栈顶与 vDSO 一起变化，但 e_entry 与基址的低 12 位偏移关系不变（+0x1060）。
            </li>
            <li>
              <span className="text-paper/85">边界：</span>随机范围与 PRNG 是教学简化；真实 Linux
              的布局由 randomize_va_space、mmap_rnd_bits、stack 随机化与架构代码决定，不同内核 / 发行版会不同。
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}

function AuxvSection({ layout }: { layout: LoaderLayout }) {
  const { stack, auxv } = layout;
  return (
    <section className="panel overflow-hidden" aria-labelledby="ch06-auxv-title">
      <div className="px-4 pt-4 sm:px-5 sm:pt-5">
        <SectionHeading
          eyebrow="Initial stack & auxv"
          title="初始栈与 auxv：内核交给用户态的初始状态"
          description="execve 建立初始栈：rsp 指向 argc，后面依次是 argv 指针、envp 指针与 auxv 键值对。AT_ENTRY / AT_PHENT / AT_PHNUM 由真实 ELF 推出，其余地址与辅助值按下方来源标签区分。"
          right={
            <div className="flex flex-wrap gap-1.5">
              <RealBadge>真实 ELF 字段</RealBadge>
              <span className="rounded-full border border-code/35 bg-code/10 px-2.5 py-1 font-mono text-[10px] font-medium uppercase tracking-wider text-code">
                参考实现 · auxv 格式
              </span>
              <DemoBadge>教学模拟 · 栈地址与随机值</DemoBadge>
            </div>
          }
        />
      </div>
      <div id="ch06-auxv-title" className="sr-only">
        初始栈与 auxv
      </div>

      <div className="grid gap-4 border-t border-line/70 p-4 sm:p-5 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-paper">auxv 键值对</h3>
            <span className="font-mono text-[10px] text-muted">
              顺序按 Linux x86-64 常见排列简化 · 以 AT_NULL 结束
            </span>
          </div>
          <div className="mt-2 max-h-[420px] overflow-auto rounded-xl border border-line/70 bg-ink/45">
            <table
              className="w-full min-w-[560px] border-collapse text-left text-[10.5px]"
              data-testid="auxv-table"
            >
              <thead className="sticky top-0 bg-surface-2/90 font-mono text-[9.5px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">type</th>
                  <th className="px-3 py-2 font-medium">名称</th>
                  <th className="px-3 py-2 font-medium">值</th>
                  <th className="px-3 py-2 font-medium">来源</th>
                  <th className="px-3 py-2 font-medium">说明</th>
                </tr>
              </thead>
              <tbody>
                {auxv.map((entry, index) => {
                  const meta = AUXV_SOURCE_META[entry.source];
                  return (
                    <tr
                      key={`${entry.type}-${index}`}
                      className="border-t border-line/40 align-top"
                      data-auxv={entry.name}
                    >
                      <td className="px-3 py-1.5 font-mono text-muted">{entry.type}</td>
                      <td className="whitespace-nowrap px-3 py-1.5 font-mono text-paper/90">
                        {entry.name}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5 font-mono text-code">
                        {entry.format === 'dec' ? entry.value.toString(10) : hexPad(entry.value, 12)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-1.5">
                        <span
                          className={clsx(
                            'rounded border px-1.5 py-0.5 font-mono text-[9px]',
                            meta.className,
                          )}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td className="px-3 py-1.5 leading-4 text-muted">{entry.note}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-paper">栈帧（从 rsp 向上）</h3>
            <span className="font-mono text-[10px] text-muted" data-testid="stack-rsp">
              rsp = {hexPad(stack.rsp, 12)}
            </span>
          </div>
          <div className="mt-2 grid gap-1.5 rounded-xl border border-line/70 bg-ink/45 p-3 font-mono text-[10px] text-muted sm:grid-cols-2">
            <span>
              stack VMA：{hexPad(stack.start, 12)}–{hexPad(stack.end, 12)}（2 页）
            </span>
            <span>
              rsp % 16 = {(stack.rsp % 16n).toString(10)} · {stack.rsp % 16n === 0n ? '✓ 对齐' : '✗ 未对齐'}
            </span>
            <span>
              argc = {stack.argv.length} · argv[0] = {stack.argv[0]}
            </span>
            <span>
              envp 条数 = {stack.envp.length} · {stack.words.length} 个 8 字节槽
            </span>
          </div>
          <div
            className="mt-2 max-h-[330px] overflow-auto rounded-xl border border-line/70 bg-ink/45 p-2.5"
            data-testid="stack-frame"
          >
            {stack.words.map((word) => (
              <div
                key={word.offset.toString()}
                className="grid grid-cols-[82px_118px_minmax(0,1fr)] gap-2 rounded px-1.5 py-[3px] font-mono text-[10px] leading-4"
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
          <div className="mt-2 rounded-xl border border-line/70 bg-ink/45 p-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
              栈上字符串与随机数
            </p>
            <div className="mt-1.5 space-y-1 font-mono text-[10px]">
              {stack.strings.map((item) => (
                <div key={`${item.kind}-${item.addr.toString()}`} className="flex gap-2">
                  <span className="w-[104px] shrink-0 text-code">{hexPad(item.addr, 12)}</span>
                  <span className="w-[58px] shrink-0 text-bss">{item.kind}</span>
                  <span className="min-w-0 truncate text-muted">
                    {item.kind === 'random' ? item.hex : `"${item.text}"`}
                  </span>
                </div>
              ))}
            </div>
          </div>
          <p className="mt-2 text-[11px] leading-5 text-muted">
            真实内核创建栈时还有 randomize_stack_top、平台字符串、对齐与更多 auxv
            条目；这里只保留便于阅读的教学布局，不执行真实机器码，也不是内核源码回放。
          </p>
        </div>
      </div>
    </section>
  );
}
