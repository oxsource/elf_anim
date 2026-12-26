import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { ArrowLeft, ArrowRight, Pause, Play, RotateCcw } from 'lucide-react';
import { hexPad } from '../../lib/format';
import { buildLayoutFlow } from './flowModel';
import type {
  LaneBlock,
  SandboxLane,
  SimulationResult,
} from './sandboxModel';
import type { TinyScriptData } from './useTinyScriptData';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

const SECTION_TONE: Record<string, string> = {
  '.text': 'border-code/35 bg-code/10 text-code',
  '.rodata': 'border-rodata/35 bg-rodata/10 text-rodata',
  '.data': 'border-data/35 bg-data/10 text-data',
  '.bss': 'border-dashed border-bss/45 bg-bss/10 text-bss',
  headers: 'border-line-strong bg-surface-2 text-paper/85',
};

function blockTone(block: LaneBlock): string {
  if (block.kind === 'lma') return 'border-dashed border-data/50 bg-data/5 text-data';
  if (block.kind === 'headers') return SECTION_TONE.headers;
  return SECTION_TONE[block.name] ?? 'border-line bg-ink/50 text-paper';
}

function LaneBlockChip({
  lane,
  laneEnd,
  block,
  previous,
  revealed,
  active,
  overflow,
}: {
  lane: SandboxLane;
  laneEnd: bigint;
  block: LaneBlock;
  previous?: LaneBlock;
  revealed: boolean;
  active: boolean;
  overflow: boolean;
}) {
  const gap = previous
    ? block.addr - (previous.addr + previous.size)
    : block.addr - lane.origin;
  const beyond = block.addr < lane.origin || block.addr + block.size > laneEnd;
  return (
    <span className="contents">
      <span
        data-lane-block={block.name}
        data-lane-id={lane.id}
        data-revealed={revealed ? 'true' : 'false'}
        className={clsx(
          'inline-flex min-w-0 flex-col rounded-lg border px-2 py-1.5 font-mono text-[10px] leading-4 transition-colors duration-500 motion-reduce:transition-none',
          revealed
            ? blockTone(block)
            : 'border-dashed border-line/50 bg-ink/30 text-muted/55',
          revealed && active && 'ring-2 ring-code/50 ring-offset-1 ring-offset-ink',
          beyond && overflow && 'border-danger/60 ring-1 ring-danger/30',
        )}
      >
        <span className="flex items-center gap-1.5 font-semibold">
          {block.name}
          {block.kind === 'lma' && (
            <span className="rounded border border-data/40 px-1 text-[8.5px]">AT&gt; LMA</span>
          )}
          {block.kind === 'headers' && (
            <span className="rounded border border-line px-1 text-[8.5px] text-muted">file only</span>
          )}
        </span>
        <span className="text-[9.5px] opacity-80">
          {hexPad(block.addr, 8)} · {hexPad(block.size)}
        </span>
        {block.detail && (
          <span className="max-w-[210px] whitespace-normal break-words text-[9px] text-muted">
            {block.detail}
          </span>
        )}
      </span>
      {gap > 0n && (
        <span className="rounded border border-dashed border-line px-1.5 py-1 font-mono text-[9px] text-muted/80">
          gap 0x{gap.toString(16)}
        </span>
      )}
      {gap < 0n && (
        <span className="rounded border border-danger/50 bg-danger/10 px-1.5 py-1 font-mono text-[9px] text-danger">
          overlap 0x{(-gap).toString(16)}
        </span>
      )}
    </span>
  );
}

