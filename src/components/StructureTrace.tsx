import type { ReactNode } from 'react';
import clsx from 'clsx';

export const TRACE_TONES = {
  code: '#45c6f0',
  rodata: '#67d99a',
  data: '#f2b45c',
  bss: '#a48cf7',
  dyn: '#e66fd0',
  muted: '#2b5263',
} as const;

export type TraceTone = keyof typeof TRACE_TONES;

export type TraceStep = {
  title: string;
  detail: string;
  structure?: string;
  address?: string;
  description?: string;
  formula?: ReactNode;
};

export function TraceNode({
  id,
  testId,
  x,
  y,
  width,
  height,
  title,
  lines,
  address,
  tone = 'muted',
  active,
  visited,
  flush = false,
}: {
  id: string;
  testId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  title: string;
  lines: string[];
  address?: string;
  tone?: TraceTone;
  active: boolean;
  visited: boolean;
  flush?: boolean;
}) {
  const accent = TRACE_TONES[tone];
  const stroke = active ? accent : visited ? '#2b5263' : '#1e3a47';
  const fill = active ? '#10232e' : visited ? '#0b1820' : '#081218';
  const titleFill = active ? accent : visited ? '#c3d2d6' : '#6f8892';
  const lineFill = active ? '#e8f1f2' : visited ? '#7f97a1' : '#5f7680';
  return (
    <g
      data-testid={`${testId}-node-${id}`}
      data-active={active ? 'true' : undefined}
      data-visited={visited || active ? 'true' : undefined}
    >
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        rx={flush ? 0 : 10}
        fill={fill}
        stroke={stroke}
        strokeWidth={active ? 2 : 1}
      />
      <text
        x={x + 12}
        y={y + 22}
        fill={titleFill}
        fontSize={12}
        fontWeight={600}
        style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
      >
        {title}
      </text>
      {address && (
        <text
          x={x - 12}
          y={y + 16}
          fill={active ? accent : '#8aa3ad'}
          fontSize={9}
          textAnchor="end"
          style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
        >
          {address}
        </text>
      )}
      {lines.map((line, index) => (
        <text
          key={line}
          x={x + 12}
          y={y + 43 + index * 16}
          fill={lineFill}
          fontSize={10}
          style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
        >
          {line}
        </text>
      ))}
    </g>
  );
}

export function TraceArrow({
  id,
  testId,
  d,
  color = TRACE_TONES.code,
  label,
  labelX,
  labelY,
  labelAnchor = 'middle',
  number,
  badgeX,
  badgeY,
  active,
  visible,
}: {
  id: string;
  testId: string;
  d: string;
  color?: string;
  label?: string;
  labelX?: number;
  labelY?: number;
  labelAnchor?: 'start' | 'middle' | 'end';
  number?: number;
  badgeX?: number;
  badgeY?: number;
  active: boolean;
  visible: boolean;
}) {
  if (!visible) return null;
  const markerId = `${testId}-marker-${id}`;
  return (
    <g
      data-testid={`${testId}-arrow-${id}`}
      data-visible="true"
      data-active={active ? 'true' : undefined}
    >
      <defs>
        <marker
          id={markerId}
          viewBox="0 0 10 10"
          refX="9"
          refY="5"
          markerWidth="7"
          markerHeight="7"
          orient="auto-start-reverse"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill={color} />
        </marker>
      </defs>
      <path
        d={d}
        pathLength={1}
        className="trace-arrow-path"
        fill="none"
        stroke={color}
        strokeWidth={active ? 2.4 : 1.5}
        strokeOpacity={active ? 1 : 0.65}
        markerEnd={`url(#${markerId})`}
      />
      {number !== undefined && badgeX !== undefined && badgeY !== undefined && (
        <>
          <circle
            cx={badgeX}
            cy={badgeY}
            r={8}
            fill="#0c1a23"
            stroke={active ? color : '#2b5263'}
            strokeWidth={1.2}
          />
          <text
            x={badgeX}
            y={badgeY + 3}
            fill={active ? color : '#8aa3ad'}
            fontSize={9}
            fontWeight={600}
            textAnchor="middle"
            style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
          >
            {number}
          </text>
        </>
      )}
      {label && (
        <text
          x={labelX}
          y={labelY}
          fill={active ? color : '#8aa3ad'}
          fontSize={8.8}
          textAnchor={labelAnchor}
          paintOrder="stroke"
          stroke="#0c1a23"
          strokeWidth={3}
          strokeLinejoin="round"
          style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
        >
          {label}
        </text>
      )}
    </g>
  );
}

export function TraceGap({
  id,
  testId,
  x,
  y,
  width,
  height,
  label,
  detail,
  address,
}: {
  id: string;
  testId: string;
  x: number;
  y: number;
  width: number;
  height: number;
  label: string;
  detail: string;
  address?: string;
}) {
  return (
    <g data-testid={`${testId}-${id}`} data-gap="true">
      {address && (
        <text
          x={x - 12}
          y={y + 16}
          fill="#7f97a1"
          fontSize={9}
          textAnchor="end"
          style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
        >
          {address}
        </text>
      )}
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill="#18252e"
        stroke="#2a3b45"
        strokeWidth={1}
        strokeDasharray="4 3"
      />
      <text
        x={x + 12}
        y={y + height / 2 + 3}
        fill="#7f97a1"
        fontSize={10}
        style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
      >
        {label}
      </text>
      <text
        x={x + width - 12}
        y={y + height / 2 + 3}
        fill="#7f97a1"
        fontSize={9.5}
        textAnchor="end"
        style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace' }}
      >
        {detail}
      </text>
    </g>
  );
}

