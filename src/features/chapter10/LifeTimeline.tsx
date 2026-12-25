import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  RotateCcw,
  TerminalSquare,
} from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { usePrefersReducedMotion } from '../chapter06/usePrefersReducedMotion';
import {
  CAPSTONE_LENSES,
  CAPSTONE_LAYER_LABEL,
  CAPSTONE_PHASE_LABEL,
  type CapstoneEvent,
  type CapstoneLensId,
  type CapstonePanel,
  type CapstoneRowTone,
  type CapstoneStackPanel,
} from './capstoneModel';
import { scrollToSection } from './navigation';
import type { CapstoneData } from './useCapstoneData';

export type TimelineJumpRequest = { eventId: string; nonce: number } | null;

const PHASE_TONE: Record<CapstoneEvent['phase'], string> = {
  source: 'border-code/35 bg-code/10 text-code',
  compile: 'border-rodata/35 bg-rodata/10 text-rodata',
  link: 'border-data/35 bg-data/10 text-data',
  elf: 'border-code/35 bg-code/10 text-code',
  load: 'border-bss/35 bg-bss/10 text-bss',
  dynamic: 'border-dyn/35 bg-dyn/10 text-dyn',
  runtime: 'border-code/35 bg-code/10 text-code',
  exit: 'border-data/35 bg-data/10 text-data',
  security: 'border-rodata/35 bg-rodata/10 text-rodata',
  review: 'border-code/35 bg-code/10 text-code',
};

const LAYER_TONE: Record<CapstoneEvent['layer'], string> = {
  real: 'border-rodata/40 bg-rodata/10 text-rodata',
  mixed: 'border-data/40 bg-data/10 text-data',
  reference: 'border-code/40 bg-code/10 text-code',
  sim: 'border-dyn/40 bg-dyn/10 text-dyn',
};

const ROW_TONE: Record<CapstoneRowTone, string> = {
  default: 'text-paper',
  code: 'text-code',
  rodata: 'text-rodata',
  data: 'text-data',
  bss: 'text-bss',
  dyn: 'text-dyn',
  warn: 'text-data',
  muted: 'text-muted',
};

const FRAME_KIND_LABEL: Record<CapstoneStackPanel['frames'][number]['kind'], string> = {
  binary: '真实 ELF',
  libc: '参考实现',
  loader: 'ld.so / 参考',
  kernel: '内核 / 参考',
  source: '源码',
};

function PanelCard({
  id,
  panel,
  active,
  tone,
}: {
  id: string;
  panel: CapstonePanel;
  active: boolean;
  tone: string;
}) {
  return (
    <section
      data-testid={id}
      data-active={active ? 'true' : 'false'}
      className={clsx(
        'rounded-2xl border p-3.5 transition-colors',
        active ? 'border-code/50 bg-code/5' : 'border-line bg-ink/45',
      )}
      aria-label={panel.heading}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className={clsx('font-mono text-[11.5px] font-semibold', tone)}>{panel.heading}</h3>
        {active && (
          <span className="rounded-full border border-code/35 bg-code/10 px-2 py-0.5 font-mono text-[9.5px] text-code">
            当前透镜聚焦
          </span>
        )}
      </div>
      <p className="mt-0.5 text-[11.5px] leading-5 text-muted">{panel.subtitle}</p>

      {panel.chips && panel.chips.length > 0 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {panel.chips.map((chip) => (
            <span
              key={chip}
              className="rounded-md border border-line bg-surface/70 px-1.5 py-0.5 font-mono text-[9.5px] text-paper/85"
            >
              {chip}
            </span>
          ))}
        </div>
      )}

      {panel.code && (
        <div className="mt-2.5 overflow-hidden rounded-xl border border-line/80 bg-ink/75">
          <p className="border-b border-line/70 px-3 py-1.5 font-mono text-[9.5px] uppercase tracking-wider text-muted">
            {panel.code.title}
          </p>
          <pre className="overflow-x-auto px-3 py-2 font-mono text-[10.5px] leading-5 text-paper/90">
            {panel.code.lines.join('\n')}
          </pre>
        </div>
      )}

      <div className="mt-2.5 space-y-1.5">
        {panel.rows.map((row, index) => (
          <div
            key={`${row.label}-${index}`}
            className="rounded-lg border border-line/65 bg-surface/45 px-2.5 py-2"
          >
            <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
              <span className="font-mono text-[10.5px] text-muted">{row.label}</span>
              <span
                className={clsx(
                  'min-w-0 flex-1 break-words font-mono text-[11.5px] font-medium leading-5',
                  ROW_TONE[row.tone ?? 'default'],
                )}
              >
                {row.value}
              </span>
            </div>
            {row.note && (
              <p className="mt-0.5 break-words text-[11px] leading-5 text-muted">{row.note}</p>
            )}
          </div>
        ))}
      </div>

      {panel.footer && (
        <p className="mt-2.5 rounded-lg border border-line/65 bg-surface/40 px-2.5 py-2 text-[11px] leading-5 text-muted">
          {panel.footer}
        </p>
      )}
    </section>
  );
}

