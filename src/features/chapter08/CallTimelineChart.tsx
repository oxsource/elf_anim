import clsx from 'clsx';
import { buildCallTimeline } from './callTimelineModel';
import type { RuntimePhase, RuntimeStep } from './runtimeModel';
import { DemoBadge, RealBadge } from '../../components/Feedback';

const ROW_HEIGHT = 42;
const BAR_HEIGHT = 36;
const CHART_MIN_WIDTH = 760;

const PHASE_SHORT: Record<RuntimePhase, string> = {
  entry: '_start',
  libc: 'libc',
  init: '初始化',
  main: 'main',
  exit: 'exit',
  atexit: 'atexit',
  fini: 'fini_array',
  kernel: '_exit',
};

function FrameLabel({ name }: { name: string }) {
  const parts = name.split(/(?<=_)/);
  return (
    <>
      {parts.map((part, index) => (
        <span key={`${part}-${index}`}>
          {part}
          {index < parts.length - 1 ? <wbr /> : null}
        </span>
      ))}
    </>
  );
}

function kindLabel(kind: 'binary' | 'libc' | 'kernel'): string {
  if (kind === 'binary') return '真实 ELF';
  if (kind === 'libc') return '参考实现';
  return '内核 / 参考实现';
}

function kindTone(kind: 'binary' | 'libc' | 'kernel'): string {
  if (kind === 'binary') return 'border-rodata/45 bg-rodata/15 text-rodata';
  if (kind === 'libc') return 'border-code/40 bg-code/10 text-code';
  return 'border-data/45 bg-data/15 text-data';
}

type CallTimelineChartProps = {
  sampleId: 'runtime' | 'runtime_order';
  steps: RuntimeStep[];
  title: string;
  subtitle: string;
  detail?: string;
  testId: string;
};

export function CallTimelineChart({
  sampleId,
  steps,
  title,
  subtitle,
  detail,
  testId,
}: CallTimelineChartProps) {
  const chart = buildCallTimeline(steps);

  return (
    <article
      className="rounded-2xl border border-line/80 bg-ink/40 p-3.5"
      data-testid={testId}
      aria-label={title}
    >
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-code">
              {sampleId}
            </p>
            <span className="mono-chip">{subtitle}</span>
          </div>
          <h3 className="mt-1 text-[14px] font-semibold leading-snug text-paper">{title}</h3>
          {detail && <p className="mt-1 text-[11.5px] leading-5 text-muted">{detail}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <RealBadge>真实 ELF 帧</RealBadge>
          <DemoBadge>libc 参考帧</DemoBadge>
        </div>
      </div>

      <div
        className="mt-3 overflow-x-auto rounded-xl border border-line/70 bg-ink/55 p-2.5"
        tabIndex={0}
        role="group"
        aria-label={`${title} 时间线，可横向滚动`}
      >
        <div
          className="w-full"
          style={{ minWidth: CHART_MIN_WIDTH }}
          data-testid={`${testId}-plot`}
        >
          <div
            className="relative w-full"
            style={{ height: chart.rows * ROW_HEIGHT }}
            role="img"
            aria-label={`${title}：横轴为 ${chart.total} 个逻辑执行点，纵轴为调用深度`}
          >
            {chart.bars.map((bar) => {
              const left = (bar.start / chart.total) * 100;
              const width = (bar.span / chart.total) * 100;
              return (
                <div
                  key={`${bar.row}-${bar.start}-${bar.fn}`}
                  data-testid={`call-bar-${sampleId}-${bar.row}-${bar.start}`}
                  title={`${bar.fn} · ${kindLabel(bar.kind)}${bar.addr ? ` · ${bar.addr}` : ''}${bar.note ? ` · ${bar.note}` : ''}`}
                  style={{
                    left: `calc(${left}% + 1px)`,
                    width: `calc(${width}% - 2px)`,
                    top: bar.row * ROW_HEIGHT,
                    height: BAR_HEIGHT,
                  }}
                  className={clsx(
                    'absolute overflow-hidden rounded-md border px-0.5 py-0.5 font-mono text-[7px] leading-[9px]',
                    kindTone(bar.kind),
                  )}
                >
                  <span className="flex h-full w-full items-center justify-center text-center">
                    <span className="min-w-0 max-w-full whitespace-normal break-words text-center [overflow-wrap:anywhere]">
                      <FrameLabel name={bar.fn} />
                    </span>
                  </span>
                </div>
              );
            })}
          </div>

          <div className="mt-2 flex w-full overflow-hidden rounded-md border border-line/60 bg-surface/40">
            {chart.phases.map((segment) => (
              <div
                key={`${segment.phase}-${segment.start}`}
                className="truncate border-r border-line/60 px-1 py-0.5 text-center font-mono text-[8.5px] text-muted last:border-r-0"
                style={{ width: `${(segment.span / chart.total) * 100}%` }}
                title={`${PHASE_SHORT[segment.phase]}：步骤 ${segment.start + 1}–${segment.start + segment.span}`}
              >
                {PHASE_SHORT[segment.phase]}
              </div>
            ))}
          </div>

          <div
            className="mt-1 grid w-full font-mono text-[8px] text-muted/80"
            style={{ gridTemplateColumns: `repeat(${chart.total}, minmax(0, 1fr))` }}
          >
            {steps.map((step, index) => (
              <span key={step.id} className="text-center">
                {index + 1}
              </span>
            ))}
          </div>
        </div>
      </div>
    </article>
  );
}
