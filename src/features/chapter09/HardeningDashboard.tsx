import { useMemo, useState } from 'react';
import clsx from 'clsx';
import { RealBadge, SectionHeading } from '../../components/Feedback';
import {
  HARDENING_CHECKS,
  type HardeningCheck,
  type HardeningCheckId,
  type HardeningStatus,
} from './secModel';
import type { SecData } from './useSecData';

const STATUS_META: Record<
  HardeningStatus,
  { symbol: string; label: string; badge: string; cell: string; dot: string }
> = {
  pass: {
    symbol: '✓',
    label: '通过',
    badge: 'border-rodata/40 bg-rodata/10 text-rodata',
    cell: 'border-rodata/35 bg-rodata/10 text-rodata hover:border-rodata/60',
    dot: 'bg-rodata',
  },
  warn: {
    symbol: '!',
    label: '注意',
    badge: 'border-data/40 bg-data/10 text-data',
    cell: 'border-data/35 bg-data/10 text-data hover:border-data/60',
    dot: 'bg-data',
  },
  info: {
    symbol: 'i',
    label: '信息',
    badge: 'border-code/40 bg-code/10 text-code',
    cell: 'border-code/30 bg-code/5 text-code hover:border-code/55',
    dot: 'bg-code',
  },
};

function statusLabel(status: HardeningStatus): string {
  return STATUS_META[status].label;
}

function CheckRow({
  check,
  active,
  onSelect,
}: {
  check: HardeningCheck;
  active: boolean;
  onSelect: () => void;
}) {
  const meta = STATUS_META[check.status];
  return (
    <button
      type="button"
      data-testid={`hardening-check-${check.id}`}
      aria-pressed={active}
      onClick={onSelect}
      className={clsx(
        'flex w-full items-start gap-2.5 rounded-xl border px-3 py-2 text-left transition-colors',
        active
          ? 'border-code/55 bg-code/10'
          : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/50',
      )}
    >
      <span
        className={clsx(
          'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[11px] font-bold',
          meta.badge,
        )}
        aria-hidden="true"
      >
        {meta.symbol}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[12.5px] font-medium text-paper">{check.label}</span>
          <span className={clsx('rounded-full border px-2 py-0.5 font-mono text-[9.5px]', meta.badge)}>
            {statusLabel(check.status)}
          </span>
        </span>
        <span className="mt-0.5 block break-words font-mono text-[10.5px] leading-5 text-muted">
          {check.summary}
        </span>
      </span>
    </button>
  );
}

