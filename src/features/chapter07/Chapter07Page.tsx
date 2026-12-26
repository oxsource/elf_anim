import { Link } from 'react-router-dom';
import { ArrowLeft, ArrowRight } from 'lucide-react';
import { ChapterHeader } from '../../app/ChapterHeader';
import { DemoBadge, ErrorPanel, LoadingPanel, RealBadge } from '../../components/Feedback';
import { ExtensionCards } from './ExtensionCards';
import { PltWorkbench } from './PltWorkbench';
import { SearchLab } from './SearchLab';
import { SonamePanel } from './SonamePanel';
import { VersionLab } from './VersionLab';
import { useDynData, type DynData } from './useDynData';

export function Chapter07Page() {
  const state = useDynData();
  return (
    <article className="mx-auto max-w-6xl" data-testid="chapter07-page">
      <ChapterHeader
        chapterId="07"
        note="PLT/GOT 字节、.rela.plt、动态段、版本表与 SONAME/RUNPATH/RPATH 字段来自真实 ELF；ld.so 搜索、版本检查、LD_PRELOAD 抢占与 dlopen 结果是容器内真实运行记录；_dl_runtime_resolve 内部流程、GOT 运行时值与 mprotect 时机是参考实现说明；第二次调用演示是教学假设。"
      />
      <div className="mt-8">
        {state.status === 'loading' && (
          <LoadingPanel message="正在读取真实 PLT/GOT 字节、动态段与 23 条 ld.so 实验记录…" />
        )}
        {state.status === 'error' && <ErrorPanel message={state.message} />}
        {state.status === 'ready' && <DynLab data={state.data} />}
      </div>
    </article>
  );
}

function DynLab({ data }: { data: DynData }) {
  const elfCount = Object.values(data.inputs).length;
  return (
    <div className="space-y-5">
      <section className="panel overflow-hidden p-5 sm:p-6" aria-label="动态链接样本与边界">
        <div className="flex flex-wrap items-center gap-2">
          <RealBadge>真实产物 · PLT/GOT 字节 / .rela.plt / 动态段 / 版本表 / 23 条 ld.so 实验</RealBadge>
          <DemoBadge>参考实现 · resolver 流程 / GOT 运行时值 / mprotect / 默认搜索目录</DemoBadge>
          <span className="mono-chip">教学模拟 · 第二次调用假设</span>
          <span className="mono-chip">GNU binutils {data.binutilsVersion}</span>
          <span className="mono-chip">glibc {data.libcVersion}</span>
        </div>
        <p className="mt-3 max-w-4xl text-[13px] leading-6 text-muted">
          本章展开内核把动态程序交给解释器 <span className="font-mono text-paper/85">ld-linux-x86-64.so.2</span> 之后的那一段：ld.so 按{' '}
          <span className="font-mono text-dyn">DT_NEEDED</span> 装载 <span className="font-mono text-paper/85">libgreet.so.1</span> 与{' '}
          <span className="font-mono text-paper/85">libc.so.6</span>，检查版本、完成重定位与 RELRO 保护，然后把控制权交给程序入口。本页直接解析 greet 家族的{' '}
          {elfCount} 个真实 ELF：PLT 指令字节、GOT 文件初值、RELRO 程序头、动态标签、VERNEED/VERDEF 与符号都被逐项核对；23 条 ld.so 实验（搜索路径、RPATH/RUNPATH、LD_PRELOAD、版本不匹配、dlopen）来自容器内真实执行。
        </p>
        <p className="mt-2 max-w-4xl text-[12px] leading-6 text-muted">
          边界：不在浏览器里运行 ELF，也不声称逐指令复刻 glibc；<span className="text-code">_dl_runtime_resolve</span>{' '}
          保存/恢复寄存器与查找哈希表的内部细节用简化流程表示。运行时 GOT 地址写成“库基址 + 真实符号偏移”，不编造某次 ASLR 的具体地址。不同 glibc/binutils 版本的 PLT 形态会变化（本样本是 Ubuntu 24.04 的 CET 风格{' '}
          <span className="font-mono">.plt.sec</span> + 分离 <span className="font-mono">.plt</span>），默认目录与 <span className="font-mono">ld.so.cache</span> 内容以容器为准。
        </p>
        <div className="mt-4 rounded-xl border border-code/30 bg-code/5 px-3.5 py-3 text-[12px] leading-6 text-paper/85">
          <span className="font-mono text-code">与第 6 章的衔接：</span>
          第 6 章用静态 <span className="font-mono">tiny_flat</span> 看内核怎样把{' '}
          <span className="font-mono">PT_LOAD</span> 变成 VMA，并从{' '}
          <span className="font-mono">e_entry</span> 完成第一次取指。动态程序多了{' '}
          <span className="font-mono">PT_INTERP</span>：内核先跳到解释器入口，中间的工作在本章展开为：装载依赖（SONAME 链）→ 版本检查（VERNEED/VERDEF）→ 重定位与 RELRO → 主程序{' '}
          <span className="font-mono">e_entry</span>。页表、物理帧与 ASLR 随机基址可在第 6 章内存剧场查看。
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link
            to="/ch/06"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-ink/50 px-3 py-1.5 text-[12px] text-paper transition-colors hover:border-code/40 hover:text-code"
          >
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            回看第 6 章：装载与内存剧场
          </Link>
          <span className="mono-chip">greet/ · {data.sample.artifacts.length} 个产物</span>
          <span className="mono-chip">真实实验 {data.experiments.length} 条</span>
        </div>
      </section>

      <PltWorkbench data={data} />
      <SonamePanel data={data} />
      <SearchLab data={data} />
      <VersionLab data={data} />
      <ExtensionCards data={data} />

      <nav className="flex flex-wrap items-center justify-between gap-3 pb-4" aria-label="章节导航">
        <Link
          to="/ch/06"
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-4 py-2.5 text-[13px] text-paper transition-colors hover:border-code/40 hover:text-code"
        >
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          第 6 章 · 装载与内存剧场
        </Link>
        <Link
          to="/ch/08"
          className="inline-flex items-center gap-2 rounded-xl border border-line bg-surface/70 px-4 py-2.5 text-[13px] text-paper transition-colors hover:border-code/40 hover:text-code"
        >
          第 8 章 · 运行时接力
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      </nav>
    </div>
  );
}
