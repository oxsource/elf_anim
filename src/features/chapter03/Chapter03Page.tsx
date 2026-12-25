import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { ExternalLink, FlaskConical, GitCompareArrows, MousePointerClick } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ChapterHeader } from '../../app/ChapterHeader';
import { DemoBadge, ErrorPanel, LoadingPanel, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad, hexRaw } from '../../lib/format';
import { BoundarySection } from './BoundarySection';
import { Chapter03Summary } from './Chapter03Summary';
import { CompileWalkthrough, type WalkthroughSyncTarget } from './CompileWalkthrough';
import { OverviewSection } from './OverviewSection';
import {
  mapSourceToPreprocessed,
  parsePreprocessed,
  visibleAssemblyLines,
  type AsmLine,
  type DisasmInstruction,
  type ParsedObjdump,
  type PreprocessedEntry,
  type SourceLineMapping,
} from './pipelineModel';
import { revealInContainer } from './scrollSync';
import { usePipelineData, type PipelineData, type PipelineObjectData, type PipelineOpt } from './usePipelineData';

function relocationWidth(type: string): number {
  if (type === 'R_X86_64_64') return 8;
  return 4;
}

function instructionDisplayBytes(instruction: DisasmInstruction): Array<{ byte: string; index: number; relocation: boolean }> {
  const relocationRanges = instruction.relocations.map((relocation) => {
    const start = relocation.offset - instruction.address;
    return { start, end: start + relocationWidth(relocation.type) };
  });
  return instruction.bytes.map((byte, index) => ({
    byte,
    index,
    relocation: relocationRanges.some((range) => index >= range.start && index < range.end),
  }));
}

function asmSourceLine(line: AsmLine): number | undefined {
  return line.loc?.line;
}

export function Chapter03Page() {
  const state = usePipelineData();
  return (
    <article className="mx-auto max-w-6xl">
      <ChapterHeader
        chapterId="03"
        note="样本是独立的编译流水线 src/pipeline/pipeline.c 与 GCC 13 真实生成的 pipeline.i / pipeline_O0.s / pipeline_O2.s / pipeline_O0.o / pipeline_O2.o；第 10 章“Hello 的一生”使用 src/hello/hello.c。页面只读取并解析这些产物，不在浏览器里编译 C。"
      />

      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取真实 pipeline.i、汇编与目标文件…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <PipelineLab data={state.data} />}
      </div>
    </article>
  );
}

function firstInstructionIndexForLine(object: PipelineObjectData, line: number): number | null {
  const found = object.disasm.instructions.find((instruction) => instruction.sourceLine === line);
  return found ? found.index : null;
}

