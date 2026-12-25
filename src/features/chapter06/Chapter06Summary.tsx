import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { buildRealSpecFacts, findRealSection, loadByIndex, runSummary } from './loadFacts';
import type { LoaderData } from './useLoaderData';

const fmtAddr = (value: bigint | number) => hexPad(value, 12);
const fmtShort = (value: bigint | number) => hexPad(value);

const CHECKLIST = [
  {
    question: '内核装载器读什么？',
    answer:
      '只读 ELF 头与程序头表：e_type / e_entry / e_phoff / e_phnum / e_phentsize，以及 PT_LOAD 的 p_offset / p_vaddr / p_filesz / p_memsz / p_flags / p_align、PT_INTERP、PT_GNU_STACK 等。节头表不参与装载；.symtab / .strtab / .debug_* 等非 SHF_ALLOC 节不进入内存。',
  },
  {
    question: '为什么 .bss 不占文件字节？',
    answer:
      'PT_LOAD 的 p_filesz 只覆盖文件页，p_memsz 可以更大；超出 p_filesz 的部分在内存中零填充。tiny_flat 的 LOAD[2] filesz 0x8、memsz 0x50，多出的 0x48（72 B）= .bss 64 B + 8 B 对齐间隙，不占文件字节。',
  },
  {
    question: '第一次取指为什么缺页？',
    answer:
      '建立 VMA 只是划出地址范围，物理帧与 PTE 在首次访问时按需建立：TLB 未命中 → 4 级页表在 PML4 缺失（P=0）→ 缺页处理补齐 4 个页表页、分配帧 #2、写入只读可执行 PTE → 重试取指回填 TLB → 同页下一条指令直接命中。',
  },
];

