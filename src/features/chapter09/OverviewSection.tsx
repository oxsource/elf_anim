import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  FileCode2,
  HardDrive,
  Link2,
  Layers,
  ShieldCheck,
} from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { buildOverviewSummary } from './overviewModel';
import type { SecData } from './useSecData';

const CHECK_LABELS = ['PIE', 'NX', 'RELRO', 'W^X', 'Canary', 'FORTIFY', 'CET', 'Build ID'];

function FlowArrow({ title, detail, tone }: { title: string; detail: string; tone: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-1 text-center xl:flex-col xl:py-0">
      <ArrowRight className={`hidden h-4 w-4 shrink-0 xl:block ${tone}`} aria-hidden="true" />
      <ArrowDown className={`h-4 w-4 shrink-0 xl:hidden ${tone}`} aria-hidden="true" />
      <div className="min-w-0">
        <p className={`font-mono text-[10px] font-semibold ${tone}`}>{title}</p>
        <p className="mt-0.5 break-words font-mono text-[9px] leading-4 text-muted">{detail}</p>
      </div>
    </div>
  );
}

export function OverviewSection({ data }: { data: SecData }) {
  const summary = buildOverviewSummary(data);
  const { hardening, strip, family } = summary;
  const report = data.reports[0];
  const debuglink = strip.debuglink;
  const relroCheck = report?.checks.find((check) => check.id === 'relro');
  const pieCheck = report?.checks.find((check) => check.id === 'pie');
  const wxCheck = report?.checks.find((check) => check.id === 'wx');
  const memberList = family.archiveMembers.join(' / ') || '—';

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="总览：从 ELF 字段到加固徽章、strip 变体与 ELF 家族"
      data-testid="hardening-overview"
    >
      <SectionHeading
        eyebrow="01 · Overview"
        title="先看全貌"
        description="第 8 章停在进程退出；本章回到 ELF 文件本身。先用加固徽章把真实字段、原始字节、符号 / 重定位与 readelf 原文串成证据链，再用同一个 runtime 的真实变体做 strip 与 .gnu_debuglink 实验，最后并排对比 ET_REL / ET_EXEC / ET_DYN / 调试文件与 ar 归档。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            {summary.sampleCount} 个样本家族 · {summary.artifactCount} 个真实产物
          </span>
        }
      />

      <div
        className="mt-4 rounded-xl border border-code/25 bg-code/5 p-3.5"
        data-testid="overview-bridge"
      >
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-md border border-code/35 bg-code/10 px-2 py-0.5 font-mono text-[10px] text-code">
            <Link2 className="h-3 w-3" aria-hidden="true" />
            承接第 8 章
          </span>
          <RealBadge>
            真实产物 · {summary.artifactCount} 个 ELF / {summary.sampleCount} 个样本家族
          </RealBadge>
          <DemoBadge>参考实现 · GDB debuglink 查找顺序 / CET 运行时条件</DemoBadge>
          <Link
            to="/ch/08"
            data-testid="overview-ch08-link"
            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-code hover:underline"
          >
            回看第 8 章 · 运行时接力
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="mt-2.5 max-w-4xl text-[12.5px] leading-6 text-muted">
          第 8 章沿 <span className="font-mono text-paper/85">runtime</span> 从{' '}
          <span className="font-mono text-paper/85">_start</span> 走到{' '}
          <span className="font-mono text-paper/85">_exit</span>，在每个断点核对入口字节、GOT 槽、数组与 TLS 偏移。
          这一章不跑程序，而是把同一批 ELF 字段重新组织成可追溯的「加固徽章」（{CHECK_LABELS.join(' / ')}），再把{' '}
          <span className="font-mono text-paper/85">runtime</span> 的 {strip.variantCount} 个真实变体并排对比 strip 与{' '}
          <span className="font-mono text-paper/85">.gnu_debuglink</span> 的 CRC32，最后在 ELF 家族图鉴里对比{' '}
          {family.elfCount} 个真实对象与 ar 归档。
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Link
            to="/ch/07"
            data-testid="overview-ch07-link"
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-code hover:underline"
          >
            第 7 章 · RELRO 与 BIND_NOW
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
          <span className="text-[11px] leading-5 text-muted">
            第 7 章已在 PLT/GOT 与 RELRO 面板里看过页权限；本章只读取 ELF 字节，不在浏览器中执行任何机器码。
          </span>
        </div>
      </div>

      <div
        className="mt-4 rounded-2xl border border-line/75 bg-ink/40 p-3.5"
        data-testid="overview-global-flow"
        aria-label="全局概念：从 ELF 字段到加固证据链、strip 变体与家族图鉴"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">从 ELF 字段到家族图鉴</h3>
          <span className="font-mono text-[10px] text-muted">谁给证据 · 谁删符号 · 谁分类</span>
        </div>

        <div className="mt-3 grid items-stretch gap-2 xl:grid-cols-[minmax(0,1fr)_96px_minmax(0,1fr)_96px_minmax(0,1fr)]">
          <article data-testid="flow-fields" className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-code">
                <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                磁盘 ELF 字段
              </p>
              <span className="rounded border border-code/35 bg-code/10 px-1.5 py-0.5 font-mono text-[9px] text-code">
                真实产物
              </span>
            </div>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/85">
              {hardening.total} 个加固样本 · {hardening.checks} 项检查
            </p>
            <p className="mt-1 break-words font-mono text-[9.5px] leading-4 text-muted">
              e_type · PT_GNU_RELRO · PT_GNU_STACK · DT_FLAGS · .note.gnu.property · .note.gnu.build-id
            </p>
            <div className="mt-2 space-y-1 font-mono text-[9px] leading-4">
              <p className="break-words rounded border border-line/45 px-1.5 py-1 text-paper/85">
                加固项：{CHECK_LABELS.join(' / ')}
              </p>
              <p className="break-words rounded border border-line/45 px-1.5 py-1 text-paper/85">
                {report?.label}：{relroCheck?.summary ?? '—'}
              </p>
              <p className="break-words rounded border border-line/45 px-1.5 py-1 text-paper/85">
                {pieCheck?.summary ?? '—'} · {wxCheck?.summary ?? '—'}
              </p>
            </div>
            <p className="mt-1.5 break-words font-mono text-[9px] leading-4 text-muted">
              证据：字段值 + 原始字节 + 符号 / 重定位 + readelf 摘录
            </p>
          </article>

          <FlowArrow
            title="① 字段 → 徽章"
            detail={`${hardening.total} 份报告 × ${hardening.checks} 项检查 = ${hardening.total * hardening.checks} 格矩阵`}
            tone="text-code"
          />

          <article data-testid="flow-badges" className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-data">
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                加固徽章与证据链
              </p>
              <span className="rounded border border-data/35 bg-data/10 px-1.5 py-0.5 font-mono text-[9px] text-data">
                启发式
              </span>
            </div>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/85">
              {hardening.total} 个真实产物 · 通过 {hardening.pass} / 注意 {hardening.warn} / 信息 {hardening.info}
            </p>
            <ul className="mt-2 space-y-1.5 text-[10px] leading-4 text-paper/80">
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                {relroCheck?.label ?? 'RELRO'}：{relroCheck?.summary ?? '—'}
              </li>
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                点任意徽章 → 字段值 / 原始字节 / 符号 / readelf 原文
              </li>
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                只说明文件里有没有字段，不代表运行时已启用
              </li>
            </ul>
          </article>

          <FlowArrow
            title="② 变体 → strip"
            detail={`同一 runtime 的 ${strip.variantCount} 个变体 · .symtab / .dynsym / .debug_*`}
            tone="text-data"
          />

          <article data-testid="flow-strip" className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-rodata">
                <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
                strip 与 family
              </p>
              <span className="rounded border border-rodata/35 bg-rodata/10 px-1.5 py-0.5 font-mono text-[9px] text-rodata">
                真实变体
              </span>
            </div>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/85">
              {strip.variantCount} 个 runtime 变体 · {debuglink?.fileName ?? 'runtime.debug'}
            </p>
            <ul className="mt-2 space-y-1.5 text-[10px] leading-4 text-paper/80">
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                .symtab 项：{strip.symtabLabel} · .debug_* 节：{strip.debugLabel}
              </li>
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                .gnu_debuglink：{debuglink?.fileName ?? '—'} + {debuglink?.paddingBytes ?? 0} 字节补齐 + CRC32
                字节 {strip.crcBytesHex}
              </li>
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                ELF 家族 {family.cardCount} 张卡：ET_REL / ET_EXEC / ET_DYN / 调试文件 + ar 归档
              </li>
            </ul>
            <p className="mt-1.5 break-words font-mono text-[9px] leading-4 text-muted">
              .symtab 与 .debug_* 可删，.dynsym 保留（动态链接器要用）
            </p>
          </article>
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <article className="rounded-xl border border-line/80 bg-ink/50 p-3.5" data-testid="overview-read">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            读：从 ELF 收集真实证据
          </p>
          <ul className="mt-2 space-y-1.5 text-[11.5px] leading-5 text-muted">
            <li>
              <span className="text-paper/85">加固报告：</span>
              {hardening.total} 个真实产物 × {hardening.checks} 项检查；每项带字段值、原始字节、符号 / 重定位项与 readelf
              原文，状态都标为启发式。
            </li>
            <li>
              <span className="text-paper/85">strip 实验室：</span>同一个 runtime 的 {strip.variantCount}{' '}
              个变体，对比 .symtab / .dynsym / .debug_* 与 .gnu_debuglink，实算 CRC32 与存储值比对。
            </li>
            <li>
              <span className="text-paper/85">家族图鉴：</span>
              {family.elfCount} 个真实 ELF 的 e_type / e_machine / e_entry / e_phoff / e_shoff / PT_INTERP / SONAME /
              NEEDED，再加 {family.archivePath} 的 ar t 与 nm -s。
            </li>
            <li>
              <span className="text-paper/85">工具安全：</span>readelf / objdump / nm 静态读取；ldd 在 glibc
              上会启动加载器甚至目标程序，改用 readelf -d。
            </li>
          </ul>
        </article>

        <article className="rounded-xl border border-line/80 bg-ink/50 p-3.5" data-testid="overview-samples">
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            样本分工与边界
          </p>
          <ul className="mt-2 space-y-1.5 text-[11.5px] leading-5 text-muted">
            <li>
              <span className="font-mono text-paper/85">greet_lazy / greet / greet_norelro / greet_nopie / greet_hardened</span> ·
              同一份 greet 不同链接 / 编译选项：partial / full / 无 RELRO、no-PIE 与 Canary + FORTIFY。
            </li>
            <li>
              <span className="font-mono text-paper/85">libgreet.so.1 / ifunc_demo</span> · 共享库（徽章标为信息，不当通过）；
              IFUNC 与 PIE full RELRO 对照组。
            </li>
            <li>
              <span className="font-mono text-paper/85">tiny_merge / tiny_flat</span> · RWX PT_LOAD 与缺 PT_GNU_STACK 的反例。
            </li>
            <li>
              <span className="font-mono text-paper/85">runtime / runtime_stripped / runtime_debuglink / runtime.debug</span> ·
              同一个二进制四份真实 strip / debuglink 变体。
            </li>
            <li>
              <span className="text-paper/85">边界：</span>加固判断是启发式，只说明 ELF 中是否存在相应字段、符号或标记，不代表完整安全评估，也不判断运行时内核 / CPU
              是否启用；ET_CORE、内核模块 .ko 与 eBPF 没有真实样本，只做扩展阅读。
            </li>
          </ul>
        </article>
      </div>

      <div
        className="mt-3 flex flex-wrap gap-1.5 font-mono text-[10px] leading-5"
        data-testid="overview-facts"
      >
        <span className="rounded-md border border-code/35 bg-code/10 px-2 py-0.5 text-code">
          {summary.artifactCount} 个真实 ELF · {summary.sampleCount} 个样本家族
        </span>
        <span className="rounded-md border border-data/35 bg-data/10 px-2 py-0.5 text-data">
          加固矩阵 {hardening.total} × {hardening.checks}
        </span>
        <span className="rounded-md border border-rodata/35 bg-rodata/10 px-2 py-0.5 text-rodata">
          strip 变体 {strip.variantCount} 个 · debuglink {debuglink?.fileName ?? '—'}
        </span>
        <span className="rounded-md border border-line bg-ink/60 px-2 py-0.5 text-paper/85">
          ELF 家族 {family.cardCount} 个 + 1 个 ar 归档（{memberList}）
        </span>
      </div>
    </section>
  );
}
