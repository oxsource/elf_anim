import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Cpu,
  FileCode2,
  HardDrive,
  Layers,
  Link2,
} from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { findSection } from './dynModel';
import type { GreetPltFlow } from './greetModel';
import { findSymbol } from './greetModel';
import type { DynData } from './useDynData';

const fmt = (value: number | bigint) => hexPad(value);

function FlowArrow({ title, detail, tone }: { title: string; detail: string; tone: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-1 text-center xl:flex-col xl:py-0">
      <ArrowRight className={`hidden h-4 w-4 shrink-0 xl:block ${tone}`} aria-hidden="true" />
      <ArrowDown className={`h-4 w-4 shrink-0 xl:hidden ${tone}`} aria-hidden="true" />
      <div className="min-w-0">
        <p className={`font-mono text-[10px] font-semibold ${tone}`}>{title}</p>
        <p className="mt-0.5 break-words font-mono text-[9px] leading-4 text-muted">{detail}</p>
      </div>
    </div>
  );
}

export function OverviewSection({ data, flow }: { data: DynData; flow: GreetPltFlow }) {
  const consumer = flow.consumer;
  const library = flow.library;
  const main = findSymbol(consumer.elf, 'main');
  const libraryGreet = flow.libraryExports.greet;
  const firstNeeded = flow.dynamic.needed[0] ?? 'libgreet.so.1';
  const secondNeeded = flow.dynamic.needed[1] ?? 'libc.so.6';
  const runLines = data.run.stdout.trim().split('\n');
  const dynamicSection = findSection(consumer.elf, '.dynamic');
  const consumerBindLabel = flow.dynamic.bindNow ? 'BIND_NOW' : 'lazy';
  const libraryBindLabel = flow.libraryDynamic.bindNow ? 'BIND_NOW' : 'lazy';
  const consumerFlags = flow.dynamic.flags1.length > 0 ? flow.dynamic.flags1.join(' / ') : '—';

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="总览：greet_lazy 如何动态链接到 libgreet.so.1"
      data-testid="dyn-overview"
    >
      <SectionHeading
        eyebrow="01 · Overview"
        title="先看全貌"
        description="第 6 章的内核只处理程序头；动态程序 greet_lazy 多出 PT_INTERP 与 PT_DYNAMIC。本章只用一组真实样本，沿 ld.so 的装载、符号版本核对与第一次 PLT/GOT 调用走完整条动态链接链。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GNU binutils {data.binutilsVersion} · glibc {data.libcVersion}
          </span>
        }
      />

      <div
        className="mt-4 rounded-xl border border-dyn/25 bg-dyn/5 p-3.5"
        data-testid="overview-bridge"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-dyn/35 bg-dyn/10 px-2 py-0.5 font-mono text-[10px] text-dyn">
            <Link2 className="h-3 w-3" aria-hidden="true" />
            承接第 6 章
          </span>
          <RealBadge>真实产物 · greet_lazy + libgreet.so.1</RealBadge>
          <DemoBadge>参考实现 · resolver / GOT 运行时值 / 搜索顺序</DemoBadge>
          <Link
            to="/ch/06"
            data-testid="overview-ch06-link"
            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-dyn hover:underline"
          >
            回看第 6 章 · 装载与内存剧场
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="mt-2.5 max-w-4xl text-[12.5px] leading-6 text-muted">
          第 6 章的静态 <span className="font-mono text-paper/85">tiny_flat</span> 没有{' '}
          <span className="font-mono text-paper/85">PT_INTERP</span>，内核直接把控制权交给{' '}
          <span className="font-mono text-paper/85">e_entry</span>。本章的{' '}
          <span className="font-mono text-paper/85">greet_lazy</span> 多出解释器{' '}
          <span className="font-mono text-paper/85">
            {flow.interp ?? '/lib64/ld-linux-x86-64.so.2'}
          </span>
          ：内核跳进 ld.so 后，由它装载依赖、核对版本、回填 GOT，再把控制权交回程序入口。
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Link
            to="/ch/02"
            data-testid="overview-ch02-link"
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-dyn hover:underline"
          >
            第 2 章文件地图 · 节 / 段 / 符号
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
          <span className="text-[11px] leading-5 text-muted">
            本章只用 1 组真实样本：consumer <span className="font-mono">{consumer.path}</span> +
            dependency <span className="font-mono">{library.path}</span>。
          </span>
        </div>
      </div>

      <div
        className="mt-4 rounded-2xl border border-line/75 bg-ink/40 p-3.5"
        data-testid="overview-global-flow"
        aria-label="全局概念：从磁盘 ELF 到第一次 greet 调用"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            全局概念：从磁盘 ELF 到第一次 greet 调用
          </h3>
          <span className="font-mono text-[10px] text-muted">谁找库 · 谁核对版本 · 谁填 GOT</span>
        </div>

        <div className="mt-3 grid items-stretch gap-2 xl:grid-cols-[minmax(0,1fr)_104px_minmax(0,1fr)_104px_minmax(0,1fr)]">
          <article
            data-testid="flow-disk"
            className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-code">
                <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                磁盘 ELF 文件
              </p>
              <span className="rounded border border-code/35 bg-code/10 px-1.5 py-0.5 font-mono text-[9px] text-code">
                真实产物
              </span>
            </div>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/85">
              {consumer.path} · ET_DYN · {consumer.artifact.size} B
            </p>
            <p className="mt-1 break-words font-mono text-[9.5px] leading-4 text-muted">
              e_entry {fmt(consumer.elf.header.entry)} · PT_INTERP →{' '}
              {flow.interp ?? '/lib64/ld-linux-x86-64.so.2'}
            </p>
            <div className="mt-2 flex flex-wrap gap-1 font-mono text-[9px]">
              <span className="rounded border border-dyn/35 bg-dyn/10 px-1.5 py-0.5 text-dyn">
                DT_NEEDED[0] {firstNeeded}
              </span>
              <span className="rounded border border-line bg-surface/60 px-1.5 py-0.5 text-muted">
                DT_NEEDED[1] {secondNeeded}
              </span>
              {flow.dynamic.runpath && (
                <span className="rounded border border-code/35 bg-code/10 px-1.5 py-0.5 text-code">
                  DT_RUNPATH {flow.dynamic.runpath}
                </span>
              )}
            </div>
            <p className="mt-2 break-words font-mono text-[9.5px] leading-4 text-muted">
              {library.path} · {library.artifact.size} B · DT_SONAME{' '}
              {flow.libraryDynamic.soname ?? '—'}
            </p>
            <p className="mt-1 break-words font-mono text-[9px] leading-4 text-muted">
              PT_DYNAMIC {dynamicSection ? fmt(dynamicSection.addr) : '—'} · PLTGOT{' '}
              {fmt(flow.model.pltGot ?? 0)} · library {libraryBindLabel} / consumer{' '}
              {consumerBindLabel}
            </p>
          </article>

          <FlowArrow
            title="① execve → ld.so"
            detail={`PT_INTERP = ${flow.interp ?? 'ld-linux-x86-64.so.2'}`}
            tone="text-code"
          />

          <article
            data-testid="flow-memory"
            className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-data">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                ld.so 装载与核对
              </p>
              <span className="rounded border border-data/35 bg-data/10 px-1.5 py-0.5 font-mono text-[9px] text-data">
                动态段 + 版本表
              </span>
            </div>
            <ul className="mt-2 space-y-1 font-mono text-[9.5px] leading-4">
              <li className="flex flex-wrap justify-between gap-x-2 rounded border border-line/45 px-1.5 py-1">
                <span className="text-paper/85">DT_NEEDED → {firstNeeded}</span>
                <span className="text-rodata">SONAME 命中</span>
              </li>
              <li className="flex flex-wrap justify-between gap-x-2 rounded border border-line/45 px-1.5 py-1">
                <span className="text-paper/85">VERNEED → GREET_1.0</span>
                <span className="text-rodata">
                  VERDEF →{' '}
                  {flow.libraryDynamic.soname === 'libgreet.so.1' ? 'GREET_1.0' : '版本节点'}
                </span>
              </li>
              <li className="flex flex-wrap justify-between gap-x-2 rounded border border-line/45 px-1.5 py-1">
                <span className="text-paper/85">
                  .rela.plt {flow.model.entries.length} × JUMP_SLOT
                </span>
                <span className="text-dyn">GOT {fmt(flow.entry.relOffset)} 起</span>
              </li>
            </ul>
            <p className="mt-1.5 break-words font-mono text-[9.5px] leading-4 text-muted">
              PT_GNU_RELRO {fmt(flow.perms.relro.rawStart ?? 0)} +{' '}
              {fmt(flow.perms.relro.memsz ?? 0)}； consumer 是 partial RELRO，libgreet 是{' '}
              {flow.libraryDynamic.bindNow ? 'full RELRO' : 'partial RELRO'}。
            </p>
            <p className="mt-1 text-[10px] leading-4 text-muted">
              搜索顺序与 resolver 内部是参考实现；所有 JUMP_SLOT 与版本节点来自真实 ELF。
            </p>
          </article>

          <FlowArrow
            title="② ld.so → CPU"
            detail="VERNEED / VERDEF · GOT → e_entry"
            tone="text-data"
          />

          <article
            data-testid="flow-cpu"
            className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-rodata">
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                CPU 执行
              </p>
              <span className="rounded border border-rodata/35 bg-rodata/10 px-1.5 py-0.5 font-mono text-[9px] text-rodata">
                真实入口与运行
              </span>
            </div>
            <p className="mt-2 font-mono text-[10px] leading-4 text-paper/85">
              _start {fmt(consumer.elf.header.entry)} → main {main ? fmt(Number(main.value)) : '—'}
              （{main ? `${Number(main.size)} B` : '—'}）
            </p>
            <p className="mt-1.5 break-words rounded border border-line/45 bg-ink/60 px-1.5 py-1 font-mono text-[9.5px] leading-4 text-rodata">
              {flow.callSite
                ? `call ${fmt(flow.callSite.address)}: ${flow.callSite.bytesHex} → ${fmt(flow.callSite.target)}`
                : 'call greet@plt'}
            </p>
            <p className="mt-2 break-words font-mono text-[9.5px] leading-4 text-paper/85">
              {libraryGreet
                ? `libgreet.so.1!greet = base + ${fmt(libraryGreet.valueOffset)}`
                : 'libgreet.so.1!greet'}
            </p>
            <div className="mt-2 rounded border border-line/45 bg-ink/60 px-1.5 py-1 font-mono text-[9.5px] leading-4 text-rodata">
              {runLines.map((line) => (
                <p key={line} className="break-words">
                  {line}
                </p>
              ))}
              <p className="mt-0.5 text-muted">exit {data.run.exitCode}</p>
            </div>
          </article>
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <article
          className="rounded-xl border border-line/80 bg-ink/50 p-3.5"
          data-testid="overview-read"
        >
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            读：ld.so 读哪些 ELF 表
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-5 text-muted">
            <li>
              <span className="text-paper/90">·</span> 内核先读 ELF 头与程序头：
              <span className="font-mono text-paper/85">PT_INTERP</span> 指向解释器，{' '}
              <span className="font-mono text-paper/85">PT_LOAD</span> 建立映射，再把控制权交给
              ld.so。
            </li>
            <li>
              <span className="text-paper/90">·</span> ld.so 通过{' '}
              <span className="font-mono text-paper/85">PT_DYNAMIC</span> 找到{' '}
              <span className="font-mono text-dyn">DT_NEEDED</span>（{firstNeeded}、{secondNeeded}
              ）、 <span className="font-mono text-dyn">DT_RUNPATH</span>（
              {flow.dynamic.runpath ?? '—'}）、
              <span className="font-mono text-dyn">DT_SYMTAB</span> /{' '}
              <span className="font-mono text-dyn">DT_STRTAB</span>、重定位表{' '}
              <span className="font-mono text-dyn">DT_JMPREL</span> 与版本表。
            </li>
            <li>
              <span className="text-paper/90">·</span> 对依赖{' '}
              <span className="font-mono text-paper/85">libgreet.so.1</span> 读取{' '}
              <span className="font-mono text-paper/85">DT_SONAME</span>、{' '}
              <span className="font-mono text-paper/85">.gnu.version_d</span> 与{' '}
              <span className="font-mono text-paper/85">.dynsym</span>
              ；节头表用于工具与说明，不参与装载查找。
            </li>
          </ul>
        </article>
        <article
          className="rounded-xl border border-line/80 bg-ink/50 p-3.5"
          data-testid="overview-write"
        >
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            写：ld.so 在内存里改什么
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-5 text-muted">
            <li>
              <span className="text-paper/90">·</span> 为每个依赖建立{' '}
              <span className="font-mono text-paper/85">link_map</span> 与内存映射，填写 GOT[1] /
              GOT[2]（参考实现）；按 <span className="font-mono text-dyn">.rela.plt</span> /{' '}
              <span className="font-mono text-dyn">.rela.dyn</span> 回填 GOT 与数据指针。
            </li>
            <li>
              <span className="text-paper/90">·</span> 把{' '}
              <span className="font-mono text-paper/85">greet_lazy</span> 的{' '}
              <span className="font-mono text-dyn">GREET_1.0</span> 需求与{' '}
              <span className="font-mono text-paper/85">libgreet.so.1</span> 的 VERDEF
              核对；匹配后符号解析到{' '}
              <span className="font-mono text-paper/85">
                greet@@GREET_1.0 @ base + {fmt(libraryGreet?.valueOffset ?? 0)}
              </span>
              。
            </li>
            <li>
              <span className="text-paper/90">·</span> 用{' '}
              <span className="font-mono text-paper/85">mprotect</span> 把{' '}
              <span className="font-mono text-paper/85">PT_GNU_RELRO</span>{' '}
              页设为只读（参考实现）；最后跳到{' '}
              <span className="font-mono text-paper/85">e_entry</span>，由 CPU 从{' '}
              <span className="font-mono text-paper/85">_start</span> 开始执行。
            </li>
          </ul>
        </article>
      </div>

      <div
        className="mt-3 flex flex-wrap gap-1.5 font-mono text-[10px] leading-5"
        data-testid="overview-facts"
      >
        <span className="rounded-md border border-code/35 bg-code/10 px-2 py-0.5 text-code">
          greet_lazy {consumer.artifact.size} B · ET_DYN · e_entry {fmt(consumer.elf.header.entry)}
        </span>
        <span className="rounded-md border border-dyn/35 bg-dyn/10 px-2 py-0.5 text-dyn">
          libgreet.so.1 {library.artifact.size} B · DT_SONAME {flow.libraryDynamic.soname ?? '—'}
        </span>
        <span className="rounded-md border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
          DT_NEEDED {flow.dynamic.needed.join(' · ') || '—'}
        </span>
        <span className="rounded-md border border-code/35 bg-code/10 px-2 py-0.5 text-code">
          DT_RUNPATH {flow.dynamic.runpath ?? '—'}
        </span>
        <span className="rounded-md border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
          PLTGOT {fmt(flow.model.pltGot ?? 0)} · .rela.plt {flow.model.entries.length} 项
        </span>
        <span className="rounded-md border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
          GREET_1.0 ↔ GREET_1.0 · {consumerFlags}
        </span>
        <span className="rounded-md border border-rodata/35 bg-rodata/10 px-2 py-0.5 text-rodata">
          ./greet_lazy ELF → exit {data.run.exitCode}
        </span>
      </div>
    </section>
  );
}
