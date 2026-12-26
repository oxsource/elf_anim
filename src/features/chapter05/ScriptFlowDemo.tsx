import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { ArrowLeft, ArrowRight, Pause, Play, RotateCcw } from 'lucide-react';
import { RealBadge } from '../../components/Feedback';
import { buildLinkingFlow } from './flowModel';
import type { TinyScriptData } from './useTinyScriptData';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

const STAGE_TONES = ['border-code/35 bg-code/5', 'border-rodata/35 bg-rodata/5', 'border-data/35 bg-data/5', 'border-dyn/35 bg-dyn/5'];

export function ScriptFlowDemo({ data }: { data: TinyScriptData }) {
  const stages = useMemo(() => buildLinkingFlow(data), [data]);
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const lastStep = stages.length - 1;
  const current = stages[Math.min(step, lastStep)];

  useEffect(() => {
    if (!playing) return;
    if (reducedMotion) {
      setPlaying(false);
      return;
    }
    if (step >= lastStep) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setStep((previous) => Math.min(previous + 1, lastStep));
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [playing, reducedMotion, step, lastStep]);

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
    if (step >= lastStep) setStep(0);
    setPlaying(true);
  };

  return (
    <div
      className="mt-5 rounded-2xl border border-line/80 bg-ink/50 p-4"
      data-testid="script-flow-demo"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-[13.5px] font-semibold text-paper">
            链接脚本在哪一步生效？一条流程看完
          </h3>
          <p className="mt-0.5 text-[11.5px] leading-5 text-muted">
            先分清：链接脚本不参与编译，<span className="font-mono text-paper/80">tiny.o</span> 不变；它只在链接阶段决定地址、段与重定位结果。
          </p>
        </div>
        <RealBadge>真实产物 · 流程回放</RealBadge>
      </div>

      <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-4" role="group" aria-label="链接脚本作用流程">
        {stages.map((stage, index) => (
          <button
            key={stage.id}
            type="button"
            data-testid={`script-flow-stage-${index}`}
            aria-current={step === index ? 'step' : undefined}
            onClick={() => selectStep(index)}
            className={clsx(
              'relative min-w-0 rounded-xl border px-3 py-2.5 text-left transition-colors motion-reduce:transition-none',
              step === index
                ? STAGE_TONES[index]
                : 'border-line/70 bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
            )}
          >
            <div className="flex items-center gap-2">
              <span
                className={clsx(
                  'inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[9.5px]',
                  step === index ? 'bg-paper/15 text-paper' : 'bg-surface-2 text-muted',
                )}
              >
                {stage.step}
              </span>
              <span className="min-w-0 font-mono text-[11.5px] font-semibold text-paper">
                {stage.title}
              </span>
            </div>
            <p className="mt-1.5 text-[10.5px] leading-4 text-muted">{stage.tag}</p>
          </button>
        ))}
      </div>

      <div
        className="mt-3 min-h-[218px] rounded-xl border border-line/70 bg-ink/45 p-3.5 sm:min-h-[162px]"
        data-testid="script-flow-detail"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-mono text-[11.5px] font-semibold text-paper">{current.title}</p>
          <span className="font-mono text-[10px] text-code">
            步骤 {step + 1} / {stages.length}
          </span>
        </div>
        <p className="mt-1.5 text-[12px] leading-5 text-muted">{current.summary}</p>
        <ul className="mt-2 grid gap-1 font-mono text-[10.5px] leading-5 text-paper/85 md:grid-cols-3">
          {current.facts.map((fact) => (
            <li key={fact} className="min-w-0 break-words rounded-lg border border-line/60 bg-ink/50 px-2 py-1">
              {fact}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => selectStep(step - 1)}
            disabled={step === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ArrowLeft className="h-3 w-3" aria-hidden="true" />
            上一步
          </button>
          <button
            type="button"
            data-testid="script-flow-play"
            onClick={togglePlay}
            disabled={reducedMotion}
            title={reducedMotion ? '已按系统偏好减少动效：请手动切换步骤' : undefined}
            className="inline-flex items-center gap-1 rounded-lg border border-code/40 bg-code/10 px-2.5 py-1 text-[11px] text-code transition-colors hover:bg-code/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {playing ? (
              <Pause className="h-3 w-3" aria-hidden="true" />
            ) : (
              <Play className="h-3 w-3" aria-hidden="true" />
            )}
            {playing ? '暂停' : '播放流程'}
          </button>
          <button
            type="button"
            onClick={() => selectStep(step + 1)}
            disabled={step >= lastStep}
            className="inline-flex items-center gap-1 rounded-lg border border-code/40 bg-code/10 px-2.5 py-1 text-[11px] text-code transition-colors hover:bg-code/20 disabled:cursor-not-allowed disabled:opacity-40"
          >
            下一步
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </button>
          <button
            type="button"
            onClick={() => selectStep(0)}
            disabled={step === 0}
            className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" aria-hidden="true" />
            复位
          </button>
        </div>
        {reducedMotion && (
          <span className="font-mono text-[10px] text-muted" data-testid="script-flow-reduced">
            已按系统偏好减少动效：可手动逐步查看
          </span>
        )}
      </div>
    </div>
  );
}
