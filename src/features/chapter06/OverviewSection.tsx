import { Link } from 'react-router-dom';
import {
  ArrowRight,
  BookOpen,
  CircleDot,
  FileCode2,
  Link2,
  ShieldAlert,
} from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import {
  buildLoaderLayout,
  type LoaderLayout,
} from './loaderModel';
import { buildRealSpecFacts, findRealSection, loadByIndex, runSummary } from './loadFacts';
import type { LoaderData } from './useLoaderData';

const fmtAddr = (value: bigint | number) => hexPad(value, 12);
const fmtShort = (value: bigint | number) => hexPad(value);

type Tone = 'code' | 'rodata' | 'data' | 'bss' | 'dyn' | 'symbols';

const TONE_CHIPS: Record<Tone, string> = {
  code: 'border-code/35 bg-code/10 text-code',
  rodata: 'border-rodata/35 bg-rodata/10 text-rodata',
  data: 'border-data/35 bg-data/10 text-data',
  bss: 'border-dashed border-bss/45 bg-bss/10 text-bss',
  dyn: 'border-dyn/35 bg-dyn/10 text-dyn',
  symbols: 'border-line-strong bg-surface-2 text-paper/85',
};

const TONE_TEXT: Record<Tone, string> = {
  code: 'text-code',
  rodata: 'text-rodata',
  data: 'text-data',
  bss: 'text-bss',
  dyn: 'text-dyn',
  symbols: 'text-paper/90',
};

