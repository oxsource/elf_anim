import {
  useEffect,
  useMemo,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, Pause, Play, RotateCcw } from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { usePrefersReducedMotion } from '../chapter06/usePrefersReducedMotion';
import {
  RUNTIME_LAYER_LABEL,
  RUNTIME_PHASE_LABEL,
  type RuntimeStep,
} from './runtimeModel';
import type { RuntimeData as RuntimeDataSet } from './useRuntimeData';

type SampleId = 'runtime' | 'runtime_order';

const SAMPLE_OPTIONS: Array<{
  id: SampleId;
  label: string;
  blurb: string;
  mode: string;
}> = [
  {
    id: 'runtime',
    label: 'runtime',
    mode: 'ctor → main → atexit → dtor',
    blurb: 'PT_TLS · initial-exec（fs:-8 / fs:-4）',
  },
  {
    id: 'runtime_order',
    label: 'runtime_order',
    mode: '多构造函数 / 析构函数优先级',
    blurb: 'ctor 101/102/default · 2 个 atexit · 无 PT_TLS',
  },
];

const REGISTER_ORDER = ['rip', 'rsp', 'rbp', 'rdi', 'rsi', 'rdx', 'rcx', 'r8', 'r9', 'rax', 'fs'] as const;

function layerTone(layer: RuntimeStep['layer']): string {
  if (layer === 'real') return 'border-rodata/40 bg-rodata/10 text-rodata';
  if (layer === 'reference') return 'border-code/40 bg-code/10 text-code';
  return 'border-data/40 bg-data/10 text-data';
}

function frameKindLabel(kind: RuntimeStep['frames'][number]['kind']): string {
  if (kind === 'binary') return '真实 ELF';
  if (kind === 'libc') return '参考实现';
  return '内核 / 参考实现';
}

