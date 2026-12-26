import { useMemo } from 'react';
import clsx from 'clsx';
import { toSamplePackagePath } from '../../data/samples';
import { featureCoversLine, buildScriptFeatures, type ScriptFeatureId } from './flowModel';
import type { TinyScriptData } from './useTinyScriptData';

const FEATURE_TONE: Record<string, string> = {
  code: 'border-code/35 bg-code/10 text-code',
  rodata: 'border-rodata/35 bg-rodata/10 text-rodata',
  data: 'border-data/35 bg-data/10 text-data',
  bss: 'border-dashed border-bss/45 bg-bss/10 text-bss',
  dyn: 'border-dyn/35 bg-dyn/10 text-dyn',
  symbols: 'border-line-strong bg-surface-2 text-paper/85',
  debug: 'border-line bg-ink/60 text-muted',
};

const FEATURE_LINE_ACTIVE: Record<string, string> = {
  code: 'bg-code/10 text-code',
  rodata: 'bg-rodata/10 text-rodata',
  data: 'bg-data/10 text-data',
  bss: 'bg-bss/10 text-bss',
  dyn: 'bg-dyn/10 text-dyn',
  symbols: 'bg-surface-2 text-paper',
  debug: 'bg-surface-2/70 text-muted',
};

function rangeLabel(ranges: Array<[number, number]>): string {
  return ranges
    .map(([start, end]) => (start === end ? `L${start}` : `L${start}–L${end}`))
    .join(' · ');
}

export function ScriptExplorer({
  data,
  activeFeatureId,
  onFeatureChange,
}: {
  data: TinyScriptData;
  activeFeatureId: ScriptFeatureId;
  onFeatureChange: (id: ScriptFeatureId) => void;
}) {
  const features = useMemo(() => buildScriptFeatures(data), [data]);
  const activeFeature = features.find((feature) => feature.id === activeFeatureId) ?? features[0];
  const lines = data.scripts.flat.replace(/\n$/, '').split('\n');
  const command = data.commands.flat;

  const activeLines = lines.filter((_, index) =>
    featureCoversLine(activeFeature, index + 1),
  );
  const ownerForLine = (lineNumber: number) =>
    features.find((feature) => featureCoversLine(feature, lineNumber));

  return (
    <section
      className="panel overflow-hidden"
      data-testid="script-explorer"
      aria-label="真实链接脚本与特性注解"
    >
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-line/70 bg-surface-2/60 px-4 py-3">
        <div className="min-w-0">
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">真实脚本原文</p>
          <p className="mt-0.5 truncate font-mono text-[11px] text-muted">
            src/tiny/link_flat.ld · 变量、对齐、段与入口都写在这一份脚本里
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-rodata/35 bg-rodata/10 px-2.5 py-1 font-mono text-[10px] text-rodata">
          真实脚本文件 · GNU ld
        </span>
      </header>

      <div className="grid gap-3 p-3 sm:p-4 xl:grid-cols-[minmax(0,1.04fr)_minmax(0,0.96fr)]">
        <div className="min-w-0 overflow-hidden rounded-xl border border-line/75 bg-ink/60">
          <div className="max-h-[420px] overflow-auto px-2 py-2 font-mono text-[10.5px] leading-[1.65]">
            {lines.map((line, index) => {
              const lineNumber = index + 1;
              const owner = ownerForLine(lineNumber);
              const active = owner?.id === activeFeature.id;
              const trimmed = line.trim();
              const isComment =
                trimmed.startsWith('/*') ||
                trimmed.startsWith('*') ||
                trimmed.startsWith('*/') ||
                trimmed.startsWith('//') ||
                trimmed.includes('/*');
              if (!owner) {
                return (
                  <div key={lineNumber} className="flex items-start gap-2 px-1">
                    <span className="w-6 shrink-0 select-none text-right text-[9.5px] text-muted/60">
                      {lineNumber}
                    </span>
                    <span
                      className={clsx(
                        'min-w-0 flex-1 whitespace-pre-wrap break-words',
                        isComment ? 'text-muted/65' : 'text-paper/85',
                      )}
                    >
                      {line.length > 0 ? line : ' '}
                    </span>
                  </div>
                );
              }
              return (
                <button
                  key={lineNumber}
                  type="button"
                  data-script-line={lineNumber}
                  data-feature={owner.id}
                  aria-pressed={active}
                  onClick={() => onFeatureChange(owner.id)}
                  className={clsx(
                    'flex w-full items-start gap-2 px-1 text-left transition-colors',
                    active
                      ? `${FEATURE_LINE_ACTIVE[owner.tone]} border-l-2 border-l-current`
                      : 'border-l-2 border-l-transparent text-paper/85 hover:bg-surface-2/60',
                  )}
                >
                  <span className="w-6 shrink-0 select-none text-right text-[9.5px] text-muted/60">
                    {lineNumber}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                    {line.length > 0 ? line : ' '}
                  </span>
                </button>
              );
            })}
          </div>
          {command && (
            <pre className="whitespace-pre-wrap break-all border-t border-line/60 bg-ink/70 px-3 py-2 font-mono text-[9.5px] leading-4 text-muted">
              $ {toSamplePackagePath(command)}
            </pre>
          )}
        </div>

        <div className="min-w-0 space-y-2">
          <div
            className="flex flex-wrap gap-1.5"
            role="group"
            aria-label="链接脚本特性"
            data-testid="script-features"
          >
            {features.map((feature) => (
              <button
                key={feature.id}
                type="button"
                data-testid={`script-feature-${feature.id}`}
                aria-pressed={feature.id === activeFeature.id}
                onClick={() => onFeatureChange(feature.id)}
                className={clsx(
                  'min-w-0 rounded-lg border px-2 py-1.5 text-left font-mono text-[10px] transition-colors',
                  feature.id === activeFeature.id
                    ? FEATURE_TONE[feature.tone]
                    : 'border-line/70 bg-ink/45 text-muted hover:border-line-strong hover:text-paper',
                )}
              >
                <span className="block font-semibold">{feature.label}</span>
                <span className="mt-0.5 block text-[9px] opacity-75">{rangeLabel(feature.lineRanges)}</span>
              </button>
            ))}
          </div>

          <div
            className="rounded-xl border border-line/70 bg-ink/45 p-3"
            data-testid="script-feature-detail"
          >
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-[11px] font-semibold text-paper">
                {activeFeature.label}
              </span>
              <span className="font-mono text-[9.5px] text-muted">
                {rangeLabel(activeFeature.lineRanges)}
              </span>
            </div>
            <pre className="mt-2 max-h-48 overflow-auto whitespace-pre-wrap break-words rounded-lg border border-line/60 bg-ink/70 px-2.5 py-1.5 font-mono text-[9.5px] leading-4 text-paper/85">
              {activeLines.join('\n').trim()}
            </pre>
            <p className="mt-2 text-[12px] leading-5 text-muted">{activeFeature.summary}</p>
            <p className="mt-2 break-words rounded-lg border border-code/20 bg-code/5 px-2.5 py-1.5 font-mono text-[10px] leading-4 text-paper/85">
              真实 tiny_flat：{activeFeature.evidence}
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
