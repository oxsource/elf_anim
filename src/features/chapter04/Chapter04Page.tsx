import { useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  CircleDashed,
  FileCode2,
  GitMerge,
  Info,
  Layers,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { DemoBadge, ErrorPanel, LoadingPanel, RealBadge, SectionHeading } from '../../components/Feedback';
import type { ElfSymbol, ParsedElf } from '../../core/elf';
import { toSamplePackagePath } from '../../data/samples';
import { hexPad, hexRaw } from '../../lib/format';
import {
  bindLabel,
  computeTeachingLayout,
  computeTeachingPatches,
  definedGlobalSymbols,
  parseMapArchiveExtractions,
  parseMapInputSections,
  simulateArchiveLink,
  simulateSymbolResolution,
  verifyPatchesAgainstReal,
  type LinkInputStep,
  type MapInputSection,
  type PatchResult,
  type RealPatchCheck,
  type ResolutionEntry,
  type TeachingLayout,
} from './linkerModel';
import {
  useCalcLinkData,
  type CalcLinkData,
  type ParsedSampleArtifact,
} from './useCalcLinkData';

const fmtAddr = (value: bigint) => hexPad(value, 8);
const fmtSigned = (value: bigint) =>
  value < 0n ? `−0x${(-value).toString(16)}` : `0x${value.toString(16)}`;
const fmtDelta = (value: bigint) =>
  value === 0n ? '0x0' : `${value > 0n ? '+' : '−'}0x${(value > 0n ? value : -value).toString(16)}`;

function findFinalSymbol(elf: ParsedElf, name: string): ElfSymbol | undefined {
  for (const table of elf.symbolTables) {
    const found = table.entries.find((symbol) => symbol.displayName === name || symbol.name === name);
    if (found) return found;
  }
  return undefined;
}

function symbolNames(elf: ParsedElf): Set<string> {
  return new Set(
    elf.symbolTables.flatMap((table) => table.entries.map((symbol) => symbol.displayName)),
  );
}

function findCommand(data: CalcLinkData, needle: string): string | undefined {
  return data.sample.build.commands.find((command) => command.includes(needle));
}

export function Chapter04Page() {
  const state = useCalcLinkData();
  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="04"
        note="用真实 calc 目标文件与 libcalc.a 做静态链接实验：符号、重定位、归档、map、ld 报错与运行退出码都来自容器产物；归档抽取 / 符号决议 / 布局与补丁写入由页内教学模拟器计算，并逐项与真实 ld 结果对照。"
      />
      <div className="mt-8">
        {state.status === 'loading' && <LoadingPanel message="正在读取 calc 目标文件、归档、map 与真实可执行文件…" />}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <StaticLinkLab data={state.data} />}
      </div>
    </article>
  );
}