function PipelineLab({ data }: { data: PipelineData }) {
  const [opt, setOpt] = useState<PipelineOpt>('O0');
  const [selectedLine, setSelectedLine] = useState<number>(20);
  const [selectedDisasmIndex, setSelectedDisasmIndex] = useState<number | null>(() =>
    firstInstructionIndexForLine(data.objects.O0, 20),
  );
  const [showDebug, setShowDebug] = useState(false);
  const [rawPreprocessed, setRawPreprocessed] = useState(false);
  const [focusTick, setFocusTick] = useState(0);

  const preprocessedEntries = useMemo(
    () => parsePreprocessed(data.preprocessedText),
    [data.preprocessedText],
  );
  const mapping = useMemo(
    () => mapSourceToPreprocessed(data.sourceText, preprocessedEntries, 'pipeline.c'),
    [data.sourceText, preprocessedEntries],
  );
  const expandedLines = useMemo(
    () => mapping.filter((item) => item.classification === 'expanded'),
    [mapping],
  );

  const current = data.objects[opt];
  const { assembly, disasm, stats, pairs } = current;

  const pairsByAsmLine = useMemo(() => {
    const map = new Map<number, number>();
    for (const pair of pairs) map.set(pair.asmLineNumber, pair.disasmIndex);
    return map;
  }, [pairs]);

  const visibleLines = useMemo(() => visibleAssemblyLines(assembly, showDebug), [assembly, showDebug]);
  const hiddenAsmLineCount = assembly.lines.length - visibleLines.length;

  const selectedInstruction =
    selectedDisasmIndex !== null ? disasm.instructions[selectedDisasmIndex] : undefined;
  const selectedSource = mapping[selectedLine - 1];

  const disasmBySourceLine = useMemo(() => {
    const set = new Set<number>();
    for (const instruction of disasm.instructions) {
      if (instruction.sourceLine === selectedLine) set.add(instruction.index);
    }
    return set;
  }, [disasm, selectedLine]);

  const relatedInstructions = useMemo(
    () => disasm.instructions.filter((instruction) => instruction.sourceLine === selectedLine),
    [disasm, selectedLine],
  );

  const asmLineNumbersBySource = useMemo(() => {
    const set = new Set<number>();
    for (const line of assembly.lines) {
      if (line.kind !== 'instruction' || line.inDebugSection) continue;
      const pairIndex = pairsByAsmLine.get(line.lineNumber);
      const sourceLine =
        pairIndex !== undefined ? disasm.instructions[pairIndex]?.sourceLine : asmSourceLine(line);
      if (sourceLine === selectedLine) set.add(line.lineNumber);
    }
    return set;
  }, [assembly, disasm, pairsByAsmLine, selectedLine]);

  const bumpFocus = () => setFocusTick((value) => value + 1);

  const selectSourceLine = (lineNumber: number) => {
    setSelectedLine(lineNumber);
    setSelectedDisasmIndex(null);
    bumpFocus();
  };

  const selectAsmLine = (line: AsmLine) => {
    if (line.kind !== 'instruction') return;
    const pairIndex = pairsByAsmLine.get(line.lineNumber);
    if (pairIndex === undefined) return;
    const instruction = disasm.instructions[pairIndex];
    setSelectedDisasmIndex(pairIndex);
    if (instruction?.sourceLine !== undefined) setSelectedLine(instruction.sourceLine);
    bumpFocus();
  };

  const selectDisasmInstruction = (instruction: DisasmInstruction) => {
    setSelectedDisasmIndex(instruction.index);
    if (instruction.sourceLine !== undefined) setSelectedLine(instruction.sourceLine);
    bumpFocus();
  };

  const changeOpt = (next: PipelineOpt) => {
    setOpt(next);
    setSelectedDisasmIndex(firstInstructionIndexForLine(data.objects[next], selectedLine));
    bumpFocus();
  };

  const syncFromWalkthrough = (target: WalkthroughSyncTarget) => {
    // The walkthrough always demonstrates -O0, so keep its instruction index in sync with the -O0 object.
    setOpt('O0');
    setSelectedLine(target.line);
    setSelectedDisasmIndex(target.disasmIndex);
    bumpFocus();
  };

  const asmArtifactPath = `pipeline/pipeline_${opt}.s`;
  const gccVersion = data.manifest.baseline.tools.gcc?.split(' ').slice(-1)[0] ?? '13';

  return (
    <div className="space-y-5">
      <OverviewSection data={data} />

      <CompileWalkthrough
        object={data.objects.O0}
        mapping={mapping}
        preprocessedSize={data.preprocessedArtifact.size}
        onSync={syncFromWalkthrough}
      />

      <section className="space-y-3" aria-label="四栏联动" data-testid="pipeline-workbench">
        <div className="panel overflow-hidden p-5 sm:p-6" aria-label="真实产物回放声明">
          <SectionHeading
            eyebrow="03 · 四栏联动"
            title="四栏联动：点一行 C，追到 .s 与 .o 字节"
            description="四栏分别读取真实 pipeline.i、pipeline_O0/2.s 与 .o；点击任意一行或指令，四栏按真实行号与字节映射同步定位。选中项会自动滚入各列视野；.o 列可跳到第 2 章文件地图继续对照。"
            right={
              <span className="mono-chip">
                <MousePointerClick className="h-3 w-3" aria-hidden="true" />
                -{opt} · L{selectedLine}
              </span>
            }
          />

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <RealBadge>真实产物回放</RealBadge>
            <DemoBadge>不在浏览器里编译 C</DemoBadge>
            <span className="mono-chip">GCC {gccVersion}</span>
            <span className="mono-chip">src/pipeline/pipeline.c · 同一个翻译单元</span>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label="优化级别">
            {(['O0', 'O2'] as const).map((level) => (
              <button
                key={level}
                type="button"
                data-opt={level}
                aria-pressed={opt === level}
                onClick={() => changeOpt(level)}
                className={clsx(
                  'rounded-xl border px-3.5 py-2 font-mono text-[12px] font-medium transition-colors',
                  opt === level
                    ? 'border-code/50 bg-code/15 text-code'
                    : 'border-line bg-ink/50 text-muted hover:border-line-strong hover:text-paper',
                )}
              >
                -{level} {level === 'O0' ? '· 保留函数结构' : '· 内联与常量折叠'}
              </button>
            ))}
            <span className="mx-1 hidden h-5 w-px bg-line sm:block" aria-hidden="true" />
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-ink/50 px-3 py-2 text-[12px] text-muted">
              <input
                type="checkbox"
                data-testid="toggle-debug-asm"
                checked={showDebug}
                onChange={(event) => setShowDebug(event.target.checked)}
                className="h-3.5 w-3.5 accent-[#45c6f0]"
              />
              显示 .debug_* / .cfi 伪指令
            </label>
            <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border border-line bg-ink/50 px-3 py-2 text-[12px] text-muted">
              <input
                type="checkbox"
                data-testid="toggle-raw-preprocessed"
                checked={rawPreprocessed}
                onChange={(event) => setRawPreprocessed(event.target.checked)}
                className="h-3.5 w-3.5 accent-[#45c6f0]"
              />
              查看原始 .i（含 linemarkers）
            </label>
          </div>

          <p
            className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10.5px] text-muted"
            data-testid="pipeline-summary-strip"
          >
            <span>当前行 L{selectedLine}</span>
            <span>· 展开差异 {expandedLines.length} 行</span>
            <span>· -{opt} 文本节 {stats.textSectionNames.join(' + ')}</span>
            <span>· 指令 {stats.instructionCount} 条</span>
            <span>· 文本重定位 {stats.relocationCount} 条</span>
          </p>
        </div>

        <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4" data-testid="pipeline-columns">
          <SourceColumn
            mapping={mapping}
            selectedLine={selectedLine}
            onSelectLine={selectSourceLine}
            focusTick={focusTick}
          />
          <PreprocessedColumn
            entries={preprocessedEntries}
            mapping={mapping}
            selectedLine={selectedLine}
            onSelectLine={selectSourceLine}
            raw={rawPreprocessed}
            artifactSize={data.preprocessedArtifact.size}
            focusTick={focusTick}
          />
          <AssemblyColumn
            opt={opt}
            artifactPath={asmArtifactPath}
            lines={visibleLines}
            hiddenCount={hiddenAsmLineCount}
            pairsByAsmLine={pairsByAsmLine}
            disasm={disasm}
            selectedDisasmIndex={selectedDisasmIndex}
            relatedLineNumbers={asmLineNumbersBySource}
            onSelectAsmLine={selectAsmLine}
            showDebug={showDebug}
            focusTick={focusTick}
          />
          <ObjectColumn
            opt={opt}
            object={current}
            selectedDisasmIndex={selectedDisasmIndex}
            relatedIndices={disasmBySourceLine}
            onSelectInstruction={selectDisasmInstruction}
            focusTick={focusTick}
          />
        </div>

        <SelectionPanel
          opt={opt}
          selectedLine={selectedLine}
          selectedSource={selectedSource}
          expandedLines={expandedLines}
          selectedInstruction={selectedInstruction}
          relatedInstructions={relatedInstructions}
          onSelectInstruction={selectDisasmInstruction}
          asmRelatedCount={asmLineNumbersBySource.size}
          objRelatedCount={disasmBySourceLine.size}
        />
      </section>

      <ComparePanel data={data} />
      <BoundarySection data={data} />
      <Chapter03Summary data={data} />
    </div>
  );
}

