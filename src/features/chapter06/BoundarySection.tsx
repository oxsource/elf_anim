import { BookOpen, Info, Terminal } from 'lucide-react';
import { Link } from 'react-router-dom';
import { SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import {
  buildRealSpecFacts,
  runSummary,
  type RealSpecFacts,
} from './loadFacts';
import type { LoaderData } from './useLoaderData';

const fmtShort = (value: bigint | number) => hexPad(value);

export function BoundarySection({ data }: { data: LoaderData }) {
  const specPairs = data.specs.map((spec) => ({ spec, facts: buildRealSpecFacts(spec) }));
  const flat = specPairs.find((pair) => pair.spec.id === 'tiny_flat');
  const merge = specPairs.find((pair) => pair.spec.id === 'tiny_merge');
  const helloPie = specPairs.find((pair) => pair.spec.id === 'hello_pie');
  const helloNopie = specPairs.find((pair) => pair.spec.id === 'hello_nopie');
  const greet = specPairs.find((pair) => pair.spec.id === 'greet');
  const commands = data.specs
    .map((spec) => spec.command)
    .filter((command): command is string => Boolean(command));
  const binutilsVersion = data.manifest.baseline.tools.ld?.split(' ').slice(-1)[0] ?? '2.42';

  const rows: Array<{ label: string; value: string }> = [
    {
      label: '真实样本',
      value:
        'tiny_flat / tiny_merge（tiny 家族）、hello_pie / hello_nopie（hello 家族）、greet（greet 家族）——5 个真实 ELF，来自 3 个独立家族。',
    },
    {
      label: '真实产物侧',
      value:
        'ELF 头（e_type / e_entry / e_phoff / e_phnum / e_phentsize）、程序头全部字段与权限、PT_INTERP 字符串、节的 sh_addr / sh_offset / sh_size、入口指令字节（与真实文件偏移逐字节核对）、真实运行输出，都来自固定 Ubuntu 24.04 容器里的 GCC / GNU ld 产物。',
    },
    {
      label: '教学模拟侧',
      value:
        'load_bias（ET_DYN 随机基址与 PRNG）、解释器大小 0x30000 / 入口偏移 0x2a000 / rtld_fini 偏移 0x2b000、初始栈地址与内容、auxv 中的地址 / uid / 随机值、页表页 / 物理帧 / TLB 与缺页处理，都是页内确定性算法；不在浏览器里运行 ELF，也不是内核源码回放。',
    },
    {
      label: '参考实现',
      value:
        'auxv 键值顺序、初始栈布局与 4 级页表位段 / PTE 格式按 Linux x86-64 常见布局简化；真实内核还有 randomize_stack_top、平台字符串、更多 auxv、VMA 合并与按需分页细节。',
    },
    {
      label: '边界细节',
      value:
        'tiny_flat 没有 PT_PHDR 且程序头表不在任何 PT_LOAD 内，教学模型把 AT_PHDR 记为 0（真实内核 auxv 细节更复杂）；tiny_flat / tiny_merge 没有 PT_GNU_STACK，模型按 NX 栈显示（真实内核在部分架构 / 配置下可能按可执行栈处理）；hello_pie / hello_nopie / greet 的 PT_GNU_STACK flags=6 → NX 栈；PT_GNU_RELRO 的只读保护由 ld.so 在重定位后完成（第 7 章）；Linux 装载器不使用 p_paddr。',
    },
    {
      label: '停在哪 / 下一章',
      value:
        '本章停在内核建立 VMA、初始栈、寄存器与第一次取指；动态样本的 ld.so 如何读 PT_DYNAMIC、PLT/GOT、SONAME 与符号版本由第 7 章接手。第 5 章的 tiny_lma（VMA / LMA 分离）不在本章装载样本内，只用于观察链接布局。',
    },
  ];

  const headerSummary = (facts: RealSpecFacts) =>
    `${facts.typeName} · ${facts.loads.length} PT_LOAD · ${
      facts.interp ? 'PT_INTERP' : '无 PT_INTERP'
    } · e_entry ${fmtShort(facts.entry)}`;

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="数据与边界：真实产物、教学模拟与复验命令"
      data-testid="load-boundary"
    >
      <SectionHeading
        eyebrow="09 · 数据与边界"
        title="真实产物、教学模拟与复验命令"
        description="程序头、权限、e_entry、PT_INTERP、节与入口指令字节都来自真实 ELF 与 readelf / objdump 记录；load_bias、初始栈、页表、物理帧与 TLB 是页内教学模拟。下面把来源、边界与复验方式一次说清。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GNU binutils {binutilsVersion} · 5 个真实 ELF
          </span>
        }
      />

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="boundary-truth">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <Info className="h-3.5 w-3.5" aria-hidden="true" />
            真实产物与教学模拟的边界
          </p>
          <ul className="mt-2 space-y-1.5 text-[12px] leading-6 text-muted">
            {rows.map((row) => (
              <li key={row.label} className="flex gap-1.5">
                <span className="text-paper/90">·</span>
                <span className="min-w-0 break-words">
                  <span className="font-mono text-[10.5px] text-paper/85">{row.label}：</span>
                  {row.value}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-3 border-t border-line/50 pt-2.5 text-[12px] leading-6 text-muted">
            直接回看相关章节：
            <Link
              to="/ch/05"
              data-testid="boundary-ch05-link"
              className="ml-1 font-medium text-code hover:underline"
            >
              第 5 章链接脚本 →
            </Link>
            <Link
              to="/ch/02?artifact=hello%2Fhello_pie"
              data-testid="boundary-ch02-link"
              className="ml-3 font-medium text-code hover:underline"
            >
              第 2 章文件地图 · hello_pie →
            </Link>
          </p>
        </article>

        <article className="rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="boundary-verify">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <Terminal className="h-3.5 w-3.5" aria-hidden="true" />
            怎么自己复验
          </p>
          <div className="mt-2 rounded-xl border border-line/70 bg-ink/60 px-3 py-2.5 font-mono text-[10.5px] leading-5 text-paper/85">
            <p className="text-muted"># 在示例工程根目录 elf-anim-samples/ 下</p>
            <p className="mt-1 break-all">readelf -lW tiny/tiny_flat</p>
            <p className="break-all">readelf -lW hello/hello_pie</p>
            <p className="break-all">readelf -h hello/hello_pie</p>
            <p className="break-all">
              objdump -d -M intel hello/hello_pie | sed -n &apos;/&lt;_start&gt;:/,+6p&apos;
            </p>
            <p className="break-all">./tiny/tiny_flat</p>
            <p className="break-all">./hello/hello_pie</p>
            <p className="break-all text-muted"># 运行时可在另一个终端查看 /proc/&lt;pid&gt;/maps</p>
          </div>

          <div
            className="mt-3 rounded-xl border border-line/70 bg-ink/60 px-3 py-2.5 text-[11.5px] leading-5 text-muted"
            data-testid="boundary-runs"
          >
            <p className="font-mono text-[10px] tracking-wider text-paper/85">真实运行结果</p>
            <div className="mt-1.5 space-y-1">
              {specPairs.map(({ spec, facts }) => (
                <div key={spec.id} className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span className="rounded border border-line bg-ink/50 px-1.5 py-0.5 font-mono text-[10px] text-paper/85">
                    {spec.label}
                  </span>
                  <span className="min-w-0 break-words font-mono text-[10px] text-muted">
                    {runSummary(facts)}
                  </span>
                </div>
              ))}
            </div>
            <p className="mt-1.5">
              tiny_flat / tiny_merge 直接输出 <span className="font-mono text-paper/85">hello from tiny</span>；
              hello_pie / hello_nopie 输出 <span className="font-mono text-paper/85">Hello from ELF!</span>；greet 输出{' '}
              <span className="font-mono text-paper/85">Hello, ELF! (from libgreet.so.1)</span> 与{' '}
              <span className="font-mono text-paper/85">greet_version=12</span>。
            </p>
          </div>

          <div
            className="mt-3 space-y-2 text-[11.5px] leading-5 text-muted"
            data-testid="boundary-scenarios"
          >
            <p className="font-mono text-[10px] tracking-wider text-paper/85">真实 ld 警告（构建时记录）</p>
            {merge?.facts.linkWarning ? (
              <div className="rounded-lg border border-data/25 bg-data/5 px-2.5 py-2">
                <p className="font-mono text-[10.5px] text-data">
                  tiny_merge · 1 个 RWX PT_LOAD（p_flags=7）
                </p>
                <code className="mt-1 block break-all whitespace-pre-wrap font-mono text-[9.5px] text-muted">
                  {merge.facts.linkWarning}
                </code>
              </div>
            ) : (
              <p>tiny_merge 的真实 ld 警告未记录。</p>
            )}
          </div>
        </article>
      </div>

      <div className="mt-4 rounded-2xl border border-line/80 bg-ink/50 p-4" data-testid="boundary-real-facts">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13px] font-semibold text-paper">
            5 个真实 ELF 的装载事实
            <span className="ml-2 text-[11.5px] font-normal text-muted">readelf / objdump 与运行记录</span>
          </h3>
          <span className="font-mono text-[10px] text-muted">
            tiny_flat / tiny_merge / hello_pie / hello_nopie / greet
          </span>
        </div>
        <div className="mt-2.5 overflow-x-auto rounded-xl border border-line/70">
          <table className="w-full min-w-[820px] border-collapse text-left font-mono text-[10.5px]">
            <thead className="bg-surface-2/70 text-[9.5px] uppercase tracking-wider text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">样本</th>
                <th className="px-3 py-2 font-medium">类型</th>
                <th className="px-3 py-2 font-medium">PT_LOAD</th>
                <th className="px-3 py-2 font-medium">PT_INTERP</th>
                <th className="px-3 py-2 font-medium">e_entry</th>
                <th className="px-3 py-2 font-medium">入口字节</th>
                <th className="px-3 py-2 font-medium">运行</th>
              </tr>
            </thead>
            <tbody>
              {specPairs.map(({ spec, facts }) => (
                <tr key={spec.id} className="border-t border-line/40 align-top">
                  <td className="px-3 py-1.5 text-paper/90">{spec.label}</td>
                  <td className="px-3 py-1.5 text-muted">{facts.typeName}</td>
                  <td className="px-3 py-1.5 text-code">{facts.loads.length}</td>
                  <td className="px-3 py-1.5 break-all text-muted">{facts.interp ?? '—'}</td>
                  <td className="px-3 py-1.5 text-paper/85">
                    {fmtShort(facts.entry)}（{facts.entrySymbol}）
                  </td>
                  <td className="px-3 py-1.5 text-muted">
                    {facts.entryBytes ?? '—'} {facts.entryMnemonic ?? ''}
                  </td>
                  <td className="px-3 py-1.5 text-muted">
                    {facts.runExitCode !== undefined ? `退出码 ${facts.runExitCode}` : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-[11.5px] leading-5 text-muted">
          每行都可用上面的 readelf / objdump 命令复验；入口字节已由测试对照真实文件偏移逐字节核对。
          {flat && merge && helloPie && helloNopie && greet
            ? ` tiny_flat：${headerSummary(flat.facts)}；hello_pie：${headerSummary(helloPie.facts)}。`
            : ''}
        </p>
      </div>

      <details className="mt-4 rounded-2xl border border-line/80 bg-ink/50 px-4 py-3" data-testid="build-commands">
        <summary className="cursor-pointer text-[12px] font-medium text-paper/90">
          查看真实构建命令（{commands.length} 条，来自 tiny / hello / greet 样本）
        </summary>
        <ol className="mt-3 space-y-2">
          {commands.map((command, index) => (
            <li
              key={command}
              className="flex gap-2 rounded-lg border border-line/60 bg-ink/60 px-3 py-2 font-mono text-[10.5px] leading-5 text-paper/85"
            >
              <span className="shrink-0 select-none text-muted">{index + 1}.</span>
              <code className="min-w-0 break-all whitespace-pre-wrap">{command}</code>
            </li>
          ))}
        </ol>
        <p className="mt-2.5 text-[11.5px] leading-5 text-muted">
          构建在固定 Ubuntu 24.04 容器里完成，命令中的 <span className="font-mono text-paper/80">public/samples/</span>{' '}
          对应示例包根目录；<span className="font-mono text-paper/80">-ffile-prefix-map=&lt;repo&gt;=.</span>{' '}
          用于规范化调试信息路径。greet 的链接依赖同目录的 libgreet.so.1（构建命令与 SONAME / 版本脚本见第 7 章）。
        </p>
      </details>
    </section>
  );
}
