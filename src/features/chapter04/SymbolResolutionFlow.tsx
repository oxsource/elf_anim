import { useMemo } from 'react';
import clsx from 'clsx';
import { motion } from 'framer-motion';
import { AlertTriangle, CheckCircle2, GitMerge } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { toSamplePackagePath } from '../../data/samples';
import { findFinalSymbol } from './linkFacts';
import {
  bindLabel,
  simulateSymbolResolution,
  type LinkBind,
  type LinkObjectInput,
  type ResolutionEntry,
  type SymbolResolutionResult,
} from './linkerModel';
import type { CalcLinkData, ParsedSampleArtifact } from './useCalcLinkData';
import { usePrefersReducedMotion } from '../chapter06/usePrefersReducedMotion';

type ScenarioId = 'weak_only' | 'override' | 'duplicate';

type ScenarioSpec = {
  id: ScenarioId;
  title: string;
  objects: string[];
  realPath?: string;
};

const SCENARIOS: ScenarioSpec[] = [
  {
    id: 'weak_only',
    title: '只有弱定义',
    objects: ['start.o', 'pick_main.o', 'weak.o'],
    realPath: 'calc/calc_weak',
  },
  {
    id: 'override',
    title: '强定义覆盖弱定义',
    objects: ['start.o', 'pick_main.o', 'weak.o', 'strong.o'],
    realPath: 'calc/calc_strong',
  },
  {
    id: 'duplicate',
    title: '两个强定义',
    objects: ['start.o', 'pick_main.o', 'strong.o', 'strong2.o'],
  },
];

type ScenarioResult = {
  spec: ScenarioSpec;
  inputs: LinkObjectInput[];
  simulation: SymbolResolutionResult;
  pickEntry?: ResolutionEntry;
  realArtifact?: ParsedSampleArtifact;
  realScenario?: CalcLinkData['scenarios']['duplicate_strong'];
  realBind?: LinkBind;
  realAddress?: bigint;
  realExit?: number;
  realMatches: boolean;
  command?: string;
};

function resolutionStatusLabel(entry?: ResolutionEntry): string {
  switch (entry?.status) {
    case 'strong':
      return '强定义获胜';
    case 'weak':
      return '弱定义被选中（无强定义）';
    case 'conflict':
      return '多个强定义冲突';
    case 'undefined':
      return '未解析引用';
    default:
      return '没有候选定义';
  }
}

function buildScenarioResult(data: CalcLinkData, spec: ScenarioSpec): ScenarioResult {
  const inputs = spec.objects
    .map((id) => data.objects[id]?.layoutItem.object)
    .filter(Boolean) as LinkObjectInput[];
  const simulation = simulateSymbolResolution(inputs);
  const pickEntry = simulation.entries.find((entry) => entry.symbol === 'calc_pick');
  const realScenario = spec.id === 'duplicate' ? data.scenarios.duplicate_strong : undefined;
  const realArtifact =
    spec.id === 'weak_only'
      ? data.finals.calcWeak
      : spec.id === 'override'
        ? data.finals.calcStrong
        : undefined;
  const realSymbol = realArtifact ? findFinalSymbol(realArtifact.elf, 'calc_pick') : undefined;
  const realBind = realSymbol ? bindLabel(realSymbol.bind) : undefined;
  const realExit = realArtifact?.artifact.run?.exitCode;
  const realMatches =
    spec.id === 'duplicate'
      ? simulation.conflicts.length > 0 &&
        realScenario !== undefined &&
        realScenario.exitCode !== 0 &&
        realScenario.stderr.includes("multiple definition of `calc_pick'")
      : spec.id === 'weak_only'
        ? pickEntry?.status === 'weak' && realBind === 'weak' && realExit === 11
        : pickEntry?.status === 'strong' &&
          pickEntry.winner?.objectId === 'strong.o' &&
          realBind === 'global' &&
          realExit === 22;
  const command =
    spec.id === 'duplicate'
      ? realScenario?.command
      : data.sample.build.commands.find((candidate) =>
          candidate.includes(spec.id === 'weak_only' ? 'calc_weak' : 'calc_strong'),
        );

  return {
    spec,
    inputs,
    simulation,
    pickEntry,
    realArtifact,
    realScenario,
    realBind,
    realAddress: realSymbol?.value,
    realExit,
    realMatches,
    command,
  };
}