/** Static/animated lane diagram for a teaching simulation snapshot. */
export function LayoutFlowDiagram({
  simulation,
  reveal,
  activeNames,
  testIdPrefix = '',
}: {
  simulation: SimulationResult;
  /** Block names revealed so far; omit to show every block. */
  reveal?: readonly string[];
  activeNames?: readonly string[];
  testIdPrefix?: string;
}) {
  const revealSet = reveal ? new Set(reveal) : null;
  const activeSet = new Set(activeNames ?? []);
  return (
    <div className="space-y-3" data-testid={`${testIdPrefix}layout-flow-lanes`}>
      {simulation.lanes.map((lane) => {
        const laneEnd = lane.origin + lane.length;
        const overflow = simulation.errors.some((error) => error.region === lane.id);
        return (
          <div
            key={lane.id}
            className="rounded-xl border border-line/75 bg-ink/45 p-3"
            data-testid={`${testIdPrefix}lane-${lane.id}`}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="min-w-0 break-words font-mono text-[10.5px] text-paper/85">
                {lane.title}
              </p>
              <span
                className={clsx(
                  'font-mono text-[9.5px]',
                  overflow ? 'text-danger' : 'text-muted',
                )}
              >
                {lane.blocks.length} 个块 · 结束 {hexPad(laneEnd, 8)}
              </span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {lane.blocks.length === 0 && (
                <span className="rounded-lg border border-dashed border-line px-2.5 py-1.5 font-mono text-[10px] text-muted">
                  未放置任何节
                </span>
              )}
              {lane.blocks.map((block, index) => (
                <LaneBlockChip
                  key={`${block.kind}-${block.name}-${block.addr}`}
                  lane={lane}
                  laneEnd={laneEnd}
                  block={block}
                  previous={index > 0 ? lane.blocks[index - 1] : undefined}
                  revealed={revealSet ? revealSet.has(block.name) : true}
                  active={activeSet.has(block.name)}
                  overflow={overflow}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Animated placement flow for the real link_flat.ld layout; respects prefers-reduced-motion. */
export function LayoutFlowPlayer({
  simulation,
  data,
}: {
  simulation: SimulationResult;
  data: TinyScriptData;
}) {
  const steps = useMemo(() => buildLayoutFlow(simulation, data), [simulation, data]);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const lastStep = steps.length - 1;
  const safeStep = Math.min(step, lastStep);
  const current = steps[safeStep];

  useEffect(() => {
    setStep(0);
    setPlaying(false);
  }, [simulation]);

  useEffect(() => {
    if (!playing) return;
    if (reducedMotion) {
      setPlaying(false);
      return;
    }
    if (safeStep >= lastStep) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setStep((previous) => Math.min(previous + 1, lastStep));
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [playing, reducedMotion, safeStep, lastStep]);

  const selectStep = (next: number) => {
    setPlaying(false);
    setStep(Math.max(0, Math.min(next, lastStep)));
  };

  const togglePlay = () => {
    if (reducedMotion) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (safeStep >= lastStep) setStep(0);
    setPlaying(true);
  };

  const previousReveal = safeStep > 0 ? steps[safeStep - 1].reveal : [];
  const previousSet = new Set(previousReveal);
  const activeNames = current.reveal.filter((name) => !previousSet.has(name));

  return (
    <div data-testid="layout-flow-player">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">布局流程</p>
          <h3 className="mt-0.5 text-[13.5px] font-semibold text-paper">
            脚本逐句放置输出节
            <span className="ml-2 font-mono text-[10.5px] font-normal text-muted" data-testid="layout-flow-step">
              第 {safeStep + 1} / {steps.length} 步
            </span>
          </h3>
        </div>
        <span className="mono-chip">虚线块 = 尚未放置</span>
      </div>

      <div className="mt-3 rounded-xl border border-code/20 bg-code/5 px-3 py-2 font-mono text-[10.5px] leading-5 text-paper/90">
        <span className="text-muted">脚本当前行：</span>
        <span data-testid="layout-flow-script" className="break-words">
          {current.scriptLine}
        </span>
      </div>
      <p className="mt-1.5 text-[11.5px] leading-5 text-muted" data-testid="layout-flow-note">
        {current.title}：{current.note}
      </p>

      <div className="mt-3">
        <LayoutFlowDiagram
          simulation={simulation}
          reveal={current.reveal}
          activeNames={activeNames}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1" role="group" aria-label="布局流程步骤">
          {steps.map((item, index) => (
            <button
              key={item.id}
              type="button"
              data-testid={`layout-flow-dot-${index}`}
              aria-current={safeStep === index ? 'step' : undefined}
              onClick={() => selectStep(index)}
              className={clsx(
                'rounded-md px-2 py-1 font-mono text-[10px] transition-colors',
                safeStep === index
                  ? 'bg-code/15 text-code'
                  : 'text-muted hover:bg-surface-2 hover:text-paper',
              )}
            >
              {index + 1}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            data-testid="layout-flow-prev"
            onClick={() => selectStep(safeStep - 1)}
            disabled={safeStep === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowLeft className="h-3 w-3" aria-hidden="true" />
            上一步
          </button>
          <button
            type="button"
            data-testid="layout-flow-play"
            onClick={togglePlay}
            disabled={reducedMotion || lastStep === 0}
            title={reducedMotion ? '已按系统偏好减少动效：请手动逐步查看' : undefined}
            className="inline-flex items-center gap-1 rounded-lg border border-code/40 bg-code/10 px-2.5 py-1 text-[11px] text-code transition-colors hover:bg-code/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {playing ? (
              <Pause className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Play className="h-3 w-3" aria-hidden="true" />
            )}
            {playing ? '暂停' : '播放布局'}
          </button>
          <button
            type="button"
            data-testid="layout-flow-next"
            onClick={() => selectStep(safeStep + 1)}
            disabled={safeStep >= lastStep}
            className="inline-flex items-center gap-1 rounded-lg border border-code/40 bg-code/10 px-2.5 py-1 text-[11px] text-code transition-colors hover:bg-code/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            下一步
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => selectStep(0)}
            disabled={safeStep === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            复位
          </button>
        </div>
      </div>
      {reducedMotion && (
        <p className="mt-2 font-mono text-[10px] text-muted" data-testid="layout-flow-reduced">
          已按系统偏好减少动效：可手动逐步查看
        </p>
      )}
    </div>
  );
}
