import { Link } from 'react-router-dom';
import { ArrowRight, Info, Terminal } from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { buildRealSpecFacts, findRealSection, runSummary } from './loadFacts';
import type { LoaderData } from './useLoaderData';

const fmtShort = (value: bigint | number) => hexPad(value);

export function Chapter06Summary({ data }: { data: LoaderData }) {
  const flatSpec = data.spec;
  const flatFacts = buildRealSpecFacts(flatSpec);
  const flatBss = findRealSection(flatSpec.elf, '.bss');
  const load2 = flatFacts.loads.find((load) => load.index === 2);
  const bssSize = flatBss?.size ?? 0n;
  const alignGap = load2 && load2.zeroFill > bssSize ? load2.zeroFill - bssSize : 0n;
  const nextInstr = flatSpec.loader.nextInstr;
  const commands = flatSpec.command ? [flatSpec.command] : [];

  const chain = [
    {
      tag: 'VALIDATE & BIAS · 校验与偏置',
      tone: 'text-code',
      title: '只读 ELF 头与程序头，决定 load_bias',
      facts: [
        `tiny_flat：${flatFacts.typeName} · load_bias 0 · ${flatFacts.loads.length} 个 PT_LOAD · e_entry ${fmtShort(flatFacts.entry)}（${flatFacts.entrySymbol}）`,
        `e_phoff ${fmtShort(flatFacts.phoff)} · e_phnum ${flatFacts.phnum} · e_phentsize ${flatFacts.phentsize} · 节头表不参与装载`,
      ],
    },
    {
      tag: 'MAP & STACK · 映射与初始栈',
      tone: 'text-data',
      title: '按 PT_LOAD 建 VMA，再建初始栈与 auxv',
      facts: [
        'LOAD[0] 0x400000 r-xp · LOAD[1] 0x401000 r--p · LOAD[2] 0x402000 rw-p（p_memsz 零填充 0x48）',
        flatBss
          ? `.bss ${fmtShort(flatBss.addr)} / ${fmtShort(flatBss.size)}（NOBITS）+ ${alignGap.toString(10)} B 间隙，只在内存中零填充；rsp → argc（16 B 对齐）`
          : 'rsp → argc（16 B 对齐）',
      ],
    },
    {
      tag: 'FETCH & PAGE TABLE · 首取指与页表',
      tone: 'text-rodata',
      title: '第一次取指缺页，补齐页表与 TLB',
      facts: [
        `tiny_flat 入口 ${flatFacts.entryBytes ?? '—'}（${flatFacts.entryMnemonic ?? '—'}）· 缺页 1 次 → 4 个页表页 + 帧 #2（教学模拟）`,
        `同页下一条 ${nextInstr?.bytesHex ?? '—'}（${nextInstr?.mnemonic ?? '—'}）直接命中 TLB`,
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
        eyebrow="03 · Wrap-up"
        title="小结：从 ELF 到进程，内核只看程序头"
        description="读 ELF 头与程序头 → 建 VMA、初始栈与寄存器 → 首取指缺页补齐页表与 TLB，最后把控制权交给 e_entry。"
      />

      <div className="mt-4 grid gap-3 lg:grid-cols-3" data-testid="summary-chain">
        {chain.map((item) => (
          <article
            key={item.tag}
            className="flex min-w-0 flex-col rounded-xl border border-line/80 bg-ink/45 p-3.5"
          >
            <span className={`font-mono text-[10px] font-semibold tracking-wider ${item.tone}`}>
              {item.tag}
            </span>
            <h3 className="mt-1.5 text-[13.5px] font-semibold leading-snug text-paper">
              {item.title}
            </h3>
            <ul className="mt-2 space-y-1 font-mono text-[10px] leading-4 text-paper/85">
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

      <div className="mt-3 grid gap-3 lg:grid-cols-2" data-testid="summary-boundary">
        <article className="rounded-xl border border-line/80 bg-ink/50 p-3.5">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            真实产物与教学模拟的边界
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <RealBadge>真实产物 · 程序头 / 权限 / e_entry / 入口字节</RealBadge>
            <DemoBadge>教学模拟 · load_bias / 栈 / 页表 / 物理帧 / TLB</DemoBadge>
            <span className="mono-chip">参考实现 · auxv 格式</span>
          </div>
          <ul className="mt-2 space-y-1.5 text-[11.5px] leading-5 text-muted">
            <li>
              <span className="text-paper/85">数据来源：</span>ELF
              头、程序头、权限、e_entry、入口字节与运行输出来自真实 tiny_flat 与 readelf / objdump
              记录。
            </li>
            <li>
              <span className="text-paper/85">教学模拟：</span>load_bias、初始栈与 auxv 地址 /
              随机值、页表、物理帧、TLB 与缺页处理为页内确定性算法；浏览器不执行 ELF。
            </li>
            <li>
              <span className="text-paper/85">边界与停点：</span>tiny_flat 无 PT_PHDR，AT_PHDR
              教学记 0；无 PT_GNU_STACK 按 NX 栈显示；本章停在第一次取指，动态链接与 ld.so 交给第 7
              章接手。
            </li>
          </ul>
        </article>

        <article className="rounded-xl border border-line/80 bg-ink/50 p-3.5">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            真实运行与复验
          </p>
          <div
            className="mt-2 rounded-lg border border-line/70 bg-ink/60 px-3 py-2 font-mono text-[10px] leading-5 text-paper/85"
            data-testid="summary-verify"
          >
            <p className="text-muted"># 在示例工程根目录 elf-anim-samples/ 下</p>
            <p>readelf -lW tiny/tiny_flat</p>
            <p>objdump -d -M intel tiny/tiny_flat | sed -n &apos;/&lt;_start&gt;:/,+6p&apos;</p>
            <p>./tiny/tiny_flat</p>
          </div>
          <div className="mt-2 space-y-1 font-mono text-[10px] leading-5 text-muted">
            {flatFacts.runExitCode !== undefined && (
              <p>
                tiny_flat：{runSummary(flatFacts)} · 输出 &quot;{flatFacts.runStdout?.trim()}&quot;
              </p>
            )}
          </div>
          <details
            className="mt-2 rounded-lg border border-line/70 bg-ink/60 px-3 py-2"
            data-testid="build-commands"
          >
            <summary className="cursor-pointer text-[11px] font-medium text-paper/90">
              查看真实构建命令（{commands.length} 条，来自 tiny 样本）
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

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-code/25 bg-code/5 px-4 py-3">
        <p className="max-w-2xl text-[12px] leading-5 text-paper/90">
          本章停在内核把控制权交给 <span className="font-mono">_start</span>；下一章接上动态链接，看{' '}
          <span className="font-mono">ld.so</span> 如何完成依赖装载、重定位与第一次{' '}
          <span className="font-mono">puts</span>。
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
