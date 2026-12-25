import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { hexRaw } from '../../lib/format';
import { buildPlacementFacts, findPlacedSymbol } from './pipelinePlacement';
import type { PipelineData } from './usePipelineData';

function fmtAddend(addend: number): string {
  if (addend === 0) return '';
  return addend > 0 ? ` + 0x${addend.toString(16)}` : ` − 0x${Math.abs(addend).toString(16)}`;
}

const CHECKLIST = [
  {
    question: '宏去哪了？',
    answer:
      '预处理把 SCALE / BONUS 展开成 3 / 5，#define / #if 等指令本身不进入 .i；linemarker 保留源文件行号，所以 .i 第 20 行仍能对回 pipeline.c 第 20 行。',
  },
  {
    question: '代码和数据去哪了？',
    answer:
      '函数指令 → .text；字符串常量 → .rodata；已初始化全局 / 静态变量 → .data；未初始化或初值为 0 的变量 → .bss（只记大小、不占文件字节）；名字、所属节、节内偏移与大小 → .symtab + .strtab。',
  },
  {
    question: '为什么 .o 里还有 0？',
    answer:
      '有些符号的最终地址要由链接器决定：汇编器先写 0 占位，再在 .rela.text 里记下类型、符号与加数（R_X86_64_PC32 / R_X86_64_PLT32）。链接器在第 4 章按 S + A − P 把补丁写回这些字节。',
  },
];

