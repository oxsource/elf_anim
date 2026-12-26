import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { ExternalLink, MousePointerClick } from 'lucide-react';
import { Link } from 'react-router-dom';
import { ChapterHeader } from '../../app/ChapterHeader';
import {
  DemoBadge,
  ErrorPanel,
  LoadingPanel,
  RealBadge,
  SectionHeading,
} from '../../components/Feedback';
import { hexPad, hexRaw } from '../../lib/format';
import { Chapter03Summary } from './Chapter03Summary';
import { ElfLayoutSection } from './ElfLayoutSection';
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
import {
  usePipelineData,
  type PipelineData,
  type PipelineObjectData,
  type PipelineOpt,
} from './usePipelineData';

function relocationWidth(type: string): number {
  if (type === 'R_X86_64_64') return 8;
  return 4;
}

function instructionDisplayBytes(
  instruction: DisasmInstruction,
): Array<{ byte: string; index: number; relocation: boolean }> {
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
        note="样本是独立的编译样本 src/pipeline/pipeline.c 与 GCC 13 真实生成的 pipeline.i / pipeline_O0.s / pipeline_O2.s / pipeline_O0.o / pipeline_O2.o；第 10 章“Hello 的一生”使用 src/hello/hello.c。页面只读取并解析这些产物，不在浏览器里编译 C。"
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

  const visibleLines = useMemo(
    () => visibleAssemblyLines(assembly, showDebug),
    [assembly, showDebug],
  );
  const hiddenAsmLineCount = assembly.lines.length - visibleLines.length;

  const disasmBySourceLine = useMemo(() => {
    const set = new Set<number>();
    for (const instruction of disasm.instructions) {
      if (instruction.sourceLine === selectedLine) set.add(instruction.index);
    }
    return set;
  }, [disasm, selectedLine]);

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

  const asmArtifactPath = `pipeline/pipeline_${opt}.s`;
  const gccVersion = data.manifest.baseline.tools.gcc?.split(' ').slice(-1)[0] ?? '13';

  return (
    <div className="space-y-5">
      <OverviewSection data={data} />

      <section className="space-y-3" aria-label="源码对照" data-testid="pipeline-workbench">
        <div className="panel overflow-hidden p-5 sm:p-6" aria-label="真实产物回放声明">
          <SectionHeading
            eyebrow="02 · Source linkage"
            title="点一行 C，追到 .s 与 .o 字节"
            description="点击任意源码行或指令，按真实行号与字节映射同步定位；选中项自动滚入视野，.o 列可跳到第 2 章文件地图继续对照。"
            right={
              <span className="mono-chip">
                <MousePointerClick className="h-3 w-3" aria-hidden="true" />-{opt} · L{selectedLine}
              </span>
            }
          />

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <RealBadge>真实产物回放</RealBadge>
            <DemoBadge>不在浏览器里编译 C</DemoBadge>
            <span className="mono-chip">GCC {gccVersion}</span>
            <span className="mono-chip">src/pipeline/pipeline.c · 同一个翻译单元</span>
          </div>

          <div
            className="mt-4 flex flex-wrap items-center gap-2"
            role="group"
            aria-label="优化级别"
          >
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
            <span>
              · -{opt} 文本节 {stats.textSectionNames.join(' + ')}
            </span>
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
      </section>

      <ElfLayoutSection data={data} />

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
    revealInContainer(
      container,
      container?.querySelector<HTMLElement>('[data-active="true"]') ?? null,
    );
  }, [selectedLine, focusTick]);

  return (
    <section
      className="panel flex min-w-0 flex-col overflow-hidden"
      data-testid="col-source"
      aria-label="C 源码"
    >
      <header className="border-b border-line/70 bg-surface-2/60 px-3 py-2.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">C 源码</p>
        <p className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[11px] text-muted">
          <span>src/pipeline/pipeline.c</span>
          <span className="rounded border border-line bg-ink/60 px-1.5 py-0.5 text-[9.5px]">
            原始输入
          </span>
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
                active ? 'bg-code/15 ring-1 ring-inset ring-code/45' : 'hover:bg-surface-2/70',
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
  const mappingByLine = useMemo(
    () => new Map(mapping.map((item) => [item.lineNumber, item])),
    [mapping],
  );
  const selected = mappingByLine.get(selectedLine);
  const alignedLines = entries.filter(
    (entry): entry is Extract<PreprocessedEntry, { kind: 'line' }> =>
      entry.kind === 'line' && entry.file.endsWith('pipeline.c'),
  );
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const container = scrollRef.current;
    revealInContainer(
      container,
      container?.querySelector<HTMLElement>('[data-active="true"]') ?? null,
    );
  }, [selectedLine, raw, focusTick]);

  return (
    <section
      className="panel flex min-w-0 flex-col overflow-hidden"
      data-testid="col-preprocessed"
      aria-label="预处理输出 .i"
    >
      <header className="border-b border-line/70 bg-surface-2/60 px-3 py-2.5">
        <p className="font-mono text-[10px] uppercase tracking-[0.18em] text-code">预处理 .i</p>
        <p className="mt-0.5 flex items-center justify-between gap-2 font-mono text-[11px] text-muted">
          <span>pipeline.i</span>
          <span className="rounded border border-line bg-ink/60 px-1.5 py-0.5 text-[9.5px]">
            {artifactSize} B · {raw ? '原始 linemarkers' : '按源码行对齐'}
          </span>
        </p>
      </header>

      <div
        className="border-b border-line/60 bg-ink/35 px-3 py-2 font-mono text-[10.5px] leading-5"
        data-testid="preprocess-transform"
      >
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
                  data-active={
                    entry.file.endsWith('pipeline.c') && entry.sourceLine === selectedLine
                  }
                  onClick={() =>
                    entry.file.endsWith('pipeline.c') && onSelectLine(entry.sourceLine)
                  }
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
    <section
      className="panel flex min-w-0 flex-col overflow-hidden"
      data-testid="col-assembly"
      aria-label="汇编输出 .s"
    >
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
            const paired = pairIndex !== undefined ? disasm.instructions[pairIndex] : undefined;
            const sourceLine = paired?.sourceLine ?? asmSourceLine(line);
            const active = pairIndex !== undefined && pairIndex === selectedDisasmIndex;
            const related = relatedLineNumbers.has(lineNo);
            const inlineContext =
              paired?.contextLabel &&
              paired.symbolLabel &&
              paired.contextLabel !== paired.symbolLabel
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
            已折叠 {hiddenCount} 行调试伪指令（.loc / .cfi / .debug_*
            等）；勾选上方开关可查看原始全部汇编。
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
    <section
      className="panel flex min-w-0 flex-col overflow-hidden"
      data-testid="col-object"
      aria-label="目标文件 .o"
    >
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
          to="/ch/02"
          data-testid="object-ch02-link"
          className="inline-flex items-center gap-1 font-mono text-[10px] text-rodata hover:underline"
        >
          在第 2 章看节、段与符号
          <ExternalLink className="h-3 w-3" aria-hidden="true" />
        </Link>
      </div>

      <div className="border-b border-line/60 bg-ink/35 px-3 py-2 text-[10.5px] leading-5">
        <p className="font-mono text-[9.5px] uppercase tracking-wider text-muted">
          函数符号（.symtab）
        </p>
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
          {stats.textSectionNames.join(' + ')} · 共 {stats.textSize.toString()} B · 重定位{' '}
          {stats.relocationCount} 条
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
                            item.relocation ? 'rounded bg-dyn/20 px-0.5 text-dyn' : 'text-code/70',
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
