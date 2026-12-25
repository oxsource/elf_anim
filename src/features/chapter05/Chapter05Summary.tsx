import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import {
  ROM_ORIGIN,
  ROM_SMALL_LENGTH,
  parseLdOverflow,
  type RealTinyFacts,
} from './sandboxModel';
import {
  findRealSection,
  findTinyTextRelocation,
  packedFootprintBytes,
  realLoadForSection,
  realLoadSegments,
  tinyTextPatchHex,
} from './tinyFacts';
import type { TinyScriptData } from './useTinyScriptData';

const fmtAddr = (value: number | bigint) => hexPad(value, 8);

function sectionLine(facts: RealTinyFacts): string {
  return ['.text', '.rodata', '.data', '.bss']
    .map((name) => {
      const section = findRealSection(facts, name);
      return section ? `${name} ${fmtAddr(section.addr)}` : `${name} —`;
    })
    .join(' · ');
}

const CHECKLIST = [
  {
    question: '链接脚本改什么？',
    answer:
      '用 -T 传入的链接控制脚本通过 MEMORY / SECTIONS / PHDRS / AT> 决定输出节地址、文件偏移、VMA/LMA、PT_LOAD 数量与权限；它不改输入节内容。版本脚本（--version-script）管的是共享库符号导出与版本节点，两者都常叫 .map / .ld，但作用对象不同。',
  },
  {
    question: '为什么 .data 在 0x403010？',
    answer:
      'GNU ld 默认脚本配合 -z separate-code：文件头占第 0 页，.text / .rodata 各占一页，.data 的文件偏移 0x2010 与 VMA 低 12 位同余，于是落在 0x403010。这解释了第 4 章 calc 的 .data 为什么比教学布局高 0x10；link_flat.ld 则用 > RAM 规则直接把它放到 0x402000。',
  },
  {
    question: 'RWX 与溢出怎么看出来？',
    answer:
      'link_merge.ld 把可执行代码与可写数据放进同一页，ld 合并成单个 RWE 的 PT_LOAD 并发出真实 RWX 警告；link_overflow.ld 的 ROM 只有 0x20 字节，放不下四节共需的 0x90 字节，ld 在布局阶段报 overflowed by 112 bytes、退出码 1，不生成输出文件。',
  },
];