function StackCard({
  stack,
  active,
  accent,
}: {
  stack: CapstoneStackPanel;
  active: boolean;
  accent: string;
}) {
  return (
    <section
      data-testid="life-stack-panel"
      data-active={active ? 'true' : 'false'}
      className={clsx(
        'flex flex-col rounded-2xl border p-3.5 transition-colors',
        active ? 'border-code/50 bg-code/5' : 'border-line bg-ink/45',
      )}
      aria-label={stack.heading}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className={clsx('font-mono text-[11.5px] font-semibold', accent)}>{stack.heading}</h3>
        {active && (
          <span className="rounded-full border border-code/35 bg-code/10 px-2 py-0.5 font-mono text-[9.5px] text-code">
            当前透镜聚焦
          </span>
        )}
      </div>
      <p className="mt-0.5 text-[11.5px] leading-5 text-muted">{stack.subtitle}</p>

      <div className="mt-2.5 space-y-1.5">
        {stack.frames.length === 0 ? (
          <p className="rounded-lg border border-dashed border-line bg-surface/40 px-2.5 py-2 text-[11.5px] text-muted">
            还没有调用帧
          </p>
        ) : (
          stack.frames.map((frame, index) => (
            <div
              key={`${frame.fn}-${index}`}
              className={clsx(
                'rounded-lg border px-2.5 py-2',
                index === 0 ? 'border-code/40 bg-code/10' : 'border-line/70 bg-surface/50',
                index > 0 && 'ml-2',
              )}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[11.5px] font-medium text-paper">{frame.fn}</span>
                <span className="rounded border border-line bg-ink/60 px-1.5 py-0.5 font-mono text-[9px] text-muted">
                  {FRAME_KIND_LABEL[frame.kind]}
                </span>
                {frame.addr && (
                  <span className="font-mono text-[10px] text-code">{frame.addr}</span>
                )}
              </div>
              {frame.note && <p className="mt-0.5 text-[11px] leading-5 text-muted">{frame.note}</p>}
            </div>
          ))
        )}
      </div>

      {stack.registers.length > 0 && (
        <dl className="mt-2.5 grid gap-1 sm:grid-cols-2">
          {stack.registers.map((register) => (
            <div
              key={register.reg}
              className="rounded-lg border border-line/65 bg-surface/45 px-2.5 py-1.5"
            >
              <dt className="font-mono text-[9.5px] uppercase tracking-wider text-dyn">{register.reg}</dt>
              <dd className="mt-0.5 break-words font-mono text-[10.5px] leading-5 text-paper/90">
                {register.value}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {stack.note && (
        <p className="mt-2.5 rounded-lg border border-line/65 bg-surface/40 px-2.5 py-2 text-[11px] leading-5 text-muted">
          {stack.note}
        </p>
      )}
    </section>
  );
}

export function LifeTimeline({
  data,
  onEventVisit,
  jumpRequest,
}: {
  data: CapstoneData;
  onEventVisit?: (eventId: string) => void;
  jumpRequest?: TimelineJumpRequest;
}) {
  const events = data.timeline.events;
  const [stepIndex, setStepIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [lensId, setLensId] = useState<CapstoneLensId>('file');
  const reducedMotion = usePrefersReducedMotion();
  const rootRef = useRef<HTMLElement>(null);
  const lastJumpNonce = useRef<number | null>(null);

  const lastStepIndex = Math.max(0, events.length - 1);
  const safeStepIndex = Math.min(stepIndex, lastStepIndex);
  const event = events[safeStepIndex];
  const lens = CAPSTONE_LENSES.find((candidate) => candidate.id === lensId) ?? CAPSTONE_LENSES[0];

  const phaseSegments = useMemo(() => {
    const segments: Array<{ phase: CapstoneEvent['phase']; start: number; count: number }> = [];
    events.forEach((entry, index) => {
      const previous = segments.at(-1);
      if (previous && previous.phase === entry.phase) previous.count += 1;
      else segments.push({ phase: entry.phase, start: index, count: 1 });
    });
    return segments;
  }, [events]);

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
    }, 1700);
    return () => window.clearInterval(timer);
  }, [playing, reducedMotion, safeStepIndex, lastStepIndex]);

  useEffect(() => {
    if (!jumpRequest || jumpRequest.nonce === lastJumpNonce.current) return;
    const index = events.findIndex((candidate) => candidate.id === jumpRequest.eventId);
    if (index < 0) return;
    lastJumpNonce.current = jumpRequest.nonce;
    setPlaying(false);
    setStepIndex(index);
    if (rootRef.current && typeof rootRef.current.scrollIntoView === 'function') {
      rootRef.current.scrollIntoView({
        behavior: reducedMotion ? 'auto' : 'smooth',
        block: 'start',
      });
    }
  }, [jumpRequest, events, reducedMotion]);

  useEffect(() => {
    onEventVisit?.(event.id);
  }, [event.id, onEventVisit]);

  const selectStep = (index: number) => {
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
  const onKeyDown = (keyboardEvent: ReactKeyboardEvent<HTMLElement>) => {
    if (keyboardEvent.key === 'ArrowRight') {
      keyboardEvent.preventDefault();
      selectStep(safeStepIndex + 1);
    } else if (keyboardEvent.key === 'ArrowLeft') {
      keyboardEvent.preventDefault();
      selectStep(safeStepIndex - 1);
    } else if (keyboardEvent.key === 'Home') {
      keyboardEvent.preventDefault();
      selectStep(0);
    } else if (keyboardEvent.key === 'End') {
      keyboardEvent.preventDefault();
      selectStep(lastStepIndex);
    }
  };

  return (
    <section
      id="life-timeline"
      ref={rootRef}
      className="panel scroll-mt-24 overflow-hidden p-5 sm:p-6"
      data-testid="life-timeline"
      aria-label="Hello 的一生总时间线"
      tabIndex={0}
      onKeyDown={onKeyDown}
    >
      <SectionHeading
        eyebrow="One life · 15 stations"
        title="“Hello 的一生”总时间线：从一行 C 到退出码 0"
        description="把第 1–9 章串成一条可播放的长流程：src/hello/hello.c → src/pipeline/pipeline.c 的流水线产物 → hello/hello.o → src/tiny/link_flat.ld 布局 → hello/hello_pie → 装载 → ld.so/PLT/GOT → _start → init_array → main → exit → 加固 → strip/调试。每一步同时更新文件、地址空间、调用栈三个面板；随时切换视角透镜，看不同角色怎么读同一步。"
        right={
          <>
            <span className="rounded-full border border-rodata/35 bg-rodata/10 px-2.5 py-1 font-mono text-[10px] text-rodata">
              真实产物 · hello/ · pipeline/ · tiny/
            </span>
            <span className="rounded-full border border-data/35 bg-data/10 px-2.5 py-1 font-mono text-[10px] text-data">
              固定基址 / glibc 流程逐项标注
            </span>
          </>
        }
      />

      <div className="mt-4 rounded-xl border border-line/80 bg-ink/45 p-3" data-testid="life-timeline-bar">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="生命阶段">
            {phaseSegments.map((segment) => (
              <button
                key={`${segment.phase}-${segment.start}`}
                type="button"
                data-testid={`life-phase-${segment.phase}`}
                aria-pressed={event.phase === segment.phase}
                onClick={() => selectStep(segment.start)}
                className={clsx(
                  'rounded-lg border px-2 py-1 font-mono text-[10.5px] transition-colors',
                  event.phase === segment.phase
                    ? PHASE_TONE[segment.phase]
                    : 'border-line bg-surface/60 text-muted hover:text-paper',
                )}
              >
                {CAPSTONE_PHASE_LABEL[segment.phase]}
                {segment.count > 1 ? ` ×${segment.count}` : ''}
              </button>
            ))}
          </div>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] text-muted" data-testid="life-step-counter">
              步骤 {safeStepIndex + 1} / {events.length}
            </span>
            <button
              type="button"
              data-testid="life-prev"
              aria-label="上一步"
              onClick={() => selectStep(safeStepIndex - 1)}
              disabled={safeStepIndex <= 0}
              className="rounded-lg border border-line bg-surface/70 p-1.5 text-paper transition-colors hover:border-code/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="life-next"
              aria-label="下一步"
              onClick={() => selectStep(safeStepIndex + 1)}
              disabled={safeStepIndex >= lastStepIndex}
              className="rounded-lg border border-line bg-surface/70 p-1.5 text-paper transition-colors hover:border-code/40 disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="life-play"
              onClick={togglePlay}
              disabled={reducedMotion}
              title={reducedMotion ? '已开启减少动效，自动播放已禁用' : undefined}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface/70 px-2.5 py-1.5 text-[11px] text-paper transition-colors hover:border-code/40 disabled:cursor-not-allowed disabled:opacity-40"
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
              data-testid="life-reset"
              aria-label="重置到第 1 步"
              onClick={() => selectStep(0)}
              className="rounded-lg border border-line bg-surface/70 p-1.5 text-muted transition-colors hover:border-code/40 hover:text-paper"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>

        <div className="mt-3 flex gap-1.5 overflow-x-auto pb-1" role="group" aria-label="时间线步骤点">
          {events.map((entry, index) => {
            const active = index === safeStepIndex;
            return (
              <button
                key={entry.id}
                type="button"
                data-testid={`life-dot-${index}`}
                aria-label={`跳到步骤 ${index + 1}：${entry.title}`}
                aria-current={active ? 'step' : undefined}
                title={`${index + 1}. ${entry.title}`}
                onClick={() => selectStep(index)}
                className={clsx(
                  'flex h-7 w-7 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] transition-colors',
                  active
                    ? 'border-code bg-code text-ink'
                    : entry.layer === 'real'
                      ? 'border-rodata/35 bg-rodata/5 text-rodata/85 hover:border-rodata/60'
                      : entry.layer === 'mixed'
                        ? 'border-data/35 bg-data/5 text-data/85 hover:border-data/60'
                        : 'border-code/35 bg-code/5 text-code/85 hover:border-code/60',
                )}
              >
                {index + 1}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-line bg-surface/55 p-4" data-testid="life-step-card">
        <div className="flex flex-wrap items-center gap-2">
          <span
            data-testid="life-step-layer"
            data-layer={event.layer}
            className={clsx('rounded-full border px-2.5 py-0.5 font-mono text-[10px]', LAYER_TONE[event.layer])}
          >
            {CAPSTONE_LAYER_LABEL[event.layer]}
          </span>
          <span className={clsx('rounded-full border px-2.5 py-0.5 font-mono text-[10px]', PHASE_TONE[event.phase])}>
            {event.phaseLabel}
          </span>
          <span className="mono-chip">{event.chapterLabel}</span>
          <span className="mono-chip">
            {data.artifacts.helloPie.path} · {data.artifacts.helloPie.size.toLocaleString('en-US')} B
          </span>
        </div>
        <h3 className="mt-3 text-[17px] font-semibold leading-snug text-paper" data-testid="life-step-title">
          {event.title}
        </h3>
        <p className="mt-2 max-w-4xl text-[13px] leading-6 text-paper/85" data-testid="life-step-summary">
          {event.summary}
        </p>
        <p className="mt-2 break-words font-mono text-[10.5px] leading-5 text-muted" data-testid="life-step-basis">
          真实依据：{event.realBasis}
        </p>
        <p className="mt-1.5 text-[11.5px] leading-5 text-muted" data-testid="life-step-layer-note">
          标注：{event.layerNote}
        </p>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          {event.chapterHref ? (
            <Link
              to={event.chapterHref}
              data-testid="life-chapter-link"
              className="inline-flex items-center gap-1.5 rounded-xl border border-code/35 bg-code/10 px-3 py-1.5 text-[12px] font-medium text-code transition-colors hover:bg-code/15"
            >
              去 {event.chapterLabel}
              <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
            </Link>
          ) : null}
          {event.id === 'review' && (
            <>
              <button
                type="button"
                data-testid="life-go-explorer"
                onClick={() => scrollToSection('free-explorer')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-data/40 bg-data/10 px-3 py-1.5 text-[12px] font-medium text-data transition-colors hover:bg-data/15"
              >
                去自由探索
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                data-testid="life-go-challenge"
                onClick={() => scrollToSection('challenge')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-rodata/40 bg-rodata/10 px-3 py-1.5 text-[12px] font-medium text-rodata transition-colors hover:bg-rodata/15"
              >
                去挑战模式
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </>
          )}
          <span className="text-[11.5px] leading-5 text-muted" data-testid="life-chapter-prompt">
            {event.chapterPrompt}
          </span>
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-line bg-ink/45 p-3.5" data-testid="life-lens-bar">
        <div className="flex flex-wrap items-center gap-2">
          <span className="eyebrow">Perspective lens</span>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="选择视角透镜">
            {CAPSTONE_LENSES.map((candidate) => {
              const active = candidate.id === lensId;
              return (
                <button
                  key={candidate.id}
                  type="button"
                  data-testid={`life-lens-${candidate.id}`}
                  aria-pressed={active}
                  onClick={() => setLensId(candidate.id)}
                  className={clsx(
                    'rounded-lg border px-2.5 py-1 font-mono text-[10.5px] transition-colors',
                    active
                      ? `border-code/55 bg-code/10 ${candidate.tone}`
                      : 'border-line bg-surface/60 text-muted hover:border-line-strong hover:text-paper',
                  )}
                >
                  {candidate.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="mt-2 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <p className="text-[12.5px] leading-6 text-paper/90" data-testid="life-lens-note">
            <span className={clsx('font-mono font-semibold', lens.tone)}>{lens.role}：</span>
            {event.lens[lens.id]}
          </p>
          <span className="font-mono text-[10px] text-muted">{lens.description}</span>
        </div>
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3" data-testid="life-panels">
        <PanelCard
          id="life-file-panel"
          panel={event.file}
          tone="text-code"
          active={lens.focus.includes('file')}
        />
        <PanelCard
          id="life-address-panel"
          panel={event.address}
          tone="text-data"
          active={lens.focus.includes('address')}
        />
        <StackCard stack={event.stack} active={lens.focus.includes('stack')} accent="text-bss" />
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.55fr)]">
        <div
          className="rounded-2xl border border-line bg-ink/50 p-3.5"
          data-testid="life-lens-summary"
        >
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted">当前透镜 · 同一事件的不同读法</p>
          <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
            {CAPSTONE_LENSES.map((candidate) => (
              <div
                key={candidate.id}
                className={clsx(
                  'rounded-lg border px-2.5 py-2',
                  candidate.id === lensId ? 'border-code/40 bg-code/5' : 'border-line/60 bg-surface/35',
                )}
              >
                <p className={clsx('font-mono text-[10px]', candidate.tone)}>{candidate.label}</p>
                <p className="mt-0.5 text-[11px] leading-5 text-muted">{event.lens[candidate.id]}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-2xl border border-line bg-ink/50 p-3.5" data-testid="life-output">
          <p className="flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-muted">
            <TerminalSquare className="h-3.5 w-3.5 text-rodata" aria-hidden="true" />
            累计 stdout（真实运行输出）
          </p>
          {event.output.length === 0 ? (
            <p className="mt-2 text-[12px] text-muted">（还没有输出：控制流尚未到达 main）</p>
          ) : (
            <div className="mt-2 rounded-xl border border-line/70 bg-ink/80 px-3 py-2 font-mono text-[12px] leading-6 text-paper/90">
              {event.output.map((line, index) => (
                <p key={`${line}-${index}`}>{line}</p>
              ))}
            </div>
          )}
          {event.newOutput && event.newOutput.length > 0 && (
            <p
              className="mt-2 rounded-lg border border-rodata/35 bg-rodata/10 px-2.5 py-1.5 font-mono text-[11px] text-rodata"
              data-testid="life-new-output"
            >
              本步新增：{event.newOutput.join(' / ')}
            </p>
          )}
          <p className="mt-2 font-mono text-[10px] leading-5 text-muted">
            {data.artifacts.helloPie.run
              ? `run.exitCode = ${data.artifacts.helloPie.run.exitCode} · stdout = ${JSON.stringify(data.artifacts.helloPie.run.stdout)}`
              : `真实 stdout 共 ${data.timeline.stdoutLines.length} 行`}
          </p>
        </div>
      </div>
    </section>
  );
}
