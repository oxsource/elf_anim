import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CircleDot, FileCode2, Link2 } from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { SourceMap } from '../../components/SourceMap';
import { hexPad } from '../../lib/format';
import { buildTinySourceMap } from './flowModel';
import {
  findRealSection,
  findTinyTextRelocation,
  realLoadForSection,
  realLoadSegments,
  tinyRelocationExpression,
  tinyTextPatchHex,
} from './tinyFacts';
import type { TinyScriptData } from './useTinyScriptData';
import { ScriptFlowDemo } from './ScriptFlowDemo';

const fmtAddr = (value: number | bigint) => hexPad(value, 8);

export function OverviewSection({ data }: { data: TinyScriptData }) {
  const flat = data.reals.flat;
  const flatText = findRealSection(flat.facts, '.text');
  const flatRodata = findRealSection(flat.facts, '.rodata');
  const flatData = findRealSection(flat.facts, '.data');
  const flatBss = findRealSection(flat.facts, '.bss');
  const flatLoads = realLoadSegments(flat.facts);
  const flatDataLoad = realLoadForSection(flat.facts, '.data');
  const inputReloc = findTinyTextRelocation(data.tinyObj.elf);
  const flatPatch = inputReloc ? tinyTextPatchHex(flat, Number(inputReloc.offset)) : '—';
  const ldVersion = data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42';
  const inputChip = data.input.map((section) => `${section.name} ${hexPad(section.size)}`).join(' · ');
  const sourceFile = buildTinySourceMap(data);

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="总览：链接控制脚本如何决定地址、布局与段"
      data-testid="layout-overview"
    >
      <SectionHeading
        eyebrow="01 · Overview"
        title="先看全貌：一份 tiny.S + 一份 link_flat.ld"
        description="第 4 章把输入节合并并回填重定位；这一章用真实的 tiny.S 与链接脚本 link_flat.ld 回答：源码里的代码与数据去了哪个节、放到哪个地址、怎样组成 PT_LOAD。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GNU ld {ldVersion} · tiny
          </span>
        }
      />

      <div
        className="mt-5 rounded-2xl border border-data/25 bg-data/5 p-4"
        data-testid="overview-bridge"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-data/35 bg-data/10 px-2 py-0.5 font-mono text-[10px] text-data">
            <Link2 className="h-3 w-3" aria-hidden="true" />
            承接第 4 章
          </span>
          <RealBadge>真实产物 · tiny 家族</RealBadge>
          <DemoBadge>教学模拟 · 布局沙盘</DemoBadge>
          <Link
            to="/ch/04"
            data-testid="overview-ch04-link"
            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-data hover:underline"
          >
            回看第 4 章 · 静态链接
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="mt-2.5 max-w-4xl text-[12.5px] leading-6 text-muted">
          第 4 章 <span className="font-mono text-paper/85">calc</span> 的{' '}
          <span className="font-mono text-paper/85">.text 0x401000</span> /{' '}
          <span className="font-mono text-paper/85">.rodata 0x402000</span> /{' '}
          <span className="font-mono text-paper/85">.data 0x403010</span>（默认脚本 +{' '}
          <span className="font-mono text-paper/85">-z separate-code</span>）来自链接脚本。本章用独立的真实{' '}
          <span className="font-mono text-paper/85">tiny</span> 家族：
          <span className="font-mono text-paper/85">src/tiny/tiny.S</span> →{' '}
          <span className="font-mono text-paper/85">tiny/tiny.o</span> +{' '}
          <span className="font-mono text-paper/85">src/tiny/link_flat.ld</span> →{' '}
          <span className="font-mono text-paper/85">tiny/tiny_flat</span>，只讲清这一份脚本；它不是{' '}
          <span className="font-mono text-paper/85">calc</span>，也不重新链接{' '}
          <span className="font-mono text-paper/85">calc</span>。
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <span className="mono-chip">tiny.o：{inputChip}</span>
          <Link
            to="/ch/02?artifact=tiny%2Ftiny_flat"
            data-testid="overview-ch02-link"
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-data hover:underline"
          >
            在第 2 章文件地图看 tiny_flat
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
        </div>
      </div>

      <ScriptFlowDemo data={data} />

      <div className="mt-5">
        <SourceMap
          eyebrow="源码去向 · tiny.S"
          title="先看源码：tiny.S 的每一段去了哪个节、哪个段"
          description="左边是真实 src/tiny/tiny.S；点击彩色源码行或右侧卡片，看它被汇编进哪个节、链接到哪个地址、由哪个 PT_LOAD 映射。地址与大小取自真实 tiny/tiny_flat。"
          files={[sourceFile]}
          testId="tiny-source-map"
        />
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="overview-read">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            读：链接输入与这一份脚本
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-5 text-muted">
            <li>
              <span className="text-paper/90">·</span> <span className="font-mono text-paper/85">tiny.o</span> 四个输入节与一条重定位：
              {inputReloc ? (
                <span className="font-mono text-paper/85">
                  {tinyRelocationExpression(inputReloc)} @ {hexPad(inputReloc.offset)}
                </span>
              ) : (
                <span className="font-mono text-paper/85">.rela.text</span>
              )}
              （目标节 <span className="font-mono text-paper/85">S</span> 由脚本决定）。
            </li>
            <li>
              <span className="text-paper/90">·</span> 真实脚本{' '}
              <span className="font-mono text-paper/85">-Wl,-T,src/tiny/link_flat.ld</span> 的五处关键语句：
              <span className="font-mono text-paper/85">变量 .</span> / <span className="font-mono text-paper/85">MEMORY</span> /{' '}
              <span className="font-mono text-paper/85">SECTIONS + ALIGN</span> / <span className="font-mono text-paper/85">PHDRS</span> /{' '}
              <span className="font-mono text-paper/85">ENTRY + /DISCARD/</span>。
            </li>
            <li>
              <span className="text-paper/90">·</span> 不读源码、不参与编译：<span className="font-mono text-paper/85">tiny.o</span> 在编译阶段已固定，脚本只在链接阶段生效。
            </li>
          </ul>
        </article>
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="overview-write">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            写：tiny_flat 的字段
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-5 text-muted">
            <li>
              <span className="text-paper/90">·</span> 输出节头：<span className="font-mono text-paper/85">sh_addr</span> /{' '}
              <span className="font-mono text-paper/85">sh_offset</span> / <span className="font-mono text-paper/85">sh_size</span>；
              程序头：<span className="font-mono text-paper/85">PT_LOAD</span> 的 <span className="font-mono text-paper/85">p_vaddr</span> /{' '}
              <span className="font-mono text-paper/85">p_paddr</span> / <span className="font-mono text-paper/85">p_flags</span> /{' '}
              <span className="font-mono text-paper/85">p_filesz</span> / <span className="font-mono text-paper/85">p_memsz</span>。
            </li>
            <li>
              <span className="text-paper/90">·</span> 入口 <span className="font-mono text-paper/85">e_entry</span>（{fmtAddr(flatText?.addr ?? 0)}）与{' '}
              <span className="font-mono text-paper/85">/DISCARD/</span> 丢弃的 <span className="font-mono text-paper/85">.comment</span> /{' '}
              <span className="font-mono text-paper/85">.note.GNU-stack</span> / <span className="font-mono text-paper/85">.eh_frame*</span>。
            </li>
            <li>
              <span className="text-paper/90">·</span> 重定位字节：同一输入重定位在 <span className="font-mono text-paper/85">tiny_flat</span> 写成{' '}
              <span className="font-mono text-paper/85">{flatPatch}</span>，因为 <span className="font-mono text-paper/85">.rodata</span> 被脚本放在{' '}
              <span className="font-mono text-paper/85">{fmtAddr(flatRodata?.addr ?? 0)}</span>。
            </li>
          </ul>
        </article>
      </div>

      <div
        className="mt-4 rounded-xl border border-line/70 bg-ink/50 px-3.5 py-3"
        data-testid="overview-flat-facts"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[10.5px] font-semibold text-paper/90">
            <CircleDot className="mr-1 inline h-3 w-3 text-code" aria-hidden="true" />
            tiny_flat 的真实落点（link_flat.ld）
          </p>
          <span className="font-mono text-[10px] text-muted">
            {flat.artifact.path} · {flat.artifact.size} B · e_entry {fmtAddr(flatText?.addr ?? 0)}
          </span>
        </div>
        <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px] leading-5">
          <span className="rounded-md border border-code/35 bg-code/10 px-2 py-0.5 text-code">
            .text {fmtAddr(flatText?.addr ?? 0)} · {hexPad(flatText?.size ?? 0)} · R-E LOAD[0]
          </span>
          <span className="rounded-md border border-rodata/35 bg-rodata/10 px-2 py-0.5 text-rodata">
            .rodata {fmtAddr(flatRodata?.addr ?? 0)} · {hexPad(flatRodata?.size ?? 0)} · R-- LOAD[1]
          </span>
          <span className="rounded-md border border-data/35 bg-data/10 px-2 py-0.5 text-data">
            .data {fmtAddr(flatData?.addr ?? 0)} · {hexPad(flatData?.size ?? 0)} · RW- LOAD[2]
          </span>
          <span className="rounded-md border border-dashed border-bss/45 bg-bss/10 px-2 py-0.5 text-bss">
            .bss {fmtAddr(flatBss?.addr ?? 0)} · {hexPad(flatBss?.size ?? 0)} NOBITS
          </span>
          <span className="rounded-md border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
            {flatLoads.length} 个 PT_LOAD · RW filesz {hexPad(flatDataLoad?.filesz ?? 0)} / memsz {hexPad(flatDataLoad?.memsz ?? 0)}
          </span>
          <span className="rounded-md border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
            重定位 {flatPatch}
          </span>
          <span className="rounded-md border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
            真实运行 &quot;{flat.artifact.run?.stdout.trim() ?? '—'}&quot; · 退出码 {flat.artifact.run?.exitCode ?? '—'}
          </span>
        </div>
      </div>
    </section>
  );
}