export function Chapter05Summary({ data }: { data: TinyScriptData }) {
  const flat = data.reals.flat;
  const defaultReal = data.reals.default;
  const lma = data.reals.lma;
  const merge = data.reals.merge;
  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const flatLoads = realLoadSegments(flat.facts);
  const defaultLoads = realLoadSegments(defaultReal.facts);
  const lmaLoads = realLoadSegments(lma.facts);
  const mergeLoads = realLoadSegments(merge.facts);
  const lmaData = findRealSection(lma.facts, '.data');
  const lmaBss = findRealSection(lma.facts, '.bss');
  const lmaDataLoad = realLoadForSection(lma.facts, '.data');
  const lmaBssLoad = realLoadForSection(lma.facts, '.bss');
  const defaultText = findRealSection(defaultReal.facts, '.text');
  const defaultData = findRealSection(defaultReal.facts, '.data');
  const flatDataLoad = realLoadForSection(flat.facts, '.data');
  const mergeLoad = mergeLoads[0];
  const mergeRodata = findRealSection(merge.facts, '.rodata');
  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';
  const mergePatch = inputReloc ? tinyTextPatchHex(merge, Number(inputReloc.offset)) : '—';
  const overflow = data.overflowScenario ? parseLdOverflow(data.overflowScenario.stderr) : null;
  const mergeFootprint = packedFootprintBytes(merge.facts);
  const mergeWarning = merge.artifact.linkWarnings?.[0];
  const mergeWarningSummary = mergeWarning?.includes('LOAD segment with RWX permissions')
    ? 'has a LOAD segment with RWX permissions（tiny_merge）'
    : 'LOAD segment with RWX permissions';

  const chain = [
    {
      tag: 'INPUT & SCRIPT · 输入与脚本',
      tone: 'text-code',
      title: '同一份 tiny.o，五种脚本布局',
      body: '链接脚本读取 tiny.o 的节大小、对齐与 flags，再把同名输入节收进输出节。脚本不改写代码字节，只决定这些节放到哪里、如何组成段。',
      facts: [
        `tiny.o（ET_REL，无程序头）：.text 0x2a · .rodata 0x10 · .data 0x8 · .bss 0x40（NOBITS）`,
        `默认脚本（-z separate-code）→ tiny_default ${defaultReal.artifact.size} B：${defaultLoads.length} 个 PT_LOAD + GNU_STACK`,
        `link_flat.ld → tiny_flat ${flat.artifact.size} B：${flatLoads.length} 个 PT_LOAD（R-E / R-- / RW-）`,
      ],
    },
    {
      tag: 'ADDRESS & VMA/LMA · 地址与布局',
      tone: 'text-data',
      title: '地址、对齐、VMA 与 LMA 都由脚本决定',
      body: 'MEMORY 声明区域与容量，SECTIONS 用位置计数器（.）、ALIGN 和 AT> 安排每个输出节。位置计数器与区域归属直接写成节头的 sh_addr / sh_offset 和程序头的 p_vaddr / p_paddr。',
      facts: [
        `tiny_flat：.text ${fmtAddr(flatText?.addr ?? 0)} · .rodata ${fmtAddr(flatRodata?.addr ?? 0)} · .data ${fmtAddr(flatData?.addr ?? 0)} · .bss ${fmtAddr(flatBss?.addr ?? 0)}`,
        `tiny_default：.data ${fmtAddr(defaultData?.addr ?? 0)}（偏移 ${hexPad(defaultData?.offset ?? 0)}，低 12 位 ${hexPad((defaultData?.addr ?? 0) % 0x1000)} 同余）`,
        lmaData && lmaDataLoad && lmaBss && lmaBssLoad
          ? `tiny_lma：.data VMA ${fmtAddr(lmaData.addr)} / LMA ${fmtAddr(lmaDataLoad.paddr)}；.bss VMA ${fmtAddr(lmaBss.addr)} / LMA ${fmtAddr(lmaBssLoad.paddr)}（${lmaLoads.length} 个 PT_LOAD）`
          : 'tiny_lma：VMA 与 LMA 分离',
      ],
    },
    {
      tag: 'SEGMENTS & BOUNDS · 段与边界',
      tone: 'text-rodata',
      title: 'PHDRS 决定权限，区域容量决定能否链接',
      body: 'PHDRS 显式声明 PT_LOAD 与 PF_R/W/X；不写时 ld 按节权限自动合成并追加 GNU_STACK。同一页里混合可执行与可写节会被合并成 RWX，区域装不下则在布局阶段失败。',
      facts: [
        `tiny_flat RW 段：filesz ${hexPad(flatDataLoad?.filesz ?? 0)} / memsz ${hexPad(flatDataLoad?.memsz ?? 0)}（.data + .bss）`,
        `tiny_merge ${merge.artifact.size} B：${mergeLoads.length} 个 RWE LOAD（filesz ${hexPad(mergeLoad?.filesz ?? 0)} / memsz ${hexPad(mergeLoad?.memsz ?? 0)}）+ GNU_STACK`,
        `真实 ld 警告：${mergeWarningSummary}`,
        overflow
          ? `link_overflow.ld：需要 ${hexPad(mergeFootprint)} B，ROM ${hexPad(ROM_SMALL_LENGTH)} B → overflowed by ${overflow.overflowBytes} bytes，退出码 ${data.overflowScenario?.exitCode ?? 1}`
          : 'link_overflow.ld：区域溢出，退出码 1，无输出文件',
      ],
    },
  ];

  const placements = [
    {
      title: 'GNU ld 默认脚本',
      artifact: 'tiny_default',
      tone: 'border-line/75 bg-ink/45',
      titleTone: 'text-paper/90',
      lines: [
        `${defaultReal.artifact.size} B · ${defaultLoads.length} 个 PT_LOAD + GNU_STACK · e_entry ${fmtAddr(defaultText?.addr ?? 0)}（_start）`,
        sectionLine(defaultReal.facts),
        `运行退出码 ${defaultReal.artifact.run?.exitCode ?? '—'} · -z separate-code`,
      ],
    },
    {
      title: 'link_flat.ld',
      artifact: 'tiny_flat',
      tone: 'border-code/25 bg-code/5',
      titleTone: 'text-code',
      lines: [
        `${flat.artifact.size} B · ${flatLoads.length} 个 PT_LOAD · e_entry ${fmtAddr(flatText?.addr ?? 0)}（_start）`,
        sectionLine(flat.facts),
        `运行退出码 ${flat.artifact.run?.exitCode ?? '—'} · 同一重定位字节 ${flatPatch}`,
      ],
    },
    {
      title: 'link_lma.ld',
      artifact: 'tiny_lma',
      tone: 'border-dyn/25 bg-dyn/5',
      titleTone: 'text-dyn',
      lines: [
        `${lma.artifact.size} B · ${lmaLoads.length} 个 PT_LOAD · .bss 独立 bss PHDR`,
        lmaData && lmaDataLoad && lmaBss && lmaBssLoad
          ? `.data VMA ${fmtAddr(lmaData.addr)} / LMA ${fmtAddr(lmaDataLoad.paddr)} · .bss VMA ${fmtAddr(lmaBss.addr)} / LMA ${fmtAddr(lmaBssLoad.paddr)}`
          : 'VMA / LMA 分离',
        '不在 Linux 上运行（只用于观察布局）',
      ],
    },
    {
      title: 'link_merge.ld',
      artifact: 'tiny_merge',
      tone: 'border-data/25 bg-data/5',
      titleTone: 'text-data',
      lines: [
        `${merge.artifact.size} B · ${mergeLoads.length} 个 RWE LOAD + GNU_STACK · e_entry ${fmtAddr(mergeLoad?.vaddr ?? 0)}`,
        sectionLine(merge.facts),
        `运行退出码 ${merge.artifact.run?.exitCode ?? '—'} · 同一重定位字节 ${mergePatch}（.rodata ${fmtAddr(mergeRodata?.addr ?? 0)}）`,
      ],
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：链接脚本如何决定地址、布局与段"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="06 · Wrap-up"
        title="小结：脚本决定地址、布局与段"
        description="同一个 tiny.o，只换链接脚本，就得到默认脚本、link_flat、link_lma、link_merge 四种真实布局，以及 link_overflow 的失败诊断。把脚本语句和真实 ELF 字段放在一起看，地址、文件偏移与 PT_LOAD 的来源就都清楚了。"
        right={
          <span className="mono-chip">
            <Layers className="h-3 w-3" aria-hidden="true" />
            tiny.o + 脚本 → ELF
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
            四个真实布局的落点
            <span className="ml-2 text-[11.5px] font-normal text-muted">节地址、程序头与真实运行</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">
            ROM 容量不足：link_overflow.ld 退出码 {data.overflowScenario?.exitCode ?? 1}
          </span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2">
          {placements.map((item) => (
            <div key={item.artifact} className={`min-w-0 rounded-xl border px-3 py-2.5 ${item.tone}`}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className={`font-mono text-[11px] font-semibold ${item.titleTone}`}>{item.title}</p>
                <span className="rounded border border-line/70 bg-ink/40 px-1.5 py-0.5 font-mono text-[9.5px] text-muted">
                  {item.artifact}
                </span>
              </div>
              <ul className="mt-1.5 space-y-1 font-mono text-[10.5px] leading-5 text-paper/85">
                {item.lines.map((line) => (
                  <li key={line} className="break-words">
                    {line}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-2.5 text-[12px] leading-6 text-muted">
          <span className="font-mono text-paper/85">link_overflow.ld</span> 沿用紧凑排列但把 ROM 限制为{' '}
          <span className="font-mono text-paper/85">{hexPad(ROM_SMALL_LENGTH)}</span> 字节（
          <span className="font-mono text-paper/85">{fmtAddr(ROM_ORIGIN)}</span> 起），四节共需{' '}
          <span className="font-mono text-paper/85">{hexPad(mergeFootprint)}</span> 字节
          {overflow ? (
            <>
              ，真实 ld 报 <span className="font-mono text-paper/85">region `{overflow.region}&apos; overflowed by {overflow.overflowBytes} bytes</span>
            </>
          ) : (
            '，真实 ld 报区域溢出'
          )}
          ，退出码 {data.overflowScenario?.exitCode ?? 1}，不生成输出文件。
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
          到这里，<span className="font-mono">tiny_flat</span> 的{' '}
          <span className="font-mono">{flatLoads.length}</span> 个 <span className="font-mono">PT_LOAD</span> 与{' '}
          <span className="font-mono">tiny_default</span> 的 <span className="font-mono">{defaultLoads.length}</span>{' '}
          个 <span className="font-mono">PT_LOAD</span> 已经就位：脚本写好了地址、文件偏移、VMA / LMA 与权限。谁读这些程序头？
          内核装载器不看节头，只看 <span className="font-mono">PT_LOAD</span>。第 6 章默认从 <span className="font-mono">tiny_flat</span> 与{' '}
          <span className="font-mono">tiny_merge</span> 开始。下一章：装载 · 从文件到进程。
        </p>
        <Link
          to="/ch/06"
          data-testid="summary-to-ch06"
          className="inline-flex items-center gap-1.5 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
        >
          下一章：装载 · 从文件到进程
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
