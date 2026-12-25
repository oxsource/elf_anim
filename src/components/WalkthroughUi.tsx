import type { ReactNode } from 'react';
import clsx from 'clsx';
import { ArrowLeft, ArrowRight } from 'lucide-react';

export function StepControls({
  steps,
  step,
  onChange,
  ariaLabel,
}: {
  steps: string[];
  step: number;
  onChange: (next: number) => void;
  ariaLabel: string;
}) {
  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <div className="flex flex-wrap items-center gap-1" role="group" aria-label={ariaLabel}>
        {steps.map((label, index) => (
          <button
            key={label}
            type="button"
            aria-current={step === index ? 'step' : undefined}
            onClick={() => onChange(index)}
            className={clsx(
              'rounded-md px-2 py-1 font-mono text-[10px] transition-colors',
              step === index
                ? 'bg-code/15 text-code'
                : 'text-muted hover:bg-surface-2 hover:text-paper',
            )}
          >
            {index + 1}. {label}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => onChange(Math.max(0, step - 1))}
          disabled={step === 0}
          className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
        >
          <ArrowLeft className="h-3 w-3" aria-hidden="true" />
          上一步
        </button>
        <button
          type="button"
          onClick={() => onChange(Math.min(steps.length - 1, step + 1))}
          disabled={step === steps.length - 1}
          className="inline-flex items-center gap-1 rounded-lg border border-code/40 bg-code/10 px-2.5 py-1 text-[11px] text-code transition-colors hover:bg-code/20 disabled:cursor-not-allowed disabled:opacity-40"
        >
          下一步
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

const TILE_TONES = {
  default: 'border-line/70 bg-ink/45',
  code: 'border-code/30 bg-code/5',
  data: 'border-data/25 bg-data/5',
  rodata: 'border-rodata/25 bg-rodata/5',
  bss: 'border-dashed border-bss/45 bg-bss/5',
} as const;

export function ValueTile({
  label,
  value,
  hint,
  tone = 'default',
  testId,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  tone?: keyof typeof TILE_TONES;
  testId?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={clsx('min-w-0 rounded-xl border px-3 py-2.5', TILE_TONES[tone])}
    >
      <p className="font-mono text-[10px] tracking-wider text-muted">{label}</p>
      <p className="mt-1 break-words font-mono text-[12px] font-semibold leading-5 text-paper">
        {value}
      </p>
      {hint && <p className="mt-0.5 break-words text-[11px] leading-4 text-muted">{hint}</p>}
    </div>
  );
}

export function FormulaBox({
  children,
  testId,
  className,
}: {
  children: ReactNode;
  testId?: string;
  className?: string;
}) {
  return (
    <div
      data-testid={testId}
      className={clsx(
        'min-h-[64px] rounded-lg border border-code/20 bg-code/5 px-3 py-2.5 font-mono text-[11px] leading-5 text-paper/90',
        className,
      )}
    >
      {children}
    </div>
  );
}
