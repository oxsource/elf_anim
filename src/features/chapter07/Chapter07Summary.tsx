import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import type { GreetPltFlow } from './greetModel';

const fmt = (value: number | bigint) => hexPad(value);
const fmt8 = (value: number | bigint) => hexPad(value, 8);

export function Chapter07Summary({ flow }: { flow: GreetPltFlow }) {
  const { entry, libraryExports, dynamic, libraryDynamic, consumer, library } = flow;
  const greetExport = libraryExports.greet;
  const versionExport = libraryExports.greet_version;
  const runLines = consumer.artifact.run?.stdout.trim().split('\n') ?? [];

  const chain = [
    {
      tag: 'PLT / GOT · 首次解析',
      tone: 'text-code',
      title: '第一次调用 greet：从 call 到 GOT 回填',
      facts: [
        flow.callSite
          ? `main ${fmt(flow.callSite.address)}: ${flow.callSite.bytesHex} → .plt.sec ${fmt(flow.callSite.target)}`
          : 'main → greet@plt',
        `GOT ${fmt(entry.relOffset)} 初值 ${entry.initialGotValue !== undefined ? fmt8(entry.initialGotValue) : '—'} = push ${entry.index}；PLT0 ${flow.model.plt0 ? fmt(flow.model.plt0.address) : '—'} → resolver → base + ${greetExport ? fmt(greetExport.valueOffset) : '—'}`,
        `greet_lazy ${dynamic.bindNow ? 'NOW' : 'lazy'} · page ${entry.page !== undefined ? fmt(entry.page) : '—'} ${entry.permsAfter} · .rela.plt ${flow.model.entries.length} 项`,
      ],
    },
    {
      tag: 'SONAME / RUNPATH · 找到库',
      tone: 'text-dyn',
      title: 'SONAME 写进 NEEDED，RUNPATH 找到 libgreet.so.1',
      facts: [
        `libgreet.so.1 DT_SONAME = ${libraryDynamic.soname ?? '—'} · ln -sf 只供链接时 -lgreet`,
        `greet_lazy DT_NEEDED = ${dynamic.needed.join(' + ') || '—'} · DT_RUNPATH = ${dynamic.runpath ?? '—'} → ${library.artifact.path}`,
        `真实运行 ./greet_lazy ELF → exit ${consumer.artifact.run?.exitCode ?? '—'}：${runLines[0] ?? '—'}`,
      ],
    },
    {
      tag: 'VERNEED ↔ VERDEF · 版本核对',
      tone: 'text-rodata',
      title: 'GREET_1.0 匹配后绑定 greet / greet_version',
      facts: [
        `greet_lazy VERNEED GREET_1.0 + GLIBC_* → libgreet.so.1 VERDEF GREET_1.0`,
        `greet@@GREET_1.0 @ ${greetExport ? fmt(greetExport.valueOffset) : '—'} · greet_version@@GREET_1.0 @ ${versionExport ? fmt(versionExport.valueOffset) : '—'}`,
        `libgreet.so.1 ${libraryDynamic.bindNow ? 'BIND_NOW / full RELRO' : 'lazy'} · printf GOT ${flow.libraryEntry ? fmt(flow.libraryEntry.relOffset) : '—'} = ${flow.libraryEntry?.permsAfter ?? '—'}`,
      ],
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：动态链接用 SONAME、版本表与 PLT/GOT 把共享库接进进程"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="04 · Wrap-up"
        title="小结"
        description="一组真实样本 greet_lazy + libgreet.so.1：PLT/GOT 负责第一次调用，DT_NEEDED / RUNPATH 找到库，VERNEED / VERDEF 核对版本，ld.so 回填后把控制权交回程序入口。"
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

      <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-code/25 bg-code/5 px-4 py-3">
        <p className="max-w-2xl text-[12px] leading-5 text-paper/90">
          到这里，<span className="font-mono">ld.so</span> 已经把{' '}
          <span className="font-mono">libgreet.so.1</span> 装好、核对版本并回填 GOT，程序从{' '}
          <span className="font-mono">_start</span> 跑进 <span className="font-mono">main</span>。
          下一章接上运行时接力：从 <span className="font-mono">_start</span> 到退出，看 libc 如何把
          main 接起来。
        </p>
        <Link
          to="/ch/08"
          data-testid="summary-to-ch08"
          className="inline-flex items-center gap-1.5 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
        >
          下一章：运行时接力 · 从 _start 到退出
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
