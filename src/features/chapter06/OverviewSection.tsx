import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, CircleDot, FileCode2, Link2 } from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { buildLoaderLayout } from './loaderModel';
import { buildRealSpecFacts, findRealSection, runSummary } from './loadFacts';
import type { LoaderData } from './useLoaderData';

const fmtAddr = (value: bigint | number) => hexPad(value, 12);
const fmtShort = (value: bigint | number) => hexPad(value);

export function OverviewSection({ data }: { data: LoaderData }) {
  const flatSpec = data.specs.find((spec) => spec.id === 'tiny_flat') ?? data.specs[0];
  const pieSpec = data.specs.find((spec) => spec.id === 'hello_pie');
  const flatFacts = buildRealSpecFacts(flatSpec);
  const pieFacts = pieSpec ? buildRealSpecFacts(pieSpec) : undefined;
  const flatLayout = buildLoaderLayout(flatSpec.loader, { aslr: false, seed: 1 });
  const flatBss = findRealSection(flatSpec.elf, '.bss');
  const flatLoad2 = flatFacts.loads.find((load) => load.index === 2);
  const bssSize = flatBss?.size ?? 0n;
  const alignGap = flatLoad2 && flatLoad2.zeroFill > bssSize ? flatLoad2.zeroFill - bssSize : 0n;
  const binutilsVersion = data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42';
  const nonAllocCount = flatLayout.sections.filter((section) => !section.alloc).length;

  const stages: Array<{
    badge: string;
    name: string;
    tool: string;
    io: string;
    note: string;
    elf: string;
    tone: string;
  }> = [
    {
      badge: '第 1 步',
      name: '校验 ELF 头与程序头表',
      tool: 'execve（内核）',
      io: 'e_phoff / e_phnum → PT_LOAD / PT_INTERP',
      note: '读魔数、ELF64 小端、EM_X86_64 与 e_type，数出 PT_LOAD 与其他程序头。此时还没有任何用户 VMA。',
      elf: 'e_type · e_entry · e_phoff · e_phnum · e_phentsize',
      tone: 'border-code/35 bg-code/10 text-code',
    },
    {
      badge: '第 2 步',
      name: '决定装载偏置 load_bias',
      tool: 'execve（内核）',
      io: 'e_type → load_bias',
      note: 'ET_EXEC 的 load_bias = 0；ET_DYN（PIE）运行时地址 = load_bias + p_vaddr。ASLR 随机化 PIE 基址、解释器、栈与 vDSO（教学模拟）。',
      elf: 'e_type · p_vaddr · 教学模拟 load_bias',
      tone: 'border-data/35 bg-data/10 text-data',
    },
    {
      badge: '第 3 步',
      name: '逐 PT_LOAD 建立 VMA',
      tool: 'execve（内核）',
      io: 'p_offset / p_vaddr / p_filesz / p_memsz / p_flags → VMA',
      note: '文件页按 p_offset 与 p_filesz 映射；p_memsz 超出 p_filesz 的部分零填充（.bss + 对齐间隙），权限来自 p_flags。',
      elf: 'PT_LOAD 全部字段 · p_align',
      tone: 'border-rodata/35 bg-rodata/10 text-rodata',
    },
    {
      badge: '第 4 步',
      name: 'PT_INTERP、初始栈与 auxv',
      tool: 'execve（内核）',
      io: 'PT_INTERP / e_entry → 寄存器 · argc / argv / envp / auxv',
      note: '有 PT_INTERP 时先映射 ld.so 并跳到解释器入口；建立 2 页初始栈，写入 argc / argv / envp / auxv 与字符串，并设置 rip / rsp / rdx。',
      elf: 'PT_INTERP · e_entry · e_phnum · e_phentsize',
      tone: 'border-dyn/35 bg-dyn/10 text-dyn',
    },
    {
      badge: '第 5 步',
      name: '第一次取指：缺页与 TLB',
      tool: 'CPU + 内核缺页处理',
      io: 'e_entry → 4 级页表 → 物理帧 → TLB',
      note: '首次取指 TLB 未命中，页表项缺失触发缺页；内核补齐页表、分配物理帧并写 PTE，重试取指回填 TLB，同页下一条指令直接命中。',
      elf: 'e_entry 所在页 · 入口指令真实字节',
      tone: 'border-bss/45 bg-bss/10 text-bss',
    },
  ];

  const readItems = [
    'ELF 头：e_type / e_entry / e_phoff / e_phnum / e_phentsize。',
    '程序头表：PT_LOAD 的 p_offset / p_vaddr / p_filesz / p_memsz / p_flags / p_align、PT_INTERP 路径与 PT_GNU_STACK 等。',
    'PT_LOAD 指向的真实文件页字节：如 tiny_flat 的 .text 与入口指令 48 c7 c0 01 00 00 00。',
    '不读节头表：.symtab / .strtab / .debug_* / .shstrtab 只供链接器与调试器使用，不进入内存。',
  ];

  const writeItems = [
    '每个 PT_LOAD 的 VMA：地址范围、权限（r-xp / r--p / rw-p）与文件偏移；对应 /proc/<pid>/maps 的一行。',
    '物理帧、页表项与 TLB（教学模拟）：首次取指时补齐 PML4 → PDPT → PD → PT，写入 Present / User / Writable / NX。',
    '初始栈：argc / argv / envp / auxv 与字符串；AT_ENTRY / AT_PHDR 等条目逐项标注来源。',
    'CPU 寄存器：rip（e_entry 或解释器入口）、rsp（指向 argc，16 字节对齐）、rdx（静态 0，动态示意 rtld_fini）。',
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="总览：内核如何按程序头把 ELF 装载成进程"
      data-testid="load-overview"
    >
      <SectionHeading
        eyebrow="01 · Overview"
        title="先看全貌：内核只看程序头，把 tiny_flat 装载成进程"
        description="第 5 章用 link_flat.ld 为 tiny_flat 写好 3 个 PT_LOAD；进入 execve 后，内核不再读节头，而是按 ELF 头与程序头建立 VMA、初始栈与寄存器，再让 CPU 从 e_entry 取第一条指令。本章以 tiny_flat 为主路径，hello_pie 作为动态对照。"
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
          <span className="font-mono text-paper/85">execve</span> 接手后只读 ELF 头与程序头表，按
          p_offset / p_vaddr / p_filesz / p_memsz / p_flags / p_align 建立
          VMA；节头表不参与装载。动态对照 <span className="font-mono text-paper/85">hello_pie</span>{' '}
          还带 <span className="font-mono text-paper/85">PT_INTERP</span>。
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Link
            to="/ch/02"
            data-testid="overview-ch02-link"
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-code hover:underline"
          >
            在第 2 章文件地图复习节、段与符号
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
          <span className="text-[11px] leading-5 text-muted">
            全章使用 2 个真实 ELF：tiny_flat（静态主路径）与 hello_pie（动态对照），不重新链接
            calc。
          </span>
        </div>
      </div>

      <div className="mt-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">
            装载流水线：execve 到第一次取指
            <span className="ml-2 text-[11.5px] font-normal text-muted">
              每一步都落回 ELF 头 / 程序头 / 字节
            </span>
          </h3>
          <span className="font-mono text-[10px] text-muted">02 用真实样本逐步演示</span>
        </div>
        <div
          className="mt-2.5 grid gap-2 md:grid-cols-2 xl:grid-cols-5"
          data-testid="loader-stages"
        >
          {stages.map((stage) => (
            <article
              key={stage.badge}
              className="flex min-w-0 flex-col rounded-xl border border-line/75 bg-ink/45 p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span
                  className={`rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] ${stage.tone}`}
                >
                  {stage.badge}
                </span>
                <span className="font-mono text-[9.5px] text-muted">{stage.tool}</span>
              </div>
              <h4 className="mt-2 text-[13px] font-semibold text-paper">{stage.name}</h4>
              <p className="mt-1 break-words font-mono text-[10px] leading-4 text-paper/85">
                {stage.io}
              </p>
              <p className="mt-1.5 text-[11.5px] leading-5 text-muted">{stage.note}</p>
              <p className="mt-auto break-words pt-2 font-mono text-[9.5px] leading-4 text-code/85">
                ELF：{stage.elf}
              </p>
            </article>
          ))}
        </div>
      </div>

      <div className="mt-5 grid gap-3 lg:grid-cols-2">
        <article
          className="rounded-2xl border border-line/80 bg-ink/50 p-4"
          data-testid="overview-read"
        >
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            内核装载器读什么？
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            {readItems.map((item) => (
              <li key={item} className="flex gap-1.5">
                <span className="text-paper/90">·</span>
                <span className="min-w-0 break-words">{item}</span>
              </li>
            ))}
          </ul>
        </article>
        <article
          className="rounded-2xl border border-line/80 bg-ink/50 p-4"
          data-testid="overview-write"
        >
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            装载过程写什么？
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            {writeItems.map((item) => (
              <li key={item} className="flex gap-1.5">
                <span className="text-paper/90">·</span>
                <span className="min-w-0 break-words">{item}</span>
              </li>
            ))}
          </ul>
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

        <div className="mt-2 overflow-x-auto rounded-lg border border-line/60">
          <table
            className="w-full min-w-[680px] border-collapse text-left font-mono text-[10px]"
            data-testid="overview-flat-loads"
          >
            <thead className="bg-surface-2/70 text-[9px] uppercase tracking-wider text-muted">
              <tr>
                <th className="px-2.5 py-2 font-medium">PT_LOAD</th>
                <th className="px-2.5 py-2 font-medium">p_offset</th>
                <th className="px-2.5 py-2 font-medium">p_vaddr</th>
                <th className="px-2.5 py-2 font-medium">p_filesz</th>
                <th className="px-2.5 py-2 font-medium">p_memsz</th>
                <th className="px-2.5 py-2 font-medium">权限</th>
                <th className="px-2.5 py-2 font-medium">运行时 VMA</th>
              </tr>
            </thead>
            <tbody>
              {flatLayout.loads.map((load) => (
                <tr
                  key={load.index}
                  data-testid={`overview-load-${load.index}`}
                  className="border-t border-line/35"
                >
                  <td className="px-2.5 py-1.5 text-code">LOAD[{load.index}]</td>
                  <td className="px-2.5 py-1.5 text-paper/85">{hexPad(load.offset)}</td>
                  <td className="px-2.5 py-1.5 text-paper/85">{hexPad(load.vaddr)}</td>
                  <td className="px-2.5 py-1.5 text-paper/85">{hexPad(load.filesz)}</td>
                  <td className="px-2.5 py-1.5 text-paper/85">{hexPad(load.memsz)}</td>
                  <td
                    className={
                      load.perms.includes('x')
                        ? 'px-2.5 py-1.5 text-code'
                        : load.perms.includes('w')
                          ? 'px-2.5 py-1.5 text-data'
                          : 'px-2.5 py-1.5 text-rodata'
                    }
                  >
                    {load.perms}
                  </td>
                  <td className="px-2.5 py-1.5 text-paper/85">
                    {fmtAddr(load.mapStart)}–{fmtAddr(load.mapEnd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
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
            {nonAllocCount} 个非 SHF_ALLOC 节不进入内存 · {runSummary(flatFacts)}
          </span>
        </div>
        <p className="mt-2 text-[11.5px] leading-5 text-muted">
          LOAD[0] 的{' '}
          <span className="font-mono text-paper/80">
            {hexPad(flatFacts.loads.find((load) => load.index === 0)?.filesz ?? 0n)}
          </span>{' '}
          B 是 <span className="font-mono text-paper/80">.text</span> 代码；LOAD[1] 的{' '}
          <span className="font-mono text-paper/80">
            {hexPad(flatFacts.loads.find((load) => load.index === 1)?.filesz ?? 0n)}
          </span>{' '}
          B 是 <span className="font-mono text-paper/80">.rodata</span> 字符串；LOAD[2] 的 p_filesz{' '}
          <span className="font-mono text-paper/80">
            {hexPad(flatFacts.loads.find((load) => load.index === 2)?.filesz ?? 0n)}
          </span>{' '}
          只覆盖 <span className="font-mono text-paper/80">.data</span>，p_memsz{' '}
          <span className="font-mono text-paper/80">
            {hexPad(flatFacts.loads.find((load) => load.index === 2)?.memsz ?? 0n)}
          </span>{' '}
          多出的零填充包含 {bssSize.toString(10)} B .bss 与 {alignGap.toString(10)} B
          对齐间隙，不占文件字节。
        </p>
      </div>

      {pieSpec && pieFacts && (
        <div
          className="mt-4 rounded-xl border border-dyn/30 bg-dyn/5 px-3.5 py-3"
          data-testid="overview-dynamic"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-dyn">
              <CircleDot className="h-3 w-3" aria-hidden="true" />
              动态对照 · hello_pie（PIE / ET_DYN + PT_INTERP）
            </p>
            <Link
              to="/ch/02?artifact=hello%2Fhello_pie"
              data-testid="overview-hello-link"
              className="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-dyn hover:underline"
            >
              第 2 章看 hello_pie 文件地图
              <ArrowRight className="h-3 w-3" aria-hidden="true" />
            </Link>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[10px] leading-5">
            <span className="rounded-md border border-dyn/35 bg-dyn/10 px-2 py-0.5 text-dyn">
              {pieFacts.typeName} · {pieFacts.loads.length} 个 PT_LOAD · DF_1_PIE
            </span>
            <span className="rounded-md border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
              PT_INTERP {pieFacts.interp ?? '—'}
            </span>
            <span className="rounded-md border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
              e_entry {fmtShort(pieFacts.entry)}（{pieFacts.entrySymbol}）· 入口{' '}
              {pieFacts.entryBytes ?? '—'}（{pieFacts.entryMnemonic ?? '—'}）
            </span>
            <span className="rounded-md border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
              {runSummary(pieFacts)}
            </span>
          </div>
          <p className="mt-2 text-[11.5px] leading-5 text-muted">
            同一份源码的 PIE 变体：内核先按{' '}
            <span className="font-mono text-paper/80">load_bias + p_vaddr</span> 映射{' '}
            {pieFacts.loads.length} 个 PT_LOAD，再把解释器映射到 AT_BASE，先跳到 ld.so 入口；ld.so
            完成依赖库装载与重定位（第 7 章展开）后，把控制权交给主程序{' '}
            <span className="font-mono text-paper/80">load_bias + {fmtShort(pieFacts.entry)}</span>
            。02 可切换到 hello_pie 观察 14 步时间线与 ASLR。
          </p>
        </div>
      )}
    </section>
  );
}
