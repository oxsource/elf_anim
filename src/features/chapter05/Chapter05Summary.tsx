import { Link } from 'react-router-dom';
import { ArrowRight, Layers } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { PRESETS, compareSimulationWithReal, simulateLayout } from './sandboxModel';
import {
  findRealSection,
  findTinyTextRelocation,
  realLoadForSection,
  realLoadSegments,
  tinyRelocationExpression,
  tinyTextPatchHex,
} from './tinyFacts';
import type { TinyScriptData } from './useTinyScriptData';

const fmtAddr = (value: number | bigint) => hexPad(value, 8);

export function Chapter05Summary({ data }: { data: TinyScriptData }) {
  const flat = data.flat;
  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const flatLoads = realLoadSegments(flat.facts);
  const flatDataLoad = realLoadForSection(flat.facts, '.data');
  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';
  const check = compareSimulationWithReal(simulateLayout(PRESETS.flat, data.input), flat.facts);

  const chain = [
    {
      tag: 'SOURCE → INPUT SECTIONS',
      tone: 'text-code',
      title: 'tiny.S 的四段 → tiny.o 的四个输入节',
      body: '.section 决定每段内容进入哪个输入节；汇编器把节、符号与一条重定位写进 tiny.o。编译阶段还不存在链接脚本。',
      facts: [
        `message → .rodata ${hexPad(flatRodata?.size ?? 0)} · magic → .data ${hexPad(flatData?.size ?? 0)}`,
        `scratch → .bss ${hexPad(flatBss?.size ?? 0)}（NOBITS）· _start → .text ${hexPad(flatText?.size ?? 0)}`,
        `输入重定位 ${inputReloc ? tinyRelocationExpression(inputReloc) : 'PC32'} @ ${hexPad(inputReloc?.offset ?? 0)}`,
      ],
    },
    {
      tag: 'LINKER SCRIPT → PT_LOAD',
      tone: 'text-data',
      title: '一份 link_flat.ld 写定代码如何分段',
      body: '位置计数器 . 与 MEMORY 决定地址与区域；SECTIONS / ALIGN 放置输出节；PHDRS 写权限；ENTRY 与 /DISCARD/ 决定入口和丢弃。',
      facts: [
        `.text ${fmtAddr(flatText?.addr ?? 0)} · .rodata ${fmtAddr(flatRodata?.addr ?? 0)} · .data ${fmtAddr(flatData?.addr ?? 0)} · .bss ${fmtAddr(flatBss?.addr ?? 0)}`,
        `${flatLoads.length} 个 PT_LOAD：R-E / R-- / RW- · RW filesz ${hexPad(flatDataLoad?.filesz ?? 0)} / memsz ${hexPad(flatDataLoad?.memsz ?? 0)}`,
        `脚本把 .rodata 放到 ${fmtAddr(flatRodata?.addr ?? 0)}，PC32 补丁写成 ${flatPatch}`,
      ],
    },
    {
      tag: 'ELF OUTPUT → tiny_flat',
      tone: 'text-rodata',
      title: 'tiny_flat：节头、程序头与运行都可复验',
      body: '脚本写出的 VMA / 文件偏移 / 权限落成真实节头和程序头；同一份产物可以直接运行，也能逐字段对照 readelf。',
      facts: [
        `${flat.artifact.size} B · ET_EXEC · e_entry ${fmtAddr(flatText?.addr ?? 0)}（_start）`,
        `PT_LOAD：.text R-E @ ${fmtAddr(flatText?.addr ?? 0)} · .rodata R-- @ ${fmtAddr(flatRodata?.addr ?? 0)} · .data + .bss RW- @ ${fmtAddr(flatData?.addr ?? 0)}`,
        `真实运行 "hello from tiny" · 退出码 ${flat.artifact.run?.exitCode ?? '—'} · readelf ${check.matched} / ${check.total} 一致`,
      ],
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：源码进节，链接脚本决定分段"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="05 · Wrap-up"
        title="小结：源码写进节，脚本决定代码怎样分段"
        description="一份真实源码 tiny.S、一份真实脚本 link_flat.ld、一个真实产物 tiny_flat：把脚本语句、地址、PT_LOAD 权限与重定位字节放在一起看，就能回答“我的代码去了哪里”。"
        right={
          <span className="mono-chip">
            <Layers className="h-3 w-3" aria-hidden="true" />
            tiny.S + link_flat.ld → tiny_flat
          </span>
        }
      />

      <div className="mt-5 grid gap-3 lg:grid-cols-3" data-testid="summary-chain">
        {chain.map((item) => (
          <article
            key={item.tag}
            className="flex min-w-0 flex-col rounded-2xl border border-line/80 bg-ink/45 p-4"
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
          到这里，<span className="font-mono">tiny_flat</span> 的{' '}
          <span className="font-mono">{flatLoads.length}</span> 个{' '}
          <span className="font-mono">PT_LOAD</span>{' '}
          已经就位：源码经编译器进入四个节，脚本写好地址、文件偏移、权限与入口。谁读这些程序头？内核装载器不看节头，只看{' '}
          <span className="font-mono">PT_LOAD</span>。下一章：装载 · 从文件到进程。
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
