import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { LayoutFlowDiagram } from './LayoutFlow';
import {
  buildFlatSimulation,
  buildScriptLinkSteps,
  stepCoversLine,
  type ScriptLinkStep,
  type ScriptLinkStepId,
} from './flowModel';
import { compareSimulationWithReal, pfLabel, type TinySectionName } from './sandboxModel';
import {
  findRealSection,
  findTinyTextRelocation,
  realLoadForSection,
  realLoadSegments,
  tinyRelocationExpression,
  tinyTextPatchHex,
} from './tinyFacts';
import type { TinyScriptData } from './useTinyScriptData';
import { usePrefersReducedMotion } from './usePrefersReducedMotion';

const SECTION_NAMES: TinySectionName[] = ['.text', '.rodata', '.data', '.bss'];

const SECTION_STEP: Record<TinySectionName, ScriptLinkStepId> = {
  '.text': 'text',
  '.rodata': 'rodata',
  '.data': 'data-bss',
  '.bss': 'data-bss',
};

const SECTION_STYLE: Record<TinySectionName, { active: string; text: string }> = {
  '.text': {
    active: 'border-code/50 bg-code/10 text-code ring-1 ring-code/40',
    text: 'text-code',
  },
  '.rodata': {
    active: 'border-rodata/50 bg-rodata/10 text-rodata ring-1 ring-rodata/40',
    text: 'text-rodata',
  },
  '.data': {
    active: 'border-data/50 bg-data/10 text-data ring-1 ring-data/40',
    text: 'text-data',
  },
  '.bss': {
    active: 'border-dashed border-bss/55 bg-bss/10 text-bss ring-1 ring-bss/40',
    text: 'text-bss',
  },
};

const LINE_ACTIVE: Record<ScriptLinkStep['tone'], string> = {
  code: 'border-l-code bg-code/10 text-code',
  rodata: 'border-l-rodata bg-rodata/10 text-rodata',
  data: 'border-l-data bg-data/10 text-data',
  bss: 'border-l-bss bg-bss/10 text-bss',
  dyn: 'border-l-dyn bg-dyn/10 text-dyn',
  symbols: 'border-l-paper/60 bg-surface-2 text-paper',
  debug: 'border-l-line-strong bg-surface-2/70 text-muted',
};

const STEP_TAB: Record<ScriptLinkStep['tone'], string> = {
  code: 'border-code/45 bg-code/10 text-code',
  rodata: 'border-rodata/45 bg-rodata/10 text-rodata',
  data: 'border-data/45 bg-data/10 text-data',
  bss: 'border-dashed border-bss/50 bg-bss/10 text-bss',
  dyn: 'border-dyn/45 bg-dyn/10 text-dyn',
  symbols: 'border-line-strong bg-surface-2 text-paper',
  debug: 'border-line bg-surface-2/70 text-muted',
};

const LOAD_STYLE = [
  {
    active: 'border-code/45 bg-code/10 ring-1 ring-code/35',
    title: 'text-code',
  },
  {
    active: 'border-rodata/45 bg-rodata/10 ring-1 ring-rodata/35',
    title: 'text-rodata',
  },
  {
    active: 'border-data/45 bg-data/10 ring-1 ring-data/35',
    title: 'text-data',
  },
];

const fmtAddr = (value: number | bigint) => hexPad(value, 8);

function PulseLink({ delay, reducedMotion }: { delay: number; reducedMotion: boolean }) {
  return (
    <span className="relative h-px w-8 shrink-0 overflow-hidden bg-line/80" aria-hidden="true">
      {!reducedMotion && (
        <motion.span
          className="absolute top-[calc(50%-3px)] h-1.5 w-1.5 rounded-full bg-code shadow-[0_0_8px] shadow-code/70"
          initial={{ left: 0, opacity: 0 }}
          animate={{ left: [0, 26], opacity: [0, 1, 1, 0] }}
          transition={{ duration: 1.4, repeat: Infinity, ease: 'easeInOut', delay }}
        />
      )}
    </span>
  );
}

