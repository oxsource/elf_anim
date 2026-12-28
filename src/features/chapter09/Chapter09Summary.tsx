import { Link } from 'react-router-dom';
import { ArrowRight, Info, Terminal } from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { toSamplePackagePath } from '../../data/samples';
import { buildOverviewSummary } from './overviewModel';
import type { SecData } from './useSecData';

export function Chapter09Summary({ data }: { data: SecData }) {
  const summary = buildOverviewSummary(data);
  const { hardening, strip, family } = summary;
  const report = data.reports[0];
  const checks = report?.checks ?? [];
  const checkSummary = (id: string) => checks.find((check) => check.id === id)?.summary ?? '—';
  const debuglink = strip.debuglink;
  const debuglinkVariant = strip.debuglinkVariant;
  const debugFile = data.stripLab.debugFile;
  const card = data.familyCards.find((candidate) => candidate.id === 'runtime') ?? data.familyCards[0];
  const archiveMembers = family.archiveMembers.join(' / ') || '—';
  const buildCommands = data.manifest.samples
    .find((sample) => sample.id === 'runtime')
    ?.build.commands.filter((command) => /strip|objcopy|debuglink/.test(command)) ?? [];

  const chain = [
    {
      tag: 'HARDENING · 字段 → 徽章',
      tone: 'text-code',
      title: '加固徽章不是评分，是一条可回查的字段证据链',
      facts: [
        `${hardening.total} 个真实产物 × ${hardening.checks} 项检查：通过 ${hardening.pass} / 注意 ${hardening.warn} / 信息 ${hardening.info}`,
        `${report?.label ?? 'greet_lazy'}：${checkSummary('relro')} · ${checkSummary('pie')}`,
        checkSummary('canary') + ' · ' + checkSummary('fortify'),
      ],
    },
    {
      tag: 'STRIP · 删符号，不删 dynsym',
      tone: 'text-data',
      title: 'strip 只动 .symtab / .debug_*，行为不变',
      facts: [
        `.symtab 项：${strip.symtabLabel} · .debug_* 节：${strip.debugLabel}`,
        `${debuglinkVariant?.id ?? 'runtime_debuglink'}：.gnu_debuglink = ${debuglink?.fileName ?? '—'} + ${debuglink?.paddingBytes ?? 0} 字节补齐 + CRC32 字节 ${strip.crcBytesHex}（小端）`,
        `实算 ${debuglink?.debugFileName ?? 'runtime.debug'}（${debuglink?.debugFileSize ?? debugFile.size} B）：字节 ${debuglink?.computedCrcBytesHex ?? '—'} → ${debuglink?.crcMatches ? '匹配 ✓' : '不匹配'}`,
      ],
    },
    {
      tag: 'FAMILY · ELF 家族',
      tone: 'text-rodata',
      title: '同一套 ELF 头，分出目标文件、可执行、共享库与调试文件',
      facts: [
        `${family.cardCount} 张卡：${card?.path ?? 'runtime'} · ${card?.categoryLabel ?? '—'} · ${card?.typeName ?? '—'} · e_entry ${card?.entry ?? '—'}`,
        `${family.archivePath} 是 ar 归档（不是 ELF）：成员 ${archiveMembers}`,
        `ET_CORE / .ko / eBPF 只做扩展阅读，不放伪造样本`,
      ],
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：从 ELF 字段到加固徽章、strip 变体与 ELF 家族"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="06 · Wrap-up"
        title="小结"
        description="第 9 章回到 ELF 文件本身：加固徽章把字段、原始字节、符号 / 重定位与 readelf 原文串成证据链；strip 实验室对同一个 runtime 的四个真实变体验证“删掉的是符号与调试信息，不是行为”；ELF 家族图鉴把 ET_REL / ET_EXEC / ET_DYN / 调试文件与 ar 归档并排对比。"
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
            真实产物与参考实现的边界
          </p>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <RealBadge>真实 ELF · 字段 / 字节 / 符号 / 重定位 / readelf</RealBadge>
            <RealBadge>真实变体 · strip / objcopy 与 CRC32</RealBadge>
            <DemoBadge>参考实现 · GDB debuglink 查找顺序 / CET 运行时条件</DemoBadge>
          </div>
          <ul className="mt-2 space-y-1.5 text-[11.5px] leading-5 text-muted">
            <li>
              <span className="text-paper/85">真实数据：</span>加固证据链里的字段值、原始字节、符号 / 重定位项与
              readelf 原文；四个 runtime 变体的 .symtab / .dynsym / .debug_* 与 .gnu_debuglink 字节；家族卡片的
              e_type / e_machine / e_entry / e_phoff / e_shoff / PT_INTERP / SONAME / NEEDED 与 ar t / nm -s 输出。
            </li>
            <li>
              <span className="text-paper/85">启发式判断：</span>每枚加固徽章只回答“文件里有没有这个字段 / 符号 /
              标记”，不代表完整安全评估，也不判断运行时内核、CPU 或加载器是否真正启用某项保护。
            </li>
            <li>
              <span className="text-paper/85">参考实现与扩展阅读：</span>GDB 查找 .gnu_debuglink 的顺序、CET
              运行时的启用条件是参考说明；ET_CORE、内核模块 .ko 与 eBPF 没有真实样本，只做扩展阅读，不放置伪造 ELF。浏览器端不执行任何机器码。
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
            <p>readelf -lW greet/greet_lazy | grep -E &apos;GNU_RELRO|GNU_STACK&apos;</p>
            <p>readelf -dW greet/greet | grep -E &apos;BIND_NOW|FLAGS&apos;</p>
            <p>readelf -SW runtime/runtime_debuglink | grep -E &apos;symtab|debug&apos;</p>
            <p>readelf -x .gnu_debuglink runtime/runtime_debuglink</p>
            <p>readelf -h runtime/runtime.debug</p>
            <p>ar t calc/libcalc.a &amp;&amp; nm -s calc/libcalc.a</p>
          </div>
          <div className="mt-2 space-y-1 font-mono text-[10px] leading-5 text-muted">
            <p>
              {report?.label ?? 'greet_lazy'}：{hardening.pass} 通过 / {hardening.warn} 注意 / {hardening.info} 信息 ·{' '}
              {report?.path ?? 'greet/greet_lazy'}
            </p>
            <p>
              {debuglinkVariant?.id ?? 'runtime_debuglink'}：.symtab {debuglinkVariant?.symtabEntries ?? '无'} 项 ·
              .gnu_debuglink {debuglink?.sectionSize ?? 0} B · CRC32 {debuglink?.storedCrcText ?? '—'}
            </p>
            <p>
              {data.archive.path}：{family.archiveMembers.length} 个成员（{archiveMembers}）· 不是 ELF
            </p>
          </div>
          <details
            className="mt-2 rounded-lg border border-line/70 bg-ink/60 px-3 py-2"
            data-testid="build-commands"
          >
            <summary className="cursor-pointer text-[11px] font-medium text-paper/90">
              查看 strip / debuglink 真实构建命令（{buildCommands.length} 条，来自 runtime 样本）
            </summary>
            <ol className="mt-2 space-y-1.5">
              {buildCommands.map((command, index) => (
                <li
                  key={command}
                  className="flex gap-2 rounded-lg border border-line/60 bg-ink/60 px-2.5 py-1.5 font-mono text-[10px] leading-5 text-paper/85"
                >
                  <span className="shrink-0 select-none text-muted">{index + 1}.</span>
                  <code className="min-w-0 break-all whitespace-pre-wrap">
                    {toSamplePackagePath(command)}
                  </code>
                </li>
              ))}
            </ol>
          </details>
        </article>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-code/25 bg-code/5 px-4 py-3">
        <p className="max-w-2xl text-[12px] leading-5 text-paper/90">
          到这里，我们已经能从 ELF 字段看懂加固徽章、从 strip 变体看懂调试信息的去向、从家族图鉴分清
          ET_REL / ET_EXEC / ET_DYN。下一章把这些线索合起来，用「Hello 的一生」总时间线和命令速查做一次完整回读。
        </p>
        <Link
          to="/ch/10"
          data-testid="summary-to-ch10"
          className="inline-flex items-center gap-1.5 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
        >
          下一章：综合实验室
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
