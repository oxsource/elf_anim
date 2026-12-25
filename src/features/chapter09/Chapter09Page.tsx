import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { DemoBadge, ErrorPanel, LoadingPanel, RealBadge } from '../../components/Feedback';
import { ElfFamilyGallery } from './ElfFamilyGallery';
import { HardeningDashboard } from './HardeningDashboard';
import { SafetyCards } from './SafetyCards';
import { StripLab } from './StripLab';
import { useSecData, type SecData } from './useSecData';

export function Chapter09Page() {
  const state = useSecData();
  return (
    <article className="mx-auto max-w-6xl" data-testid="chapter09-page">
      <ChapterHeader
        chapterId="09"
        note="所有加固徽章、原始字节、符号 / 重定位证据与 readelf 摘录都来自真实 ELF；strip / objcopy 变体与 .gnu_debuglink 的 CRC32 由容器内真实 binutils 生成并逐字节校验；徽章判断是启发式，不是完整安全评估；GDB 查找 debuglink 的顺序、CET 运行时启用条件与未提供样本的 ET_CORE / .ko / eBPF 是参考说明或扩展阅读。"
      />
      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取 greet / tiny / runtime 家族的真实 ELF，并核对 strip / .gnu_debuglink 变体…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <SecLab data={state.data} />}
      </div>
    </article>
  );
}

function SecLab({ data }: { data: SecData }) {
  const elfArtifacts = data.manifest.samples.reduce(
    (sum, sample) => sum + sample.artifacts.filter((artifact) => artifact.facts !== undefined).length,
    0,
  );
  return (
    <div className="space-y-5">
      <section className="panel overflow-hidden p-5 sm:p-6" aria-label="安全、调试与 ELF 家族样本与边界">
        <div className="flex flex-wrap items-center gap-2">
          <RealBadge>真实产物 · {elfArtifacts} 个 ELF / {data.manifest.samples.length} 个家族中的加固与调试样本</RealBadge>
          <DemoBadge>参考实现 · GDB debuglink 查找顺序 / CET 运行时条件</DemoBadge>
          <span className="mono-chip">启发式 · 不是完整安全评估</span>
          <span className="mono-chip">独立调试文件 runtime.debug · CRC32 实测</span>
        </div>
        <p className="mt-3 max-w-4xl text-[13px] leading-6 text-muted">
          第 7 章已经在 PLT/GOT 与 RELRO 面板里看过页权限；本章把这些字段变成可追溯的“加固徽章”：PIE、NX、RELRO/BIND_NOW、W^X、栈保护、FORTIFY、CET 与 Build ID。点开任意徽章都能看到对应字段、原始字节、符号 / 重定位项与 readelf 原文。随后用同一个{' '}
          <span className="font-mono text-paper/85">runtime</span> 二进制的四个真实变体做 strip 与{' '}
          <span className="font-mono text-paper/85">.gnu_debuglink</span> 实验，最后在家族图鉴中对比 ET_REL / ET_EXEC / ET_DYN / 调试信息文件与归档。
        </p>
        <p className="mt-2 max-w-4xl text-[12px] leading-6 text-muted">
          边界：加固判断是启发式——只说明 ELF 中是否存在相应字段、符号或标记（例如{' '}
          <span className="font-mono">__stack_chk_fail</span>、<span className="font-mono">__printf_chk</span>、<span className="font-mono">GNU_PROPERTY_X86_FEATURE_1_AND</span>），不代表完整安全评估，也不判断运行时内核 / CPU 是否启用。ET_CORE、内核模块 .ko 与 eBPF 没有真实样本，只做扩展阅读，不放置伪造 ELF。
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            to="/ch/08"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-ink/50 px-3 py-1.5 text-[12px] text-paper transition-colors hover:border-code/40 hover:text-code"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            回看第 8 章：运行时接力
          </Link>
          <Link
            to="/ch/07"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-ink/50 px-3 py-1.5 text-[12px] text-paper transition-colors hover:border-code/40 hover:text-code"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            回看第 7 章：RELRO 与重定位
          </Link>
          <span className="mono-chip">
            greet_hardened · -O2 -D_FORTIFY_SOURCE=2 -fstack-protector-all
          </span>
          <span className="mono-chip">runtime.debug · NOBITS 装入节</span>
        </div>
      </section>

      <HardeningDashboard data={data} />
      <StripLab data={data} />
      <ElfFamilyGallery data={data} />
      <SafetyCards />

      <nav className="flex flex-wrap items-center justify-between gap-3 pb-4" aria-label="章节导航">
        <Link
          to="/ch/08"
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-4 py-2.5 text-[13px] text-paper transition-colors hover:border-code/40 hover:text-code"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          第 8 章 · 运行时接力
        </Link>
        <Link
          to="/ch/10"
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-4 py-2.5 text-[13px] text-paper transition-colors hover:border-code/40 hover:text-code"
        >
          第 10 章 · 综合实验室（M6 规划中）
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </nav>
    </div>
  );
}