export function RuntimeRelay({ data }: { data: RuntimeDataSet }) {
  const [sampleId, setSampleId] = useState<SampleId>('runtime');
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reducedMotion = usePrefersReducedMotion();

  const timeline = data.timelines[sampleId];
  const facts = data.facts[sampleId];
  const steps = timeline.steps;
  const lastStepIndex = Math.max(0, steps.length - 1);
  const safeStepIndex = Math.min(stepIndex, lastStepIndex);
  const step = steps[safeStepIndex];

  const phaseSegments = useMemo(() => {
    const segments: Array<{ phase: RuntimeStep['phase']; start: number; count: number }> = [];
    steps.forEach((entry, index) => {
      const previous = segments.at(-1);
      if (previous && previous.phase === entry.phase) previous.count += 1;
      else segments.push({ phase: entry.phase, start: index, count: 1 });
    });
    return segments;
  }, [steps]);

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
    }, 1500);
    return () => window.clearInterval(timer);
  }, [playing, reducedMotion, safeStepIndex, lastStepIndex]);

  const selectStep = (index: number) => {
    setPlaying(false);
    setStepIndex(Math.max(0, Math.min(index, lastStepIndex)));
  };
  const chooseSample = (id: SampleId) => {
    setPlaying(false);
    setStepIndex(0);
    setSampleId(id);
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
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      selectStep(safeStepIndex + 1);
    } else if (event.key === 'ArrowLeft') {
      event.preventDefault();
      selectStep(safeStepIndex - 1);
    } else if (event.key === 'Home') {
      event.preventDefault();
      selectStep(0);
    } else if (event.key === 'End') {
      event.preventDefault();
      selectStep(lastStepIndex);
    }
  };

  const registerKeys = REGISTER_ORDER.filter((key) => step.registers[key] !== undefined);
  const userCtors = facts.initArray.filter((entry) => entry.role === 'user');
  const userDtors = facts.finiArray.filter((entry) => entry.role === 'user');

  return (
    <section
      className="panel overflow-hidden p-5 sm:p-6"
      data-testid="rr-relay"
      aria-label="运行时接力时间线"
      tabIndex={0}
      onKeyDown={onKeyDown}
    >
      <SectionHeading
        eyebrow="Runtime relay"
        title="运行时接力：main 之前谁在跑？main 返回后去了哪？"
        description="真实读取 runtime 与 runtime_order 的 e_entry、_start 指令、GOT、.init_array/.fini_array（连同 R_X86_64_RELATIVE addend）、atexit 处理器与 PT_TLS，再按真实 run.stdout 的顺序逐步走完 _start → __libc_start_main → 初始化 → main → exit → atexit → fini_array → _exit。glibc 内部流程以参考实现标注。"
        right={
          <>
            <RealBadge>真实 ELF · 符号 / 字节 / 数组 / PT_TLS / stdout</RealBadge>
            <DemoBadge>参考实现 · glibc 内部调用流程</DemoBadge>
          </>
        }
      />

      <div className="mt-4 grid gap-2 sm:grid-cols-2" role="group" aria-label="选择真实运行时样本">
        {SAMPLE_OPTIONS.map((option) => {
          const optFacts = data.facts[option.id];
          const active = option.id === sampleId;
          return (
            <button
              key={option.id}
              type="button"
              data-testid={`rr-sample-${option.id}`}
              aria-pressed={active}
              onClick={() => chooseSample(option.id)}
              className={clsx(
                'rounded-xl border px-3 py-2.5 text-left transition-colors',
                active
                  ? 'border-code/55 bg-code/10'
                  : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className={clsx('font-mono text-[12.5px] font-semibold', active ? 'text-code' : 'text-paper')}>
                  {option.label}
                </span>
                <span className="font-mono text-[9.5px] text-muted">
                  {optFacts.isPie ? 'PIE · ET_DYN' : 'ET_EXEC'} · e_entry 0x{optFacts.entry.toString(16)}
                </span>
              </span>
              <span className="mt-1 block text-[11px] leading-4 text-muted">{option.mode}</span>
              <span className="mt-1 block font-mono text-[10px] leading-4 text-muted/85">{option.blurb}</span>
              <span className="mt-1.5 block font-mono text-[10px] text-muted/80">
                {data.timelines[option.id].steps.length} 步 · {optFacts.initArray.filter((entry) => entry.role === 'user').length} ctor ·{' '}
                {optFacts.finiArray.filter((entry) => entry.role === 'user').length} dtor · {optFacts.handlers.length} atexit
              </span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 rounded-xl border border-line/80 bg-ink/45 p-3" data-testid="rr-timeline">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="阶段">
            {phaseSegments.map((segment) => (
              <button
                key={`${segment.phase}-${segment.start}`}
                type="button"
                data-testid={`rr-phase-${segment.phase}`}
                aria-pressed={step.phase === segment.phase}
                onClick={() => selectStep(segment.start)}
                className={clsx(
                  'rounded-lg border px-2 py-1 font-mono text-[10.5px] transition-colors',
                  step.phase === segment.phase
                    ? 'border-code/45 bg-code/10 text-code'
                    : 'border-line bg-surface/60 text-muted hover:text-paper',
                )}
              >
                {RUNTIME_PHASE_LABEL[segment.phase]}
                {segment.count > 1 ? ` ×${segment.count}` : ''}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-2">
            <span className="font-mono text-[11px] text-muted" data-testid="rr-step-counter">
              步骤 {safeStepIndex + 1} / {steps.length}
            </span>
            <button
              type="button"
              data-testid="rr-step-prev"
              aria-label="上一步"
              onClick={() => selectStep(safeStepIndex - 1)}
              disabled={safeStepIndex <= 0}
              className="rounded-lg border border-line bg-surface/70 p-1.5 text-paper transition-colors hover:border-code/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="rr-step-next"
              aria-label="下一步"
              onClick={() => selectStep(safeStepIndex + 1)}
              disabled={safeStepIndex >= lastStepIndex}
              className="rounded-lg border border-line bg-surface/70 p-1.5 text-paper transition-colors hover:border-code/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="rr-step-play"
              onClick={togglePlay}
              disabled={reducedMotion}
              title={reducedMotion ? '已开启减少动效，自动播放已禁用' : undefined}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface/70 px-2.5 py-1.5 text-[11px] text-paper transition-colors hover:border-code/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {playing ? <Pause className="h-3.5 w-3.5" aria-hidden="true" /> : <Play className="h-3.5 w-3.5" aria-hidden="true" />}
              {playing ? '暂停' : '播放'}
            </button>
            <button
              type="button"
              data-testid="rr-step-reset"
              aria-label="重置到第 1 步"
              onClick={() => selectStep(0)}
              className="rounded-lg border border-line bg-surface/70 p-1.5 text-muted transition-colors hover:border-code/40 hover:text-paper"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="步骤点">
          {steps.map((entry, index) => {
            const active = index === safeStepIndex;
            return (
              <button
                key={entry.id}
                type="button"
                data-testid={`rr-dot-${index}`}
                aria-label={`跳到步骤 ${index + 1}：${entry.title}`}
                aria-current={active ? 'step' : undefined}
                title={`${index + 1}. ${entry.title}`}
                onClick={() => selectStep(index)}
                className={clsx(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] transition-colors',
                  active
                    ? 'border-code bg-code text-ink'
                    : entry.layer === 'reference'
                      ? 'border-code/35 bg-code/5 text-code/80 hover:border-code/60'
                      : entry.layer === 'real'
                        ? 'border-rodata/35 bg-rodata/5 text-rodata/85 hover:border-rodata/60'
                        : 'border-data/35 bg-data/5 text-data/85 hover:border-data/60',
                )}
              >
                {index + 1}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-line bg-surface/55 p-4" data-testid="rr-step-card">
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="rr-step-layer"
            data-layer={step.layer}
            className={clsx('rounded-full border px-2.5 py-0.5 font-mono text-[10px]', layerTone(step.layer))}
          >
            {RUNTIME_LAYER_LABEL[step.layer]}
          </span>
          <span className="mono-chip">{RUNTIME_PHASE_LABEL[step.phase]}</span>
          <span className="mono-chip">{sampleId}</span>
        </div>
        <h3 className="mt-3 text-[17px] font-semibold leading-snug text-paper" data-testid="rr-step-title">
          {step.title}
        </h3>
        <p className="mt-2 max-w-4xl text-[13px] leading-6 text-paper/85" data-testid="rr-step-caption">
          {step.caption}
        </p>
        <p className="mt-2 break-words font-mono text-[10.5px] leading-5 text-muted" data-testid="rr-step-source">
          证据：{step.source}
        </p>
        {step.refNote && (
          <p
            className="mt-2 rounded-xl border border-code/25 bg-code/5 px-3 py-2 text-[12px] leading-5 text-paper/80"
            data-testid="rr-step-ref"
          >
            <span className="font-mono text-code">边界 · </span>
            {step.refNote}
          </p>
        )}

        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
          <div className="space-y-3">
            <div className="rounded-xl border border-line/80 bg-ink/45 p-3" data-testid="rr-stack">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">调用栈 · 栈顶在上</p>
              <ol className="mt-2 space-y-1.5">
                {step.frames.map((frame, index) => (
                  <li
                    key={`${frame.fn}-${index}`}
                    className={clsx(
                      'rounded-lg border px-2.5 py-2',
                      index === 0 ? 'border-code/40 bg-code/10' : 'border-line/70 bg-surface/55',
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[12px] font-semibold text-paper">
                        {index === 0 ? '▶ ' : ''}
                        {frame.fn}
                      </span>
                      <span className="font-mono text-[10px] text-muted">
                        {frame.addr ?? frame.note ?? ''}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 font-mono text-[10px] text-muted">
                      <span>{frameKindLabel(frame.kind)}</span>
                      {frame.addr && frame.note && <span>· {frame.note}</span>}
                    </div>
                  </li>
                ))}
              </ol>
            </div>

            <div className="rounded-xl border border-line/80 bg-ink/45 p-3" data-testid="rr-code">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">真实代码字节</p>
              {step.code ? (
                <>
                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-[12px] font-semibold text-rodata">{step.code.label}</span>
                    <span className="font-mono text-[10.5px] text-muted">
                      {step.code.addr} · {step.code.bytes.split(' ').length} B
                    </span>
                  </div>
                  <p className="mt-2 break-all rounded-lg border border-line/70 bg-ink/70 px-2.5 py-2 font-mono text-[11px] leading-5 text-paper/90">
                    {step.code.bytes}
                  </p>
                  <p className="mt-1.5 text-[11px] leading-5 text-muted">{step.code.note}</p>
                </>
              ) : (
                <p className="mt-2 text-[12px] leading-5 text-muted">
                  本步是 glibc / 内核流程的参考说明，没有新的样本代码字节。
                </p>
              )}
            </div>

            <div className="rounded-xl border border-line/80 bg-ink/45 p-3" data-testid="rr-registers">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">寄存器（x86-64 · 栈上指针只写含义）</p>
              <dl className="mt-2 grid gap-1.5 sm:grid-cols-2">
                {registerKeys.map((key) => (
                  <div
                    key={key}
                    data-testid={`rr-reg-${key}`}
                    className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5"
                  >
                    <dt className="font-mono text-[10px] text-muted">{key === 'fs' ? '%fs' : `%${key}`}</dt>
                    <dd className="break-words font-mono text-[11px] leading-5 text-paper/90">
                      {step.registers[key]}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>

          <div className="space-y-3">
            <div className="rounded-xl border border-line/80 bg-ink/45 p-3" data-testid="rr-tls">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">TLS 状态</p>
              {step.tls ? (
                <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
                  <div className="rounded-lg border border-bss/35 bg-bss/10 px-2.5 py-1.5">
                    <p className="font-mono text-[10px] text-bss">tls_counter</p>
                    <p className="font-mono text-[13px] font-semibold text-paper">{step.tls.counter}</p>
                  </div>
                  <div className="rounded-lg border border-bss/35 bg-bss/10 px-2.5 py-1.5">
                    <p className="font-mono text-[10px] text-bss">tls_zero</p>
                    <p className="font-mono text-[13px] font-semibold text-paper">{step.tls.zero}</p>
                  </div>
                  <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
                    <p className="font-mono text-[10px] text-muted">线程</p>
                    <p className="truncate text-[11px] text-paper/85">{step.tls.frame}</p>
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-[12px] leading-5 text-muted">
                  {sampleId === 'runtime_order'
                    ? 'runtime_order 没有 PT_TLS / __thread 变量：TLS 块为空（切回 runtime 观察 real TLS）。'
                    : 'TLS 尚未初始化：等 __libc_start_main 按 PT_TLS 建立主线程静态 TLS 块。'}
                </p>
              )}
            </div>

            <div className="rounded-xl border border-line/80 bg-ink/45 p-3" data-testid="rr-memory">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted">相关内存与真实字段</p>
              {step.memory.length > 0 ? (
                <ul className="mt-2 space-y-1.5">
                  {step.memory.map((cell) => (
                    <li
                      key={`${cell.label}-${cell.value}`}
                      className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5"
                    >
                      <p className="font-mono text-[10.5px] text-data">{cell.label}</p>
                      <p className="break-words font-mono text-[11px] leading-5 text-paper/90">{cell.value}</p>
                      {cell.note && <p className="text-[10.5px] leading-4 text-muted">{cell.note}</p>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-[12px] leading-5 text-muted">本步没有需要额外标注的内存槽。</p>
              )}
            </div>

            <div className="rounded-xl border border-line/80 bg-ink/70 p-3" data-testid="rr-stdout">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted">stdout · 真实运行记录（累计）</p>
                <span className="font-mono text-[10px] text-muted">{step.stdout.length} 行</span>
              </div>
              {step.newOutput && (
                <p
                  className="mt-2 inline-flex rounded-md border border-rodata/35 bg-rodata/10 px-2 py-1 font-mono text-[10.5px] text-rodata"
                  data-testid="rr-new-output"
                >
                  本步新增：{step.newOutput.join(' / ')}
                </p>
              )}
              {step.stdout.length > 0 ? (
                <pre className="mt-2 overflow-x-auto whitespace-pre-wrap break-words font-mono text-[11px] leading-5 text-paper/85">
                  {step.stdout.map((line, index) => {
                    const isNew = step.newOutput?.includes(line) && index >= step.stdout.length - (step.newOutput?.length ?? 0);
                    return (
                      <div key={`${line}-${index}`} className={isNew ? 'text-rodata' : undefined}>
                        <span className="mr-1.5 select-none text-muted">›</span>
                        {line}
                      </div>
                    );
                  })}
                </pre>
              ) : (
                <p className="mt-2 font-mono text-[11px] text-muted">› （尚无输出）</p>
              )}
            </div>
          </div>
        </div>
      </div>

      <p className="mt-3 text-[11px] leading-5 text-muted">
        当前样本：{facts.path} · 用户 ctor {userCtors.length} 个（{userCtors.map((entry) => entry.displayName).join('、') || '—'}），dtor{' '}
        {userDtors.length} 个（{userDtors.map((entry) => entry.displayName).join('、') || '—'}），atexit 处理器{' '}
        {facts.handlers.length} 个。步骤点颜色：绿=真实 ELF 数据，蓝=参考实现，橙=混合。
      </p>
    </section>
  );
}
