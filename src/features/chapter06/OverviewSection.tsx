import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  CircleDot,
  Cpu,
  HardDrive,
  Layers,
  Link2,
} from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { buildLoaderLayout } from './loaderModel';
import { buildRealSpecFacts, findRealSection, runSummary } from './loadFacts';
import type { LoaderData } from './useLoaderData';

const fmtAddr = (value: bigint | number) => hexPad(value, 12);
const fmtShort = (value: bigint | number) => hexPad(value);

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

export function OverviewSection({ data }: { data: LoaderData }) {
  const flatSpec = data.spec;
  const flatFacts = buildRealSpecFacts(flatSpec);
  const flatLayout = buildLoaderLayout(flatSpec.loader, { aslr: false, seed: 1 });
  const flatBss = findRealSection(flatSpec.elf, '.bss');
  const flatLoad2 = flatFacts.loads.find((load) => load.index === 2);
  const binutilsVersion = data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42';

  const stages: Array<{
    badge: string;
    name: string;
    io: string;
    note: string;
    tone: string;
  }> = [
    {
      badge: '第 1 步',
      name: '校验 ELF 头与程序头表',
      io: 'e_phoff / e_phnum → PT_LOAD / PT_INTERP',
      note: '只校验 ELF64 小端与 x86-64，数出程序头；无用户 VMA。',
      tone: 'border-code/35 bg-code/10 text-code',
    },
    {
      badge: '第 2 步',
      name: '决定装载偏置 load_bias',
      io: 'e_type → load_bias',
      note: 'tiny_flat 是 ET_EXEC：load_bias = 0（PIE 才加基址）。',
      tone: 'border-data/35 bg-data/10 text-data',
    },
    {
      badge: '第 3 步',
      name: '逐 PT_LOAD 建立 VMA',
      io: 'p_offset / p_filesz / p_memsz / p_flags',
      note: '文件页映射 + 零填充，权限取 p_flags。',
      tone: 'border-rodata/35 bg-rodata/10 text-rodata',
    },
    {
      badge: '第 4 步',
      name: 'PT_INTERP、初始栈与 auxv',
      io: 'PT_INTERP / e_entry → rsp / rip / rdx',
      note: 'tiny_flat 无 PT_INTERP；写 2 页初始栈与寄存器。',
      tone: 'border-dyn/35 bg-dyn/10 text-dyn',
    },
    {
      badge: '第 5 步',
      name: '第一次取指：缺页与 TLB',
      io: 'e_entry → 页表 → 物理帧 → TLB',
      note: '首取指缺页 → 补 4 级页表与帧 → 回填 TLB。',
      tone: 'border-bss/45 bg-bss/10 text-bss',
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="总览：内核如何按程序头把 ELF 装载成进程"
      data-testid="load-overview"
    >
      <SectionHeading
        eyebrow="01 · Overview"
        title="先看全貌：内核只看程序头"
        description="第 5 章已为 tiny_flat 写好 3 个 PT_LOAD。进入 execve 后，内核只按 ELF 头与程序头建立 VMA、初始栈与寄存器，再让 CPU 从 e_entry 取第一条指令。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GNU binutils {binutilsVersion} · x86-64
          </span>
        }
      />

      <div
        className="mt-4 rounded-xl border border-code/25 bg-code/5 p-3.5"
        data-testid="overview-bridge"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-code/35 bg-code/10 px-2 py-0.5 font-mono text-[10px] text-code">
            <Link2 className="h-3 w-3" aria-hidden="true" />
            承接第 5 章
          </span>
          <RealBadge>真实产物 · 程序头 / e_entry / 入口字节</RealBadge>
          <DemoBadge>教学模拟 · load_bias / 栈 / 页表 / TLB</DemoBadge>
          <Link
            to="/ch/05"
            data-testid="overview-ch05-link"
            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-code hover:underline"
          >
            回看第 5 章 · 链接脚本
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="mt-2.5 text-[12.5px] leading-6 text-muted">
          <span className="font-mono text-paper/85">execve</span> 只看 ELF 头与程序头表：按{' '}
          <span className="font-mono text-paper/85">PT_LOAD</span> 建立
          VMA，再准备初始栈与寄存器，节头表不参与装载。
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Link
            to="/ch/02"
            data-testid="overview-ch02-link"
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-code hover:underline"
          >
            第 2 章文件地图 · 节 / 段 / 符号
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
          <span className="text-[11px] leading-5 text-muted">
            本章只使用一个真实 ELF：tiny_flat（ET_EXEC · 3 个 PT_LOAD）。
          </span>
        </div>
      </div>

      <div
        className="mt-4 rounded-2xl border border-line/75 bg-ink/40 p-3.5"
        data-testid="overview-global-flow"
        aria-label="全局概念：磁盘 ELF 文件到内存结构再到 CPU 执行"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            全局概念：从磁盘 ELF 到 CPU 执行
          </h3>
          <span className="font-mono text-[10px] text-muted">谁读文件 · 谁建映射 · 谁在取指</span>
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
              {flatSpec.path} · {flatFacts.typeName} · {flatSpec.artifact.size} B
            </p>
            <p className="mt-1 font-mono text-[9.5px] leading-4 text-muted">
              ELF 头 + 程序头表（e_phoff {fmtShort(flatFacts.phoff)}，{flatFacts.phnum} 项）
            </p>
            <ul className="mt-2 space-y-1 font-mono text-[9.5px] leading-4">
              {flatFacts.loads.map((load) => (
                <li
                  key={load.index}
                  className="flex justify-between gap-2 rounded border border-line/45 px-1.5 py-1"
                >
                  <span className="text-code">LOAD[{load.index}]</span>
                  <span className="text-muted">
                    off {hexPad(load.offset)} · filesz {hexPad(load.filesz)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-2 text-[10px] leading-4 text-muted">
              文件页只提供字节；节头表不参与装载。
            </p>
          </article>

          <FlowArrow
            title="① execve 读程序头"
            detail="e_phoff / e_phnum → PT_LOAD"
            tone="text-code"
          />

          <article
            data-testid="flow-memory"
            className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-data">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                内存结构
              </p>
              <span className="rounded border border-data/35 bg-data/10 px-1.5 py-0.5 font-mono text-[9px] text-data">
                内核建立 · 页表模拟
              </span>
            </div>
            <ul className="mt-2 space-y-1 font-mono text-[9.5px] leading-4">
              {flatLayout.loads.map((load) => (
                <li
                  key={load.index}
                  className="flex flex-wrap justify-between gap-x-2 rounded border border-line/45 px-1.5 py-1"
                >
                  <span className="text-paper/85">
                    LOAD[{load.index}] {fmtShort(load.mapStart)}–{fmtShort(load.mapEnd)}
                  </span>
                  <span
                    className={
                      load.perms.includes('x')
                        ? 'text-code'
                        : load.perms.includes('w')
                          ? 'text-data'
                          : 'text-rodata'
                    }
                  >
                    {load.perms}
                  </span>
                </li>
              ))}
            </ul>
            <p className="mt-1.5 font-mono text-[9.5px] leading-4 text-muted">
              + .bss 零填充 {fmtShort(flatLoad2?.zeroFill ?? 0n)}；初始栈 / auxv：rsp{' '}
              {fmtAddr(flatLayout.stack.rsp)}
            </p>
            <p className="mt-1 text-[10px] leading-4 text-muted">
              CPU 看到的不是文件路径，而是 VMA 与页表。
            </p>
          </article>

          <FlowArrow title="② CPU 取指" detail="e_entry → 页表 / TLB → 物理帧" tone="text-data" />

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
                真实入口指令
              </span>
            </div>
            <p className="mt-2 font-mono text-[10px] leading-4 text-paper/85">
              rip = {fmtAddr(flatLayout.entry.va)}（{flatLayout.entry.symbol}）
            </p>
            <p className="mt-1.5 break-words rounded border border-line/45 bg-ink/60 px-1.5 py-1 font-mono text-[9.5px] leading-4 text-rodata">
              {flatFacts.entryBytes ?? '—'}（{flatFacts.entryMnemonic ?? '—'}）
            </p>
            <p className="mt-2 text-[10px] leading-4 text-muted">
              CPU 按 e_entry 取指：TLB miss → 缺页补 4 级页表与物理帧 → 回填 TLB；下一条指令命中。
            </p>
          </article>
        </div>
      </div>

      <div className="mt-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            装载流水线：execve 到第一次取指
            <span className="ml-2 text-[11.5px] font-normal text-muted">
              每一步都落回 ELF 头 / 程序头 / 字节
            </span>
          </h3>
          <span className="font-mono text-[10px] text-muted">02 单图连线与编号一次展示</span>
        </div>
        <div
          className="mt-2.5 grid gap-2 sm:grid-cols-2 xl:grid-cols-5"
          data-testid="loader-stages"
        >
          {stages.map((stage) => (
            <article
              key={stage.badge}
              className="flex min-w-0 flex-col rounded-xl border border-line/75 bg-ink/45 p-2.5"
            >
              <span
                className={`self-start rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] ${stage.tone}`}
              >
                {stage.badge}
              </span>
              <h4 className="mt-1.5 text-[12.5px] font-semibold leading-snug text-paper">
                {stage.name}
              </h4>
              <p className="mt-1 break-words font-mono text-[9.5px] leading-4 text-code/85">
                {stage.io}
              </p>
              <p className="mt-1 text-[11px] leading-[18px] text-muted">{stage.note}</p>
            </article>
          ))}
        </div>
      </div>

      <div className="mt-4 grid gap-2 lg:grid-cols-2">
        <article
          className="rounded-xl border border-line/80 bg-ink/50 px-3.5 py-2.5"
          data-testid="overview-read"
        >
          <p className="font-mono text-[10.5px] font-semibold tracking-wider text-code">
            内核装载器读什么？
          </p>
          <p className="mt-1 text-[11.5px] leading-5 text-muted">
            ELF 头、程序头表（PT_LOAD / PT_INTERP / PT_GNU_STACK）与 PT_LOAD
            指向的文件页；不读节头表。
          </p>
        </article>
        <article
          className="rounded-xl border border-line/80 bg-ink/50 px-3.5 py-2.5"
          data-testid="overview-write"
        >
          <p className="font-mono text-[10.5px] font-semibold tracking-wider text-data">
            装载过程写什么？
          </p>
          <p className="mt-1 text-[11.5px] leading-5 text-muted">
            每个 PT_LOAD 的 VMA、初始栈与 auxv、rip / rsp / rdx；首次缺页再补页表项、物理帧与
            TLB（教学模拟）。
          </p>
        </article>
      </div>

      <div
        className="mt-4 rounded-xl border border-line/75 bg-ink/45 px-3.5 py-3"
        data-testid="overview-flat-facts"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-paper/90">
            <CircleDot className="h-3 w-3 text-code" aria-hidden="true" />
            tiny_flat 的真实落点（link_flat.ld 输出）
          </p>
          <span className="font-mono text-[10px] text-muted">
            {flatSpec.artifact.path} · {flatSpec.artifact.size} B · {flatFacts.typeName} ·{' '}
            {flatFacts.loads.length} 个 PT_LOAD
          </span>
        </div>

        <div className="mt-2 grid gap-2 md:grid-cols-3" data-testid="overview-flat-loads">
          {flatLayout.loads.map((load) => (
            <div
              key={load.index}
              data-testid={`overview-load-${load.index}`}
              className="min-w-0 rounded-lg border border-line/60 bg-ink/45 p-2.5 font-mono text-[10px] leading-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-code">LOAD[{load.index}]</span>
                <span
                  className={
                    load.perms.includes('x')
                      ? 'text-code'
                      : load.perms.includes('w')
                        ? 'text-data'
                        : 'text-rodata'
                  }
                >
                  {load.perms}
                </span>
              </div>
              <div className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-0.5">
                <span className="flex justify-between gap-1">
                  <span className="text-muted">p_offset</span>
                  <span className="text-paper/85">{hexPad(load.offset)}</span>
                </span>
                <span className="flex justify-between gap-1">
                  <span className="text-muted">p_vaddr</span>
                  <span className="text-paper/85">{hexPad(load.vaddr)}</span>
                </span>
                <span className="flex justify-between gap-1">
                  <span className="text-muted">p_filesz</span>
                  <span className="text-paper/85">{hexPad(load.filesz)}</span>
                </span>
                <span className="flex justify-between gap-1">
                  <span className="text-muted">p_memsz</span>
                  <span className="text-paper/85">{hexPad(load.memsz)}</span>
                </span>
              </div>
              <p className="mt-1.5 border-t border-line/40 pt-1 text-muted">
                VMA {fmtAddr(load.mapStart)}–{fmtAddr(load.mapEnd)}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-2.5 flex flex-wrap gap-1.5 font-mono text-[10px] leading-5">
          <span className="rounded-md border border-code/35 bg-code/10 px-2 py-0.5 text-code">
            e_entry {fmtShort(flatFacts.entry)}（{flatFacts.entrySymbol}）
          </span>
          <span className="rounded-md border border-rodata/35 bg-rodata/10 px-2 py-0.5 text-rodata">
            入口 {flatFacts.entryBytes ?? '—'}（{flatFacts.entryMnemonic ?? '—'}）
          </span>
          <span className="rounded-md border border-dashed border-bss/45 bg-bss/10 px-2 py-0.5 text-bss">
            .bss {fmtShort(flatBss?.addr ?? 0n)} / {fmtShort(flatBss?.size ?? 0n)} NOBITS · 零填充{' '}
            {fmtShort(flatLoad2?.zeroFill ?? 0n)}（{flatLoad2?.zeroFill.toString(10) ?? '—'} B）
          </span>
          <span className="rounded-md border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
            {runSummary(flatFacts)}
          </span>
        </div>
      </div>
    </section>
  );
}
