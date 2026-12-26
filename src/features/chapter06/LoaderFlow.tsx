import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import { Shuffle } from 'lucide-react';
import { hexPad } from '../../lib/format';
import { MemoryTheater } from './MemoryTheater';
import {
  ANNOTATION_TONE_CLASS,
  buildLoaderAnnotations,
  type LoaderAnnotation,
} from './loaderAnnotations';
import { formatMapsLine, type LoaderSnapshot, type TimelineResult } from './loaderModel';

type Props = {
  timeline: TimelineResult;
  aslr: boolean;
  seed: number;
  onToggleAslr: () => void;
  onReseed: () => void;
};

export function LoaderFlow({ timeline, aslr, seed, onToggleAslr, onReseed }: Props) {
  const [selectedMappingId, setSelectedMappingId] = useState<string | null>(null);
  const layout = timeline.layout;
  const snapshot = timeline.steps[timeline.steps.length - 1].snapshot;
  const annotations = useMemo(() => buildLoaderAnnotations(timeline), [timeline]);

  useEffect(() => {
    setSelectedMappingId(null);
  }, [timeline]);

  const mappingIds = useMemo(() => new Set(layout.mappings.map((mapping) => mapping.id)), [layout]);
  const effectiveMappingId =
    selectedMappingId && mappingIds.has(selectedMappingId)
      ? selectedMappingId
      : layout.entry.mappingId;

  return (
    <section
      className="panel overflow-hidden"
      aria-label="装载总览：一张图看全 execve 到第一次取指"
      data-testid="loader-timeline"
    >
      <div className="border-b border-line/70 bg-surface-2/60 px-4 py-3.5 sm:px-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="eyebrow">02 · Loading timeline & memory theater</p>
            <h2 className="mt-1.5 text-lg font-semibold leading-snug text-paper">
              跟着 {layout.artifactId} 一次看全装载：从 ELF 到第一次取指
            </h2>
            <p className="mt-1.5 max-w-3xl text-[12.5px] leading-6 text-muted">
              把 execve 到第一次取指的 {annotations.length} 个步骤同时画在一张图上：连线表示 ELF
              程序头 → VMA → 页表 / 物理帧 → CPU
              的对应关系，编号对应图下路线说明。程序头、权限、e_entry 与入口指令字节来自真实
              ELF；load_bias、栈地址、页表、物理帧与 TLB 为教学模拟。
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mono-chip" data-testid="annotation-counter">
              单图总览 · {annotations.length} 步
            </span>
            <span className="mono-chip">
              {layout.elfTypeName} · load_bias {hexPad(layout.loadBias, 12)}
            </span>
          </div>
        </div>
      </div>

      <div className="space-y-4 p-4 sm:p-5">
        <div
          className="rounded-xl border border-line/70 bg-ink/45 px-3 py-2.5"
          data-testid="aslr-controls"
        >
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2">
            <button
              type="button"
              role="switch"
              aria-checked={aslr}
              data-testid="aslr-toggle"
              onClick={onToggleAslr}
              className={clsx(
                'inline-flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors',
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
              onClick={onReseed}
              className={clsx(
                'inline-flex items-center gap-1 rounded-lg border border-line bg-ink/50 px-2.5 py-1.5 text-[11.5px] transition-colors',
                aslr
                  ? 'text-paper hover:border-code/40 hover:text-code'
                  : 'cursor-not-allowed text-muted/50',
              )}
            >
              <Shuffle className="h-3.5 w-3.5" aria-hidden="true" />
              换一组基址
            </button>
            <span className="mono-chip" data-testid="seed-chip">
              种子 #{seed}
            </span>
            <span className="w-full text-[11px] leading-4 text-muted">
              {aslr
                ? 'ASLR 开：ET_EXEC 的 load_bias 固定为 0，初始栈与 vDSO 地址随种子变化（教学模拟）。'
                : 'ASLR 关：使用固定教学地址。'}
            </span>
          </div>
        </div>

        <MemoryTheater
          snapshot={snapshot}
          selectedMappingId={effectiveMappingId}
          onSelectMapping={setSelectedMappingId}
          annotations={annotations}
        />

        <StepLegend annotations={annotations} />
      </div>

      <div className="grid gap-4 border-t border-line/70 px-4 py-4 sm:px-5 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
        <MapsTable
          snapshot={snapshot}
          selectedMappingId={effectiveMappingId}
          onSelectMapping={setSelectedMappingId}
        />
        <RegistersCard snapshot={snapshot} />
      </div>
    </section>
  );
}

function StepLegend({ annotations }: { annotations: LoaderAnnotation[] }) {
  return (
    <div
      className="rounded-xl border border-line/70 bg-ink/45 p-3.5"
      data-testid="loader-step-legend"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-paper">
          图上编号 · {annotations.length} 步装载路线
        </h3>
        <span className="font-mono text-[10px] text-muted">按编号顺序阅读 · 所有标注同时呈现</span>
      </div>
      <ol className="mt-2.5 grid gap-1.5 min-[440px]:grid-cols-2 xl:grid-cols-3">
        {annotations.map((annotation) => {
          const tone = ANNOTATION_TONE_CLASS[annotation.tone];
          return (
            <li
              key={`${annotation.index}-${annotation.stepId}`}
              data-testid={`loader-step-${annotation.index}`}
              title={`${annotation.title}：${annotation.detail}`}
              className="flex min-w-0 items-start gap-2 rounded-lg border border-line/55 bg-ink/40 px-2.5 py-2"
            >
              <span
                className={clsx(
                  'flex h-5 w-5 shrink-0 items-center justify-center rounded-full border font-mono text-[10px] font-semibold',
                  tone.border,
                  tone.bg,
                  tone.text,
                )}
              >
                {annotation.index}
              </span>
              <span className="min-w-0 break-words text-[11px] leading-4 text-paper/85">
                {annotation.label}
              </span>
            </li>
          );
        })}
      </ol>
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
        <h3 className="text-[13px] font-semibold text-paper">/proc/&lt;pid&gt;/maps 风格视图</h3>
        <span className="font-mono text-[10px] text-muted">装载完成后的全部 VMA · 点击行聚焦</span>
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
            <p className="px-3 py-3 text-muted">尚无映射</p>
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
        权限来自真实 PF_R/W/X；堆（heap）在 execve 阶段尚未创建。tiny_flat 无解释器，栈与 vDSO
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
        <h3 className="text-[13px] font-semibold text-paper">寄存器与最终快照</h3>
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
