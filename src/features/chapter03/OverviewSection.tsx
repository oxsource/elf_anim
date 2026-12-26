import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CircleDot, FileCode2, Link2 } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { SourceMap } from '../../components/SourceMap';
import { hexRaw } from '../../lib/format';
import { buildPlacementFacts, findPlacedSymbol } from './pipelinePlacement';
import { buildPipelineSourceMap } from './sourceMap';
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

const TONE_TEXT: Record<Tone, string> = {
  code: 'text-code',
  rodata: 'text-rodata',
  data: 'text-data',
  bss: 'text-bss',
  dyn: 'text-dyn',
  symbols: 'text-paper/90',
  debug: 'text-muted',
};

function fmtAddend(addend: number): string {
  if (addend === 0) return '';
  return addend > 0 ? ` + 0x${addend.toString(16)}` : ` − 0x${Math.abs(addend).toString(16)}`;
}

export function OverviewSection({ data }: { data: PipelineData }) {
  const object = data.objects.O0;
  const facts = useMemo(
    () => buildPlacementFacts(object.elf, object.bytes),
    [object.elf, object.bytes],
  );
  const text = facts.textSections[0];
  const o2 = data.objects.O2;
  const o2Facts = useMemo(() => buildPlacementFacts(o2.elf, o2.bytes), [o2.elf, o2.bytes]);
  const banner = findPlacedSymbol(facts, 'banner');
  const globalSeed = findPlacedSymbol(facts, 'global_seed');
  const helper = findPlacedSymbol(facts, 'helper');
  const compute = findPlacedSymbol(facts, 'compute');
  const main = findPlacedSymbol(facts, 'main');
  const primaryRela = facts.textRelocations[0];
  const gccVersion = data.manifest.baseline.tools.gcc?.split(' ').slice(-1)[0] ?? '13';
  const sourceFile = useMemo(
    () => buildPipelineSourceMap(data.sourceText, data.sourcePath, facts),
    [data.sourceText, data.sourcePath, facts],
  );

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

  const placements: Array<{
    tone: Tone;
    section: string;
    size: string;
    role: string;
    detail: string;
    note: string;
    testId: string;
  }> = [
    {
      tone: 'code',
      section: '.text',
      size: text ? `${text.section.size} B` : '—',
      role: '函数代码：helper / compute / main',
      detail: text
        ? text.functions
            .map((fn) => `${fn.name} @ 节内 0x${hexRaw(fn.value)} · ${fn.size} B`)
            .join(' · ')
        : '没有 .text 节',
      note: text
        ? `sh_offset 0x${hexRaw(text.section.offset)}，sh_addr = 0（ET_REL）。链接器会把多个 .o 的 .text 合并成输出 .text，再随代码段装入内存（第 4、6 章）。`
        : '没有可执行代码节。',
      testId: 'placement-text',
    },
    {
      tone: 'rodata',
      section: '.rodata',
      size: facts.rodata ? `${facts.rodata.size} B` : '—',
      role: '只读数据：字符串字面量 banner[] = "pipeline demo"',
      detail: facts.rodata
        ? `banner @ 节内 0x${hexRaw(banner?.value ?? 0)} · ${banner?.size ?? 0} B · 字节 ${facts.rodata.bytesHex ?? '—'}`
        : '没有 .rodata 节',
      note: '只读常量直接以字节形式存在文件里，运行时不改写；链接后随只读数据进入内存。字符串末尾的 00 是 C 的 NUL 终止符。',
      testId: 'placement-rodata',
    },
    {
      tone: 'data',
      section: '.data',
      size: facts.data ? `${facts.data.size} B` : '—',
      role: '已初始化全局 / 静态变量：global_seed = 7',
      detail: facts.data
        ? `global_seed @ 节内 0x${hexRaw(globalSeed?.value ?? 0)} · ${globalSeed?.size ?? 0} B · 字节 ${facts.data.bytesHex ?? '—'}`
        : '没有 .data 节',
      note: '初值直接存在文件里（本样本是小端 32 位整数 7：07 00 00 00），运行时随可写数据段进入内存，可读可写。',
      testId: 'placement-data',
    },
    {
      tone: 'bss',
      section: '.bss',
      size: facts.bss ? `${facts.bss.size} B` : '—',
      role: '未初始化或初值为 0 的全局 / 静态变量（本样本没有）',
      detail: facts.bss
        ? `SHT_NOBITS · sh_offset 0x${hexRaw(facts.bss.offset)} 仅占位 · sh_size ${facts.bss.size} B`
        : '没有 .bss 节',
      note: '文件里不存任何字节，只在节头记下 sh_size；装载时按所在 PT_LOAD 的 p_memsz − p_filesz 在内存中清零（第 2 章 06 .bss）。',
      testId: 'placement-bss',
    },
    {
      tone: 'symbols',
      section: '.symtab + .strtab',
      size: `${facts.symtab?.size ?? 0} + ${facts.strtab?.size ?? 0} B`,
      role: '符号表与字符串表：名字、所属节、节内偏移、大小',
      detail: `helper → .text @ 0x${hexRaw(helper?.value ?? 0)} · compute @ 0x${hexRaw(compute?.value ?? 0)} · main @ 0x${hexRaw(main?.value ?? 0)} · banner → .rodata · global_seed → .data`,
      note: `节 [${facts.symtab?.index ?? '—'}] .symtab 与 [${facts.strtab?.index ?? '—'}] .strtab 共记录 ${facts.symbolCount} 项符号条目（含 0 号空项）；名字通过 st_name 偏移到 .strtab 里取，给链接器与调试器看，不进入内存。`,
      testId: 'placement-symtab',
    },
    {
      tone: 'dyn',
      section: '.rela.text',
      size: primaryRela ? `${primaryRela.section.size} B · ${primaryRela.entries.length} 条` : '—',
      role: '重定位表：还没确定的地址与填法',
      detail: primaryRela
        ? primaryRela.entries
            .map((entry) => `${entry.typeName} ${entry.symbolName}${fmtAddend(entry.addend)} @ 0x${hexRaw(entry.offset)}`)
            .join(' · ')
        : '没有文本重定位',
      note: primaryRela
        ? `sh_info 指向 ${primaryRela.targetSectionName}、sh_link 指向 .symtab。汇编器在指令里留下 0 占位，链接器在第 4 章按 S + A − P 回填。`
        : '没有需要链接器回填的文本重定位。',
      testId: 'placement-rela',
    },
    {
      tone: 'debug',
      section: '.debug_*',
      size: `${facts.debugSections.length} 个节`,
      role: '调试信息（-g）：源码行号、类型、变量位置',
      detail: '由 .loc 与 DWARF 生成，objdump -l 与页面行号映射都依赖它',
      note: '这些节没有 SHF_ALLOC，不进入进程内存；剥离调试信息后程序仍可正常运行（第 9 章）。',
      testId: 'placement-debug',
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="总览：编译流水线与 ELF 落点"
      data-testid="pipeline-overview"
    >
      <SectionHeading
        eyebrow="01 · Overview"
        title="先看全貌：C 经过编译器，变成 ELF 里的代码与数据"
        description="编译流水线只做三件事：预处理展开宏，编译生成汇编，汇编把指令与数据写进 ELF 的节。先建立“谁做什么、东西落在哪个节”的地图；02 逐行走查、03 四栏联动再带你逐字节验证。"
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
            to={`/ch/02?artifact=${encodeURIComponent(object.artifact.path)}`}
            data-testid="overview-ch02-link"
            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-rodata hover:underline"
          >
            在第 2 章文件地图回看 pipeline_O0.o
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="mt-2.5 max-w-4xl text-[12.5px] leading-6 text-muted">
          第 2 章里，你在 <span className="font-mono text-paper/85">.text</span> 读到机器码、在{' '}
          <span className="font-mono text-paper/85">.rela.text</span> 看到{' '}
          <span className="font-mono text-paper/85">R_X86_64_PC32</span> /{' '}
          <span className="font-mono text-paper/85">R_X86_64_PLT32</span>，它们正是从这里来的：C 源码经过预处理、编译与汇编，变成{' '}
          <span className="font-mono text-paper/85">.o</span> 里的节、符号与重定位。下面先用真实样本{' '}
          <span className="font-mono text-paper/85">pipeline_O0.o</span> 看全貌，再一步步走进去。
        </p>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            编译流水线：三件事，停在 <span className="font-mono text-code">.o</span>
            <span className="ml-2 text-[11.5px] font-normal text-muted">
              前三步产出真实文件，链接一步留给下一章
            </span>
          </h3>
          <span className="font-mono text-[10px] text-muted">真实构建命令见 05 数据与边界</span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2 xl:grid-cols-4" data-testid="pipeline-stages">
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
                <span className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] ${TONE_CHIPS[stage.tone]}`}>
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
            e_type = ET_REL（1）· e_entry = {String(facts.entry)} · e_phoff = {String(facts.phoff)} / e_phnum = {facts.phnum}（无程序头）· 所有节的
            sh_addr = 0 · 共 {facts.sectionCount} 个有效节
          </span>
          <span className="text-paper/85">代码与数据已经在节里，但装载地址、PT_LOAD 与入口要等链接器（第 4 章）。</span>
        </div>
      </div>

      <div className="mt-5">
        <SourceMap
          eyebrow="源码去向 · pipeline.c"
          title="先看源码：pipeline.c 的函数与数据落在 -O0 对象的哪个节"
          description="左边是真实 src/pipeline/pipeline.c；点击彩色源码行或右侧卡片，对照 -O0 目标文件里的节、符号（节内偏移）与重定位（-O2 的差异在 04 对照）。"
          files={[sourceFile]}
          testId="pipeline-source-map"
        />
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            C 里的东西，在 ELF 里落到哪里？
            <span className="ml-2 text-[11.5px] font-normal text-muted">
              以 pipeline_O0.o 为例，读自真实节头、符号表与重定位表
            </span>
          </h3>
          <span className="font-mono text-[10px] text-muted">
            -O2 的变化：.text {o2Facts.textSections[0]?.section.size ?? 0} B + .text.startup{' '}
            {o2Facts.textSections[1]?.section.size ?? 0} B（见 04 对比）
          </span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2" data-testid="elf-placement">
          {placements.map((item) => (
            <article
              key={item.section}
              className="min-w-0 rounded-xl border border-line/75 bg-ink/45 px-3 py-2.5"
              data-testid={item.testId}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <FileCode2 className={`h-3.5 w-3.5 ${TONE_TEXT[item.tone]}`} aria-hidden="true" />
                  <span className={`font-mono text-[12px] font-semibold ${TONE_TEXT[item.tone]}`}>
                    {item.section}
                  </span>
                </span>
                <span className={`rounded-md border px-2 py-0.5 font-mono text-[9.5px] ${TONE_CHIPS[item.tone]}`}>
                  {item.size}
                </span>
              </div>
              <p className="mt-1.5 text-[12px] font-medium leading-5 text-paper/90">{item.role}</p>
              <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/80">{item.detail}</p>
              <p className="mt-1 text-[11.5px] leading-5 text-muted">{item.note}</p>
            </article>
          ))}
        </div>
        <p className="mt-3 rounded-xl border border-line/70 bg-ink/50 px-3.5 py-2.5 text-[12px] leading-6 text-muted">
          记住这张地图：<span className="font-mono text-paper/85">.text</span> 放指令，
          <span className="font-mono text-paper/85">.rodata</span> 放只读常量，
          <span className="font-mono text-paper/85">.data</span> 放已初始化变量，
          <span className="font-mono text-paper/85">.bss</span> 只记未初始化变量的大小，
          <span className="font-mono text-paper/85">.symtab</span> 记名字与节内偏移，
          <span className="font-mono text-paper/85">.rela.text</span> 记还没填上的地址。链接器正是拿着这些节与表继续下一步。
        </p>
      </div>
    </section>
  );
}