export function OverviewSection({ data }: { data: LoaderData }) {
  const specPairs = data.specs.map((spec) => ({ spec, facts: buildRealSpecFacts(spec) }));
  const flatSpec = data.specs.find((spec) => spec.id === 'tiny_flat') ?? data.specs[0];
  const flatFacts = buildRealSpecFacts(flatSpec);
  const flatLayout: LoaderLayout = buildLoaderLayout(flatSpec.loader, { aslr: false, seed: 1 });
  const helloSpec = data.specs.find((spec) => spec.id === 'hello_pie');
  const helloFacts = helloSpec ? buildRealSpecFacts(helloSpec) : undefined;
  const flatLoad0 = loadByIndex(flatFacts, 0);
  const flatLoad1 = loadByIndex(flatFacts, 1);
  const flatLoad2 = loadByIndex(flatFacts, 2);
  const flatLayoutLoad0 = flatLayout.loads.find((load) => load.index === 0);
  const flatLayoutLoad1 = flatLayout.loads.find((load) => load.index === 1);
  const flatLayoutLoad2 = flatLayout.loads.find((load) => load.index === 2);
  const flatBss = findRealSection(flatSpec.elf, '.bss');
  const binutilsVersion = data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42';
  const nonAllocCount = flatLayout.sections.filter((section) => !section.alloc).length;
  const atEntry = flatLayout.auxv.find((entry) => entry.name === 'AT_ENTRY');
  const atPhent = flatLayout.auxv.find((entry) => entry.name === 'AT_PHENT');
  const atPhnum = flatLayout.auxv.find((entry) => entry.name === 'AT_PHNUM');
  const atPhdr = flatLayout.auxv.find((entry) => entry.name === 'AT_PHDR');
  const atBase = flatLayout.auxv.find((entry) => entry.name === 'AT_BASE');

  const stages: Array<{
    badge: string;
    name: string;
    tool: string;
    io: string;
    note: string;
    elf: string;
    tone: Tone;
  }> = [
    {
      badge: '第 1 步',
      name: '校验 ELF 头与程序头表',
      tool: 'execve（内核）',
      io: 'e_phoff / e_phnum → PT_LOAD / PT_INTERP',
      note: '检查魔数、ELF64 小端、EM_X86_64 与 e_type；读取程序头表，数出 PT_LOAD 与其他程序头。此时还没有创建任何用户 VMA。',
      elf: 'e_type · e_entry · e_phoff · e_phnum · e_phentsize',
      tone: 'code',
    },
    {
      badge: '第 2 步',
      name: '决定装载偏置 load_bias',
      tool: 'execve（内核）',
      io: 'e_type → load_bias',
      note: 'ET_EXEC 的 load_bias = 0，地址固定为 p_vaddr；ET_DYN（PIE）运行时地址 = load_bias + p_vaddr。ASLR 随机化 PIE 基址、解释器、栈与 vDSO。',
      elf: 'e_type · p_vaddr · 教学模拟 load_bias',
      tone: 'data',
    },
    {
      badge: '第 3 步',
      name: '逐 PT_LOAD 建立 VMA',
      tool: 'execve（内核）',
      io: 'p_offset / p_vaddr / p_filesz / p_memsz / p_flags → VMA',
      note: '文件页按 p_offset 与 p_filesz 映射，p_memsz 超出 p_filesz 的部分零填充（.bss + 对齐间隙）；权限来自 p_flags，且 p_vaddr ≡ p_offset (mod p_align)。',
      elf: 'PT_LOAD 全部字段 · p_align',
      tone: 'rodata',
    },
    {
      badge: '第 4 步',
      name: 'PT_INTERP、初始栈与 auxv',
      tool: 'execve（内核）',
      io: 'PT_INTERP / e_entry → 寄存器 · argc / argv / envp / auxv',
      note: '有 PT_INTERP 时先映射 ld.so 并跳到解释器入口；建立 2 页初始栈，写入 argc/argv/envp/auxv 与字符串，设置 rip / rsp / rdx。',
      elf: 'PT_INTERP · e_entry · e_phnum · e_phentsize',
      tone: 'dyn',
    },
    {
      badge: '第 5 步',
      name: '第一次取指：缺页与 TLB',
      tool: 'CPU + 内核缺页处理',
      io: 'e_entry → 4 级页表 → 物理帧 → TLB',
      note: '首次取指 TLB 未命中，页表项缺失触发缺页异常；内核补齐页表页、分配物理帧并写 PTE，重试取指回填 TLB，同页下一条指令直接命中。',
      elf: 'e_entry 所在页 · 入口指令真实字节',
      tone: 'bss',
    },
  ];

  const readItems = [
    <>
      ELF 头：<span className="font-mono text-paper/85">e_type</span>、
      <span className="font-mono text-paper/85">e_entry</span>、
      <span className="font-mono text-paper/85">e_phoff</span>、
      <span className="font-mono text-paper/85">e_phnum</span>、
      <span className="font-mono text-paper/85">e_phentsize</span>。
    </>,
    <>
      程序头表：<span className="font-mono text-paper/85">PT_LOAD</span> 的{' '}
      <span className="font-mono text-paper/85">p_offset / p_vaddr / p_filesz / p_memsz / p_flags / p_align</span>、
      <span className="font-mono text-paper/85">PT_INTERP</span> 路径字符串、
      <span className="font-mono text-paper/85">PT_GNU_STACK</span> flags，以及{' '}
      <span className="font-mono text-paper/85">PT_PHDR / PT_DYNAMIC / PT_GNU_RELRO</span> 等。
    </>,
    <>
      <span className="font-mono text-paper/85">PT_LOAD</span> 指向的真实文件页字节：例如{' '}
      <span className="font-mono text-paper/85">tiny_flat</span> 的{' '}
      <span className="font-mono text-paper/85">.text</span>（文件偏移 0x1000）与入口指令{' '}
      <span className="font-mono text-paper/85">{flatFacts.entryBytes ?? '—'}</span>。
    </>,
    <>
      不读节头表：<span className="font-mono text-paper/85">.symtab</span> /{' '}
      <span className="font-mono text-paper/85">.strtab</span> /{' '}
      <span className="font-mono text-paper/85">.debug_*</span> /{' '}
      <span className="font-mono text-paper/85">.shstrtab</span> 只供链接器与调试器使用。
    </>,
  ];

  const writeItems = [
    <>
      每个 <span className="font-mono text-paper/85">PT_LOAD</span> 的 VMA：地址范围、权限（
      <span className="font-mono text-paper/85">r-xp / r--p / rw-p</span>）、文件偏移与路径；对应{' '}
      <span className="font-mono text-paper/85">/proc/&lt;pid&gt;/maps</span> 的一行。
    </>,
    <>
      物理帧、页表项与 TLB（教学模拟）：首次取指时补齐{' '}
      <span className="font-mono text-paper/85">PML4 → PDPT → PD → PT</span>，写入 Present / User / Writable / NX。
    </>,
    <>
      初始栈：<span className="font-mono text-paper/85">argc</span>、<span className="font-mono text-paper/85">argv</span>、
      <span className="font-mono text-paper/85">envp</span>、<span className="font-mono text-paper/85">auxv</span> 键值对与字符串（
      <span className="font-mono text-paper/85">AT_ENTRY / AT_PHDR / AT_BASE / AT_RANDOM</span> 等）。
    </>,
    <>
      CPU 寄存器：<span className="font-mono text-paper/85">rip</span>（e_entry 或解释器入口）、
      <span className="font-mono text-paper/85">rsp</span>（指向 argc，16 字节对齐）、
      <span className="font-mono text-paper/85">rdx</span>（静态为 0，动态为 rtld_fini 示意）。
    </>,
  ];

  const placementCards: Array<{
    tone: Tone;
    title: string;
    size: string;
    detail: string;
    note: string;
    testId: string;
  }> = [
    {
      tone: 'code',
      title: '.text · LOAD[0]',
      size: flatLayoutLoad0
        ? `${fmtAddr(flatLayoutLoad0.mapStart)}–${fmtAddr(flatLayoutLoad0.mapEnd)} ${flatLayoutLoad0.perms}`
        : '—',
      detail: flatLoad0
        ? `p_offset ${fmtShort(flatLoad0.offset)} · filesz ${fmtShort(flatLoad0.filesz)} / memsz ${fmtShort(flatLoad0.memsz)} · .text 42 B`
        : '—',
      note: `_start @ ${fmtShort(flatFacts.entry)} · 入口指令 ${flatFacts.entryBytes ?? '—'}（${flatFacts.entryMnemonic ?? '—'}）`,
      testId: 'overview-output-load0',
    },
    {
      tone: 'rodata',
      title: '.rodata · LOAD[1]',
      size: flatLayoutLoad1
        ? `${fmtAddr(flatLayoutLoad1.mapStart)}–${fmtAddr(flatLayoutLoad1.mapEnd)} ${flatLayoutLoad1.perms}`
        : '—',
      detail: flatLoad1
        ? `p_offset ${fmtShort(flatLoad1.offset)} · filesz ${fmtShort(flatLoad1.filesz)} / memsz ${fmtShort(flatLoad1.memsz)} · .rodata 16 B`
        : '—',
      note: '字符串 "hello from tiny\\n" 与 message 符号在只读文件页中；链接器视角的 .rodata 节随 LOAD[1] 映射。',
      testId: 'overview-output-load1',
    },
    {
      tone: 'data',
      title: '.data + .bss · LOAD[2]',
      size: flatLayoutLoad2
        ? `${fmtAddr(flatLayoutLoad2.mapStart)}–${fmtAddr(flatLayoutLoad2.mapEnd)} ${flatLayoutLoad2.perms}`
        : '—',
      detail: flatLoad2
        ? `p_offset ${fmtShort(flatLoad2.offset)} · filesz ${fmtShort(flatLoad2.filesz)} / memsz ${fmtShort(flatLoad2.memsz)} · 零填充 ${fmtShort(flatLoad2.zeroFill)}（72 B）`
        : '—',
      note: flatBss
        ? `.bss ${fmtShort(flatBss.addr)} / ${fmtShort(flatBss.size)}（NOBITS）+ 8 B 对齐间隙；memsz 超出 filesz 的部分只在内存中清零`
        : '零填充页只在内存中清零',
      testId: 'overview-output-load2',
    },
    {
      tone: 'bss',
      title: '入口 · 初始栈 · auxv',
      size: `e_entry ${fmtShort(flatFacts.entry)}（${flatFacts.entrySymbol}）`,
      detail: `AT_ENTRY ${fmtAddr(atEntry?.value ?? 0n)} · AT_PHENT ${atPhent?.value.toString(10) ?? '—'} · AT_PHNUM ${atPhnum?.value.toString(10) ?? '—'}`,
      note: `无 PT_INTERP → rip 直接指向主程序；rsp 16 字节对齐并指向 argc=1；AT_PHDR ${atPhdr?.value === 0n ? '0（无 PT_PHDR 且程序头表不在任何 PT_LOAD 内，教学记 0）' : fmtAddr(atPhdr?.value ?? 0n)} · AT_BASE ${atBase?.value === 0n ? '0' : fmtAddr(atBase?.value ?? 0n)}。`,
      testId: 'overview-output-entry',
    },
    {
      tone: 'symbols',
      title: '不进入内存的节',
      size: `${nonAllocCount} 个非 SHF_ALLOC 节`,
      detail: '.symtab / .strtab / .shstrtab / .debug_* / .comment',
      note: '节头表不参与装载；只有带 SHF_ALLOC 的节（.text / .rodata / .data / .bss 等）随 PT_LOAD 进入 VMA。',
      testId: 'overview-output-nonalloc',
    },
    {
      tone: 'dyn',
      title: '真实运行结果',
      size: runSummary(flatFacts),
      detail: `${flatSpec.artifact.path} · ${flatSpec.artifact.size} B · ${flatFacts.typeName} · ${flatFacts.loads.length} 个 PT_LOAD`,
      note: '同一份 tiny.o 经 link_flat.ld 链接；程序头、入口指令字节与运行输出都来自真实产物。',
      testId: 'overview-output-run',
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
        title="先看全貌：内核只看程序头，把 ELF 变成进程"
        description="第 5 章的链接脚本决定了节的地址、文件偏移与 PT_LOAD；进入 execve 后，内核不再读节头，而是按 ELF 头与程序头建立 VMA、初始栈与寄存器，再让 CPU 从 e_entry 取第一条指令。先建立装载器读 / 写 ELF 的地图，再用五个真实 ELF 逐项验证。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GNU binutils {binutilsVersion} · x86-64
          </span>
        }
      />

      <div
        className="mt-5 rounded-2xl border border-code/25 bg-code/5 p-4"
        data-testid="overview-bridge"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-code/35 bg-code/10 px-2 py-0.5 font-mono text-[10px] text-code">
            <Link2 className="h-3 w-3" aria-hidden="true" />
            承接第 5 章
          </span>
          <RealBadge>真实产物 · 程序头 / 节 / e_entry / 入口字节</RealBadge>
          <DemoBadge>教学模拟 · load_bias / 栈 / 页表 / 物理帧 / TLB</DemoBadge>
          <span className="mono-chip">参考实现 · auxv 与页表格式</span>
          <span className="mono-chip">x86-64 · 4 KiB 页 · 4 级分页</span>
          <Link
            to="/ch/05"
            data-testid="overview-ch05-link"
            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-code hover:underline"
          >
            回看第 5 章 · 链接脚本
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="mt-2.5 max-w-4xl text-[12.5px] leading-6 text-muted">
          第 5 章里 <span className="font-mono text-paper/85">tiny_flat</span> 的 3 个{' '}
          <span className="font-mono text-paper/85">PT_LOAD</span> 已就位：
          <span className="font-mono text-paper/85">.text 0x400000 r-xp</span>、
          <span className="font-mono text-paper/85">.rodata 0x401000 r--p</span>、
          <span className="font-mono text-paper/85">.data/.bss 0x402000 rw-p</span>（
          <span className="font-mono text-paper/85">filesz 0x8 / memsz 0x50</span>）。
          <span className="font-mono text-paper/85">execve</span> 接手后，内核读 ELF 头（
          <span className="font-mono text-paper/85">e_type / e_entry / e_phoff / e_phnum</span>）和程序头表，按{' '}
          <span className="font-mono text-paper/85">p_offset / p_vaddr / p_filesz / p_memsz / p_flags / p_align</span>{' '}
          建立 VMA；节头表不参与装载。
        </p>
        <p className="mt-2 max-w-4xl text-[11.5px] leading-5 text-muted">
          本章直接读取 5 个真实 ELF：<span className="font-mono text-paper/80">tiny_flat</span> /{' '}
          <span className="font-mono text-paper/80">tiny_merge</span>（tiny 家族）、{' '}
          <span className="font-mono text-paper/80">hello_pie</span> /{' '}
          <span className="font-mono text-paper/80">hello_nopie</span>（hello 家族）与{' '}
          <span className="font-mono text-paper/80">greet</span>（greet 家族）。程序头、权限、e_entry、节与入口指令字节都来自真实文件与
          readelf / objdump 记录；load_bias、栈与 auxv 地址、页表项、物理帧和 TLB 是页内教学模拟，不执行机器码，也不是内核源码回放。
          <Link
            to="/ch/02?artifact=hello%2Fhello_pie"
            data-testid="overview-ch02-link"
            className="ml-2 font-medium text-code hover:underline"
          >
            在第 2 章文件地图看 hello_pie →
          </Link>
        </p>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            装载流水线：execve 到第一次取指
            <span className="ml-2 text-[11.5px] font-normal text-muted">每一步都落回 ELF 头 / 程序头 / 字节</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">真实命令与复验方式见 09 数据与边界</span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2 xl:grid-cols-5" data-testid="loader-stages">
          {stages.map((stage) => (
            <article
              key={stage.badge}
              className="flex min-w-0 flex-col rounded-xl border border-line/75 bg-ink/45 p-3"
              data-testid={`loader-stage-${stage.badge}`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] ${TONE_CHIPS[stage.tone]}`}>
                  {stage.badge}
                </span>
                <span className="font-mono text-[9.5px] text-muted">{stage.tool}</span>
              </div>
              <h4 className="mt-2 text-[13px] font-semibold text-paper">{stage.name}</h4>
              <p className="mt-1 break-words font-mono text-[10px] leading-4 text-paper/85">{stage.io}</p>
              <p className="mt-1.5 text-[11.5px] leading-5 text-muted">{stage.note}</p>
              <p className="mt-auto break-words pt-2 font-mono text-[9.5px] leading-4 text-code/85">
                ELF：{stage.elf}
              </p>
            </article>
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="overview-read">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            内核装载器读什么？
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            {readItems.map((item, index) => (
              <li key={index} className="flex gap-1.5">
                <span className="text-paper/90">·</span>
                <span className="min-w-0 break-words">{item}</span>
              </li>
            ))}
          </ul>
        </article>
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="overview-write">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            装载过程写什么？
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            {writeItems.map((item, index) => (
              <li key={index} className="flex gap-1.5">
                <span className="text-paper/90">·</span>
                <span className="min-w-0 break-words">{item}</span>
              </li>
            ))}
          </ul>
        </article>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            五个真实 ELF：三种类型，两种入口路径
            <span className="ml-2 text-[11.5px] font-normal text-muted">真实程序头 / 入口字节 / 运行记录</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">默认真实样本：tiny_flat</span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2 xl:grid-cols-3" data-testid="overview-specs">
          {specPairs.map(({ spec, facts }) => (
            <article
              key={spec.id}
              data-testid={`overview-spec-${spec.id}`}
              className="min-w-0 rounded-xl border border-line/75 bg-ink/45 px-3 py-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <FileCode2
                    className={`h-3.5 w-3.5 ${facts.isPie ? 'text-dyn' : facts.isDynamic ? 'text-data' : 'text-code'}`}
                    aria-hidden="true"
                  />
                  <span className="font-mono text-[12px] font-semibold text-paper">{spec.label}</span>
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 font-mono text-[9.5px] ${
                    facts.isPie ? TONE_CHIPS.dyn : facts.isDynamic ? TONE_CHIPS.data : TONE_CHIPS.code
                  }`}
                >
                  {facts.typeName} · {facts.isPie ? 'PIE' : facts.isDynamic ? '动态非 PIE' : '静态'}
                </span>
              </div>
              <p className="mt-1.5 break-words font-mono text-[10.5px] leading-5 text-paper/85">
                {facts.loads.length} 个 PT_LOAD · {facts.interp ? 'PT_INTERP' : '无 PT_INTERP'} · e_entry{' '}
                {fmtShort(facts.entry)}（{facts.entrySymbol}）
              </p>
              <p className="mt-1 break-words font-mono text-[10px] leading-4 text-muted">
                {facts.interp ? `interp ${facts.interp}` : '静态直入 _start'} · 入口 {facts.entryBytes ?? '—'}{' '}
                {facts.entryMnemonic ?? ''}
              </p>
              <p className="mt-1 break-words text-[11.5px] leading-5 text-muted">
                {runSummary(facts)}
                {facts.linkWarning ? ' · 真实 ld 警告：has a LOAD segment with RWX permissions' : ''}
              </p>
            </article>
          ))}
        </div>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            输出落点：tiny_flat 的 VMA 与 ELF 字段
            <span className="ml-2 text-[11.5px] font-normal text-muted">以真实 tiny_flat 为例</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">
            {flatSpec.artifact.path} · {flatSpec.artifact.size} B · e_entry {fmtShort(flatFacts.entry)}
          </span>
        </div>
        <div className="mt-2.5 grid gap-2 md:grid-cols-2" data-testid="overview-output-sections">
          {placementCards.map((item) => (
            <article
              key={item.title}
              data-testid={item.testId}
              className="min-w-0 rounded-xl border border-line/75 bg-ink/45 px-3 py-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <FileCode2 className={`h-3.5 w-3.5 ${TONE_TEXT[item.tone]}`} aria-hidden="true" />
                  <span className={`font-mono text-[12px] font-semibold ${TONE_TEXT[item.tone]}`}>
                    {item.title}
                  </span>
                </span>
                <span
                  className={`rounded-md border px-2 py-0.5 font-mono text-[9.5px] ${TONE_CHIPS[item.tone]}`}
                >
                  {item.size}
                </span>
              </div>
              <p className="mt-1.5 break-words font-mono text-[10.5px] leading-5 text-paper/85">
                {item.detail}
              </p>
              <p className="mt-1 break-words text-[11.5px] leading-5 text-muted">{item.note}</p>
            </article>
          ))}
        </div>
        <p className="mt-3 flex items-start gap-2 rounded-xl border border-line/70 bg-ink/50 px-3.5 py-2.5 text-[12px] leading-6 text-muted">
          <CircleDot className="mt-1 h-3 w-3 shrink-0 text-dyn" aria-hidden="true" />
          <span>
            动态样本多一步：
            {helloFacts && helloSpec ? (
              <>
                <span className="font-mono text-paper/85">{helloSpec.label}</span> 是{' '}
                <span className="font-mono text-paper/85">{helloFacts.typeName}</span> +{' '}
                <span className="font-mono text-paper/85">PT_INTERP</span>{' '}
                <span className="font-mono text-paper/85">{helloFacts.interp ?? '—'}</span>，内核按{' '}
                <span className="font-mono text-paper/85">load_bias + p_vaddr</span> 映射 {helloFacts.loads.length} 个{' '}
                <span className="font-mono text-paper/85">PT_LOAD</span>，再把解释器映射到{' '}
                <span className="font-mono text-paper/85">AT_BASE</span>，先跳到解释器入口；ld.so 完成依赖库装载与重定位（第 7
                章展开）后，才把控制权交给主程序{' '}
                <span className="font-mono text-paper/85">load_bias + {fmtShort(helloFacts.entry)}</span>。
              </>
            ) : (
              'ET_DYN + PT_INTERP 的样本会先加载解释器 ld.so，再交给主程序 e_entry。'
            )}
          </span>
        </p>
        <p className="mt-2 flex items-start gap-2 rounded-xl border border-data/30 bg-data/5 px-3.5 py-2.5 text-[12px] leading-6 text-muted">
          <ShieldAlert className="mt-1 h-4 w-4 shrink-0 text-data" aria-hidden="true" />
          <span>
            <span className="font-mono text-paper/85">tiny_merge</span> 只有一个{' '}
            <span className="font-mono text-paper/85">rwxp</span> 的 PT_LOAD：同一页同时可写与可执行，加载器仍按真实
            p_flags 建 VMA，页表模型也会给出 W+X 的 PTE；这不是教学简化，而是真实 ELF 的权限（对应第 5 章 link_merge.ld 的 RWX
            警告）。
          </span>
        </p>
      </div>
    </section>
  );
}