export function HardeningDashboard({ data }: { data: SecData }) {
  const [artifactId, setArtifactId] = useState<string>('greet_lazy');
  const [checkId, setCheckId] = useState<HardeningCheckId>('relro');

  const report = useMemo(
    () => data.reports.find((candidate) => candidate.id === artifactId) ?? data.reports[0],
    [data.reports, artifactId],
  );
  const check = useMemo(
    () => report.checks.find((candidate) => candidate.id === checkId) ?? report.checks[0],
    [report, checkId],
  );
  const meta = STATUS_META[check.status];
  const artifact = data.artifacts[report.id as keyof typeof data.artifacts];

  return (
    <section className="panel overflow-hidden p-5 sm:p-6" data-testid="hardening-dashboard" aria-label="加固仪表盘">
      <SectionHeading
        eyebrow="Hardening dashboard"
        title="加固仪表盘：每个徽章都能展开证据链"
        description="选择真实产物，再点开任意徽章：查看对应的 ELF 字段、原始字节、符号 / 重定位项与 readelf 原文。所有判断只基于解析出的真实数据，都是启发式，不等同于专业安全评估或实际运行时状态。"
        right={<RealBadge>真实 ELF · 字段 / 原始字节 / 符号 / 重定位 / readelf</RealBadge>}
      />

      <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-3" role="group" aria-label="选择要检查的真实产物">
        {data.hardeningOrder.map((item) => {
          const itemReport = data.reports.find((candidate) => candidate.id === item.id);
          if (!itemReport) return null;
          const active = item.id === report.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`hardening-artifact-${item.id}`}
              aria-pressed={active}
              onClick={() => setArtifactId(item.id)}
              className={clsx(
                'rounded-xl border px-3 py-2 text-left transition-colors',
                active
                  ? 'border-code/55 bg-code/10'
                  : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
              )}
            >
              <span className="flex items-center justify-between gap-2">
                <span className={clsx('font-mono text-[12px] font-semibold', active ? 'text-code' : 'text-paper')}>
                  {item.label}
                </span>
                <span className="font-mono text-[9.5px] text-muted">
                  ✓{itemReport.counts.pass} !{itemReport.counts.warn} i{itemReport.counts.info}
                </span>
              </span>
              <span className="mt-0.5 block font-mono text-[10px] leading-4 text-muted">{item.blurb}</span>
            </button>
          );
        })}
      </div>

      <div className="mt-4 overflow-x-auto rounded-xl border border-line/80 bg-ink/45" data-testid="hardening-matrix">
        <table className="w-full min-w-[760px] border-collapse text-left">
          <thead>
            <tr className="border-b border-line/80 font-mono text-[10px] uppercase tracking-wider text-muted">
              <th scope="col" className="px-3 py-2 font-medium">真实产物</th>
              {HARDENING_CHECKS.map((column) => (
                <th key={column.id} scope="col" className="px-2 py-2 text-center font-medium">
                  {column.short}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.reports.map((rowReport) => (
              <tr
                key={rowReport.id}
                className={clsx('border-b border-line/50 last:border-b-0', rowReport.id === report.id && 'bg-code/5')}
              >
                <th scope="row" className="whitespace-nowrap px-3 py-1.5 font-mono text-[11px] font-medium text-paper/90">
                  {rowReport.label}
                </th>
                {HARDENING_CHECKS.map((column) => {
                  const cellCheck = rowReport.checks.find((candidate) => candidate.id === column.id)!;
                  const cellMeta = STATUS_META[cellCheck.status];
                  const selected = rowReport.id === report.id && cellCheck.id === check.id;
                  return (
                    <td key={column.id} className="px-1.5 py-1.5 text-center">
                      <button
                        type="button"
                        data-testid={`hardening-cell-${rowReport.id}-${column.id}`}
                        aria-label={`${rowReport.label} · ${column.label}：${statusLabel(cellCheck.status)}，${cellCheck.summary}`}
                        aria-pressed={selected}
                        title={`${column.label}：${cellCheck.summary}`}
                        onClick={() => {
                          setArtifactId(rowReport.id);
                          setCheckId(column.id);
                        }}
                        className={clsx(
                          'inline-flex h-6 w-7 items-center justify-center rounded-md border font-mono text-[11px] font-bold transition-colors',
                          cellMeta.cell,
                          selected && 'ring-2 ring-code/70 ring-offset-1 ring-offset-ink',
                        )}
                      >
                        {cellMeta.symbol}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,0.82fr)_minmax(0,1.18fr)]">
        <div className="space-y-2" data-testid="hardening-checks">
          {report.checks.map((item) => (
            <CheckRow
              key={item.id}
              check={item}
              active={item.id === check.id}
              onSelect={() => setCheckId(item.id)}
            />
          ))}
        </div>

        <div className="rounded-2xl border border-line bg-ink/45 p-4" data-testid="hardening-evidence">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted">证据链 · {report.label}</p>
            <span
              data-testid="hardening-evidence-status"
              data-status={check.status}
              className={clsx('rounded-full border px-2.5 py-0.5 font-mono text-[10px]', meta.badge)}
            >
              {statusLabel(check.status)} · {check.summary}
            </span>
          </div>
          <h3 className="mt-2 text-[15px] font-semibold text-paper" data-testid="hardening-evidence-summary">
            {check.label}：{check.summary}
          </h3>
          <p className="mt-1.5 text-[12.5px] leading-6 text-paper/85" data-testid="hardening-evidence-detail">
            {check.detail}
          </p>

          <div className="mt-3 space-y-2">
            {check.evidence.length > 0 ? (
              check.evidence.map((item) => (
                <div
                  key={`${item.label}-${item.value}`}
                  data-testid="hardening-evidence-item"
                  className="rounded-xl border border-line/75 bg-surface/55 px-3 py-2"
                >
                  <p className="font-mono text-[10.5px] text-data">{item.label}</p>
                  <p className="mt-0.5 break-words text-[12px] leading-5 text-paper/90">{item.value}</p>
                  {item.bytes && (
                    <p className="mt-1.5 break-all rounded-lg border border-line/70 bg-ink/70 px-2 py-1.5 font-mono text-[10.5px] leading-5 text-paper/80">
                      {item.bytes}
                    </p>
                  )}
                  <p className="mt-1 font-mono text-[10px] text-muted">来源：{item.source}</p>
                </div>
              ))
            ) : (
              <p className="rounded-xl border border-line/75 bg-surface/55 px-3 py-2 text-[12px] leading-5 text-muted">
                这一项没有命中可展示的字段 / 符号 / 重定位证据（“未检测到”本身就是结论）。
              </p>
            )}
          </div>

          <div className="mt-3 rounded-xl border border-code/25 bg-code/5 p-3" data-testid="hardening-readelf">
            <p className="font-mono text-[10px] uppercase tracking-wider text-code">
              readelf 原文摘录 · {artifact?.path ?? report.path}
            </p>
            {check.readelf.length > 0 ? (
              <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap break-words font-mono text-[10.5px] leading-5 text-paper/85">
                {check.readelf.join('\n')}
              </pre>
            ) : (
              <p className="mt-1.5 text-[11.5px] leading-5 text-muted">
                （这一项没有可摘录的 readelf 行；证据来自 ELF 字段的“存在 / 缺失”。）
              </p>
            )}
          </div>

          <p
            className="mt-3 rounded-xl border border-data/30 bg-data/5 px-3 py-2 text-[11.5px] leading-5 text-paper/80"
            data-testid="hardening-disclaimer"
          >
            <span className="font-mono text-data">边界 · </span>
            启发式检查：只说明真实 ELF 里存在或缺少哪些字段 / 符号 / 标记，不是完整安全评估，也不判断运行时内核、CPU 或加载器是否真正启用某项保护（例如 CET）；未检测到某项不等于“绝对没有风险”。
          </p>
          <p className="mt-2 font-mono text-[10.5px] text-muted" data-testid="hardening-summary">
            {report.label} · 通过 {report.counts.pass} / 注意 {report.counts.warn} / 信息 {report.counts.info} · {report.path}
          </p>
        </div>
      </div>
    </section>
  );
}
