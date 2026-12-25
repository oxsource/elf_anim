import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { DemoBadge, ErrorPanel, LoadingPanel, RealBadge } from '../../components/Feedback';
import { RuntimeRelay } from './RuntimeRelay';
import { TlsLab } from './TlsLab';
import { RuntimeQuiz, VdsoCard } from './VdsoCard';
import { useRuntimeData, type RuntimeData } from './useRuntimeData';

export function Chapter08Page() {
  const state = useRuntimeData();
  return (
    <article className="mx-auto max-w-6xl" data-testid="chapter08-page">
      <ChapterHeader
        chapterId="08"
        note="e_entry、_start/main 指令字节、GOT 槽、.init_array/.fini_array 与 R_X86_64_RELATIVE addend、atexit 处理器、PT_TLS/.tdata/.tbss、STT_TLS 符号、GD 的 DTPMOD64/DTPOFF64 重定位与全部 stdout 输出均来自真实 ELF 与运行记录；__libc_start_main、exit、__run_exit_handlers 等 glibc 内部流程是参考实现（简化）；双线程 TLS 副本与 %fs 基址是教学模拟；vDSO 路径是参考实现示意。"
      />
      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取 runtime 家族的真实字节、数组与 TLS 重定位，并核对真实运行输出…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <RuntimeLab data={state.data} />}
      </div>
    </article>
  );
}

function RuntimeLab({ data }: { data: RuntimeData }) {
  const facts = data.facts.runtime;
  const orderFacts = data.facts.runtime_order;
  return (
    <div className="space-y-5">
      <section className="panel overflow-hidden p-5 sm:p-6" aria-label="运行时样本与边界">
        <div className="flex flex-wrap items-center gap-2">
          <RealBadge>真实产物 · runtime / runtime_order / runtime_tls / libtls.so.1 + 真实 stdout</RealBadge>
          <DemoBadge>参考实现 · glibc 内部流程 / vDSO 路径</DemoBadge>
          <span className="mono-chip">教学模拟 · 双线程 TLS 与 %fs 基址</span>
          <span className="mono-chip">
            {data.manifest.baseline.tools.gcc.split(' ').slice(-1)[0] ?? 'GCC'} · glibc {data.manifest.baseline.tools.libc6 ?? '2.39'}
          </span>
        </div>
        <p className="mt-3 max-w-4xl text-[13px] leading-6 text-muted">
          第 6 章把控制权交到 <span className="font-mono text-paper/85">e_entry</span>，第 7 章展开了 ld.so 的装载与重定位；本章从{' '}
          <span className="font-mono text-dyn">_start</span> 出发，看 <span className="font-mono text-paper/85">__libc_start_main</span>{' '}
          如何初始化 libc / TLS、<span className="font-mono text-paper/85">.init_array</span> 与{' '}
          <span className="font-mono text-paper/85">atexit</span> 的真实顺序，以及 <span className="font-mono text-paper/85">exit → atexit → fini_array → _fini → _exit</span>{' '}
          的收尾路径。本章页面直接解析 4 个真实产物：<span className="font-mono">runtime</span>（
          e_entry 0x{facts.entry.toString(16)}）与{' '}
          <span className="font-mono">runtime_order</span>（多构造/析构函数、e_entry 0x{orderFacts.entry.toString(16)}）驱动时间线；
          <span className="font-mono">libtls.so.1</span> 与 <span className="font-mono">runtime_tls</span> 提供 global-dynamic TLS 的真实 GOT 重定位证据。同一家族的{' '}
          <span className="font-mono">runtime_stripped</span> / <span className="font-mono">runtime_debuglink</span> /{' '}
          <span className="font-mono">runtime.debug</span> 在第 9 章 strip 实验室里使用。
        </p>
        <p className="mt-2 max-w-4xl text-[12px] leading-6 text-muted">
          边界：浏览器里不执行 ELF；时间线中的函数地址都是文件内相对地址（PIE 运行时为 <span className="font-mono">base + rva</span>），栈指针只写含义。glibc 版本会改变内部函数名与调用顺序，因此与 libc 有关的步骤都标为参考实现；步骤里的真实输出与 manifest 中{' '}
          <span className="font-mono">run.stdout</span> 逐行一致。
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            to="/ch/07"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-ink/50 px-3 py-1.5 text-[12px] text-paper transition-colors hover:border-code/40 hover:text-code"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            回看第 7 章：动态链接与 SONAME 链
          </Link>
          <span className="mono-chip">public/samples/runtime · {data.sample.artifacts.length} 个产物</span>
          <span className="mono-chip">真实输出 {data.timelines.runtime.lines.length} 行 · {data.timelines.runtime_order.lines.length} 行</span>
        </div>
      </section>

      <RuntimeRelay data={data} />
      <TlsLab data={data} />
      <div className="grid gap-5 xl:grid-cols-2">
        <VdsoCard />
        <RuntimeQuiz />
      </div>

      <nav className="flex flex-wrap items-center justify-between gap-3 pb-4" aria-label="章节导航">
        <Link
          to="/ch/07"
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-4 py-2.5 text-[13px] text-paper transition-colors hover:border-code/40 hover:text-code"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          第 7 章 · 动态链接与 SONAME 链
        </Link>
        <Link
          to="/ch/09"
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-4 py-2.5 text-[13px] text-paper transition-colors hover:border-code/40 hover:text-code"
        >
          第 9 章 · 安全、调试与 ELF 家族
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </nav>
    </div>
  );
}