function diagnosticLine(stderr?: string): string {
  const lines = (stderr ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return (
    lines.find((line) => line.includes('multiple definition')) ??
    lines[0] ??
    "multiple definition of `calc_pick'"
  );
}

function FlowConnector({ delay, reducedMotion }: { delay: number; reducedMotion: boolean }) {
  return (
    <div className="relative flex h-6 justify-center" aria-hidden="true">
      <span className="h-full w-px bg-gradient-to-b from-line via-code/50 to-line" />
      {!reducedMotion && (
        <motion.span
          className="absolute h-1.5 w-1.5 rounded-full bg-code shadow-[0_0_8px] shadow-code/70"
          initial={{ top: '0%', opacity: 0 }}
          animate={{ top: ['0%', '100%'], opacity: [0, 1, 1, 0] }}
          transition={{ duration: 1.5, repeat: Infinity, ease: 'easeInOut', delay }}
        />
      )}
    </div>
  );
}

function ScenarioColumn({
  result,
  index,
  reducedMotion,
}: {
  result: ScenarioResult;
  index: number;
  reducedMotion: boolean;
}) {
  const { spec, inputs, pickEntry, realArtifact, realScenario, realBind, realAddress, realExit } =
    result;
  const isDuplicate = spec.id === 'duplicate';
  const statusTone =
    pickEntry?.status === 'conflict' || isDuplicate
      ? 'text-danger'
      : pickEntry?.status === 'weak'
        ? 'text-bss'
        : 'text-rodata';
  const winner = pickEntry?.winner;
  const realName = realArtifact?.artifact.path.split('/').pop() ?? '真实 ld 失败';
  const flowTone = isDuplicate ? 'border-danger/35 bg-danger/5' : 'border-line/80 bg-ink/45';

  return (
    <article
      className={clsx('flex min-w-0 flex-col rounded-2xl border p-3.5', flowTone)}
      data-testid={`symbol-flow-${spec.id}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[13px] font-semibold text-paper">{spec.title}</h3>
        <span className="font-mono text-[9.5px] text-muted">{spec.objects.join(' → ')}</span>
      </div>

      <div
        className="mt-3 rounded-xl border border-line/70 bg-ink/50 p-2.5"
        data-testid={`symbol-flow-input-${spec.id}`}
      >
        <p className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-muted">
          输入定义
        </p>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {inputs.map((object) => (
            <span
              key={object.id}
              className="rounded-md border border-line/70 bg-surface/50 px-1.5 py-0.5 font-mono text-[9.5px] text-paper/80"
            >
              {object.id}
            </span>
          ))}
        </div>
        <div className="mt-2 flex flex-wrap gap-1">
          {(pickEntry?.definitions ?? []).map((definition) => (
            <span
              key={`${definition.objectId}-${definition.bind}`}
              className={clsx(
                'rounded-md border px-1.5 py-0.5 font-mono text-[9.5px]',
                definition.weak
                  ? 'border-bss/35 bg-bss/10 text-bss'
                  : 'border-code/30 bg-code/10 text-code',
              )}
            >
              {definition.objectId} · calc_pick = {definition.weak ? 'WEAK' : 'GLOBAL'}
            </span>
          ))}
        </div>
      </div>

      <FlowConnector delay={index * 0.25} reducedMotion={reducedMotion} />

      <div
        className="rounded-xl border border-line/70 bg-ink/50 p-2.5"
        data-testid={`symbol-flow-decision-${spec.id}`}
      >
        <p className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-muted">
          链接器选择
        </p>
        <p className={clsx('mt-1.5 text-[11.5px] font-semibold', statusTone)}>
          {resolutionStatusLabel(pickEntry)}
        </p>
        {winner && (
          <p className="mt-1 font-mono text-[9.5px] leading-4 text-muted">
            胜出：{winner.objectId}（{winner.bind === 'weak' ? 'WEAK' : 'GLOBAL'}）进入输出符号表
          </p>
        )}
        {isDuplicate && (
          <p className="mt-1 font-mono text-[9.5px] leading-4 text-danger">
            {diagnosticLine(realScenario?.stderr)}
          </p>
        )}
      </div>

      <FlowConnector delay={index * 0.25 + 0.4} reducedMotion={reducedMotion} />

      <div
        className={clsx(
          'flex flex-1 flex-col rounded-xl border p-2.5',
          result.realMatches ? 'border-rodata/35 bg-rodata/5' : 'border-danger/35 bg-danger/5',
        )}
        data-testid={`symbol-flow-output-${spec.id}`}
      >
        <p className="font-mono text-[9.5px] font-semibold uppercase tracking-wider text-muted">
          最终输出
        </p>
        {realArtifact ? (
          <>
            <p className="mt-1.5 font-mono text-[10.5px] font-semibold text-paper">
              {realName} · {realBind?.toUpperCase() ?? '—'} · 退出码 {realExit}
            </p>
            <p className="mt-1 font-mono text-[9.5px] leading-4 text-muted">
              calc_pick @{' '}
              {realAddress !== undefined ? `0x${realAddress.toString(16).padStart(8, '0')}` : '—'}
              ；真实 ELF 符号绑定为 {realBind?.toUpperCase() ?? '—'}
            </p>
          </>
        ) : (
          <>
            <p className="mt-1.5 font-mono text-[10.5px] font-semibold text-danger">
              未生成可执行文件 · 退出码 {realScenario?.exitCode ?? 1}
            </p>
            <p className="mt-1 font-mono text-[9.5px] leading-4 text-danger">
              {diagnosticLine(realScenario?.stderr)}
            </p>
          </>
        )}
        <p
          className={clsx(
            'mt-2 flex items-start gap-1.5 rounded-md border px-2 py-1.5 text-[10px] leading-4',
            result.realMatches
              ? 'border-rodata/25 bg-rodata/5 text-rodata'
              : 'border-danger/30 bg-danger/5 text-danger',
          )}
          data-testid={`symbol-flow-check-${spec.id}`}
        >
          {result.realMatches ? (
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          ) : (
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          )}
          <span>
            {result.realMatches
              ? spec.id === 'weak_only'
                ? '✓ 决议结果与真实 calc_weak 一致：弱定义被选中，最终符号 WEAK，退出码 11。'
                : spec.id === 'override'
                  ? '✓ 决议结果与真实 calc_strong 一致：强定义获胜，最终符号 GLOBAL，退出码 22。'
                  : '✓ 与真实 ld 错误一致：multiple definition of `calc_pick`（strong2.o 与 strong.o）。'
              : '决议结果与真实产物不一致，请检查。'}
          </span>
        </p>
        {result.command && (
          <p
            className="mt-1.5 break-all font-mono text-[8.5px] leading-4 text-muted"
            title={result.command}
          >
            {toSamplePackagePath(result.command)}
          </p>
        )}
      </div>
    </article>
  );
}

export function SymbolResolutionFlow({ data }: { data: CalcLinkData }) {
  const reducedMotion = usePrefersReducedMotion();
  const results = useMemo(() => SCENARIOS.map((spec) => buildScenarioResult(data, spec)), [data]);

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="强 / 弱符号决议"
      data-testid="symbol-resolution"
    >
      <SectionHeading
        eyebrow="04 · Symbol resolution"
        title="符号决议：强定义、弱定义与重复定义"
        description="三种情况并列展示链接器如何从候选定义选择最终输出：输入对象里的 calc_pick 定义 → 链接器按强弱规则决议 → 可执行文件符号或真实 ld 报错。每个流程有脉冲动画沿链路移动；全程可同时对照三种结果。"
        right={
          <span className="mono-chip">
            <GitMerge className="h-3 w-3" aria-hidden="true" />
            calc_pick 三种决议对照
          </span>
        }
      />
      <div className="mt-4 grid gap-3 xl:grid-cols-3" data-testid="symbol-resolution-flow">
        {results.map((result, index) => (
          <ScenarioColumn
            key={result.spec.id}
            result={result}
            index={index}
            reducedMotion={reducedMotion}
          />
        ))}
      </div>
    </section>
  );
}