export function Chapter03Summary({ data }: { data: PipelineData }) {
  const o0 = data.objects.O0;
  const o2 = data.objects.O2;
  const facts = useMemo(() => buildPlacementFacts(o0.elf, o0.bytes), [o0.elf, o0.bytes]);
  const o2Facts = useMemo(() => buildPlacementFacts(o2.elf, o2.bytes), [o2.elf, o2.bytes]);
  const text = facts.textSections[0];
  const banner = findPlacedSymbol(facts, 'banner');
  const globalSeed = findPlacedSymbol(facts, 'global_seed');
  const helper = findPlacedSymbol(facts, 'helper');
  const compute = findPlacedSymbol(facts, 'compute');
  const main = findPlacedSymbol(facts, 'main');
  const rela = facts.textRelocations[0];
  const o2L20Count = o2.disasm.instructions.filter((instruction) => instruction.sourceLine === 20).length;
  const o0L20Count = o0.disasm.instructions.filter((instruction) => instruction.sourceLine === 20).length;
  const o2TextSummary = o2Facts.textSections
    .map((item) => `${item.section.name} ${item.section.size} B`)
    .join(' + ');

  const chain = [
    {
      tag: 'PREPROCESS · 预处理',
      tone: 'text-rodata',
      title: 'C 源码 → .i：宏展开，行号保留',
      body: `gcc -E 把 SCALE / BONUS 替换成 3 / 5，按条件编译删去未命中的分支；输出仍是 C 文本（pipeline.i ${data.preprocessedArtifact.size} B），预处理指令本身不进入 .i。`,
      facts: [
        `L20：return value * SCALE + BONUS; → return value * 3 + 5;`,
        'linemarker：# 行号 "文件" 让 .i 行对回源码行',
        '这一步不改变函数结构，helper / compute / main 都还在',
      ],
    },
    {
      tag: 'COMPILE · 编译',
      tone: 'text-code',
      title: 'C → .s：语句变成汇编指令',
      body: `gcc -S（cc1）把 C 语句翻译成 Intel 语法汇编，并用 .loc 记录源码行号。-O0 与 -O2 从这里开始分叉：-O0 保留函数调用结构，-O2 做内联与常量折叠。`,
      facts: [
        `L20：-O0 ${o0L20Count} 条指令（乘 3 拆成两次 add）→ -O2 ${o2L20Count} 条 lea`,
        `-O0：${o0.stats.functionSymbols.length} 个函数符号 / ${o0.stats.instructionCount} 条指令 / 文本节 ${o0.stats.textSize.toString()} B`,
        `-O2：${o2.stats.functionSymbols.length} 个函数符号 / ${o2.stats.instructionCount} 条指令 / 文本节 ${o2.stats.textSize.toString()} B（${o2TextSummary}）`,
      ],
    },
    {
      tag: 'ASSEMBLE · 汇编',
      tone: 'text-data',
      title: '.s → .o：机器码进入 ELF 的节',
      body: 'gcc -c 调用汇编器 as，把助记符编码成机器码字节，并建立 ELF 的节、符号表与重定位表。.o 仍是 ET_REL：没有程序头，e_entry = 0，所有 sh_addr = 0，等链接器分配最终地址。',
      facts: [
        `-O0 .text ${text?.section.size ?? 0} B：helper / compute / main 都只是节内偏移`,
        `-O2 ${o2TextSummary}：main 被放进 .text.startup`,
        `代码、数据、符号、重定位已经各就各位；没有 PT_LOAD，也没有最终入口`,
      ],
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：从 C 到 ET_REL 目标文件"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="06 · Wrap-up"
        title="小结：C 变成 .o，代码与数据各归其节"
        description="编译部分只做三件事：预处理展开宏、编译生成汇编、汇编把指令与数据写进 ELF 的节。把这条链和 .o 里的真实落点放在一起看，就知道后面链接器还要接手什么。"
        right={
          <span className="mono-chip">
            <Layers className="h-3 w-3" aria-hidden="true" />
            C → .i → .s → .o
          </span>
        }
      />

      <div className="mt-5 grid gap-3 lg:grid-cols-3" data-testid="summary-chain">
        {chain.map((item) => (
          <article key={item.tag} className="flex flex-col rounded-2xl border border-line/80 bg-ink/45 p-4">
            <span className={`font-mono text-[10px] font-semibold tracking-wider ${item.tone}`}>
              {item.tag}
            </span>
            <h3 className="mt-2 text-[14px] font-semibold text-paper">{item.title}</h3>
            <p className="mt-2 text-[12px] leading-6 text-muted">{item.body}</p>
            <ul className="mt-2.5 space-y-1 font-mono text-[10.5px] leading-5 text-paper/85">
              {item.facts.map((fact) => (
                <li key={fact} className="flex gap-1.5">
                  <span className="text-code">·</span>
                  <span className="min-w-0 break-words">{fact}</span>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      <div className="mt-4 rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="summary-placement">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            代码与数据在 ELF 里的落点
            <span className="ml-2 text-[11.5px] font-normal text-muted">pipeline_O0.o 的真实节、符号与重定位</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">ET_REL · e_phnum = 0 · e_entry = 0</span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2">
          <div className="rounded-xl border border-code/25 bg-code/5 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-code">.text · 函数代码</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/85">
              helper @ 0x{hexRaw(helper?.value ?? 0)}（{helper?.size ?? 0} B）· compute @ 0x{hexRaw(compute?.value ?? 0)}（
              {compute?.size ?? 0} B）· main @ 0x{hexRaw(main?.value ?? 0)}（{main?.size ?? 0} B）· 共 {text?.section.size ?? 0} B
            </p>
          </div>
          <div className="rounded-xl border border-rodata/25 bg-rodata/5 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-rodata">.rodata · 只读数据</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/85">
              banner @ 0x{hexRaw(banner?.value ?? 0)}（{banner?.size ?? 0} B）· {facts.rodata?.bytesHex ?? '—'}
            </p>
          </div>
          <div className="rounded-xl border border-data/25 bg-data/5 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-data">.data · 已初始化数据</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/85">
              global_seed @ 0x{hexRaw(globalSeed?.value ?? 0)}（{globalSeed?.size ?? 0} B）· {facts.data?.bytesHex ?? '—'}
            </p>
          </div>
          <div className="rounded-xl border border-dashed border-bss/45 bg-bss/5 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-bss">.bss · 未初始化 / 零初值</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/85">
              {facts.bss?.size ?? 0} B（本样本为空）· SHT_NOBITS：文件里不存字节，只记 sh_size
            </p>
          </div>
          <div className="rounded-xl border border-line/75 bg-ink/45 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-paper/90">.symtab + .strtab · 名字与位置</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/85">
              记录名字 → 所属节 + 节内偏移 + 大小；共 {facts.symbolCount} 项条目（含 0 号空项）
            </p>
          </div>
          <div className="rounded-xl border border-dyn/25 bg-dyn/5 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-dyn">.rela.text · 等链接器回填</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-paper/85">
              {rela
                ? rela.entries
                    .map((entry) => `${entry.typeName} ${entry.symbolName}${fmtAddend(entry.addend)} @ 0x${hexRaw(entry.offset)}`)
                    .join(' · ')
                : '无'}
            </p>
          </div>
        </div>
        <p className="mt-2.5 text-[12px] leading-6 text-muted">
          <span className="font-mono text-paper/85">.debug_*</span>（{facts.debugSections.length} 个节）记录源码行号与类型信息，没有{' '}
          <span className="font-mono text-paper/85">SHF_ALLOC</span>，不进入进程内存；剥离后程序仍可运行（第 9 章）。
        </p>
      </div>

      <div className="mt-4 grid gap-2 rounded-2xl border border-line/80 bg-ink/50 p-4 sm:grid-cols-3" data-testid="summary-checklist">
        {CHECKLIST.map((item) => (
          <div key={item.question} className="rounded-xl border border-line/70 bg-ink/45 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-code">{item.question}</p>
            <p className="mt-1 text-[12px] leading-5 text-muted">{item.answer}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-code/25 bg-code/5 px-4 py-3.5">
        <p className="max-w-2xl text-[12.5px] leading-6 text-paper/90">
          到这里，编译器和汇编器的工作停在 <span className="font-mono">.o</span>：指令已经编码成字节，函数符号有了节内偏移，数据也各归其节；但{' '}
          <span className="font-mono">global_seed</span>、<span className="font-mono">compute</span> 这些引用还没有最终地址，
          <span className="font-mono">.rela.text</span> 里只留下一张施工单。下一步，链接器把多个 <span className="font-mono">.o</span> 和{' '}
          <span className="font-mono">.a</span> 合成可执行文件：先做符号决议，再决定每个节落在哪里，最后逐条把{' '}
          <span className="font-mono">S + A − P</span> 写进这些 0。
        </p>
        <Link
          to="/ch/04"
          data-testid="summary-to-ch04"
          className="inline-flex items-center gap-1.5 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
        >
          下一章：静态链接 · 符号决议与重定位
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