export function ScriptLinkFlow({ data }: { data: TinyScriptData }) {
  const simulation = useMemo(() => buildFlatSimulation(data), [data]);
  const steps = useMemo(() => buildScriptLinkSteps(data, simulation), [data, simulation]);
  const check = useMemo(
    () => compareSimulationWithReal(simulation, data.flat.facts),
    [simulation, data.flat.facts],
  );
  const scriptLines = useMemo(() => data.script.replace(/\n$/, '').split('\n'), [data.script]);
  const flat = data.flat;
  const flatText = findRealSection(flat.facts, '.text');
  const flatLoads = realLoadSegments(flat.facts);
  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';
  const loadSections = flatLoads.map((load) =>
    SECTION_NAMES.filter((name) => realLoadForSection(flat.facts, name)?.index === load.index),
  );

  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const reducedMotion = usePrefersReducedMotion();
  const scriptRef = useRef<HTMLDivElement>(null);
  const lastStep = steps.length - 1;
  const safeStep = Math.min(step, lastStep);
  const activeStep = steps[safeStep] ?? steps[0];

  useEffect(() => {
    if (!playing) return;
    if (reducedMotion) {
      setPlaying(false);
      return;
    }
    if (safeStep >= lastStep) {
      setPlaying(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setStep((previous) => Math.min(previous + 1, lastStep));
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [playing, reducedMotion, safeStep, lastStep]);

  const selectStep = (next: number) => {
    setPlaying(false);
    setStep(Math.max(0, Math.min(next, lastStep)));
  };

  const chooseById = (id: ScriptLinkStepId) => {
    const index = steps.findIndex((candidate) => candidate.id === id);
    if (index >= 0) selectStep(index);
  };

  const togglePlay = () => {
    if (reducedMotion) return;
    if (playing) {
      setPlaying(false);
      return;
    }
    if (safeStep >= lastStep) setStep(0);
    setPlaying(true);
  };

  useEffect(() => {
    const container = scriptRef.current;
    if (!container || !activeStep) return;
    const frame = window.requestAnimationFrame(() => {
      const activeLines = Array.from(
        container.querySelectorAll<HTMLElement>('[data-active="true"]'),
      );
      const target = activeLines[Math.floor(activeLines.length / 2)] ?? activeLines[0];
      if (!target) return;
      const top = target.offsetTop - container.clientHeight / 2 + target.offsetHeight / 2;
      container.scrollTop = Math.max(0, top);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeStep, reducedMotion]);

  if (!activeStep) return null;

  const entryRevealed = activeStep.reveal.length === SECTION_NAMES.length;

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="一份真实链接脚本如何决定 tiny_flat 的分段与布局"
      data-testid="script-link-section"
    >
      <SectionHeading
        eyebrow="02 · Linker script"
        title="一份 link_flat.ld：脚本怎样把代码分段放进 tiny_flat"
        description="点击脚本行、步骤按钮或播放：每条脚本语句先决定位置计数器 . 与区域，再把输出节放进 ELF 的地址、文件偏移和 PT_LOAD。只讲这一份典型脚本 link_flat.ld。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            真实脚本 + 真实产物 · GNU ld{' '}
            {data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42'}
          </span>
        }
      />

      <div className="mt-4" data-testid="script-link-flow">
        <div className="flex min-h-[70px] flex-wrap items-start justify-between gap-2 xl:min-h-[36px]">
          <div className="min-w-0">
            <p
              className="font-mono text-[10px] uppercase tracking-[0.16em] text-code"
              data-testid="script-link-step"
            >
              步骤 {safeStep + 1} / {steps.length} · {activeStep.label}
            </p>
            <h3
              className="mt-0.5 text-[14px] font-semibold leading-snug text-paper"
              data-testid="script-link-title"
            >
              {activeStep.title}
            </h3>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              data-testid="script-link-prev"
              onClick={() => selectStep(safeStep - 1)}
              disabled={safeStep === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-[10.5px] text-muted transition-colors hover:border-line-strong hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowLeft className="h-3 w-3" aria-hidden="true" />
              上一步
            </button>
            <button
              type="button"
              data-testid="script-link-play"
              onClick={togglePlay}
              disabled={reducedMotion}
              title={reducedMotion ? '已按系统偏好减少动效：请手动切换步骤' : undefined}
              className="inline-flex items-center gap-1 rounded-lg border border-code/40 bg-code/10 px-2 py-1 text-[10.5px] text-code transition-colors hover:bg-code/20 disabled:cursor-not-allowed disabled:opacity-45"
            >
              {playing ? (
                <Pause className="h-3 w-3" aria-hidden="true" />
              ) : (
                <Play className="h-3 w-3" aria-hidden="true" />
              )}
              {playing ? '暂停' : '播放'}
            </button>
            <button
              type="button"
              data-testid="script-link-next"
              onClick={() => selectStep(safeStep + 1)}
              disabled={safeStep >= lastStep}
              className="inline-flex items-center gap-1 rounded-lg border border-code/40 bg-code/10 px-2 py-1 text-[10.5px] text-code transition-colors hover:bg-code/20 disabled:cursor-not-allowed disabled:opacity-40"
            >
              下一步
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              data-testid="script-link-reset"
              onClick={() => selectStep(0)}
              disabled={safeStep === 0}
              className="inline-flex items-center gap-1 rounded-lg border border-line px-2 py-1 text-[10.5px] text-muted transition-colors hover:border-line-strong hover:text-paper disabled:cursor-not-allowed disabled:opacity-40"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              复位
            </button>
          </div>
        </div>

        <p
          className="mt-1.5 min-h-[80px] text-[12px] leading-5 text-muted sm:min-h-[60px] xl:min-h-[40px]"
          data-testid="script-link-note"
        >
          {activeStep.note}
        </p>

        <div
          className="mt-2 flex flex-wrap items-center gap-1.5 font-mono text-[9.5px] text-muted"
          data-testid="script-link-rail"
        >
          <span className="rounded border border-line/70 bg-ink/50 px-1.5 py-0.5">
            link_flat.ld 语句
          </span>
          <PulseLink delay={0} reducedMotion={reducedMotion} />
          <span className="rounded border border-line/70 bg-ink/50 px-1.5 py-0.5">
            位置计数器 . / 区域
          </span>
          <PulseLink delay={0.4} reducedMotion={reducedMotion} />
          <span className="rounded border border-line/70 bg-ink/50 px-1.5 py-0.5">
            tiny_flat 节 / PT_LOAD
          </span>
        </div>

        <div
          className="mt-3 flex flex-wrap items-center gap-1"
          role="group"
          aria-label="链接脚本步骤"
        >
          {steps.map((item, index) => {
            const active = item.id === activeStep.id;
            return (
              <button
                key={item.id}
                type="button"
                data-testid={`script-link-tab-${item.id}`}
                aria-pressed={active}
                onClick={() => selectStep(index)}
                className={clsx(
                  'rounded-md border px-2 py-1 font-mono text-[9.5px] transition-colors',
                  active
                    ? STEP_TAB[item.tone]
                    : 'border-line/70 bg-ink/45 text-muted hover:border-line-strong hover:text-paper',
                )}
              >
                {index + 1} · {item.label}
              </button>
            );
          })}
        </div>

        <div className="mt-3 grid items-stretch gap-3 xl:grid-cols-[minmax(0,0.92fr)_minmax(0,1.16fr)_minmax(0,1fr)]">
          <section
            className="flex h-[360px] min-w-0 flex-col overflow-hidden rounded-2xl border border-line/80 bg-ink/45 xl:h-[500px]"
            aria-label="真实链接脚本 link_flat.ld"
            data-testid="script-link-script-panel"
          >
            <header className="flex items-center justify-between gap-2 border-b border-line/70 bg-surface-2/55 px-3 py-2">
              <div className="min-w-0">
                <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-code">
                  真实脚本
                </p>
                <p className="mt-0.5 truncate font-mono text-[10px] text-muted">
                  src/tiny/link_flat.ld
                </p>
              </div>
              <span className="shrink-0 rounded border border-line bg-ink/50 px-1.5 py-0.5 font-mono text-[9px] text-muted">
                {scriptLines.length} 行
              </span>
            </header>
            <div
              ref={scriptRef}
              className="relative min-h-0 flex-1 overflow-auto px-1.5 py-1.5 font-mono text-[10px] leading-[1.65]"
              data-testid="script-link-script"
            >
              {scriptLines.map((line, index) => {
                const lineNumber = index + 1;
                const owner = steps.find((candidate) => stepCoversLine(candidate, lineNumber));
                const active = owner?.id === activeStep.id;
                const trimmed = line.trim();
                const isComment =
                  trimmed.startsWith('/*') ||
                  trimmed.startsWith('*') ||
                  trimmed.startsWith('*/') ||
                  trimmed.startsWith('//') ||
                  trimmed.includes('/*');
                const content = (
                  <>
                    <span className="w-6 shrink-0 select-none text-right text-[9px] text-muted/60">
                      {lineNumber}
                    </span>
                    <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                      {line.length > 0 ? line : ' '}
                    </span>
                  </>
                );
                if (!owner) {
                  return (
                    <div
                      key={lineNumber}
                      data-script-line={lineNumber}
                      className={clsx(
                        'flex items-start gap-2 rounded-sm border-l-2 border-l-transparent px-1',
                        isComment ? 'text-muted/55' : 'text-paper/75',
                      )}
                    >
                      {content}
                    </div>
                  );
                }
                return (
                  <button
                    key={lineNumber}
                    type="button"
                    data-script-line={lineNumber}
                    data-script-step={owner.id}
                    data-active={active ? 'true' : undefined}
                    aria-pressed={active}
                    onClick={() => chooseById(owner.id)}
                    className={clsx(
                      'flex w-full items-start gap-2 rounded-sm border-l-2 px-1 text-left transition-colors',
                      active
                        ? LINE_ACTIVE[owner.tone]
                        : 'border-l-transparent text-paper/85 hover:bg-surface-2/60',
                    )}
                  >
                    {content}
                  </button>
                );
              })}
            </div>
          </section>

          <section
            className="flex min-w-0 flex-col rounded-2xl border border-line/80 bg-ink/45 p-3"
            aria-label="链接器布局动画"
            data-testid="script-link-lanes"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-code">
                链接器布局
              </p>
              <span className="font-mono text-[9.5px] text-muted">虚线 = 尚未放置</span>
            </div>
            <div className="mt-2 flex-1">
              <LayoutFlowDiagram
                simulation={simulation}
                reveal={activeStep.reveal}
                activeNames={activeStep.focusSections}
                testIdPrefix="script-link-"
              />
            </div>
            <p
              className="mt-2 min-h-[62px] break-words rounded-lg border border-code/20 bg-code/5 px-2.5 py-1.5 font-mono text-[9.5px] leading-4 text-paper/85 sm:min-h-[46px]"
              data-testid="script-link-script-line"
            >
              当前语句：{activeStep.scriptLine}
            </p>
          </section>

          <section
            className="flex min-w-0 flex-col rounded-2xl border border-line/80 bg-ink/45 p-3"
            aria-label="真实输出 ELF tiny_flat"
            data-testid="script-link-elf"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <p className="font-mono text-[10px] font-semibold uppercase tracking-[0.16em] text-rodata">
                真实输出 ELF
              </p>
              <span className="font-mono text-[9.5px] text-muted">
                {flat.artifact.path} · {flat.artifact.size} B
              </span>
            </div>
            <p className="mt-1 font-mono text-[9.5px] leading-4 text-muted">
              ET_EXEC · e_entry {fmtAddr(flatText?.addr ?? 0)} · {flatLoads.length} 个 PT_LOAD
            </p>

            <div className="mt-2 space-y-1.5" data-testid="script-link-sections">
              {SECTION_NAMES.map((name) => {
                const section = findRealSection(flat.facts, name);
                if (!section) return null;
                const load = realLoadForSection(flat.facts, name);
                const revealed = activeStep.reveal.includes(name);
                const focused = activeStep.focusSections.includes(name);
                const style = SECTION_STYLE[name];
                return (
                  <button
                    key={name}
                    type="button"
                    data-testid={`script-link-elf-${name.slice(1)}`}
                    data-elf-section={name}
                    data-revealed={revealed ? 'true' : 'false'}
                    aria-pressed={focused}
                    onClick={() => chooseById(SECTION_STEP[name])}
                    className={clsx(
                      'block w-full min-w-0 rounded-lg border px-2 py-1.5 text-left font-mono text-[9.5px] leading-4 transition-colors',
                      !revealed
                        ? 'border-dashed border-line/50 bg-ink/30 text-muted/45'
                        : focused
                          ? style.active
                          : 'border-line/70 bg-ink/45 text-paper/80 hover:border-line-strong',
                    )}
                  >
                    <span className="flex flex-wrap items-center justify-between gap-x-2">
                      <span className={clsx('font-semibold', revealed && style.text)}>{name}</span>
                      <span>
                        {fmtAddr(section.addr)} · {hexPad(section.size)}
                      </span>
                    </span>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-[8.5px] opacity-80">
                      <span>{load ? `PT_LOAD[${load.index}] ${pfLabel(load.flags)}` : '—'}</span>
                      <span>offset {hexPad(section.offset)}</span>
                      <span>{name === '.bss' ? 'NOBITS · 仅内存' : `${section.size} B`}</span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-2 space-y-1.5" data-testid="script-link-loads">
              {flatLoads.map((load, index) => {
                const sections = loadSections[index] ?? [];
                const revealed = sections.some((name) => activeStep.reveal.includes(name));
                const focused = activeStep.focusSegments.includes(load.index);
                const style = LOAD_STYLE[index] ?? LOAD_STYLE[2];
                const label = sections.join(' + ') || '—';
                return (
                  <button
                    key={load.index}
                    type="button"
                    data-testid={`script-link-load-${load.index}`}
                    data-elf-load={load.index}
                    data-revealed={revealed ? 'true' : 'false'}
                    aria-pressed={activeStep.id === 'phdrs'}
                    onClick={() => chooseById('phdrs')}
                    className={clsx(
                      'block w-full min-w-0 rounded-lg border px-2 py-1.5 text-left font-mono text-[9.5px] leading-4 transition-colors',
                      !revealed
                        ? 'border-dashed border-line/50 bg-ink/30 text-muted/45'
                        : focused
                          ? style.active
                          : 'border-line/70 bg-ink/45 text-paper/80 hover:border-line-strong',
                    )}
                  >
                    <span className="flex flex-wrap items-center justify-between gap-x-2">
                      <span className="font-semibold text-paper/90">PT_LOAD[{load.index}]</span>
                      <span className={clsx('font-semibold', revealed && style.title)}>
                        {pfLabel(load.flags)}
                      </span>
                    </span>
                    <span className="mt-0.5 block break-words text-[8.5px] opacity-85">
                      {label} @ {fmtAddr(load.vaddr)} · offset {hexPad(load.offset)} · filesz{' '}
                      {hexPad(load.filesz)} / memsz {hexPad(load.memsz)}
                    </span>
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              data-testid="script-link-entry"
              data-revealed={entryRevealed ? 'true' : 'false'}
              aria-pressed={activeStep.focusEntry}
              onClick={() => chooseById('entry-discard')}
              className={clsx(
                'mt-2 block w-full min-w-0 rounded-lg border px-2 py-1.5 text-left font-mono text-[9.5px] leading-4 transition-colors',
                !entryRevealed
                  ? 'border-dashed border-line/50 bg-ink/30 text-muted/45'
                  : activeStep.focusEntry
                    ? 'border-rodata/45 bg-rodata/5 text-rodata ring-1 ring-rodata/35'
                    : 'border-line/70 bg-ink/45 text-paper/80 hover:border-line-strong',
              )}
            >
              <span className="flex flex-wrap items-center justify-between gap-x-2">
                <span className="font-semibold">ENTRY(_start) → e_entry</span>
                <span>{fmtAddr(flatText?.addr ?? 0)}</span>
              </span>
              <span className="mt-0.5 block break-words text-[8.5px] opacity-85">
                /DISCARD/：.comment / .note.GNU-stack / .note.gnu.property / .eh_frame* · 补丁{' '}
                {flatPatch}
              </span>
              <span className="mt-0.5 block text-[8.5px] opacity-75">
                输入重定位 {inputReloc ? tinyRelocationExpression(inputReloc) : 'PC32'} · 真实运行 “
                {flat.artifact.run?.stdout.trim() ?? '—'}” · 退出码{' '}
                {flat.artifact.run?.exitCode ?? '—'}
              </span>
            </button>

            <div
              className={clsx(
                'mt-2 flex flex-wrap items-center gap-1.5 rounded-lg border px-2 py-1.5 font-mono text-[9px] leading-4',
                check.ok
                  ? 'border-rodata/30 bg-rodata/5 text-rodata'
                  : 'border-danger/30 bg-danger/5 text-danger',
              )}
              data-testid="script-link-check"
            >
              <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>
                真实 readelf -S -l：{check.matched} / {check.total} 项字段一致
              </span>
            </div>
          </section>
        </div>

        <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line/70 bg-ink/45 px-3 py-2">
          <p
            className="min-h-[32px] min-w-0 break-words font-mono text-[10px] leading-4 text-paper/85"
            data-testid="script-link-effect"
          >
            <span className="text-muted">写入 ELF：</span>
            {activeStep.effect}
          </p>
          {data.command && (
            <span className="shrink-0 font-mono text-[9px] text-muted">
              $ gcc -Wl,-T,src/tiny/link_flat.ld …
            </span>
          )}
        </div>
        {reducedMotion && (
          <p className="mt-2 font-mono text-[10px] text-muted" data-testid="script-link-reduced">
            已按系统偏好减少动效：可手动点击脚本行 / 步骤继续查看
          </p>
        )}
      </div>
    </section>
  );
}