export function Chapter06Summary({ data }: { data: LoaderData }) {
  const specPairs = data.specs.map((spec) => ({ spec, facts: buildRealSpecFacts(spec) }));
  const flatPair = specPairs.find((pair) => pair.spec.id === 'tiny_flat') ?? specPairs[0];
  const piePair = specPairs.find((pair) => pair.spec.id === 'hello_pie');
  const mergePair = specPairs.find((pair) => pair.spec.id === 'tiny_merge');
  const flatFacts = flatPair.facts;
  const pieFacts = piePair?.facts;
  const flatLoad0 = loadByIndex(flatFacts, 0);
  const flatLoad1 = loadByIndex(flatFacts, 1);
  const flatLoad2 = loadByIndex(flatFacts, 2);
  const flatBss = findRealSection(flatPair.spec.elf, '.bss');
  const pieBss = piePair ? findRealSection(piePair.spec.elf, '.bss') : undefined;

  const chain = [
    {
      tag: 'VALIDATE & BIAS · 校验与偏置',
      tone: 'text-code',
      title: '内核先读 ELF 头与程序头表，再决定 load_bias',
      body: 'execve 校验魔数、ELF64 小端、EM_X86_64 与 e_type，读取 e_phoff / e_phnum 数出 PT_LOAD 与 PT_INTERP。ET_EXEC 的 load_bias = 0；ET_DYN（PIE）运行时地址 = load_bias + p_vaddr，load_bias 是页内教学模拟。',
      facts: [
        `tiny_flat：${flatFacts.typeName} · ${flatFacts.loads.length} 个 PT_LOAD · 无 PT_INTERP · e_entry ${fmtShort(flatFacts.entry)}（${flatFacts.entrySymbol}）`,
        pieFacts
          ? `hello_pie：${pieFacts.typeName} · ${pieFacts.loads.length} 个 PT_LOAD + PT_INTERP ${pieFacts.interp ?? '—'} · 真实 e_entry ${fmtShort(pieFacts.entry)}`
          : 'hello_pie：ET_DYN + PT_INTERP',
        `e_phoff ${fmtShort(flatFacts.phoff)} · e_phnum ${flatFacts.phnum} · e_phentsize ${flatFacts.phentsize} · 节头表不参与装载`,
      ],
    },
    {
      tag: 'MAP & STACK · 映射与初始栈',
      tone: 'text-data',
      title: '逐 PT_LOAD 建 VMA，再建立初始栈与 auxv',
      body: '文件页按 p_offset / p_filesz 映射，p_memsz 超出部分零填充；p_vaddr ≡ p_offset (mod p_align)。内核创建 2 页初始栈写入 argc / argv / envp / auxv 与字符串，rsp 16 字节对齐指向 argc；无 PT_INTERP 时直接跳到主程序 e_entry。',
      facts: [
        flatLoad0 && flatLoad1 && flatLoad2
          ? `tiny_flat：LOAD[0] ${fmtShort(flatLoad0.vaddr)} ${flatLoad0.perms} · LOAD[1] ${fmtShort(flatLoad1.vaddr)} ${flatLoad1.perms} · LOAD[2] ${fmtShort(flatLoad2.vaddr)} ${flatLoad2.perms}（filesz ${fmtShort(flatLoad2.filesz)} / memsz ${fmtShort(flatLoad2.memsz)}，零填充 ${fmtShort(flatLoad2.zeroFill)}）`
          : 'tiny_flat：3 个 PT_LOAD',
        flatBss
          ? `.bss ${fmtShort(flatBss.addr)} / ${fmtShort(flatBss.size)}（NOBITS）+ 8 B 对齐间隙，只在内存中清零`
          : '.bss 只在内存中零填充',
        `AT_ENTRY ${fmtAddr(flatFacts.entry)} · AT_PHENT ${flatFacts.phentsize} · AT_PHNUM ${flatFacts.phnum} · AT_PHDR 0（无 PT_PHDR 且未映射，教学记 0）`,
      ],
    },
    {
      tag: 'FETCH & PAGE TABLE · 首取指与页表',
      tone: 'text-rodata',
      title: '第一次取指触发缺页，补齐页表与 TLB',
      body: '映射 VMA 后还没有入口页的 PTE。第一次取指 TLB 未命中 → 4 级页表缺失（P=0）→ 缺页处理补齐 PML4 / PDPT / PD / PT、分配物理帧并写 PTE → 重试取指回填 TLB → 同页下一条指令命中。动态样本先跳到 ld.so 入口，再由 ld.so 交接给主程序 e_entry。',
      facts: [
        `tiny_flat 入口指令：${flatFacts.entryBytes ?? '—'}（${flatFacts.entryMnemonic ?? '—'}）· 缺页 1 次 → 4 个页表页 + 帧 #2`,
        pieFacts
          ? `hello_pie 入口指令：${pieFacts.entryBytes ?? '—'}（${pieFacts.entryMnemonic ?? '—'}）· 交接后 rip = load_bias + ${fmtShort(pieFacts.entry)}`
          : 'hello_pie 入口：load_bias + 0x1060',
        mergePair?.facts.linkWarning
          ? 'tiny_merge：1 个 rwxp PT_LOAD；页表模型给出 W+X PTE（真实 p_flags=7）'
          : 'tiny_merge：1 个 rwxp PT_LOAD（真实 p_flags=7）',
      ],
    },
  ];

  const placements = [
    {
      title: 'tiny_flat · 静态 ET_EXEC',
      tone: 'border-code/25 bg-code/5',
      titleTone: 'text-code',
      lines: [
        `${flatFacts.typeName} · ${flatFacts.loads.length} 个 PT_LOAD · 无 PT_INTERP · ${flatPair.spec.artifact.size} B`,
        flatLoad0 && flatLoad1 && flatLoad2
          ? `LOAD[0] ${fmtShort(flatLoad0.vaddr)} ${flatLoad0.perms} · LOAD[1] ${fmtShort(flatLoad1.vaddr)} ${flatLoad1.perms} · LOAD[2] ${fmtShort(flatLoad2.vaddr)} ${flatLoad2.perms}`
          : '3 个 PT_LOAD',
        `e_entry ${fmtShort(flatFacts.entry)}（${flatFacts.entrySymbol}）· 入口 ${flatFacts.entryBytes ?? '—'} · ${runSummary(flatFacts)}`,
      ],
    },
    {
      title: 'hello_pie · PIE ET_DYN',
      tone: 'border-dyn/25 bg-dyn/5',
      titleTone: 'text-dyn',
      lines: pieFacts
        ? [
            `${pieFacts.typeName} · ${pieFacts.loads.length} 个 PT_LOAD + PT_INTERP · ${piePair?.spec.artifact.size ?? '—'} B`,
            `interp ${pieFacts.interp ?? '—'}`,
            `真实 e_entry ${fmtShort(pieFacts.entry)}（${pieFacts.entrySymbol}）· 运行时 = load_bias + ${fmtShort(pieFacts.entry)} · 入口 ${pieFacts.entryBytes ?? '—'}`,
          ]
        : ['ET_DYN · PT_INTERP'],
    },
    {
      title: 'tiny_merge · 单 RWX LOAD',
      tone: 'border-data/25 bg-data/5',
      titleTone: 'text-data',
      lines: mergePair
        ? [
            `${mergePair.facts.typeName} · ${mergePair.facts.loads.length} 个 PT_LOAD（${mergePair.facts.loads[0]?.perms ?? 'rwxp'}）· ${mergePair.spec.artifact.size} B`,
            `p_offset ${fmtShort(mergePair.facts.loads[0]?.offset ?? 0n)} · filesz ${fmtShort(mergePair.facts.loads[0]?.filesz ?? 0n)} / memsz ${fmtShort(mergePair.facts.loads[0]?.memsz ?? 0n)}`,
            `e_entry ${fmtShort(mergePair.facts.entry)} · ${runSummary(mergePair.facts)} · 真实 ld 警告 has a LOAD segment with RWX permissions`,
          ]
        : ['1 个 RWX PT_LOAD'],
    },
    {
      title: 'hello_nopie / greet · 其他真实样本',
      tone: 'border-line/75 bg-ink/45',
      titleTone: 'text-paper/90',
      lines: [
        ...specPairs
          .filter((pair) => pair.spec.id === 'hello_nopie' || pair.spec.id === 'greet')
          .map(
            ({ spec, facts }) =>
              `${spec.label}：${facts.typeName} · ${facts.loads.length} PT_LOAD + PT_INTERP · e_entry ${fmtShort(facts.entry)} · ${runSummary(facts)}`,
          ),
      ],
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：内核如何按程序头把 ELF 装载成进程"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="10 · Wrap-up"
        title="小结：从 ELF 到进程，内核只读程序头"
        description="execve 读取 ELF 头与程序头表，按 PT_LOAD 建立 VMA，建立初始栈与 auxv，设置寄存器并把控制权交给 e_entry（动态样本先交给 ld.so）。把这条链和真实 tiny_flat / hello_pie 的字段放在一起看，就知道第 7 章 ld.so 接手后还要做什么。"
        right={
          <span className="mono-chip">
            <Layers className="h-3 w-3" aria-hidden="true" />
            ELF → VMA → 进程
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
            真实装载落点
            <span className="ml-2 text-[11.5px] font-normal text-muted">静态 tiny_flat 与动态 hello_pie 对照</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">
            {flatFacts.loads.length} + {pieFacts?.loads.length ?? 4} 个 PT_LOAD · 5 个真实 ELF
          </span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2">
          {placements.map((item) => (
            <div key={item.title} className={`min-w-0 rounded-xl border px-3 py-2.5 ${item.tone}`}>
              <p className={`font-mono text-[11px] font-semibold ${item.titleTone}`}>{item.title}</p>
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
          {flatBss && pieBss
            ? `tiny_flat 的 .bss 在 ${fmtShort(flatBss.addr)}（${fmtShort(flatBss.size)}，NOBITS），随 LOAD[2] 的 memsz 零填充；hello_pie 的 .bss 在 ${fmtShort(pieBss.addr)}（${fmtShort(pieBss.size)}，NOBITS），随最后一个 RW LOAD 的 memsz 零填充。两者都只占内存大小，不占文件字节。`
            : 'NOBITS 的 .bss 随 PT_LOAD 的 memsz 在内存中零填充，不占文件字节。'}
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
          到这里，静态 <span className="font-mono">tiny_flat</span> 已经能由内核直接跳到{' '}
          <span className="font-mono">_start</span> 运行；动态 <span className="font-mono">hello_pie</span> /{' '}
          <span className="font-mono">greet</span> 在交给主程序前，还要由 <span className="font-mono">ld.so</span>{' '}
          读取 <span className="font-mono">PT_DYNAMIC</span>、完成依赖库装载与重定位。下一章：动态链接 · 第一次调用 puts 与 SONAME 链。
        </p>
        <Link
          to="/ch/07"
          data-testid="summary-to-ch07"
          className="inline-flex items-center gap-1.5 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
        >
          下一章：动态链接 · 第一次调用 puts 与 SONAME 链
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
