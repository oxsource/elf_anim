import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import type { PipelineData } from './usePipelineData';

export function Chapter03Summary({ data }: { data: PipelineData }) {
  const o0 = data.objects.O0;
  const o2 = data.objects.O2;
  const text = o0.stats.textSectionNames.join(' + ');
  const o2TextSummary = o2.stats.textSectionSizes
    .map((item) => `${item.name} ${item.size} B`)
    .join(' + ');
  const o2L20Count = o2.disasm.instructions.filter(
    (instruction) => instruction.sourceLine === 20,
  ).length;
  const o0L20Count = o0.disasm.instructions.filter(
    (instruction) => instruction.sourceLine === 20,
  ).length;

  const chain = [
    {
      tag: 'PREPROCESS · 预处理',
      tone: 'text-rodata',
      title: 'C → .i：宏展开，行号保留',
      body: `gcc -E 把 SCALE / BONUS 替换成 3 / 5，输出仍是 C 文本（pipeline.i ${data.preprocessedArtifact.size} B）；linemarker 让 .i 行仍能对回源码行。`,
      facts: ['L20：return value * SCALE + BONUS; → return value * 3 + 5;'],
    },
    {
      tag: 'COMPILE · 编译',
      tone: 'text-code',
      title: 'C → .s：语句变成汇编指令',
      body: 'gcc -S（cc1）把 C 语句翻译成 Intel 语法汇编，并用 .loc 记录源码行号；-O0 保留函数调用结构，-O2 会内联与常量折叠。',
      facts: [
        `L20：-O0 ${o0L20Count} 条指令 → -O2 ${o2L20Count} 条 lea`,
        `-O0 ${text} ${o0.stats.textSize.toString()} B；-O2 ${o2TextSummary}`,
      ],
    },
    {
      tag: 'ASSEMBLE · 汇编',
      tone: 'text-data',
      title: '.s → .o：机器码进入 ELF 的节',
      body: 'gcc -c 调用汇编器 as，把助记符编码成机器码字节，并建立 ELF 的节、符号表与重定位表。.o 是 ET_REL：没有程序头，e_entry = 0，所有 sh_addr = 0。',
      facts: [
        `-O0 .text ${o0.stats.textSize.toString()} B：helper / compute / main 都只是节内偏移`,
        '-O2 main 进入 .text.startup；全局引用仍以 0 占位，留待链接器回填',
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
        eyebrow="04 · Wrap-up"
        title="小结：C 变成 .o"
        description="编译部分只做三件事：预处理展开宏、编译生成汇编、汇编把指令与数据写进 ELF 的节。"
        right={
          <span className="mono-chip">
            <Layers className="h-3 w-3" aria-hidden="true" />C → .i → .s → .o
          </span>
        }
      />

      <div className="mt-4 grid gap-3 lg:grid-cols-3" data-testid="summary-chain">
        {chain.map((item) => (
          <article
            key={item.tag}
            className="flex flex-col rounded-2xl border border-line/80 bg-ink/45 p-4"
          >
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

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-code/25 bg-code/5 px-4 py-3.5">
        <p className="max-w-2xl text-[12.5px] leading-6 text-paper/90">
          到这里，编译器和汇编器的工作停在 <span className="font-mono">.o</span>
          ：代码与数据已经进入各自的节，函数符号有了节内偏移，但外部引用仍是
          0，重定位表只留下施工单。下一步，链接器把多个 <span className="font-mono">
            .o
          </span> 和 <span className="font-mono">.a</span>{' '}
          合成可执行文件：先做符号决议，再决定每个节落在哪里，最后逐条把{' '}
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
