import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CircleDot, Link2 } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { buildPlacementFacts } from './pipelinePlacement';
import type { PipelineData } from './usePipelineData';

type Tone = 'code' | 'rodata' | 'data' | 'bss' | 'dyn' | 'symbols' | 'debug';

const TONE_CHIPS: Record<Tone, string> = {
  code: 'border-code/35 bg-code/10 text-code',
  rodata: 'border-rodata/35 bg-rodata/10 text-rodata',
  data: 'border-data/35 bg-data/10 text-data',
  bss: 'border-dashed border-bss/45 bg-bss/10 text-bss',
  dyn: 'border-dyn/35 bg-dyn/10 text-dyn',
  symbols: 'border-line-strong bg-surface-2 text-paper/85',
  debug: 'border-line bg-ink/60 text-muted',
};

export function OverviewSection({ data }: { data: PipelineData }) {
  const object = data.objects.O0;
  const facts = useMemo(
    () => buildPlacementFacts(object.elf, object.bytes),
    [object.elf, object.bytes],
  );
  const gccVersion = data.manifest.baseline.tools.gcc?.split(' ').slice(-1)[0] ?? '13';

  const stages = [
    {
      badge: '第 1 步',
      name: '预处理',
      tool: 'gcc -E（cpp）',
      input: 'pipeline.c',
      output: 'pipeline.i',
      size: `${data.preprocessedArtifact.size} B`,
      tone: 'code' as Tone,
      note: '展开宏与条件编译，删掉 #define / #if 等预处理指令；输出仍是 C 文本，linemarker 保留源文件行号。',
      command: 'gcc -E -fno-pie pipeline.c -o pipeline.i',
    },
    {
      badge: '第 2 步',
      name: '编译',
      tool: 'gcc -S（cc1）',
      input: '预处理后的翻译单元',
      output: 'pipeline_O0.s / pipeline_O2.s',
      size: '-O0 / -O2',
      tone: 'code' as Tone,
      note: '语法 / 语义分析、优化并生成 Intel 语法汇编文本；.loc 记录每条指令对应的源码行，-O0 / -O2 从这里开始分叉。',
      command: 'gcc -S -O0 -g -masm=intel pipeline.c -o pipeline_O0.s',
    },
    {
      badge: '第 3 步',
      name: '汇编',
      tool: 'gcc -c（as）',
      input: '汇编 .s',
      output: 'pipeline_O0.o / pipeline_O2.o',
      size: `O0 ${object.artifact.size} / O2 ${data.objects.O2.artifact.size} B`,
      tone: 'rodata' as Tone,
      note: '把助记符编码成机器码，生成 ELF 的节、符号表与重定位表；.o 是 ET_REL，节地址还是 0，等链接器分配。',
      command: 'gcc -c -O0 -g pipeline.c -o pipeline_O0.o',
    },
    {
      badge: '下一章',
      name: '链接',
      tool: 'ld（本章不执行）',
      input: '多个 .o + .a',
      output: '可执行文件 / 共享库',
      size: '第 4 章',
      tone: 'dyn' as Tone,
      future: true,
      note: '合并同名节、符号决议、应用重定位，并由链接脚本决定地址与段；本章只走到 .o，把 0 占位留给它。',
      command: 'ld ...（第 4 章展开）',
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="总览：编译与 ELF 落点"
      data-testid="pipeline-overview"
    >
      <SectionHeading
        eyebrow="01 · Overview"
        title="先看全貌：C 经过编译器，变成 ELF 里的代码与数据"
        description="编译只做三件事：预处理展开宏，编译生成汇编，汇编把指令与数据写进 ELF 的节。先建立“谁做什么、东西落在哪个节”的地图；随后在 02 的对照里逐字节验证。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GCC {gccVersion} · pipeline.c
          </span>
        }
      />

      <div
        className="mt-5 rounded-2xl border border-rodata/25 bg-rodata/5 p-4"
        data-testid="overview-bridge"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-rodata/35 bg-rodata/10 px-2 py-0.5 font-mono text-[10px] text-rodata">
            <Link2 className="h-3 w-3" aria-hidden="true" />
            承接第 2 章
          </span>
          <span className="font-mono text-[10px] text-muted">
            .text · .rodata · .data · .bss · .symtab · .rela.text
          </span>
          <Link
            to="/ch/02"
            data-testid="overview-ch02-link"
            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-rodata hover:underline"
          >
            在第 2 章看节、段与符号
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="mt-2.5 max-w-4xl text-[12.5px] leading-6 text-muted">
          第 2 章里，你在 <span className="font-mono text-paper/85">.text</span> 读到机器码、在{' '}
          <span className="font-mono text-paper/85">.rela.text</span> 看到{' '}
          <span className="font-mono text-paper/85">R_X86_64_PC32</span> /{' '}
          <span className="font-mono text-paper/85">R_X86_64_PLT32</span>，它们正是从这里来的：C
          源码经过预处理、编译与汇编，变成 <span className="font-mono text-paper/85">.o</span>{' '}
          里的节、符号与重定位。下面先用真实样本{' '}
          <span className="font-mono text-paper/85">pipeline_O0.o</span> 看全貌，再一步步走进去。
        </p>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            编译：三件事，停在 <span className="font-mono text-code">.o</span>
            <span className="ml-2 text-[11.5px] font-normal text-muted">
              前三步产出真实文件，链接一步留给下一章
            </span>
          </h3>
          <span className="font-mono text-[10px] text-muted">真实构建命令见 04 数据与边界</span>
        </div>
        <div
          className="mt-2.5 grid gap-2 md:grid-cols-2 xl:grid-cols-4"
          data-testid="pipeline-stages"
        >
          {stages.map((stage) => (
            <article
              key={stage.name}
              className={
                stage.future
                  ? 'flex min-w-0 flex-col rounded-xl border border-dashed border-dyn/35 bg-ink/35 p-3'
                  : 'flex min-w-0 flex-col rounded-xl border border-line/75 bg-ink/45 p-3'
              }
              data-testid={`pipeline-stage-${stage.name}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] ${TONE_CHIPS[stage.tone]}`}
                >
                  {stage.badge}
                </span>
                <span className="font-mono text-[9.5px] text-muted">{stage.size}</span>
              </div>
              <h4 className="mt-2 flex items-baseline gap-1.5 text-[13.5px] font-semibold text-paper">
                {stage.name}
                <span className="font-mono text-[10px] font-normal text-muted">{stage.tool}</span>
              </h4>
              <p className="mt-1 font-mono text-[10.5px] leading-5 text-paper/85">
                {stage.input} <span className="text-muted">→</span> {stage.output}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-5 text-muted">{stage.note}</p>
              <p className="mt-auto pt-2 font-mono text-[9.5px] leading-4 text-muted/85">
                <span className="text-code">$</span> {stage.command}
              </p>
            </article>
          ))}
        </div>

        <div
          className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-xl border border-line/70 bg-ink/50 px-3.5 py-2.5 font-mono text-[10.5px] leading-5 text-muted"
          data-testid="overview-et-rel"
        >
          <span className="inline-flex items-center gap-1.5 font-semibold text-bss">
            <CircleDot className="h-3 w-3" aria-hidden="true" />
            本章产物是 ET_REL
          </span>
          <span>
            e_type = ET_REL（1）· e_entry = {String(facts.entry)} · e_phoff = {String(facts.phoff)}{' '}
            / e_phnum = {facts.phnum}（无程序头）· 所有节的 sh_addr = 0 · 共 {facts.sectionCount}{' '}
            个有效节
          </span>
          <span className="text-paper/85">
            代码与数据已经在节里，但装载地址、PT_LOAD 与入口要等链接器（第 4 章）。
          </span>
        </div>
      </div>
    </section>
  );
}
