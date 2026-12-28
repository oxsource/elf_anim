import { Link } from 'react-router-dom';
import { ArrowRight, Compass, Info, Terminal } from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { toSamplePackagePath } from '../../data/samples';
import { formatFileSize } from '../../lib/format';
import { buildCapstoneOverviewSummary } from './overviewModel';
import type { CapstoneData } from './useCapstoneData';

export function Chapter10Summary({ data }: { data: CapstoneData }) {
  const summary = buildCapstoneOverviewSummary(data);
  const { timeline, samples, cheat, linkedChapterRange, firstMixedStation } = summary;
  const helloBuild = data.manifest.samples.find((sample) => sample.id === 'hello');
  const buildCommands = helloBuild?.build.commands ?? [];

  const chain = [
    {
      tag: `ONE LIFE · ${timeline.stationCount} 站时间线`,
      tone: 'text-code',
      title: `同一个 ${samples.helloPie.label}，从一行 C 走到退出码 ${samples.helloPie.exitCode}`,
      facts: [
        `${timeline.stationCount} 站：${timeline.phaseChain}`,
        `分层：${timeline.layerLabel} · ${timeline.lensCount} 个视角透镜`,
        `第 ${timeline.intro.index} 站 ${timeline.intro.title.split('：')[0]} → 第 ${timeline.main.index} 站 stdout「${timeline.stdoutFirst}」→ 第 ${timeline.finish.index} 站回放；新输出只在 ${timeline.newOutputIds.join(' / ') || '—'} 出现`,
      ],
    },
    {
      tag: 'CHEAT SHEET · 命令行复验',
      tone: 'text-rodata',
      title: '把页面上的字段、字节与运行输出带回终端',
      facts: [
        `${cheat.groupCount} 组命令（${cheat.commandCount} 条）· ${cheat.specLinkCount} 条规范 / 手册 · ${cheat.cautionCommandCount} 条安全提醒`,
        'readelf / objdump / nm 静态读取，不执行样本；ldd 在 glibc 上可能执行目标，不可信样本改用 readelf -d',
        `命令以示例工程根目录 elf-anim-samples/ 为基准（与站内 samples/ 同构），覆盖 ${samples.familyCount} 个家族的真实产物`,
      ],
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：Hello 的一生与命令行复验"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="04 · Wrap-up"
        title="小结"
        description={`第 10 章把前九章接成「Hello 的一生」：用 ${samples.helloPie.path} 的真实字段与字节走完 ${timeline.stationCount} 站，再用命令速查把页面上的数字带回自己的终端复验。`}
      />

      <div className="mt-4 grid gap-3 lg:grid-cols-2" data-testid="summary-chain">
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
            <RealBadge>真实 ELF · 字段 / 字节 / 符号 / 重定位 / stdout</RealBadge>
            <DemoBadge>参考 / 模拟 · 固定基址、内核与 glibc 流程</DemoBadge>
          </div>
          <ul className="mt-2 space-y-1.5 text-[11.5px] leading-5 text-muted">
            <li>
              <span className="text-paper/85">真实数据：</span>
              {samples.helloPie.path}（{formatFileSize(samples.helloPie.size)}，{samples.helloPie.typeName}，e_entry{' '}
              {samples.helloPie.entry}）、{samples.helloO.path}（{samples.helloO.size.toLocaleString('en-US')} B）与{' '}
              {samples.tinyFlat.path}（{samples.tinyFlat.size.toLocaleString('en-US')} B）的 ELF 头、节 / 程序头、符号、重定位、动态段与真实运行记录（stdout「{samples.helloPie.stdout}」、退出码 {samples.helloPie.exitCode}）；{samples.familyCount}{' '}
              个家族共 {samples.elfCount} 个 ELF，另含 {samples.archiveCount} 个 ar 归档。
            </li>
            <li>
              <span className="text-paper/85">边界与简化：</span>第 {firstMixedStation} 站（{timeline.load.title.split('：')[0]}）起的固定演示基址、内核装载与 glibc 内部流程、双线程 TLS 副本是教学模拟或参考实现；时间线中的「真实数据 + 参考 / 模拟」站点都逐项标注；首站即第 {timeline.load.index}{' '}
              站 {timeline.load.title.split('：')[0]} 是其中第一站。
            </li>
            <li>
              <span className="text-paper/85">复验边界：</span>页面只读取真实样本、不编译也不运行 ELF；文中的字段、字节与 stdout 都可用下方命令在示例包上逐项复现，固定演示基址与 glibc / 内核内部流程属于教学模拟或参考实现。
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
            <p>readelf -hW hello/hello_pie | grep -E &apos;Type|Entry|Machine&apos;</p>
            <p>readelf -SW hello/hello_pie | grep -E &apos;\.text|\.rodata|\.bss&apos;</p>
            <p>objdump -d -M intel --disassemble=main hello/hello_pie</p>
            <p>readelf -dW hello/hello_pie | grep -E &apos;NEEDED|FLAGS&apos;</p>
            <p>./hello/hello_pie &amp;&amp; ./tiny/tiny_flat</p>
            <p>objdump -d -M intel hello/hello.o | head -40</p>
          </div>
          <div className="mt-2 space-y-1 font-mono text-[10px] leading-5 text-muted">
            <p>
              {samples.helloPie.path}：{samples.helloPie.typeName} · e_entry {samples.helloPie.entry} ·{' '}
              {formatFileSize(samples.helloPie.size)}
            </p>
            <p>
              stdout「{samples.helloPie.stdout}」· 退出码 {samples.helloPie.exitCode} · 新输出站点{' '}
              {timeline.newOutputIds.join(' / ') || '—'}
            </p>
            <p>
              {timeline.chapterLinks} 个章节回链 · {timeline.linkedChapterCount} 个章节（{linkedChapterRange.label}）
            </p>
          </div>
          <details
            className="mt-2 rounded-lg border border-line/70 bg-ink/60 px-3 py-2"
            data-testid="build-commands"
          >
            <summary className="cursor-pointer text-[11px] font-medium text-paper/90">
              查看 hello 样本真实构建命令（{buildCommands.length} 条，来自 manifest）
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
          到这里，前十章的链路已经闭合：从一行 C 到退出码 0，每个动作都能落回真实的节、段、符号、重定位、字节与地址。可以回到课程地图挑一章重读，或用命令速查在示例包上把自己关心的数字再核对一遍。
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to="/ch/09"
            data-testid="summary-to-ch09"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface/70 px-3.5 py-2 text-[12.5px] font-medium text-paper transition-colors hover:border-code/40 hover:text-code"
          >
            <Compass className="h-3.5 w-3.5" aria-hidden="true" />
            回看第 9 章 · 安全、调试与 ELF 家族
          </Link>
          <Link
            to="/"
            data-testid="summary-to-home"
            className="inline-flex items-center gap-1.5 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
          >
            回到课程地图
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
