import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import {
  findRealSection,
  findTinyTextRelocation,
  realLoadForSection,
  realLoadSegments,
  tinyTextPatchHex,
} from './tinyFacts';
import type { TinyScriptData } from './useTinyScriptData';

const fmtAddr = (value: number | bigint) => hexPad(value, 8);

export function Chapter05Summary({ data }: { data: TinyScriptData }) {
  const flat = data.reals.flat;
  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const flatLoads = realLoadSegments(flat.facts);
  const flatDataLoad = realLoadForSection(flat.facts, '.data');
  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';

  const chain = [
    {
      tag: 'SOURCE → SECTION · 源码去向',
      tone: 'text-code',
      title: 'tiny.S 的四段源码变成四个输入节',
      body: '源码用 .section 决定内容进入哪个输入节；汇编器把这些节、符号与一条重定位写进 tiny.o，编译器不关心链接脚本。',
      facts: [
        `message（tiny.S L3–L6）→ .rodata ${fmtAddr(flatRodata?.addr ?? 0)} · ${hexPad(flatRodata?.size ?? 0)}`,
        `magic（L8–L11）→ .data ${fmtAddr(flatData?.addr ?? 0)} · ${hexPad(flatData?.size ?? 0)} · scratch（L13–L16）→ .bss ${fmtAddr(flatBss?.addr ?? 0)} · ${hexPad(flatBss?.size ?? 0)}（NOBITS）`,
        `_start（L18–L31）→ .text ${fmtAddr(flatText?.addr ?? 0)} · ${hexPad(flatText?.size ?? 0)} · e_entry`,
      ],
    },
    {
      tag: 'LINKER SCRIPT · 一份 link_flat.ld',
      tone: 'text-data',
      title: '变量 .、MEMORY、ALIGN 与 PHDRS 写定布局',
      body: '位置计数器变量 . 决定当前输出地址，MEMORY 限制区域，ALIGN 推到下一页，PHDRS 声明 3 个 PT_LOAD 的权限；这些语句不改 tiny.o 的字节。',
      facts: [
        'MEMORY：ROM 0x400000 / 0x2000 · RAM 0x402000 / 0x2000',
        '. = 0x400000 → .text → ALIGN(0x1000) .rodata → . = 0x402000 → .data / .bss',
        `${flatLoads.length} 个 PT_LOAD（R-E / R-- / RW-）· RW filesz ${hexPad(flatDataLoad?.filesz ?? 0)} / memsz ${hexPad(flatDataLoad?.memsz ?? 0)} · 零填充 ${hexPad((flatDataLoad?.memsz ?? 0) - (flatDataLoad?.filesz ?? 0))}`,
      ],
    },
    {
      tag: 'ELF OUTPUT · tiny_flat',
      tone: 'text-rodata',
      title: '真实产物 tiny_flat：布局与运行可逐项复验',
      body: '脚本的布局落成节头与程序头；入口、重定位补丁与程序运行都来自同一份真实构建，可直接用 readelf / objdump 复验。',
      facts: [
        `tiny_flat ${flat.artifact.size} B · ET_EXEC · e_entry ${fmtAddr(flatText?.addr ?? 0)}（_start）`,
        `.text ${fmtAddr(flatText?.addr ?? 0)} · .rodata ${fmtAddr(flatRodata?.addr ?? 0)} · .data ${fmtAddr(flatData?.addr ?? 0)} · .bss ${fmtAddr(flatBss?.addr ?? 0)}`,
        `重定位补丁 ${flatPatch}（.rodata @ ${fmtAddr(flatRodata?.addr ?? 0)}）· 真实运行 "hello from tiny" 退出码 ${flat.artifact.run?.exitCode ?? '—'}`,
      ],
    },
  ];

  const placements = [
    {
      title: 'tiny.S 源码段',
      artifact: 'src/tiny/tiny.S',
      tone: 'border-line/75 bg-ink/45',
      titleTone: 'text-paper/90',
      lines: [
        'message → .rodata',
        'magic → .data',
        'scratch → .bss（NOBITS）',
        '_start → .text（入口）',
      ],
    },
    {
      title: 'link_flat.ld 语句',
      artifact: 'src/tiny/link_flat.ld',
      tone: 'border-code/25 bg-code/5',
      titleTone: 'text-code',
      lines: [
        'MEMORY → ROM / RAM 区域',
        '. 与 ALIGN(0x1000) → 地址',
        'PHDRS → 3 个 PT_LOAD 权限',
        'ENTRY / /DISCARD/ → 入口与丢弃',
      ],
    },
    {
      title: 'tiny_flat 落点',
      artifact: 'tiny/tiny_flat',
      tone: 'border-rodata/25 bg-rodata/5',
      titleTone: 'text-rodata',
      lines: [
        `${flat.artifact.size} B · ${flatLoads.length} 个 PT_LOAD · e_entry ${fmtAddr(flatText?.addr ?? 0)}`,
        `.text ${fmtAddr(flatText?.addr ?? 0)} / .rodata ${fmtAddr(flatRodata?.addr ?? 0)}`,
        `.data ${fmtAddr(flatData?.addr ?? 0)} / .bss ${fmtAddr(flatBss?.addr ?? 0)} · 重定位 ${flatPatch}`,
      ],
    },
  ];

  const checklist = [
    {
      question: '源码去了哪里？',
      answer:
        'tiny.S 里每个 .section 指示下一段内容进入哪个输入节：.rodata 存 message 字符串，.data 存 magic 初值，.bss 存 scratch（NOBITS 不占文件字节），.text 存 _start 机器码。链接脚本 link_flat.ld 再把这些节放到 0x401000 / 0x402000 / 0x402010 / 0x400000，并组成 R-- / RW- / R-E 三个 PT_LOAD。',
    },
    {
      question: '链接脚本改什么？',
      answer:
        '用 -T 传入的脚本通过变量 .、MEMORY、SECTIONS、ALIGN、PHDRS、NOLOAD 与 /DISCARD/ 决定输出节地址、文件偏移、PT_LOAD 数量与权限、e_entry 与重定位结果；它不参与编译，也不改 tiny.o 的字节。版本脚本（--version-script）管共享库符号导出与版本节点，两者作用对象不同（见 04 表格）。',
    },
    {
      question: '为什么 .data 在 0x402000？',
      answer:
        'link_flat.ld 显式写了 . = 0x402000; 并把 .data 放进 RAM，所以 tiny_flat 的 .data 从 0x402000 开始。若不传 -T，GNU ld 内置默认脚本配合 -z separate-code 会让文件头占第 0 页、.text / .rodata 各占一页，.data 的文件偏移 0x2010 与 VMA 低 12 位同余，于是落在 0x403010——这正是第 4 章 calc 的 .data 地址来源。',
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：源码到节，脚本决定布局"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="06 · Wrap-up"
        title="小结：源码写进节，脚本决定节放在哪里"
        description="一份真实源码 tiny.S、一份真实脚本 link_flat.ld、一个真实产物 tiny_flat：把源码行、节地址、PT_LOAD 权限与重定位字节放在一起看，就能回答“我的代码去了哪里”。"
        right={
          <span className="mono-chip">
            <Layers className="h-3 w-3" aria-hidden="true" />
            tiny.S + link_flat.ld → tiny_flat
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
            一条链看懂：源码 → 脚本 → ELF
            <span className="ml-2 text-[11.5px] font-normal text-muted">节地址、程序头与真实运行</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">
            tiny_flat · {flat.artifact.size} B · 退出码 {flat.artifact.run?.exitCode ?? '—'}
          </span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-3">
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
          tiny_flat 的重定位输入来自 tiny.o 的{' '}
          <span className="font-mono text-paper/85">
            {inputReloc ? `${inputReloc.typeName} .rodata − 0x4 @ ${hexPad(inputReloc.offset)}` : '.rela.text'}
          </span>
          ，由于脚本把 .rodata 放在 {fmtAddr(flatRodata?.addr ?? 0)}，链接器把 4 字节位移回填为{' '}
          <span className="font-mono text-paper/85">{flatPatch}</span>。
        </p>
      </div>

      <div className="mt-4 grid gap-2 rounded-2xl border border-line/80 bg-ink/50 p-4 sm:grid-cols-3" data-testid="summary-checklist">
        {checklist.map((item) => (
          <div key={item.question} className="rounded-xl border border-line/70 bg-ink/45 px-3 py-2.5">
            <p className="font-mono text-[11px] font-semibold text-code">{item.question}</p>
            <p className="mt-1 text-[12px] leading-5 text-muted">{item.answer}</p>
          </div>
        ))}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-code/25 bg-code/5 px-4 py-3.5">
        <p className="max-w-2xl text-[12.5px] leading-6 text-paper/90">
          到这里，<span className="font-mono">tiny_flat</span> 的{' '}
          <span className="font-mono">{flatLoads.length}</span> 个 <span className="font-mono">PT_LOAD</span>{' '}
          已经就位：源码经编译器进入四个节，脚本写好地址、文件偏移与权限。谁读这些程序头？内核装载器不看节头，只看{' '}
          <span className="font-mono">PT_LOAD</span>。第 6 章默认从{' '}
          <span className="font-mono">tiny_flat</span> 与 <span className="font-mono">tiny_merge</span> 开始。下一章：装载 · 从文件到进程。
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