function SourceColumn({
  mapping,
  selectedLine,
  onSelectLine,
  focusTick,
}: {
  mapping: SourceLineMapping[];
  selectedLine: number;
  onSelectLine: (line: number) => void;
  focusTick: number;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = scrollRef.current;
    revealInContainer(container, container?.querySelector<HTMLElement>('[data-active="true"]') ?? null);
  }, [selectedLine, focusTick]);

  return (
    <section className="panel flex min-w-0 flex-col overflow-hidden" data-testid="col-source" aria-label="C 源码">
      <header className="border-b border-line/70 bg-surface-2/60 px-3 py-2.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">C 源码</p>
        <p className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[11px] text-muted">
          <span>src/pipeline/pipeline.c</span>
          <span className="rounded border border-line bg-ink/60 px-1.5 py-0.5 text-[9.5px]">原始输入</span>
        </p>
      </header>
      <div
        ref={scrollRef}
        className="max-h-[560px] overflow-auto px-1.5 py-1.5 font-mono text-[11px] leading-[1.6]"
      >
        {mapping.map((item) => {
          const active = item.lineNumber === selectedLine;
          return (
            <button
              key={item.lineNumber}
              type="button"
              data-source-row={item.lineNumber}
              data-active={active}
              data-classification={item.classification}
              onClick={() => onSelectLine(item.lineNumber)}
              className={clsx(
                'flex w-full items-start gap-2 rounded-md px-1.5 py-0.5 text-left transition-colors',
                active
                  ? 'bg-code/15 ring-1 ring-inset ring-code/45'
                  : 'hover:bg-surface-2/70',
                item.classification === 'blank' && !active && 'opacity-55',
              )}
            >
              <span className="w-6 shrink-0 select-none text-right text-[10px] text-muted/80">
                {item.lineNumber}
              </span>
              <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-paper/90">
                {item.sourceText.length > 0 ? item.sourceText : ' '}
              </span>
              {item.classification === 'expanded' && (
                <span
                  title="预处理后本行文本发生变化（宏已展开）"
                  className="mt-0.5 shrink-0 rounded border border-data/35 bg-data/10 px-1 text-[9px] text-data"
                >
                  宏展开
                </span>
              )}
              {item.classification === 'directive' && (
                <span
                  title="预处理指令：不直接进入预处理输出"
                  className="mt-0.5 shrink-0 rounded border border-line bg-ink/60 px-1 text-[9px] text-muted"
                >
                  指令
                </span>
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

function PreprocessedColumn({
  entries,
  mapping,
  selectedLine,
  onSelectLine,
  raw,
  artifactSize,
  focusTick,
}: {
  entries: PreprocessedEntry[];
  mapping: SourceLineMapping[];
  selectedLine: number;
  onSelectLine: (line: number) => void;
  raw: boolean;
  artifactSize: number;
  focusTick: number;
}) {
  const mappingByLine = useMemo(() => new Map(mapping.map((item) => [item.lineNumber, item])), [mapping]);
  const selected = mappingByLine.get(selectedLine);
  const alignedLines = entries.filter(
    (entry): entry is Extract<PreprocessedEntry, { kind: 'line' }> =>
      entry.kind === 'line' && entry.file.endsWith('pipeline.c'),
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = scrollRef.current;
    revealInContainer(container, container?.querySelector<HTMLElement>('[data-active="true"]') ?? null);
  }, [selectedLine, raw, focusTick]);

  return (
    <section className="panel flex min-w-0 flex-col overflow-hidden" data-testid="col-preprocessed" aria-label="预处理输出 .i">
      <header className="border-b border-line/70 bg-surface-2/60 px-3 py-2.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">预处理 .i</p>
        <p className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[11px] text-muted">
          <span>pipeline.i</span>
          <span className="rounded border border-line bg-ink/60 px-1.5 py-0.5 text-[9.5px]">
            {artifactSize} B · {raw ? '原始 linemarkers' : '按源码行对齐'}
          </span>
        </p>
      </header>

      <div className="border-b border-line/60 bg-ink/35 px-3 py-2 font-mono text-[10.5px] leading-5" data-testid="preprocess-transform">
        {selected ? (
          <>
            <p className="flex items-center gap-1.5 text-[9.5px] uppercase tracking-wider text-muted">
              <span>L{selected.lineNumber} 变换</span>
              <span
                className={clsx(
                  'rounded border px-1 py-0.5 text-[9px] tracking-normal',
                  selected.classification === 'expanded'
                    ? 'border-data/40 bg-data/10 text-data'
                    : selected.classification === 'directive'
                      ? 'border-line bg-surface-2 text-muted'
                      : 'border-line bg-surface-2 text-muted',
                )}
              >
                {selected.classification === 'expanded'
                  ? '宏展开 / 文本变化'
                  : selected.classification === 'directive'
                    ? '预处理指令不进入 .i'
                    : selected.classification === 'blank'
                      ? '空行'
                      : '保持不变'}
              </span>
            </p>
            {selected.classification === 'expanded' ? (
              <>
                <p className="mt-1 whitespace-pre-wrap break-all text-muted line-through decoration-danger/60">
                  {selected.sourceText.trim()}
                </p>
                <p className="mt-0.5 whitespace-pre-wrap break-all text-data">
                  {selected.preprocessedText.trim() || '（空）'}
                </p>
              </>
            ) : (
              <p className="mt-1 whitespace-pre-wrap break-all text-paper/80">
                {selected.preprocessedText.trim() || selected.sourceText.trim() || '（空行）'}
              </p>
            )}
          </>
        ) : (
          <p className="text-muted">选择一行源码查看它预处理后的样子。</p>
        )}
      </div>

      <div
        ref={scrollRef}
        className="max-h-[560px] overflow-auto px-1.5 py-1.5 font-mono text-[11px] leading-[1.6]"
      >
        {raw && (
          <div
            className="mb-1.5 rounded-md border border-line/70 bg-ink/60 px-2 py-1.5 font-mono text-[9.5px] leading-4 text-muted"
            data-testid="linemarker-help"
          >
            linemarker：<span className="text-paper/85"># 行号 &quot;文件&quot; [flags]</span>{' '}
            告诉预处理器 / 调试器下一行对应哪个源文件第几行；# 0 常用于系统头或命令行切换。
          </div>
        )}
        {raw
          ? entries.map((entry) =>
              entry.kind === 'marker' ? (
                <div
                  key={`marker-${entry.physicalLine}`}
                  data-linemarker
                  className="whitespace-pre px-1.5 py-0.5 text-[10px] text-muted/60"
                >
                  {entry.raw}
                </div>
              ) : (
                <button
                  key={`line-${entry.physicalLine}`}
                  type="button"
                  data-preprocessed-row={
                    entry.file.endsWith('pipeline.c') ? entry.sourceLine : undefined
                  }
                  data-active={entry.file.endsWith('pipeline.c') && entry.sourceLine === selectedLine}
                  onClick={() => entry.file.endsWith('pipeline.c') && onSelectLine(entry.sourceLine)}
                  className={clsx(
                    'flex w-full items-start gap-2 rounded-md px-1.5 py-0.5 text-left',
                    entry.file.endsWith('pipeline.c') && entry.sourceLine === selectedLine
                      ? 'bg-code/15 ring-1 ring-inset ring-code/45'
                      : 'hover:bg-surface-2/70',
                    !entry.file.endsWith('pipeline.c') && 'opacity-55',
                  )}
                >
                  <span className="w-8 shrink-0 select-none text-right text-[9.5px] text-muted/70">
                    {entry.physicalLine}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-paper/85">
                    {entry.text.length > 0 ? entry.text : ' '}
                  </span>
                </button>
              ),
            )
          : alignedLines.map((entry) => {
              const classification = mappingByLine.get(entry.sourceLine)?.classification ?? 'same';
              const active = entry.sourceLine === selectedLine;
              return (
                <button
                  key={`aligned-${entry.physicalLine}`}
                  type="button"
                  data-preprocessed-row={entry.sourceLine}
                  data-active={active}
                  data-classification={classification}
                  onClick={() => onSelectLine(entry.sourceLine)}
                  className={clsx(
                    'flex w-full items-start gap-2 rounded-md px-1.5 py-0.5 text-left transition-colors',
                    active
                      ? 'bg-code/15 ring-1 ring-inset ring-code/45'
                      : classification === 'expanded'
                        ? 'bg-data/5 hover:bg-data/10'
                        : 'hover:bg-surface-2/70',
                    entry.text.trim().length === 0 && !active && 'opacity-50',
                  )}
                >
                  <span className="w-6 shrink-0 select-none text-right text-[10px] text-muted/80">
                    {entry.sourceLine}
                  </span>
                  <span
                    className={clsx(
                      'min-w-0 flex-1 whitespace-pre-wrap break-words',
                      classification === 'expanded' ? 'text-data' : 'text-paper/90',
                    )}
                  >
                    {entry.text.length > 0 ? entry.text : ' '}
                  </span>
                </button>
              );
            })}
      </div>
    </section>
  );
}

function AssemblyColumn({
  opt,
  artifactPath,
  lines,
  hiddenCount,
  pairsByAsmLine,
  disasm,
  selectedDisasmIndex,
  relatedLineNumbers,
  onSelectAsmLine,
  showDebug,
  focusTick,
}: {
  opt: PipelineOpt;
  artifactPath: string;
  lines: AsmLine[];
  hiddenCount: number;
  pairsByAsmLine: Map<number, number>;
  disasm: ParsedObjdump;
  selectedDisasmIndex: number | null;
  relatedLineNumbers: Set<number>;
  onSelectAsmLine: (line: AsmLine) => void;
  showDebug: boolean;
  focusTick: number;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = scrollRef.current;
    const target =
      container?.querySelector<HTMLElement>('[data-active="true"]') ??
      container?.querySelector<HTMLElement>('[data-related="true"]') ??
      null;
    revealInContainer(container, target);
  }, [selectedDisasmIndex, relatedLineNumbers, showDebug, focusTick]);

  return (
    <section className="panel flex min-w-0 flex-col overflow-hidden" data-testid="col-assembly" aria-label="汇编输出 .s">
      <header className="border-b border-line/70 bg-surface-2/60 px-3 py-2.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">编译 .s</p>
        <p className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[11px] text-muted">
          <span className="truncate">{artifactPath}</span>
          <span className="shrink-0 rounded border border-line bg-ink/60 px-1.5 py-0.5 text-[9.5px]">
            -{opt} · Intel
          </span>
        </p>
      </header>
      <div
        ref={scrollRef}
        className="max-h-[560px] overflow-auto px-1.5 py-1.5 font-mono text-[11px] leading-[1.6]"
      >
        {lines.map((line) => {
          const lineNo = line.lineNumber;
          if (line.kind === 'instruction') {
            const pairIndex = pairsByAsmLine.get(lineNo);
            const paired =
              pairIndex !== undefined ? disasm.instructions[pairIndex] : undefined;
            const sourceLine = paired?.sourceLine ?? asmSourceLine(line);
            const active = pairIndex !== undefined && pairIndex === selectedDisasmIndex;
            const related = relatedLineNumbers.has(lineNo);
            const inlineContext =
              paired?.contextLabel && paired.symbolLabel && paired.contextLabel !== paired.symbolLabel
                ? paired.contextLabel
                : undefined;
            return (
              <button
                key={lineNo}
                type="button"
                data-asm-line={lineNo}
                data-mnemonic={line.mnemonic}
                data-active={active}
                data-related={related}
                data-source-line={sourceLine ?? ''}
                disabled={pairIndex === undefined}
                onClick={() => onSelectAsmLine(line)}
                title={
                  sourceLine !== undefined
                    ? `对应源码 L${sourceLine}${pairIndex !== undefined ? `；.o 指令 #${pairIndex}` : ''}`
                    : '没有可配对的目标指令'
                }
                className={clsx(
                  'flex w-full items-start gap-2 rounded-md px-1.5 py-0.5 text-left transition-colors',
                  active
                    ? 'bg-code/20 ring-1 ring-inset ring-code/60'
                    : related
                      ? 'bg-data/10 ring-1 ring-inset ring-data/30'
                      : 'hover:bg-surface-2/70',
                  pairIndex === undefined && 'opacity-60',
                )}
              >
                <span className="w-7 shrink-0 select-none text-right text-[10px] text-muted/80">
                  {lineNo}
                </span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                  <span className="font-semibold text-code">{line.mnemonic}</span>
                  {line.operands ? <span className="text-paper/90"> {line.operands}</span> : null}
                </span>
                {inlineContext && (
                  <span
                    title={`-${opt} 内联了 ${inlineContext}`}
                    className="mt-0.5 shrink-0 rounded border border-bss/35 bg-bss/10 px-1 text-[9px] text-bss"
                  >
                    inl {inlineContext}
                  </span>
                )}
                {sourceLine !== undefined && (
                  <span className="mt-0.5 shrink-0 text-[9px] text-muted/70">L{sourceLine}</span>
                )}
              </button>
            );
          }

          if (line.kind === 'label') {
            return (
              <div
                key={lineNo}
                className="flex items-start gap-2 rounded-md px-1.5 py-0.5 text-rodata"
              >
                <span className="w-7 shrink-0 select-none text-right text-[10px] text-muted/80">
                  {lineNo}
                </span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap break-words font-semibold">
                  {line.label}:
                </span>
              </div>
            );
          }

          if (line.kind === 'directive') {
            return (
              <div
                key={lineNo}
                className="flex items-start gap-2 rounded-md px-1.5 py-0.5 text-muted"
              >
                <span className="w-7 shrink-0 select-none text-right text-[10px] text-muted/70">
                  {lineNo}
                </span>
                <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                  <span className="text-paper/60">.{line.directive}</span>
                  {line.directiveArgs ? ` ${line.directiveArgs}` : ''}
                </span>
              </div>
            );
          }

          return (
            <div key={lineNo} className="flex items-start gap-2 px-1.5 py-0.5">
              <span className="w-7 shrink-0 select-none text-right text-[10px] text-muted/70">
                {lineNo}
              </span>
              <span className="min-w-0 flex-1 whitespace-pre-wrap break-words text-muted/70">
                {line.trimmed}
              </span>
            </div>
          );
        })}
        {!showDebug && hiddenCount > 0 && (
          <p className="mt-1.5 border-t border-line/50 px-1.5 pt-2 text-[10px] leading-5 text-muted/80">
            已折叠 {hiddenCount} 行调试伪指令（.loc / .cfi / .debug_* 等）；勾选上方开关可查看原始全部汇编。
          </p>
        )}
      </div>
    </section>
  );
}

function ObjectColumn({
  opt,
  object,
  selectedDisasmIndex,
  relatedIndices,
  onSelectInstruction,
  focusTick,
}: {
  opt: PipelineOpt;
  object: PipelineObjectData;
  selectedDisasmIndex: number | null;
  relatedIndices: Set<number>;
  onSelectInstruction: (instruction: DisasmInstruction) => void;
  focusTick: number;
}) {
  const { disasm, stats, artifact } = object;
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = scrollRef.current;
    const target =
      container?.querySelector<HTMLElement>('[data-active="true"]') ??
      container?.querySelector<HTMLElement>('[data-related="true"]') ??
      null;
    revealInContainer(container, target);
  }, [selectedDisasmIndex, relatedIndices, focusTick]);

  return (
    <section className="panel flex min-w-0 flex-col overflow-hidden" data-testid="col-object" aria-label="目标文件 .o">
      <header className="border-b border-line/70 bg-surface-2/60 px-3 py-2.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">汇编 .o</p>
        <p className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[11px] text-muted">
          <span className="truncate">{artifact.path.split('/').pop()}</span>
          <span className="shrink-0 rounded border border-line bg-ink/60 px-1.5 py-0.5 text-[9.5px]">
            -{opt} · ET_REL · {artifact.size} B
          </span>
        </p>
      </header>

      <div className="border-b border-line/60 bg-ink/35 px-3 py-1.5">
        <Link
          to={`/ch/02?artifact=${encodeURIComponent(artifact.path)}`}
          data-testid="object-ch02-link"
          className="inline-flex items-center gap-1 font-mono text-[10px] text-rodata hover:underline"
        >
          在第 2 章文件地图查看此 .o
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </Link>
      </div>

      <div className="border-b border-line/60 bg-ink/35 px-3 py-2 text-[10.5px] leading-5">
        <p className="font-mono text-[9.5px] uppercase tracking-wider text-muted">函数符号（.symtab）</p>
        <div className="mt-1 flex flex-wrap gap-1">
          {stats.functionSymbols.map((fn) => (
            <span
              key={fn.name}
              className="rounded border border-rodata/30 bg-rodata/10 px-1.5 py-0.5 font-mono text-[9.5px] text-rodata"
              title={`${fn.section} @ ${hexPad(fn.value)}，大小 ${fn.size.toString()} B`}
            >
              {fn.name} · {fn.size.toString()} B
            </span>
          ))}
        </div>
        <p className="mt-1.5 font-mono text-[9.5px] text-muted">
          {stats.textSectionNames.join(' + ')} · 共 {stats.textSize.toString()} B · 重定位 {stats.relocationCount} 条
          {stats.inlinedContexts.length > 0 && (
            <span className="text-bss"> · 内联 {stats.inlinedContexts.join(' / ')}</span>
          )}
        </p>
      </div>

      <div
        ref={scrollRef}
        className="max-h-[560px] overflow-auto px-1.5 py-1.5 font-mono text-[11px] leading-[1.55]"
      >
        {disasm.functions.map((fn) => (
          <div key={`${fn.section}-${fn.name}-${fn.address}`} className="mb-2 last:mb-0">
            <p className="px-1.5 pt-1 font-mono text-[10px] text-rodata">
              {fn.section} &lt;{fn.name}&gt; @ {hexRaw(fn.address, 4)}
            </p>
            {fn.instructions.map((instruction) => {
              const active = instruction.index === selectedDisasmIndex;
              const related = relatedIndices.has(instruction.index);
              const bytes = instructionDisplayBytes(instruction);
              const inlineContext =
                instruction.contextLabel &&
                instruction.symbolLabel &&
                instruction.contextLabel !== instruction.symbolLabel
                  ? instruction.contextLabel
                  : undefined;
              return (
                <div key={instruction.index} className="mt-0.5">
                  <button
                    type="button"
                    data-disasm-index={instruction.index}
                    data-active={active}
                    data-related={related}
                    data-has-reloc={instruction.relocations.length > 0}
                    onClick={() => onSelectInstruction(instruction)}
                    className={clsx(
                      'grid w-full grid-cols-[42px_minmax(0,1fr)] items-start gap-x-2 rounded-md px-1.5 py-1 text-left transition-colors',
                      active
                        ? 'bg-code/20 ring-1 ring-inset ring-code/60'
                        : related
                          ? 'bg-data/10 ring-1 ring-inset ring-data/30'
                          : 'hover:bg-surface-2/70',
                    )}
                  >
                    <span className="row-span-2 text-[10px] leading-5 text-muted/80">
                      {hexRaw(instruction.address, 4)}
                    </span>
                    <span className="min-w-0 whitespace-pre-wrap break-words leading-5">
                      {inlineContext && (
                        <span className="mr-1 rounded border border-bss/35 bg-bss/10 px-1 text-[9px] text-bss">
                          inl {inlineContext}
                        </span>
                      )}
                      <span className="text-paper/90">{instruction.asm}</span>
                    </span>
                    <span className="whitespace-pre-wrap break-all text-[10px] leading-4">
                      {bytes.map((item) => (
                        <span
                          key={item.index}
                          className={clsx(
                            'mr-1 inline-block',
                            item.relocation
                              ? 'rounded bg-dyn/20 px-0.5 text-dyn'
                              : 'text-code/70',
                          )}
                          title={item.relocation ? '重定位占位字节（链接前为 0）' : undefined}
                        >
                          {item.byte}
                        </span>
                      ))}
                    </span>
                  </button>
                  {instruction.relocations.map((relocation, index) => {
                    const start = relocation.offset - instruction.address;
                    const placeholder = instruction.bytes
                      .slice(start, start + relocationWidth(relocation.type))
                      .join(' ');
                    return (
                      <div
                        key={`${instruction.index}-reloc-${index}`}
                        data-disasm-reloc={instruction.index}
                        className="ml-[52px] mt-0.5 flex flex-wrap items-center gap-1 rounded-md border border-dyn/25 bg-dyn/10 px-2 py-1 text-[10px] leading-4 text-dyn"
                      >
                        <span className="font-semibold">{relocation.type}</span>
                        <span>
                          {relocation.symbol}
                          {relocation.addend !== 0
                            ? ` ${relocation.addend > 0 ? '+' : '−'} 0x${Math.abs(relocation.addend).toString(16)}`
                            : ''}
                        </span>
                        <span className="text-muted">占位 {placeholder}</span>
                      </div>
                    );
                  })}
                </div>
              );
            })}
          </div>
        ))}
      </div>
    </section>
  );
}

function SelectionPanel({
  opt,
  selectedLine,
  selectedSource,
  expandedLines,
  selectedInstruction,
  relatedInstructions,
  onSelectInstruction,
  asmRelatedCount,
  objRelatedCount,
}: {
  opt: PipelineOpt;
  selectedLine: number;
  selectedSource?: SourceLineMapping;
  expandedLines: SourceLineMapping[];
  selectedInstruction?: DisasmInstruction;
  relatedInstructions: DisasmInstruction[];
  onSelectInstruction: (instruction: DisasmInstruction) => void;
  asmRelatedCount: number;
  objRelatedCount: number;
}) {
  return (
    <section className="panel p-4 sm:p-5" aria-label="当前选择" data-testid="pipeline-selection">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">联动选择</p>
          <h3 className="mt-1 text-[17px] font-semibold tracking-tight text-paper">
            当前选择：从源码行到机器码字节
          </h3>
          <p className="mt-1 max-w-3xl text-[12.5px] leading-6 text-muted">
            C 行、.i 行、.s 指令与 .o 指令共享同一份行号 / 字节映射；点击任意一栏都会同步其余三栏，并把选中项滚入各列视野。
          </p>
        </div>
        <span className="mono-chip">
          <MousePointerClick className="h-3 w-3" aria-hidden="true" />
          -{opt} · L{selectedLine}
        </span>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <div className="rounded-xl border border-line/80 bg-ink/45 p-3.5" data-testid="source-selection">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted">源码行 L{selectedLine}</p>
          {selectedSource ? (
            <>
              <p className="mt-2 whitespace-pre-wrap break-all font-mono text-[12px] text-paper">
                {selectedSource.sourceText.trim() || '（空行）'}
              </p>
              <p className="mt-2 whitespace-pre-wrap break-all font-mono text-[11.5px] text-data">
                → .i: {selectedSource.preprocessedText.trim() || '（无输出行：宏定义 / 条件编译指令已处理）'}
              </p>
              <p className="mt-2.5 text-[12px] leading-5 text-muted">
                -{opt} 中：这段源码对应 <span className="font-mono text-paper/85">{asmRelatedCount}</span> 条 .s 指令、{' '}
                <span className="font-mono text-paper/85">{objRelatedCount}</span> 条 .o 指令
                {selectedInstruction ? '（当前已锁定其中一条）' : '（点击 .s 或 .o 指令可锁定单条）'}。
              </p>
              {expandedLines.length > 0 && (
                <p className="mt-2 font-mono text-[10.5px] text-muted">
                  预处理发生文本变化的行：{expandedLines.map((item) => `L${item.lineNumber}`).join('、')}
                </p>
              )}
            </>
          ) : (
            <p className="mt-2 text-[12px] text-muted">未选择源码行。</p>
          )}
        </div>

        <div className="rounded-xl border border-line/80 bg-ink/45 p-3.5" data-testid="instruction-detail">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted">.o 指令详情</p>
          {selectedInstruction ? (
            <>
              <p className="mt-2 flex flex-wrap items-baseline gap-2 font-mono text-[12px]">
                <span className="text-code">
                  {selectedInstruction.section} @ {hexPad(selectedInstruction.address, 4)}
                </span>
                <span className="text-paper">{selectedInstruction.asm}</span>
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-1 font-mono text-[11px]">
                {instructionDisplayBytes(selectedInstruction).map((item) => (
                  <span key={item.index} className="contents">
                    <span
                      className={clsx(
                        'rounded border px-1.5 py-0.5',
                        item.relocation
                          ? 'border-dyn/40 bg-dyn/15 text-dyn'
                          : 'border-code/25 bg-code/10 text-code',
                      )}
                    >
                      {item.byte}
                    </span>{' '}
                  </span>
                ))}
                <span className="ml-1 text-muted">
                  {selectedInstruction.bytes.length} 字节
                  {selectedInstruction.sourceLine !== undefined
                    ? ` · 源码 L${selectedInstruction.sourceLine}`
                    : ''}
                  {selectedInstruction.contextLabel &&
                  selectedInstruction.symbolLabel &&
                  selectedInstruction.contextLabel !== selectedInstruction.symbolLabel
                    ? ` · 内联自 ${selectedInstruction.contextLabel}`
                    : ''}
                </span>
              </div>
              {selectedInstruction.relocations.length > 0 ? (
                <div className="mt-3 space-y-2">
                  {selectedInstruction.relocations.map((relocation, index) => {
                    const start = relocation.offset - selectedInstruction.address;
                    const placeholder = selectedInstruction.bytes
                      .slice(start, start + relocationWidth(relocation.type))
                      .join(' ');
                    return (
                      <div
                        key={`${relocation.type}-${index}`}
                        className="rounded-lg border border-dyn/30 bg-dyn/10 px-3 py-2 font-mono text-[11px] leading-5 text-dyn"
                      >
                        <p className="font-semibold">
                          {relocation.type} · {relocation.symbol}
                          {relocation.addend !== 0
                            ? ` ${relocation.addend > 0 ? '+' : '−'} 0x${Math.abs(relocation.addend).toString(16)}`
                            : ''}
                        </p>
                        <p className="mt-0.5 text-muted">
                          节内偏移 0x{relocation.offset.toString(16)}（指令内 +0x
                          {(relocation.offset - selectedInstruction.address).toString(16)}）· 占位字节{' '}
                          <span className="text-paper/90">{placeholder}</span>
                        </p>
                      </div>
                    );
                  })}
                  <p className="text-[12px] leading-5 text-muted">
                    这些 0 不是最终地址。链接器在第 4 章会按重定位类型把 <span className="font-mono">S + A − P</span>{' '}
                    写进这些占位字节（PC32 / PLT32 写 4 字节，R_X86_64_64 写 8 字节）。
                  </p>
                </div>
              ) : (
                <p className="mt-2.5 text-[12px] leading-5 text-muted">
                  这条指令没有重定位：目标地址已在本节内确定，或完全由立即数 / 寄存器给出。
                </p>
              )}
            </>
          ) : (
            <>
              <p className="mt-2 text-[12px] leading-6 text-muted">
                点击左侧 .s 指令或任意 .o 指令行，查看它的机器码字节、对应的源码行，以及（如果有）留在指令中的重定位占位。
              </p>
              {relatedInstructions.length > 0 ? (
                <div className="mt-2.5" data-testid="related-instructions">
                  <p className="font-mono text-[10px] text-muted">
                    本行对应 {relatedInstructions.length} 条 .o 指令（点击锁定单条）：
                  </p>
                  <div className="mt-1 flex flex-col gap-1">
                    {relatedInstructions.map((instruction) => (
                      <button
                        key={instruction.index}
                        type="button"
                        data-related-instruction={instruction.index}
                        onClick={() => onSelectInstruction(instruction)}
                        className="flex items-center gap-2 rounded-md border border-line/70 bg-ink/50 px-2 py-1 text-left font-mono text-[10.5px] text-paper/85 transition-colors hover:border-code/40 hover:text-code"
                      >
                        <span className="shrink-0 text-muted">{hexRaw(instruction.address, 2)}</span>
                        <span className="min-w-0 flex-1 truncate">{instruction.asm}</span>
                        <span className="shrink-0 text-code/80">{instruction.bytes.join(' ')}</span>
                      </button>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-[11.5px] leading-5 text-muted">
                  这一行没有对应的 .text 指令：数据定义会进入 .rodata / .data 等数据节；宏定义、条件编译指令与空行也不会生成机器码。
                </p>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}

function ComparePanel({ data }: { data: PipelineData }) {
  const objects = data.objects;
  const o0 = objects.O0.stats;
  const o2 = objects.O2.stats;
  const s0 = data.sample.artifacts.find((artifact) => artifact.path === 'pipeline/pipeline_O0.s');
  const s2 = data.sample.artifacts.find((artifact) => artifact.path === 'pipeline/pipeline_O2.s');

  const fnNames = (stats: typeof o0) => stats.functionSymbols.map((fn) => fn.name).join(' / ');
  const textBreakdown = (stats: typeof o0) =>
    stats.textSectionSizes.map((item) => `${item.name} ${item.size} B`).join(' + ');
  const textSizeLabel = (stats: typeof o0) =>
    stats.textSectionSizes.length > 1
      ? `${stats.textSize.toString()} B（${textBreakdown(stats)}）`
      : `${stats.textSize.toString()} B`;
  const describeRelocs = (stats: typeof o0) => {
    const counts = new Map<string, number>();
    for (const entry of stats.relocationDetails) {
      const addend =
        entry.addend === 0
          ? ''
          : entry.addend > 0
            ? ` + 0x${entry.addend.toString(16)}`
            : ` − 0x${Math.abs(entry.addend).toString(16)}`;
      const key = `${entry.typeName} → ${entry.symbolName}${addend}`;
      counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([key, count]) => (count > 1 ? `${key} × ${count}` : key))
      .join('、');
  };
  const o2Inlined = o2.inlinedContexts;
  const plt32Gone = o0.relocationTypes.includes('R_X86_64_PLT32') && !o2.relocationTypes.includes('R_X86_64_PLT32');

  return (
    <section className="panel p-5 sm:p-6" aria-labelledby="ch03-compare-title" data-testid="compare-panel">
      <SectionHeading
        eyebrow="04 · -O0 vs -O2"
        title="-O0 与 -O2：同一份源码，不同的 .s / .o"
        description="下面每个数字都来自当前样本的真实产物（解析后的 ELF 节、符号与重定位，以及 objdump 反汇编），不是预先写死的对比表。"
        right={
          <span className="mono-chip">
            <GitCompareArrows className="h-3 w-3" aria-hidden="true" />
            真实产物对照
          </span>
        }
      />
      <div className="mt-4 grid gap-3 lg:grid-cols-2" id="ch03-compare-title">
        {(['O0', 'O2'] as const).map((level) => (
          <OptCard key={level} opt={level} object={objects[level]} />
        ))}
      </div>
      <p
        className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-2.5 text-[12px] leading-5 text-muted"
        data-testid="compare-facts"
      >
        <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-wider text-code">
          <FlaskConical className="h-3.5 w-3.5" aria-hidden="true" />
          读出的事实
        </span>
        <span>
          -O0 有 {o0.functionSymbols.length} 个函数符号（{fnNames(o0)}）、{o0.instructionCount} 条指令、文本节{' '}
          {textSizeLabel(o0)}、{o0.relocationCount} 条重定位（{describeRelocs(o0)}）。
          -O2 有 {o2.functionSymbols.length} 个函数符号（{fnNames(o2)}）、{o2.instructionCount} 条指令、文本节{' '}
          {textSizeLabel(o2)}、{o2.relocationCount} 条重定位（{describeRelocs(o2)}）。
          {o2Inlined.length > 0 &&
            ` objdump 在 -O2 中把 ${o2Inlined.join('、')} 标为内联上下文，因此它们不再拥有独立的函数符号与栈帧。`}
          {plt32Gone &&
            ' call compute 的 PLT32 消失，两条重定位都变成 global_seed 的 PC32（main 进入 .text.startup）。'}
        </span>
      </p>
      <p
        className="mt-2 rounded-xl border border-line/70 bg-ink/45 px-3.5 py-2.5 text-[12px] leading-5 text-muted"
        data-testid="compare-s-line-note"
      >
        <span className="font-mono text-[10px] uppercase tracking-wider text-rodata">别被 .s 行数骗了</span>{' '}
        .s 行数不等于代码大小：-O0 的 .s {objects.O0.assembly.lines.length} 行 / {s0?.size ?? 0} B，-O2 的 .s{' '}
        {objects.O2.assembly.lines.length} 行 / {s2?.size ?? 0} B（-O2 带更多 .loc 与调试信息）；真正编码进 ELF 的可执行代码从{' '}
        {textSizeLabel(o0)} 缩到 {textSizeLabel(o2)}。.s 是文本，.text 才是机器码字节。
      </p>
    </section>
  );
}

function OptCard({ opt, object }: { opt: PipelineOpt; object: PipelineObjectData }) {
  const { stats } = object;
  return (
    <div
      className={clsx(
        'rounded-xl border p-4',
        opt === 'O0' ? 'border-line/80 bg-ink/45' : 'border-code/30 bg-code/5',
      )}
      data-testid={`compare-${opt}`}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="font-mono text-[12px] font-semibold text-paper">-{opt}</p>
        <span className="font-mono text-[10px] text-muted">
          .s {object.assembly.lines.length} 行 · .o {object.artifact.size} B
        </span>
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-2 font-mono text-[11px]">
        <div className="rounded-lg border border-line/70 bg-ink/40 px-2.5 py-2">
          <dt className="text-[9.5px] tracking-wider text-muted">文本节</dt>
          <dd className="mt-0.5 text-paper">{stats.textSize.toString()} B</dd>
          <dd className="text-[10px] text-muted">
            {stats.textSectionSizes.map((item) => `${item.name} ${item.size} B`).join(' + ')}
          </dd>
        </div>
        <div className="rounded-lg border border-line/70 bg-ink/40 px-2.5 py-2">
          <dt className="text-[9.5px] tracking-wider text-muted">指令 / 重定位</dt>
          <dd className="mt-0.5 text-paper">
            {stats.instructionCount} 条 / {stats.relocationCount} 条
          </dd>
          <dd className="text-[10px] text-muted">{stats.relocationTypes.join(' · ') || '无文本重定位'}</dd>
        </div>
      </dl>
      <div className="mt-3">
        <p className="font-mono text-[9.5px] tracking-wider text-muted">函数符号</p>
        <div className="mt-1 flex flex-wrap gap-1.5">
          {stats.functionSymbols.map((fn) => (
            <span
              key={fn.name}
              className="rounded border border-line bg-ink/50 px-1.5 py-0.5 font-mono text-[10px] text-paper/85"
            >
              {fn.name} · {fn.section} · {fn.size.toString()} B
            </span>
          ))}
        </div>
        {stats.inlinedContexts.length > 0 && (
          <p className="mt-2 font-mono text-[10.5px] text-bss">
            内联上下文：{stats.inlinedContexts.join(' / ')}（代码被并入调用者）
          </p>
        )}
      </div>
    </div>
  );
}