export function StructureTrace({
  testId,
  logTestId,
  targetAddress,
  steps,
  currentStep,
  tone = 'code',
  children,
  controls,
}: {
  testId: string;
  logTestId: string;
  targetAddress?: string;
  steps: TraceStep[];
  currentStep: number;
  tone?: TraceTone;
  children: ReactNode;
  controls?: ReactNode;
}) {
  const accent = TRACE_TONES[tone];
  const safeStep = Math.max(0, Math.min(steps.length - 1, currentStep));
  const current = steps[safeStep];

  return (
    <div className="mt-4" data-testid={testId}>
      <div className="grid gap-3 min-[1200px]:grid-cols-[minmax(0,1.18fr)_minmax(0,0.82fr)]">
        <div
          className="flex h-full min-w-0 flex-col rounded-xl border border-line/70 bg-ink/55 p-3"
          data-testid={`${testId}-memory`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
              内存结构视图 · 箭头线逐步寻址
            </p>
            {targetAddress && (
              <span
                data-testid={`${testId}-target-address`}
                className="rounded-md border px-2 py-0.5 font-mono text-[10px]"
                style={{ borderColor: accent, color: accent, backgroundColor: `${accent}14` }}
              >
                目标位置 · {targetAddress}
              </span>
            )}
          </div>
          <div className="mt-2 flex justify-center overflow-hidden">
            <div className="mx-auto w-full max-w-[540px]" style={{ aspectRatio: '680 / 544' }}>
              {children}
            </div>
          </div>
        </div>

        <aside
          className="flex h-full min-w-0 flex-col rounded-xl border border-line/70 bg-ink/55 p-2.5"
          data-testid={`${testId}-steps`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[9.5px] uppercase tracking-[0.14em] text-muted">
              当前查询与步骤记录
            </p>
            <span className="font-mono text-[9.5px] text-muted">
              第 {safeStep + 1} / {steps.length} 步
            </span>
          </div>

          <div
            className="mt-1.5 rounded-lg border border-line/70 bg-ink/50 p-2"
            data-testid={`${logTestId}-current`}
          >
            <div className="flex items-center gap-2">
              <span
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md border font-mono text-[10px]"
                style={{ borderColor: accent, color: accent, backgroundColor: `${accent}14` }}
              >
                {safeStep + 1}
              </span>
              <p
                className="min-w-0 truncate text-[12px] font-semibold text-paper"
                title={current.title}
              >
                {current.title}
              </p>
            </div>
            <dl className="mt-1.5 space-y-0.5 font-mono text-[9.5px] leading-4">
              {current.structure && (
                <div className="flex gap-2">
                  <dt className="w-8 shrink-0 text-muted">结构</dt>
                  <dd className="min-w-0 break-words text-paper/85">{current.structure}</dd>
                </div>
              )}
              {current.address && (
                <div className="flex gap-2">
                  <dt className="w-8 shrink-0 text-muted">地址</dt>
                  <dd className="min-w-0 break-words" style={{ color: accent }}>
                    {current.address}
                  </dd>
                </div>
              )}
              <div className="flex gap-2">
                <dt className="w-8 shrink-0 text-muted">结果</dt>
                <dd className="min-w-0 break-words text-muted">{current.detail}</dd>
              </div>
            </dl>
            {current.description && (
              <p className="mt-1.5 border-t border-line/60 pt-1.5 text-[10px] leading-4 text-muted">
                {current.description}
              </p>
            )}
            {current.formula && (
              <div className="mt-1.5 rounded-lg border border-line/70 bg-ink/50 px-2 py-1.5 font-mono text-[9px] leading-4 text-paper/85">
                {current.formula}
              </div>
            )}
          </div>

          <div className="mt-2.5" data-testid={logTestId}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-mono text-[10px] uppercase tracking-[0.16em] text-muted">
                寻址步骤记录
              </p>
              <span className="font-mono text-[10px] text-muted" data-testid={`${logTestId}-count`}>
                已记录 {safeStep + 1} / {steps.length} 步
              </span>
            </div>
            <ol className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {steps.map((item, index) => {
                const state =
                  index < safeStep ? 'done' : index === safeStep ? 'current' : 'pending';
                return (
                  <li
                    key={item.title}
                    data-testid={`${logTestId}-item-${index}`}
                    data-state={state}
                    className={clsx(
                      'flex min-w-0 items-center gap-1 rounded-md border px-1.5 py-0.5 transition-colors',
                      state === 'current' ? 'bg-surface-2/70' : 'bg-ink/35',
                      state === 'pending' && 'opacity-45',
                    )}
                    style={{
                      borderColor:
                        state === 'current'
                          ? accent
                          : state === 'done'
                            ? TRACE_TONES.muted
                            : '#1e3a47',
                    }}
                  >
                    <span
                      className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border font-mono text-[8px]"
                      style={{
                        borderColor: state === 'pending' ? '#1e3a47' : accent,
                        color: state === 'pending' ? '#8aa3ad' : accent,
                      }}
                    >
                      {index + 1}
                    </span>
                    <span
                      className={clsx(
                        'min-w-0 flex-1 truncate text-[9.5px] font-semibold',
                        state === 'pending' ? 'text-muted' : 'text-paper',
                      )}
                      title={`${item.title}${item.address ? ` · ${item.address}` : ''}`}
                    >
                      {item.title}
                    </span>
                    {item.address && (
                      <span
                        className="hidden shrink-0 font-mono text-[8.5px] text-muted lg:inline"
                        title={item.address}
                      >
                        {item.address}
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          </div>
        </aside>
      </div>

      {controls && (
        <div className="mt-3 border-t border-line/60 pt-3" data-testid={`${testId}-controls`}>
          {controls}
        </div>
      )}
    </div>
  );
}
