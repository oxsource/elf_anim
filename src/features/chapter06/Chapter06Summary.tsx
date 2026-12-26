import { Link } from 'react-router-dom';
import { ArrowRight, Info, Layers, Terminal } from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { buildLoaderLayout } from './loaderModel';
import { buildRealSpecFacts, findRealSection, runSummary } from './loadFacts';
import type { LoaderData } from './useLoaderData';

const fmtAddr = (value: bigint | number) => hexPad(value, 12);
const fmtShort = (value: bigint | number) => hexPad(value);

export function Chapter06Summary({ data }: { data: LoaderData }) {
  const flatSpec = data.specs.find((spec) => spec.id === 'tiny_flat') ?? data.specs[0];
  const pieSpec = data.specs.find((spec) => spec.id === 'hello_pie');
  const flatFacts = buildRealSpecFacts(flatSpec);
  const pieFacts = pieSpec ? buildRealSpecFacts(pieSpec) : undefined;
  const flatLayout = buildLoaderLayout(flatSpec.loader, { aslr: false, seed: 1 });
  const flatBss = findRealSection(flatSpec.elf, '.bss');
  const atEntry = flatLayout.auxv.find((entry) => entry.name === 'AT_ENTRY');
  const atPhent = flatLayout.auxv.find((entry) => entry.name === 'AT_PHENT');
  const atPhnum = flatLayout.auxv.find((entry) => entry.name === 'AT_PHNUM');
  const atPhdr = flatLayout.auxv.find((entry) => entry.name === 'AT_PHDR');
  const flatNextInstr = flatLayout.entry.nextInstr;
  const load0 = flatFacts.loads.find((load) => load.index === 0);
  const load1 = flatFacts.loads.find((load) => load.index === 1);
  const load2 = flatFacts.loads.find((load) => load.index === 2);
  const bssSize = flatBss?.size ?? 0n;
  const alignGap = load2 && load2.zeroFill > bssSize ? load2.zeroFill - bssSize : 0n;
  const commands = data.specs
    .map((spec) => spec.command)
    .filter((command): command is string => Boolean(command));

  const chain = [
    {
      tag: 'VALIDATE & BIAS · 校验与偏置',
      tone: 'text-code',
      title: '内核先读 ELF 头与程序头表，再决定 load_bias',
      body: 'execve 校验魔数、ELF64 小端、EM_X86_64 与 e_type，读取 e_phoff / e_phnum 数出 PT_LOAD 与 PT_INTERP。ET_EXEC 的 load_bias = 0；ET_DYN（PIE）运行时地址 = load_bias + p_vaddr，load_bias 是页内教学模拟。',
      facts: [
        `tiny_flat：${flatFacts.typeName} · load_bias 0 · ${flatFacts.loads.length} 个 PT_LOAD · 无 PT_INTERP · e_entry ${fmtShort(flatFacts.entry)}（${flatFacts.entrySymbol}）`,
        pieFacts
          ? `hello_pie：${pieFacts.typeName} · DF_1_PIE · ${pieFacts.loads.length} 个 PT_LOAD + PT_INTERP ${pieFacts.interp ?? '—'} · 真实 e_entry ${fmtShort(pieFacts.entry)}`
          : 'hello_pie：ET_DYN + PT_INTERP',
        `e_phoff ${fmtShort(flatFacts.phoff)} · e_phnum ${flatFacts.phnum} · e_phentsize ${flatFacts.phentsize} · 节头表不参与装载`,
      ],
    },
    {
      tag: 'MAP & STACK · 映射与初始栈',
      tone: 'text-data',
      title: '逐 PT_LOAD 建 VMA，再建立初始栈与 auxv',
      body: '文件页按 p_offset / p_filesz 映射，p_memsz 超出 p_filesz 的部分零填充；p_vaddr ≡ p_offset (mod p_align)。内核创建 2 页初始栈写入 argc / argv / envp / auxv 与字符串，rsp 16 字节对齐指向 argc；无 PT_INTERP 时直接跳到主程序 e_entry。',
      facts: [
        load0 && load1 && load2
          ? `tiny_flat：LOAD[0] ${fmtShort(load0.vaddr)} ${load0.perms} · LOAD[1] ${fmtShort(load1.vaddr)} ${load1.perms} · LOAD[2] ${fmtShort(load2.vaddr)} ${load2.perms}（filesz ${fmtShort(load2.filesz)} / memsz ${fmtShort(load2.memsz)}，零填充 ${fmtShort(load2.zeroFill)}）`
          : 'tiny_flat：3 个 PT_LOAD',
        flatBss
          ? `.bss ${fmtShort(flatBss.addr)} / ${fmtShort(flatBss.size)}（NOBITS）+ ${alignGap.toString(10)} B 对齐间隙，只在内存中清零`
          : '.bss 只在内存中零填充',
        `AT_ENTRY ${fmtAddr(atEntry?.value ?? 0n)} · AT_PHENT ${atPhent?.value.toString(10) ?? '—'} · AT_PHNUM ${atPhnum?.value.toString(10) ?? '—'} · AT_PHDR ${fmtAddr(atPhdr?.value ?? 0n)}（无 PT_PHDR 且未映射，教学记 0）`,
      ],
    },
    {
      tag: 'FETCH & PAGE TABLE · 首取指与页表',
      tone: 'text-rodata',
      title: '第一次取指触发缺页，补齐页表与 TLB',
      body: '映射 VMA 后还没有入口页的 PTE。第一次取指 TLB 未命中 → 4 级页表缺失（P=0）→ 缺页处理补齐 PML4 / PDPT / PD / PT、分配物理帧并写 PTE → 重试取指回填 TLB → 同页下一条指令命中。动态样本先跳到 ld.so 入口，再由 ld.so 交接给主程序 e_entry。',
      facts: [
        `tiny_flat 入口指令：${flatFacts.entryBytes ?? '—'}（${flatFacts.entryMnemonic ?? '—'}）· 缺页 1 次 → 4 个页表页 + 帧 #2（教学模拟）`,
        `TLB 回填后同页下一条指令 ${flatNextInstr?.bytesHex ?? '—'}（${flatNextInstr?.mnemonic ?? '—'}）直接命中，不访问页表`,
        pieFacts
          ? `hello_pie：${pieFacts.entryBytes ?? '—'}（${pieFacts.entryMnemonic ?? '—'}）· 先到 ${pieFacts.interp ?? 'ld.so'} 入口，再交接 load_bias + ${fmtShort(pieFacts.entry)}`
          : 'hello_pie：load_bias + 0x1060',
      ],
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：内核按程序头把 ELF 装载成进程"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="05 · Wrap-up"
        title="小结：从 ELF 到进程，内核只看程序头"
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

      <div className="mt-4 grid gap-3 lg:grid-cols-2" data-testid="summary-boundary">
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            真实产物与教学模拟的边界
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <RealBadge>真实产物 · 程序头 / 权限 / e_entry / 入口字节</RealBadge>
            <DemoBadge>教学模拟 · load_bias / 栈 / 页表 / 物理帧 / TLB</DemoBadge>
            <span className="mono-chip">参考实现 · auxv 格式</span>
          </div>
          <ul className="mt-2.5 space-y-1.5 text-[11.5px] leading-5 text-muted">
            <li>
              <span className="text-paper/85">数据来源：</span>tiny_flat / hello_pie 的 ELF
              头、程序头、权限、节、PT_INTERP 字符串、e_entry 与入口指令字节来自固定 Ubuntu 24.04
              容器内的真实产物与 readelf / objdump 记录；run 输出也来自真实执行记录。
            </li>
            <li>
              <span className="text-paper/85">教学简化：</span>load_bias、解释器大小 0x30000 /
              入口偏移 0x2a000、初始栈地址与内容、auxv 中的地址 / uid / 随机值、页表页 / 物理帧 /
              TLB 与缺页处理都是页内确定性算法；浏览器不执行 ELF，也不复刻内核源码。
            </li>
            <li>
              <span className="text-paper/85">边界细节：</span>tiny_flat 没有 PT_PHDR
              且程序头表不在任何 PT_LOAD 内，AT_PHDR 教学记 0；tiny_flat 没有 PT_GNU_STACK，模型按
              NX 栈显示；hello_pie 的 PT_GNU_RELRO 由 ld.so 在重定位后保护（第 7 章）；Linux
              装载器不使用 p_paddr。
            </li>
            <li>
              <span className="text-paper/85">停在哪 / 下一章：</span>本章停在内核建立
              VMA、初始栈、寄存器与第一次取指；动态样本的 ld.so 如何读 PT_DYNAMIC、PLT/GOT、SONAME
              与符号版本由第 7 章接手。
            </li>
          </ul>
        </article>

        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            真实运行结果与复验命令
          </p>
          <div
            className="mt-2 rounded-xl border border-line/70 bg-ink/60 px-3 py-2.5 font-mono text-[10px] leading-5 text-paper/85"
            data-testid="summary-verify"
          >
            <p className="text-muted"># 在示例工程根目录 elf-anim-samples/ 下</p>
            <p>readelf -lW tiny/tiny_flat</p>
            <p>readelf -lW hello/hello_pie</p>
            <p>readelf -h hello/hello_pie</p>
            <p>objdump -d -M intel hello/hello_pie | sed -n &apos;/&lt;_start&gt;:/,+6p&apos;</p>
            <p>./tiny/tiny_flat</p>
            <p>./hello/hello_pie</p>
          </div>
          <div className="mt-2 space-y-1 font-mono text-[10px] leading-5 text-muted">
            {flatFacts.runExitCode !== undefined && (
              <p>
                tiny_flat：{runSummary(flatFacts)} · 输出 &quot;{flatFacts.runStdout?.trim()}&quot;
              </p>
            )}
            {pieFacts?.runExitCode !== undefined && (
              <p>
                hello_pie：{runSummary(pieFacts)} · 输出 &quot;{pieFacts.runStdout?.trim()}&quot;
              </p>
            )}
          </div>
          <details
            className="mt-2.5 rounded-xl border border-line/70 bg-ink/60 px-3 py-2"
            data-testid="build-commands"
          >
            <summary className="cursor-pointer text-[11px] font-medium text-paper/90">
              查看真实构建命令（{commands.length} 条，来自 tiny / hello 样本）
            </summary>
            <ol className="mt-2 space-y-1.5">
              {commands.map((command, index) => (
                <li
                  key={command}
                  className="flex gap-2 rounded-lg border border-line/60 bg-ink/60 px-2.5 py-1.5 font-mono text-[10px] leading-5 text-paper/85"
                >
                  <span className="shrink-0 select-none text-muted">{index + 1}.</span>
                  <code className="min-w-0 break-all whitespace-pre-wrap">{command}</code>
                </li>
              ))}
            </ol>
          </details>
        </article>
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-code/25 bg-code/5 px-4 py-3.5">
        <p className="max-w-2xl text-[12.5px] leading-6 text-paper/90">
          到这里，静态 <span className="font-mono">tiny_flat</span> 已经能由内核直接跳到{' '}
          <span className="font-mono">_start</span> 运行；动态{' '}
          <span className="font-mono">hello_pie</span> 在交给主程序前，还要由{' '}
          <span className="font-mono">ld.so</span> 读取{' '}
          <span className="font-mono">PT_DYNAMIC</span>、完成依赖库装载与重定位。下一章：动态链接 ·
          第一次调用 puts 与 SONAME 链。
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