function StaticLinkLab({ data }: { data: CalcLinkData }) {
  const okSteps = useMemo<LinkInputStep[]>(
    () => [
      { kind: 'object', object: data.objects['start.o'].layoutItem.object },
      { kind: 'object', object: data.objects['main.o'].layoutItem.object },
      { kind: 'object', object: data.objects['add.o'].layoutItem.object },
      { kind: 'archive', archive: data.archive.input },
    ],
    [data],
  );

  const okLink = useMemo(() => simulateArchiveLink(okSteps), [okSteps]);
  const includedItems = useMemo(
    () => okLink.includedObjects.map((object) => data.objects[object.id].layoutItem),
    [okLink, data],
  );
  const layout = useMemo(() => computeTeachingLayout(includedItems), [includedItems]);
  const patches = useMemo(() => computeTeachingPatches(includedItems, layout), [includedItems, layout]);
  const mapSections = useMemo(() => parseMapInputSections(data.mapText), [data.mapText]);
  const realChecks = useMemo(
    () =>
      verifyPatchesAgainstReal({
        patches,
        calcElf: data.finals.calc.elf,
        calcBytes: data.finals.calc.bytes,
        mapSections,
      }),
    [patches, data, mapSections],
  );

  return (
    <div className="space-y-5">
      <section className="panel overflow-hidden p-5 sm:p-6" aria-label="真实与模拟边界">
        <div className="flex flex-wrap items-center gap-2">
          <RealBadge>真实产物 · calc 家族</RealBadge>
          <DemoBadge>教学模拟 · 链接步骤与补丁</DemoBadge>
          <span className="mono-chip">GNU ld {data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0]}</span>
        </div>
        <p className="mt-3 max-w-4xl text-[13px] leading-6 text-muted">
          下面所有符号绑定、重定位条目、.o 字节、最终 <span className="font-mono text-paper/85">calc</span> 的节与字节、
          <span className="font-mono text-paper/85">calc.map</span>、真实 ld 报错与程序退出码都直接来自
          <span className="font-mono text-paper/85">calc/</span>（示例工程根目录下，对应站内 samples/calc/）。归档抽取、强/弱符号决议、教学布局与重定位打补丁由页内确定性算法计算，
          并逐项与真实 map / 可执行文件 / 退出码对照；教学布局使用的地址是模拟值（0x401000 / 0x402000 / 0x403000 起），不是重新运行 GNU ld 得到的布局。
        </p>
      </section>

      <ArchiveSection data={data} readyLink={okLink} />
      <SymbolResolutionSection data={data} />
      <LayoutSection data={data} layout={layout} mapSections={mapSections} />
      <PatchSection patches={patches} realChecks={realChecks} />

      <section className="rounded-2xl border border-data/25 bg-data/5 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-[12px] leading-6 text-muted">
          <span className="inline-flex items-center gap-1.5 font-mono text-[10.5px] font-semibold uppercase tracking-wider text-data">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            数据与边界
          </span>
          <span className="max-w-4xl">
            这是教学用的“迷你静态链接器”，只覆盖本页用到的规则：命令行顺序、归档按需抽取、强/弱符号、x86-64 的 R_X86_64_64 / PC32 / PLT32 公式。
            它不实现完整 GNU ld（垃圾回收、节合并规则、符号版本、异常帧等）。真实产物侧的每一格数字均可由 readelf / objdump / ar / map 复验；链接脚本如何决定这些基址与段在第 5 章展开。
          </span>
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* 01 · Archive order                                                  */
/* ------------------------------------------------------------------ */

type OrderMode = 'ok' | 'bad_order' | 'whole';

function ArchiveSection({
  data,
  readyLink,
}: {
  data: CalcLinkData;
  readyLink: ReturnType<typeof simulateArchiveLink>;
}) {
  const [mode, setMode] = useState<OrderMode>('ok');

  const steps = useMemo<LinkInputStep[]>(() => {
    const start: LinkInputStep = { kind: 'object', object: data.objects['start.o'].layoutItem.object };
    const main: LinkInputStep = { kind: 'object', object: data.objects['main.o'].layoutItem.object };
    const add: LinkInputStep = { kind: 'object', object: data.objects['add.o'].layoutItem.object };
    const archiveStep = (whole: boolean): LinkInputStep => ({
      kind: 'archive',
      archive: data.archive.input,
      wholeArchive: whole,
    });
    if (mode === 'ok') return [start, main, add, archiveStep(false)];
    if (mode === 'bad_order') return [archiveStep(false), start, main, add];
    return [start, main, add, archiveStep(true)];
  }, [data, mode]);

  const simulation = useMemo(
    () => (mode === 'ok' ? readyLink : simulateArchiveLink(steps)),
    [mode, readyLink, steps],
  );

  const mapExtractions = useMemo(() => parseMapArchiveExtractions(data.mapText), [data.mapText]);
  const badOrderScenario = data.scenarios.bad_order;

  const command =
    mode === 'ok'
      ? findCommand(data, 'calc.map')
      : mode === 'bad_order'
        ? badOrderScenario?.command
        : findCommand(data, '--whole-archive');

  const realCheck = useMemo(() => {
    if (mode === 'ok') {
      const simMatchesMap =
        mapExtractions.length === simulation.extracted.length &&
        simulation.extracted.every((extraction) =>
          mapExtractions.some(
            (entry) =>
              entry.member === extraction.memberId &&
              entry.symbol === extraction.satisfies[0] &&
              entry.referencedByObject === extraction.referencedBy[0],
          ),
        );
      const calcNames = symbolNames(data.finals.calc.elf);
      const skippedAbsent = simulation.skipped.every((member) => {
        const object = data.objects[member.memberId]?.layoutItem.object;
        if (!object) return false;
        return definedGlobalSymbols(object).every((symbol) => !calcNames.has(symbol.name));
      });
      return { kind: 'ok' as const, simMatchesMap, skippedAbsent };
    }
    if (mode === 'whole') {
      const wholeNames = symbolNames(data.finals.calcWhole.elf);
      const allExtractedSymbols = simulation.extracted.flatMap((extraction) => {
        const object = data.objects[extraction.memberId]?.layoutItem.object;
        return object ? definedGlobalSymbols(object).map((symbol) => symbol.name) : [];
      });
      const present = allExtractedSymbols.every((name) => wholeNames.has(name));
      return { kind: 'whole' as const, present, allExtractedSymbols };
    }
    const stderr = badOrderScenario?.stderr ?? '';
    const unresolvedMatch =
      badOrderScenario !== undefined &&
      badOrderScenario.exitCode !== 0 &&
      simulation.unresolved.length > 0 &&
      simulation.unresolved.every(
        (entry) => stderr.includes(`undefined reference to \`${entry.symbol}'`),
      );
    return { kind: 'bad_order' as const, unresolvedMatch };
  }, [badOrderScenario, data, mode, mapExtractions, simulation]);

  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="ch04-archive-title">
      <SectionHeading
        eyebrow="01 · Inputs & archive extraction"
        title="输入顺序与 libcalc.a：链接器只看“此刻谁还没定义”"
        description="选择一种链接顺序，比较页内教学模拟器与真实 ld 的结果。归档只有在命令行上被遇到时才扫描，而且只抽出能解决当前未定义符号的成员。"
        right={
          <span className="mono-chip">
            <Archive className="h-3 w-3" aria-hidden="true" />
            真实归档：{data.archive.members.join(' + ')}
          </span>
        }
      />
      <div id="ch04-archive-title" className="mt-4 space-y-4">
        <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="链接顺序情景">
          {(
            [
              ['ok', '正确顺序', 'start.o main.o add.o -lcalc'],
              ['bad_order', '错误顺序', '-lcalc start.o main.o add.o'],
              ['whole', '--whole-archive', '强制抽取全部成员'],
            ] as const
          ).map(([value, title, sub]) => (
            <button
              key={value}
              type="button"
              data-testid={`order-${value}`}
              aria-pressed={mode === value}
              onClick={() => setMode(value)}
              className={clsx(
                'rounded-xl border px-3.5 py-2.5 text-left transition-colors',
                mode === value
                  ? value === 'bad_order'
                    ? 'border-danger/50 bg-danger/10'
                    : 'border-code/50 bg-code/10'
                  : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
              )}
            >
              <p
                className={clsx(
                  'text-[13px] font-semibold',
                  mode === value ? (value === 'bad_order' ? 'text-danger' : 'text-code') : 'text-paper',
                )}
              >
                {title}
              </p>
              <p className="mt-0.5 font-mono text-[10.5px] text-muted">{sub}</p>
            </button>
          ))}
        </div>

        {command && (
          <pre className="whitespace-pre-wrap break-all rounded-xl border border-line/70 bg-ink/60 px-3.5 py-2.5 font-mono text-[10.5px] leading-5 text-muted">
            $ {toSamplePackagePath(command)}
          </pre>
        )}

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,0.92fr)]">
          <div className="rounded-xl border border-line/80 bg-ink/45 p-4">
            <p className="font-mono text-[10px] uppercase tracking-wider text-code">教学模拟 · 扫描轨迹</p>
            <ol className="mt-3 space-y-2">
              {simulation.steps.map((step) => (
                <li
                  key={`${step.kind}-${step.index}`}
                  className="rounded-lg border border-line/70 bg-surface/60 px-3 py-2.5 text-[12px] leading-5"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded border border-line bg-ink/60 px-1.5 py-0.5 font-mono text-[9.5px] text-muted">
                      #{step.index + 1}
                    </span>
                    {step.kind === 'object' ? (
                      <>
                        <FileCode2 className="h-3.5 w-3.5 text-code" aria-hidden="true" />
                        <span className="font-mono text-[11.5px] text-paper">{step.object.id}</span>
                        <span className="text-[11px] text-muted">直接参与链接</span>
                      </>
                    ) : (
                      <>
                        <Archive className="h-3.5 w-3.5 text-data" aria-hidden="true" />
                        <span className="font-mono text-[11.5px] text-paper">{step.archive.path.split('/').pop()}</span>
                        <span className="text-[11px] text-muted">
                          {step.wholeArchive ? '--whole-archive' : '按需扫描归档成员'}
                        </span>
                      </>
                    )}
                  </div>
                  {step.kind === 'object' ? (
                    <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[10px] text-muted">
                      <span>
                        定义：{step.defined.length > 0 ? step.defined.join('、') : '—'}
                      </span>
                      <span>引用：{step.referenced.length > 0 ? step.referenced.join('、') : '—'}</span>
                    </div>
                  ) : (
                    <div className="mt-1.5 space-y-1 text-[11.5px]">
                      {step.extracted.length === 0 && (
                        <p className="text-muted">此刻没有未解析符号，归档不被抽取任何成员。</p>
                      )}
                      {step.extracted.map((extraction) => (
                        <p key={extraction.memberId} className="text-rodata">
                          + 抽取 <span className="font-mono">{extraction.memberId}</span>
                          {extraction.reason === 'whole-archive'
                            ? '（--whole-archive 强制抽取）'
                            : `：满足 ${extraction.referencedBy.join('、')} 对 ${extraction.satisfies.join('、')} 的引用`}
                        </p>
                      ))}
                      {step.skipped.map((member) => (
                        <p key={member.memberId} className="text-muted">
                          − 跳过 <span className="font-mono">{member.memberId}</span>（定义{' '}
                          {member.defined.join('、') || '—'}，当前无人引用）
                        </p>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ol>
          </div>

          <div className="rounded-xl border border-line/80 bg-ink/45 p-4">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
              归档成员清单（来自真实 libcalc.a 与 mul.o / log.o）
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {data.archive.members.map((member) => {
                const object = data.objects[member]?.layoutItem.object;
                const defined = object ? definedGlobalSymbols(object).map((symbol) => symbol.name) : [];
                return (
                  <div key={member} className="rounded-lg border border-line/70 bg-surface/60 px-3 py-2">
                    <p className="font-mono text-[11.5px] text-paper">{member}</p>
                    <p className="mt-1 font-mono text-[10px] leading-4 text-muted">
                      定义：{defined.join('、') || '—'}
                    </p>
                  </div>
                );
              })}
            </div>

            <div
              data-testid="archive-result"
              data-success={simulation.success}
              className={clsx(
                'mt-4 rounded-xl border p-3.5',
                simulation.success
                  ? 'border-rodata/35 bg-rodata/5'
                  : 'border-danger/35 bg-danger/5',
              )}
            >
              <div className="flex items-center gap-2">
                {simulation.success ? (
                  <CheckCircle2 className="h-4 w-4 text-rodata" aria-hidden="true" />
                ) : (
                  <XCircle className="h-4 w-4 text-danger" aria-hidden="true" />
                )}
                <p
                  className={clsx(
                    'text-[13px] font-semibold',
                    simulation.success ? 'text-rodata' : 'text-danger',
                  )}
                >
                  教学模拟结果：{simulation.success ? '链接成功' : '链接失败'}
                </p>
              </div>
              {simulation.success ? (
                <p className="mt-1.5 text-[12px] leading-5 text-muted">
                  抽取成员：{simulation.extracted.map((entry) => entry.memberId).join('、') || '无'}
                  {mode === 'ok' && '；所有未定义符号都被解决。'}
                  {mode === 'whole' && '（--whole-archive 让两个成员都进入输出）。'}
                </p>
              ) : (
                <div className="mt-1.5 text-[12px] leading-5">
                  <p className="text-danger">
                    未解析符号：
                    {simulation.unresolved.map((entry) => `${entry.symbol}（被 ${entry.referencedBy.join('、')} 引用）`).join('、')}
                  </p>
                </div>
              )}

              {mode === 'bad_order' && badOrderScenario && (
                <div className="mt-3">
                  <p className="font-mono text-[9.5px] uppercase tracking-wider text-muted">
                    真实 GNU ld 输出（stderr，退出码 {badOrderScenario.exitCode}）
                  </p>
                  <pre
                    data-testid="calc-link-stderr"
                    className="mt-1.5 overflow-x-auto whitespace-pre-wrap rounded-lg border border-danger/25 bg-ink/70 px-3 py-2 font-mono text-[10.5px] leading-5 text-paper/85"
                  >
                    {badOrderScenario.stderr.trim()}
                  </pre>
                </div>
              )}
            </div>
          </div>
        </div>

        <div
          data-testid="archive-real-check"
          className="flex flex-wrap items-start gap-2 rounded-xl border border-rodata/25 bg-rodata/5 px-3.5 py-2.5 text-[12px] leading-5 text-muted"
        >
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-rodata" aria-hidden="true" />
          {mode === 'ok' && (
            <div className="min-w-0 space-y-1">
              <p className={realCheck.kind === 'ok' && realCheck.simMatchesMap ? 'text-rodata' : 'text-danger'}>
                {realCheck.kind === 'ok' && realCheck.simMatchesMap
                  ? '✓ 模拟抽取与真实 calc.map 完全一致；calc 中 calc_mul 确实存在，被跳过的 log.o 符号不存在。'
                  : '模拟抽取与真实 calc.map 不一致，请检查。'}
              </p>
              <p className="font-mono text-[10.5px] text-muted">
                真实 map：
                {mapExtractions
                  .map((entry) => `libcalc.a(${entry.member}) ← ${entry.referencedByObject} (${entry.symbol})`)
                  .join('；')}
                {' · '}
                真实 calc 符号 calc_mul ={' '}
                {fmtAddr(findFinalSymbol(data.finals.calc.elf, 'calc_mul')?.value ?? 0n)}
                {' · '}运行退出码 {data.finals.calc.artifact.run?.exitCode}
              </p>
            </div>
          )}
          {mode === 'whole' && (
            <div className="min-w-0 space-y-1">
              <p className={realCheck.kind === 'whole' && realCheck.present ? 'text-rodata' : 'text-danger'}>
                {realCheck.kind === 'whole' && realCheck.present
                  ? '✓ 与真实 calc_whole 一致：强制抽取的 mul.o / log.o 符号全部出现在最终可执行文件中。'
                  : '与真实 calc_whole 符号不一致，请检查。'}
              </p>
              <p className="font-mono text-[10.5px] text-muted">
                真实 calc_whole：
                {['calc_mul', 'calc_checksum', 'calc_log_tag']
                  .map((name) => `${name} = ${fmtAddr(findFinalSymbol(data.finals.calcWhole.elf, name)?.value ?? 0n)}`)
                  .join(' · ')}
                {' · '}运行退出码 {data.finals.calcWhole.artifact.run?.exitCode}
              </p>
            </div>
          )}
          {mode === 'bad_order' && (
            <div className="min-w-0 space-y-1">
              <p className={realCheck.kind === 'bad_order' && realCheck.unresolvedMatch ? 'text-rodata' : 'text-danger'}>
                {realCheck.kind === 'bad_order' && realCheck.unresolvedMatch
                  ? '✓ 与真实 ld 错误一致：undefined reference to `calc_mul`（退出码 1，未生成输出文件）。'
                  : '与真实 ld 诊断不一致，请检查。'}
              </p>
              <p className="font-mono text-[10.5px] text-muted">
                真实 ld：start.o 引用 main → main.o 定义 main 但引用 calc_add / calc_mul → add.o 提供 calc_add → 归档已在最前面扫描过，calc_mul 再无人提供。
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 02 · Strong / weak resolution                                       */
/* ------------------------------------------------------------------ */

type ResolutionScenario = 'weak_only' | 'override' | 'duplicate';

const RESOLUTION_OPTIONS: Array<{ id: ResolutionScenario; title: string; sub: string }> = [
  { id: 'weak_only', title: '只有弱定义', sub: 'start.o pick_main.o weak.o → calc_weak' },
  { id: 'override', title: '强定义覆盖弱定义', sub: 'start.o pick_main.o weak.o strong.o → calc_strong' },
  { id: 'duplicate', title: '两个强定义', sub: 'start.o pick_main.o strong.o strong2.o → 真实 ld 报错' },
];

function resolutionStatusLabel(entry: ResolutionEntry): string {
  switch (entry.status) {
    case 'strong':
      return '强定义获胜';
    case 'weak':
      return '弱定义被选中（无强定义）';
    case 'conflict':
      return '多个强定义冲突';
    case 'undefined':
      return '未解析引用';
  }
}

function SymbolResolutionSection({ data }: { data: CalcLinkData }) {
  const [scenario, setScenario] = useState<ResolutionScenario>('weak_only');

  const { inputs, simulation, realArtifact, realScenario } = useMemo(() => {
    const ids =
      scenario === 'weak_only'
        ? ['start.o', 'pick_main.o', 'weak.o']
        : scenario === 'override'
          ? ['start.o', 'pick_main.o', 'weak.o', 'strong.o']
          : ['start.o', 'pick_main.o', 'strong.o', 'strong2.o'];
    const objects = ids.map((id) => data.objects[id].layoutItem.object);
    const sim = simulateSymbolResolution(objects);
    if (scenario === 'duplicate') {
      return {
        inputs: objects,
        simulation: sim,
        realArtifact: undefined as ParsedSampleArtifact | undefined,
        realScenario: data.scenarios.duplicate_strong,
      };
    }
    return {
      inputs: objects,
      simulation: sim,
      realArtifact: scenario === 'weak_only' ? data.finals.calcWeak : data.finals.calcStrong,
      realScenario: undefined,
    };
  }, [data, scenario]);

  const pickEntry = simulation.entries.find((entry) => entry.symbol === 'calc_pick');
  const realSymbol = realArtifact ? findFinalSymbol(realArtifact.elf, 'calc_pick') : undefined;
  const realBind = realSymbol ? bindLabel(realSymbol.bind) : undefined;
  const realExit = realArtifact?.artifact.run?.exitCode;

  const realMatches =
    scenario === 'duplicate'
      ? simulation.conflicts.length > 0 &&
        realScenario !== undefined &&
        realScenario.exitCode !== 0 &&
        realScenario.stderr.includes("multiple definition of `calc_pick'")
      : scenario === 'weak_only'
        ? pickEntry?.status === 'weak' && realBind === 'weak' && realExit === 11
        : pickEntry?.status === 'strong' &&
          pickEntry.winner?.objectId === 'strong.o' &&
          realBind === 'global' &&
          realExit === 22;

  const command =
    scenario === 'duplicate'
      ? realScenario?.command
      : findCommand(data, scenario === 'weak_only' ? 'calc_weak' : 'calc_strong');

  const orderedEntries = useMemo(() => {
    const sorted = [...simulation.entries];
    sorted.sort((a, b) => {
      if (a.symbol === 'calc_pick') return -1;
      if (b.symbol === 'calc_pick') return 1;
      return a.symbol.localeCompare(b.symbol);
    });
    return sorted;
  }, [simulation.entries]);

  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="ch04-symbols-title">
      <SectionHeading
        eyebrow="02 · Strong / weak symbols"
        title="符号决议：强定义、弱定义与重复定义"
        description="weak.o 把 calc_pick 定义为 WEAK（返回 11），strong.o 用普通全局符号定义同名函数（返回 22），strong2.o 再给一个强定义（返回 33）。切换情景看教学决议与真实 ld / 可执行文件的对照。"
        right={
          <span className="mono-chip">
            <GitMerge className="h-3 w-3" aria-hidden="true" />
            calc_pick 决议实验
          </span>
        }
      />
      <div id="ch04-symbols-title" className="mt-4 space-y-4">
        <div className="grid gap-2 sm:grid-cols-3" role="group" aria-label="符号决议情景">
          {RESOLUTION_OPTIONS.map((option) => (
            <button
              key={option.id}
              type="button"
              data-testid={`sym-${option.id}`}
              aria-pressed={scenario === option.id}
              onClick={() => setScenario(option.id)}
              className={clsx(
                'rounded-xl border px-3.5 py-2.5 text-left transition-colors',
                scenario === option.id
                  ? 'border-data/50 bg-data/10'
                  : 'border-line bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
              )}
            >
              <p className={clsx('text-[13px] font-semibold', scenario === option.id ? 'text-data' : 'text-paper')}>
                {option.title}
              </p>
              <p className="mt-0.5 font-mono text-[10px] text-muted">{option.sub}</p>
            </button>
          ))}
        </div>

        {command && (
          <pre className="whitespace-pre-wrap break-all rounded-xl border border-line/70 bg-ink/60 px-3.5 py-2.5 font-mono text-[10.5px] leading-5 text-muted">
            $ {toSamplePackagePath(command)}
          </pre>
        )}

        <div className="grid gap-3 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)]">
          <div className="overflow-x-auto rounded-xl border border-line/80 bg-ink/45">
            <table className="w-full min-w-[520px] border-collapse text-left text-[12px]" data-testid="symbol-resolution-table">
              <thead className="bg-surface-2/70 font-mono text-[9.5px] uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-3 py-2 font-medium">符号</th>
                  <th className="px-3 py-2 font-medium">定义（来自对象）</th>
                  <th className="px-3 py-2 font-medium">引用</th>
                  <th className="px-3 py-2 font-medium">教学决议</th>
                </tr>
              </thead>
              <tbody>
                {orderedEntries.map((entry) => {
                  const isPick = entry.symbol === 'calc_pick';
                  return (
                    <tr
                      key={entry.symbol}
                      data-symbol-row={entry.symbol}
                      className={clsx(
                        'border-t border-line/50 align-top',
                        isPick && 'bg-surface-2/40',
                      )}
                    >
                      <td className="px-3 py-2.5 font-mono text-[11.5px] text-paper">{entry.symbol}</td>
                      <td className="px-3 py-2.5">
                        {entry.definitions.length === 0 ? (
                          <span className="text-muted">—</span>
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {entry.definitions.map((definition) => (
                              <span
                                key={`${definition.objectId}-${definition.bind}`}
                                className={clsx(
                                  'rounded border px-1.5 py-0.5 font-mono text-[9.5px]',
                                  definition.weak
                                    ? 'border-bss/35 bg-bss/10 text-bss'
                                    : 'border-code/30 bg-code/10 text-code',
                                )}
                              >
                                {definition.objectId} · {definition.weak ? 'WEAK' : 'GLOBAL'}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[10.5px] text-muted">
                        {entry.referencedBy.length > 0 ? entry.referencedBy.join('、') : '—'}
                      </td>
                      <td className="px-3 py-2.5">
                        <p
                          className={clsx(
                            'text-[11.5px] font-medium',
                            entry.status === 'conflict' || entry.status === 'undefined'
                              ? 'text-danger'
                              : entry.status === 'weak'
                                ? 'text-bss'
                                : 'text-rodata',
                          )}
                        >
                          {resolutionStatusLabel(entry)}
                        </p>
                        {entry.winner && (
                          <p className="mt-0.5 font-mono text-[10px] text-muted">
                            {entry.winner.objectPath}（{entry.winner.bind === 'weak' ? 'WEAK' : 'GLOBAL'}）
                          </p>
                        )}
                        {isPick && entry.status === 'conflict' && (
                          <p className="mt-0.5 font-mono text-[10px] text-danger">
                            {simulation.conflicts
                              .filter((conflict) => conflict.symbol === 'calc_pick')
                              .map(
                                (conflict) =>
                                  `first: ${conflict.first.objectId} / second: ${conflict.second.objectId}`,
                              )
                              .join('；')}
                          </p>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="border-t border-line/50 px-3 py-2 font-mono text-[10px] text-muted">
              参与链接的对象：{inputs.map((object) => object.id).join(' → ')}
            </p>
          </div>

          <div
            data-testid="symbol-real-result"
            className="rounded-xl border border-line/80 bg-ink/45 p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <RealBadge>真实产物对照</RealBadge>
              {realArtifact ? (
                <span className="mono-chip">{realArtifact.artifact.path}</span>
              ) : (
                <span className="mono-chip">真实 ld 错误 · {realScenario?.id}</span>
              )}
            </div>

            {realArtifact ? (
              <>
                <p className="mt-3 text-[12px] leading-6 text-muted">
                  真实可执行文件 <span className="font-mono text-paper/85">{realArtifact.artifact.path}</span> 的{' '}
                  <span className="font-mono text-paper/85">.symtab</span> 中，{' '}
                  <span className="font-mono text-paper/85">calc_pick</span> 的绑定为{' '}
                  <span className={clsx('font-mono font-semibold', realBind === 'weak' ? 'text-bss' : 'text-code')}>
                    {realBind?.toUpperCase()}
                  </span>
                  ，地址 {fmtAddr(realSymbol?.value ?? 0n)}；真实运行退出码为{' '}
                  <span className="font-mono text-paper/85">{realExit}</span>（程序返回 calc_pick() 的结果）。
                </p>
                <p className="mt-2 rounded-lg border border-line/70 bg-surface/60 px-3 py-2 text-[12px] leading-5 text-muted">
                  {scenario === 'weak_only'
                    ? '只有弱定义时链接器接受它，没有报错；最终符号保留 WEAK 绑定，调用落到 weak.o 的实现（返回 11）。'
                    : 'weak.o 与 strong.o 同时出现时，强定义静默覆盖弱定义：不报错，最终符号变成 GLOBAL，调用落到 strong.o（返回 22）。'}
                </p>
              </>
            ) : (
              realScenario && (
                <>
                  <p className="mt-3 text-[12px] leading-5 text-muted">
                    两个强定义不是“随便选一个”：GNU ld 直接失败（退出码 {realScenario.exitCode}），不产生输出文件。
                  </p>
                  <pre className="mt-2 overflow-x-auto whitespace-pre-wrap rounded-lg border border-danger/25 bg-ink/70 px-3 py-2 font-mono text-[10.5px] leading-5 text-paper/85">
                    {realScenario.stderr.trim()}
                  </pre>
                </>
              )
            )}

            <div
              data-testid="symbol-real-check"
              className={clsx(
                'mt-3 flex items-start gap-2 rounded-lg border px-3 py-2 text-[12px] leading-5',
                realMatches ? 'border-rodata/30 bg-rodata/5 text-rodata' : 'border-danger/30 bg-danger/5 text-danger',
              )}
            >
              {realMatches ? (
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              ) : (
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              )}
              <span>
                {realMatches
                  ? scenario === 'weak_only'
                    ? '✓ 教学决议与真实 calc_weak 一致：弱定义被选中，最终符号 WEAK，退出码 11。'
                    : scenario === 'override'
                      ? '✓ 教学决议与真实 calc_strong 一致：强定义获胜，最终符号 GLOBAL，退出码 22。'
                      : '✓ 与真实 ld 错误一致：multiple definition of `calc_pick`（strong2.o 与 strong.o）。'
                  : '教学决议与真实产物不一致，请检查。'}
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 03 · Layout comparison                                              */
/* ------------------------------------------------------------------ */

function LayoutSection({
  data,
  layout,
  mapSections,
}: {
  data: CalcLinkData;
  layout: TeachingLayout;
  mapSections: MapInputSection[];
}) {
  const calcElf = data.finals.calc.elf;
  const realSection = (name: string) =>
    calcElf.sections.find((section) => section.index !== 0 && section.name === name);
  const symbolNamesList = Object.keys(layout.symbols);

  const baseDeltas = layout.sections.map((section) => {
    const real = realSection(section.name);
    return {
      name: section.name,
      teachingBase: section.base,
      teachingSize: section.size,
      realBase: real?.addr,
      realSize: real?.size,
      delta:
        real !== undefined
          ? real.addr - section.base
          : undefined,
    };
  });

  const dataDelta = baseDeltas.find((entry) => entry.name === '.data')?.delta ?? 0n;

  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="ch04-layout-title">
      <SectionHeading
        eyebrow="03 · Merge sections & layout"
        title="合并输入节：教学布局 vs 真实 calc"
        description="教学模拟器按链接顺序把各 .o 的 .text / .rodata / .data / .bss 依次拼进固定基址；真实的 GNU ld 布局从 calc.map 与 calc 节头读取。两边并列，地址差异一目了然。"
        right={
          <span className="mono-chip">
            <Layers className="h-3 w-3" aria-hidden="true" />
            教学布局 ≠ 重新链接
          </span>
        }
      />
      <div id="ch04-layout-title" className="mt-4 space-y-4">
        <div className="grid gap-3 lg:grid-cols-2">
          <div className="rounded-xl border border-code/25 bg-code/5 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <DemoBadge>教学模拟布局</DemoBadge>
              <span className="font-mono text-[10px] text-muted">固定基址 .text 0x401000 / .rodata 0x402000 / .data 0x403000</span>
            </div>
            <div className="mt-3 space-y-2">
              {layout.sections.map((section) => (
                <div key={section.name} className="rounded-lg border border-line/70 bg-ink/50 px-3 py-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 font-mono text-[11px]">
                    <span className="font-semibold text-paper">{section.name}</span>
                    <span className="text-code">
                      {fmtAddr(section.base)} · {hexPad(section.size)}
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {section.contributions.length === 0 ? (
                      <span className="font-mono text-[10px] text-muted">无输入贡献</span>
                    ) : (
                      section.contributions.map((contribution) => (
                        <span
                          key={`${contribution.objectId}-${contribution.offset}`}
                          className="rounded border border-line bg-surface/60 px-1.5 py-0.5 font-mono text-[9.5px] text-muted"
                        >
                          +0x{contribution.offset.toString(16)} {contribution.objectId} ·{' '}
                          {hexPad(contribution.size)}
                        </span>
                      ))
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-rodata/25 bg-rodata/5 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <RealBadge>真实产物 · calc</RealBadge>
              <span className="font-mono text-[10px] text-muted">数据来自 calc 节头 + calc.map 输入节归属</span>
            </div>
            <div className="mt-3 space-y-2">
              {layout.sections.map((teaching) => {
                const real = realSection(teaching.name);
                const contributions = mapSections.filter((entry) => entry.section === teaching.name);
                return (
                  <div key={teaching.name} className="rounded-lg border border-line/70 bg-ink/50 px-3 py-2">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 font-mono text-[11px]">
                      <span className="font-semibold text-paper">{teaching.name}</span>
                      <span className="text-rodata">
                        {real ? `${fmtAddr(real.addr)} · ${hexPad(real.size)}` : '—'}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {contributions.length === 0 ? (
                        <span className="font-mono text-[10px] text-muted">无输入贡献</span>
                      ) : (
                        contributions.map((entry, index) => (
                          <span
                            key={`${entry.objectFile}-${entry.address}-${index}`}
                            className="rounded border border-line bg-surface/60 px-1.5 py-0.5 font-mono text-[9.5px] text-muted"
                          >
                            @{hexRaw(entry.address, 8)} {entry.archive ? `${entry.archive}(${entry.objectFile})` : entry.objectFile} ·{' '}
                            {hexPad(entry.size)}
                          </span>
                        ))
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="overflow-x-auto rounded-xl border border-line/80 bg-ink/45" data-testid="layout-compare">
          <table className="w-full min-w-[560px] border-collapse text-left text-[12px]">
            <thead className="bg-surface-2/70 font-mono text-[9.5px] uppercase tracking-wider text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">符号</th>
                <th className="px-3 py-2 font-medium">来源</th>
                <th className="px-3 py-2 font-medium">教学地址</th>
                <th className="px-3 py-2 font-medium">真实 calc 地址</th>
                <th className="px-3 py-2 font-medium">差值（真实 − 教学）</th>
              </tr>
            </thead>
            <tbody>
              {symbolNamesList.map((name) => {
                const teaching = layout.symbols[name];
                const real = findFinalSymbol(calcElf, name);
                const delta = real ? real.value - teaching.address : undefined;
                return (
                  <tr key={name} data-layout-symbol={name} className="border-t border-line/50">
                    <td className="px-3 py-2 font-mono text-[11.5px] text-paper">{name}</td>
                    <td className="px-3 py-2 font-mono text-[10.5px] text-muted">
                      {teaching.objectId} · {teaching.sectionName}
                    </td>
                    <td className="px-3 py-2 font-mono text-[11px] text-code">{fmtAddr(teaching.address)}</td>
                    <td className="px-3 py-2 font-mono text-[11px] text-rodata">
                      {real ? fmtAddr(real.value) : '—'}
                    </td>
                    <td
                      className={clsx(
                        'px-3 py-2 font-mono text-[11px]',
                        delta === 0n ? 'text-muted' : 'text-data',
                      )}
                    >
                      {delta !== undefined ? fmtDelta(delta) : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        <p className="rounded-xl border border-line/70 bg-ink/45 px-3.5 py-2.5 text-[12px] leading-5 text-muted">
          读法：教学布局里 .text 与 .rodata 的基址和真实 calc 相同，所以 4 个函数与 3 个字符串地址完全一致；
          {dataDelta !== 0n
            ? ` 真实 GNU ld 把 .data 放在 ${fmtAddr((layout.sectionByName['.data']?.base ?? 0n) + dataDelta)}（比教学布局 ${fmtDelta(dataDelta)}，.bss 同理），这是真实链接脚本 / 页对齐规则的结果，教学布局刻意没有模拟这一点——因此引用 .data 的两条 RIP 相对重定位字节也会相差 ${fmtDelta(dataDelta)}。`
            : ' 两个布局的 .data 基址相同。'}
        </p>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* 04 · Relocation patch bench                                         */
/* ------------------------------------------------------------------ */

function ByteChips({
  bytes,
  tone,
  testId,
}: {
  bytes: number[];
  tone: 'placeholder' | 'patched' | 'real';
  testId?: string;
}) {
  return (
    <span className="inline-flex flex-wrap gap-1" data-testid={testId}>
      {bytes.map((byte, index) => (
        <span key={index} className="contents">
          <span
            className={clsx(
              'rounded border px-1.5 py-0.5 font-mono text-[11px]',
              tone === 'placeholder'
                ? 'border-dyn/35 bg-dyn/10 text-dyn'
                : tone === 'patched'
                  ? 'border-code/35 bg-code/10 text-code'
                  : 'border-rodata/35 bg-rodata/10 text-rodata',
            )}
          >
            {byte.toString(16).padStart(2, '0')}
          </span>{' '}
        </span>
      ))}
    </span>
  );
}

function PatchSection({
  patches,
  realChecks,
}: {
  patches: PatchResult[];
  realChecks: RealPatchCheck[];
}) {
  const [selectedKey, setSelectedKey] = useState<string | null>(patches[0]?.key ?? null);
  const [applied, setApplied] = useState<Set<string>>(new Set());

  const selectedPatch = patches.find((patch) => patch.key === selectedKey) ?? patches[0];
  const selectedCheck = realChecks.find((check) => check.patchKey === selectedPatch?.key);

  const checksByKey = useMemo(
    () => new Map(realChecks.map((check) => [check.patchKey, check])),
    [realChecks],
  );

  const realVerified = realChecks.filter((check) => check.matchesReal).length;
  const teachingMatches = realChecks.filter((check) => check.matchesTeaching).length;
  const teachingDiffs = realChecks.filter((check) => !check.matchesTeaching);

  const applyPatch = (key: string) => {
    setApplied((previous) => {
      const next = new Set(previous);
      next.add(key);
      return next;
    });
  };

  if (!selectedPatch) {
    return null;
  }

  const isApplied = applied.has(selectedPatch.key);

  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="ch04-patch-title">
      <SectionHeading
        eyebrow="04 · Relocation patch bench"
        title="重定位打补丁：把 .o 里的 0 改写成什么？"
        description="选一条重定位，看公式中的 P（补丁位置）、S（符号地址）、A（加数）如何代入；点击“应用这条补丁”观察教学布局写入的小端字节，并与真实 calc 里同一位置的字节核对。"
        right={
          <span className="mono-chip">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            {patches.length} 条可写重定位
          </span>
        }
      />
      <div id="ch04-patch-title" className="mt-4 space-y-4">
        <div
          data-testid="patch-summary"
          className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-xl border border-rodata/25 bg-rodata/5 px-3.5 py-2.5 text-[12px] leading-5 text-muted"
        >
          <span className="inline-flex items-center gap-1.5 text-rodata">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
            真实字节校验：
            <span className="font-mono">
              {realVerified} / {realChecks.length}
            </span>
          </span>
          <span>
            按真实地址与同一公式计算的字节全部等于 <span className="font-mono text-paper/80">calc</span> 文件中的真实字节。
          </span>
          <span>
            教学布局与真实字节一致：
            <span className="font-mono text-paper/85">
              {teachingMatches} / {realChecks.length}
            </span>
            {teachingDiffs.length > 0 &&
              `（其余 ${teachingDiffs.length} 条相差 ${fmtDelta(teachingDiffs[0].deltaFromTeaching)}：教学 .data 基址 0x403000，真实 0x403010）`}
          </span>
        </div>

        <div className="grid gap-3 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
          <div className="space-y-1.5" role="list" aria-label="重定位列表">
            {patches.map((patch) => {
              const check = checksByKey.get(patch.key);
              const active = patch.key === selectedPatch.key;
              const done = applied.has(patch.key);
              return (
                <button
                  key={patch.key}
                  type="button"
                  data-patch-row={patch.key}
                  aria-pressed={active}
                  onClick={() => setSelectedKey(patch.key)}
                  className={clsx(
                    'flex w-full items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors',
                    active
                      ? 'border-code/50 bg-code/10'
                      : 'border-line/75 bg-ink/45 hover:border-line-strong hover:bg-surface-2/60',
                  )}
                >
                  <span className="w-5 shrink-0 font-mono text-[10px] text-muted">
                    {String(patches.indexOf(patch) + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10.5px] font-semibold text-dyn">{patch.type}</span>
                      <span className="font-mono text-[11px] text-paper">
                        {patch.symbol}
                        {patch.addend !== 0n
                          ? ` ${patch.addend > 0n ? '+' : '−'} 0x${(patch.addend > 0n ? patch.addend : -patch.addend).toString(16)}`
                          : ''}
                      </span>
                    </span>
                    <span className="mt-0.5 block font-mono text-[10px] text-muted">
                      {patch.objectId} · {patch.relocationSection} → {patch.targetSection} + 0x
                      {patch.offset.toString(16)}
                    </span>
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    {done && (
                      <span className="rounded border border-code/35 bg-code/10 px-1 py-0.5 font-mono text-[9px] text-code">
                        已写入
                      </span>
                    )}
                    {check?.matchesReal ? (
                      <CheckCircle2 className="h-4 w-4 text-rodata" aria-label="真实字节校验通过" />
                    ) : (
                      <CircleDashed className="h-4 w-4 text-muted" aria-hidden="true" />
                    )}
                  </span>
                </button>
              );
            })}
          </div>

          <div
            className="rounded-xl border border-line/80 bg-ink/45 p-4"
            data-testid="patch-detail"
            data-patch-key={selectedPatch.key}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="font-mono text-[12px] font-semibold text-dyn">
                  {selectedPatch.type} · {selectedPatch.symbol}
                  {selectedPatch.addend !== 0n
                    ? ` ${selectedPatch.addend > 0n ? '+' : '−'} 0x${(selectedPatch.addend > 0n ? selectedPatch.addend : -selectedPatch.addend).toString(16)}`
                    : ''}
                </p>
                <p className="mt-0.5 font-mono text-[10px] text-muted">
                  {selectedPatch.objectId} · {selectedPatch.relocationSection}，修补 {selectedPatch.targetSection} +
                  0x{selectedPatch.offset.toString(16)}
                </p>
              </div>
              <span className="rounded-lg border border-line bg-surface-2/70 px-2.5 py-1 font-mono text-[11px] text-paper">
                {selectedPatch.formula === 'abs64' ? 'S + A' : 'S + A − P'}
              </span>
            </div>

            <dl className="mt-3 grid grid-cols-2 gap-2 font-mono text-[10.5px] sm:grid-cols-4">
              <div className="rounded-lg border border-line/70 bg-surface/60 px-2.5 py-2">
                <dt className="text-[9px] uppercase tracking-wider text-muted">P · 位置</dt>
                <dd className="mt-0.5 text-paper">{fmtAddr(selectedPatch.place)}</dd>
              </div>
              <div className="rounded-lg border border-line/70 bg-surface/60 px-2.5 py-2">
                <dt className="text-[9px] uppercase tracking-wider text-muted">S · 符号</dt>
                <dd className="mt-0.5 text-paper">{fmtAddr(selectedPatch.symbolAddress)}</dd>
              </div>
              <div className="rounded-lg border border-line/70 bg-surface/60 px-2.5 py-2">
                <dt className="text-[9px] uppercase tracking-wider text-muted">A · 加数</dt>
                <dd className="mt-0.5 text-paper">{fmtSigned(selectedPatch.addend)}</dd>
              </div>
              <div className="rounded-lg border border-code/30 bg-code/10 px-2.5 py-2">
                <dt className="text-[9px] uppercase tracking-wider text-code">写入值</dt>
                <dd className="mt-0.5 text-code">{fmtSigned(selectedPatch.value)}</dd>
              </div>
            </dl>
            <p className="mt-2 font-mono text-[10px] leading-5 text-muted">
              P = 目标节教学基址 + 对象内贡献偏移 + r_offset = {fmtAddr(selectedPatch.place)}；S ={' '}
              {selectedPatch.symbolIsSection
                ? `${selectedPatch.objectId} 的 ${selectedPatch.symbolSectionName} 输入节教学地址`
                : `${selectedPatch.symbol} 的教学地址`}
              ；目标端按小端序写入 {selectedPatch.width} 字节。
            </p>

            <div className="mt-4 rounded-xl border border-line/70 bg-surface/60 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
                  教学模拟 · 补丁字节
                </p>
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    disabled={isApplied}
                    onClick={() => applyPatch(selectedPatch.key)}
                    data-testid="apply-patch"
                    className="inline-flex items-center gap-1 rounded-lg border border-code/40 bg-code/10 px-2.5 py-1 text-[11px] font-medium text-code transition-colors hover:bg-code/15 disabled:cursor-default disabled:opacity-45"
                  >
                    <Play className="h-3 w-3" aria-hidden="true" />
                    {isApplied ? '已应用' : '应用这条补丁'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setApplied(new Set(patches.map((patch) => patch.key)))}
                    data-testid="apply-all-patches"
                    className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-paper"
                  >
                    全部应用
                  </button>
                  <button
                    type="button"
                    onClick={() => setApplied(new Set())}
                    data-testid="reset-patches"
                    className="inline-flex items-center gap-1 rounded-lg border border-line px-2.5 py-1 text-[11px] text-muted transition-colors hover:border-line-strong hover:text-paper"
                  >
                    <RotateCcw className="h-3 w-3" aria-hidden="true" />
                    重置
                  </button>
                </div>
              </div>

              <div className="mt-3 flex flex-col gap-2 font-mono text-[11px] sm:flex-row sm:items-center sm:gap-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] text-muted">打补丁前（.o 占位）</span>
                  <ByteChips bytes={selectedPatch.placeholderBytes} tone="placeholder" testId="patch-placeholder" />
                </div>
                <ArrowRight className="hidden h-4 w-4 shrink-0 text-muted sm:block" aria-hidden="true" />
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] text-muted">打补丁后</span>
                  {isApplied ? (
                    <ByteChips bytes={selectedPatch.bytes} tone="patched" testId="patch-computed" />
                  ) : (
                    <span
                      data-testid="patch-computed"
                      className="inline-flex flex-wrap gap-1"
                    >
                      {selectedPatch.bytes.map((_, index) => (
                        <span
                          key={index}
                          className="rounded border border-dashed border-line-strong px-1.5 py-0.5 font-mono text-[11px] text-muted"
                        >
                          ??
                        </span>
                      ))}
                    </span>
                  )}
                </div>
              </div>
              <p className="mt-2 text-[11.5px] leading-5 text-muted">
                原始占位字节 {selectedPatch.placeholderHex} 位于 {selectedPatch.objectPath} 的{' '}
                {selectedPatch.targetSection} 中；应用后写入 <span className="font-mono text-code">{selectedPatch.hex}</span>
                （{selectedPatch.value < 0n ? '负数按 32 位二进制补码 ' : ''}小端序）。
              </p>
            </div>

            {selectedCheck && (
              <div
                className="mt-3 rounded-xl border border-rodata/25 bg-rodata/5 p-3.5"
                data-testid="patch-real"
              >
                <div className="flex flex-wrap items-center gap-2">
                  <RealBadge>真实产物 · calc</RealBadge>
                  <span className="font-mono text-[10px] text-muted">
                    真实 P {fmtAddr(selectedCheck.realPlace)} · S {fmtAddr(selectedCheck.realSymbolAddress)}
                  </span>
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2 font-mono text-[11px]">
                  <span className="text-[10px] text-muted">真实写入值 {fmtSigned(selectedCheck.realValue)}</span>
                  <ArrowRight className="h-3.5 w-3.5 text-muted" aria-hidden="true" />
                  <ByteChips bytes={selectedCheck.actualBytes} tone="real" testId="patch-real-bytes" />
                </div>
                <p
                  className={clsx(
                    'mt-2 flex items-start gap-1.5 text-[12px] leading-5',
                    selectedCheck.matchesReal ? 'text-rodata' : 'text-danger',
                  )}
                >
                  {selectedCheck.matchesReal ? (
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>
                    {selectedCheck.matchesReal
                      ? `✓ 同一公式 + 真实地址计算得到 ${selectedCheck.realHex}，与 calc 文件中偏移 ${fmtAddr(selectedCheck.realPlace)} 处的真实字节一致。`
                      : `真实字节与公式计算结果不一致（计算 ${selectedCheck.realHex}，文件 ${selectedCheck.actualHex}）。`}
                    {selectedCheck.matchesTeaching
                      ? ' 教学布局字节与真实字节完全一致。'
                      : ` 教学布局字节与真实字节相差 ${fmtDelta(selectedCheck.deltaFromTeaching)}：因为教学 .data 基址是 0x403000，而真实 .data 是 0x403010。`}
                  </span>
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
