import { Link } from 'react-router-dom';
import {
  ArrowDown,
  ArrowRight,
  BookOpen,
  Cpu,
  FileCode2,
  HardDrive,
  Layers,
  Link2,
} from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { formatTp } from './runtimeModel';
import type { RuntimeData } from './useRuntimeData';

const fmt = (value: number | bigint) => hexPad(value);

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

export function OverviewSection({ data }: { data: RuntimeData }) {
  const runtime = data.facts.runtime;
  const order = data.facts.runtime_order;
  const tls = runtime.tls;
  const ptTls = tls?.ptTls;
  const counter = tls?.symbols.find((symbol) => symbol.name === 'tls_counter');
  const zero = tls?.symbols.find((symbol) => symbol.name === 'tls_zero');
  const start = runtime.symbols.start;
  const main = runtime.symbols.main;
  const initSym = runtime.symbols.init;
  const finiSym = runtime.symbols.fini;
  const libcGot = runtime.got.libcStartMain;
  const initNames = runtime.initArray.map((entry) => entry.displayName).join(' / ') || '—';
  const finiNames = runtime.finiArray.map((entry) => entry.displayName).join(' / ') || '—';
  const runtimeLines = data.timelines.runtime.lines;
  const orderLines = data.timelines.runtime_order.lines;
  const gd = data.gd;
  const gccVersion = data.manifest.baseline.tools.gcc?.split(' ').slice(-1)[0] ?? '13.3.0';
  const libcVersion = data.manifest.baseline.tools.libc6?.split('-')[0] ?? '2.39';
  const mainGot = runtime.got.printf;
  const tlsAccess = tls?.accesses[0];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="总览：从 _start 到 _exit 的运行时接力"
      data-testid="runtime-overview"
    >
      <SectionHeading
        eyebrow="01 · Overview"
        title="先看全貌"
        description="第 7 章的 ld.so 完成重定位后，把控制权交给 e_entry。从这一刻开始，_start 接管参数并调用 __libc_start_main，libc 建好 TLS、按正序跑构造函数、进入 main，最后沿 exit → atexit → .fini_array 倒序 → _fini → _exit 收尾。"
        right={
          <span className="mono-chip">
            <BookOpen className="h-3 w-3" aria-hidden="true" />
            GCC {gccVersion} · glibc {libcVersion}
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
            承接第 7 章
          </span>
          <RealBadge>真实产物 · runtime / runtime_order / libtls.so.1 / runtime_tls</RealBadge>
          <DemoBadge>参考实现 · glibc 启动 / 退出流程</DemoBadge>
          <Link
            to="/ch/07"
            data-testid="overview-ch07-link"
            className="ml-auto inline-flex items-center gap-1 text-[12px] font-medium text-code hover:underline"
          >
            回看第 7 章 · 动态链接
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <p className="mt-2.5 max-w-4xl text-[12.5px] leading-6 text-muted">
          第 7 章的 ld.so 把依赖装好、核对版本并回填 GOT 后，跳回{' '}
          <span className="font-mono text-paper/85">e_entry</span>。本章沿真实{' '}
          <span className="font-mono text-paper/85">runtime</span>（{runtime.isPie ? 'PIE / ET_DYN' : 'ET_EXEC'}，入口{' '}
          <span className="font-mono text-paper/85">{fmt(runtime.entry)}</span> ={' '}
          <span className="font-mono text-paper/85">_start</span>）串起入口到退出的关键调用点；在{' '}
          <span className="font-mono text-paper/85">02</span> 的调用堆栈快照里同时对照{' '}
          <span className="font-mono text-paper/85">runtime_order</span> 的构造 / 析构优先级与 atexit
          LIFO，再用 <span className="font-mono text-paper/85">libtls.so.1</span> +{' '}
          <span className="font-mono text-paper/85">runtime_tls</span> 对照 global-dynamic TLS。glibc
          内部流程标为参考实现，双线程副本为教学模拟。
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Link
            to="/ch/02"
            data-testid="overview-ch02-link"
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-code hover:underline"
          >
            第 2 章文件地图 · 节 / 段 / 符号
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </Link>
          <span className="text-[11px] leading-5 text-muted">
            第 7 章结束时停在 ld.so 回填 GOT；本章只读取 ELF 与真实运行记录，不在浏览器中执行 ELF。
          </span>
        </div>
      </div>

      <div
        className="mt-4 rounded-2xl border border-line/75 bg-ink/40 p-3.5"
        data-testid="overview-global-flow"
        aria-label="全局概念：从磁盘 ELF 到 _exit"
      >
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-[13.5px] font-semibold text-paper">从磁盘 ELF 到 _exit</h3>
          <span className="font-mono text-[10px] text-muted">谁建立 TLS · 谁按顺序调用 · 谁收尾</span>
        </div>

        <div className="mt-3 grid items-stretch gap-2 xl:grid-cols-[minmax(0,1fr)_96px_minmax(0,1fr)_96px_minmax(0,1fr)]">
          <article
            data-testid="flow-disk"
            className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-code">
                <HardDrive className="h-3.5 w-3.5" aria-hidden="true" />
                磁盘 ELF 文件
              </p>
              <span className="rounded border border-code/35 bg-code/10 px-1.5 py-0.5 font-mono text-[9px] text-code">
                真实产物
              </span>
            </div>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/85">
              {data.artifacts.runtime.path} · {data.artifacts.runtime.size} B ·{' '}
              {runtime.isPie ? 'PIE / ET_DYN' : 'ET_EXEC'}
            </p>
            <p className="mt-1 break-words font-mono text-[9.5px] leading-4 text-muted">
              e_entry {fmt(runtime.entry)} = _start（{start?.size ?? '—'} B） · main{' '}
              {fmt(main?.value ?? 0)}（{main?.size ?? '—'} B）
            </p>
            <div className="mt-2 space-y-1 font-mono text-[9px] leading-4">
              <p className="break-words rounded border border-line/45 px-1.5 py-1 text-paper/85">
                GOT {fmt(libcGot?.slot ?? 0)} → {libcGot?.symbol ?? '—'}
              </p>
              <p className="break-words rounded border border-line/45 px-1.5 py-1 text-paper/85">
                .init_array {fmt(runtime.initArraySection?.addr ?? 0)}：{initNames}
              </p>
              <p className="break-words rounded border border-line/45 px-1.5 py-1 text-paper/85">
                .fini_array {fmt(runtime.finiArraySection?.addr ?? 0)}：{finiNames}
              </p>
              <p className="break-words rounded border border-line/45 px-1.5 py-1 text-paper/85">
                PT_TLS {fmt(ptTls?.vaddr ?? 0)} · filesz {ptTls?.filesz ?? '—'} / memsz{' '}
                {ptTls?.memsz ?? '—'} / align {ptTls?.align ?? '—'}
              </p>
            </div>
            <p className="mt-1.5 break-words font-mono text-[9px] leading-4 text-muted">
              runtime_order：{order.initArray.filter((entry) => entry.role === 'user').length} ctor /{' '}
              {order.finiArray.filter((entry) => entry.role === 'user').length} dtor /{' '}
              {order.handlers.length} atexit（无 PT_TLS）
            </p>
          </article>

          <FlowArrow
            title="① _start → libc"
            detail={`call GOT ${fmt(libcGot?.slot ?? 0)} · lea main ${fmt(runtime.startCheck.leaMain ?? main?.value ?? 0)}`}
            tone="text-code"
          />

          <article
            data-testid="flow-libc"
            className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-data">
                <Layers className="h-3.5 w-3.5" aria-hidden="true" />
                libc 启动与 TLS
              </p>
              <span className="rounded border border-data/35 bg-data/10 px-1.5 py-0.5 font-mono text-[9px] text-data">
                参考流程
              </span>
            </div>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/85">
              _start → __libc_start_main → _init → .init_array
            </p>
            <ul className="mt-2 space-y-1.5 text-[10px] leading-4 text-paper/80">
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                _start 的真实字节：整理 argc / argv，lea rdi → main {fmt(runtime.startCheck.leaMain ?? 0)}，再
                call [GOT {fmt(runtime.startCheck.callGotSlot ?? libcGot?.slot ?? 0)}]；返回点是 hlt{' '}
                {fmt(runtime.startCheck.hltAt ?? 0)}。
              </li>
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                libc 先建立主线程 TLS：{ptTls ? `PT_TLS @ ${fmt(ptTls.vaddr)}` : 'PT_TLS'} · .tdata{' '}
                {tls?.tdata?.bytesHex ?? '—'} →{' '}
                <span className="text-bss">
                  {counter?.name ?? 'tls_counter'} @ {counter ? formatTp(counter.tpOffset) : '—'}
                </span>{' '}
                / <span className="text-bss">{zero?.name ?? 'tls_zero'} @ {zero ? formatTp(zero.tpOffset) : '—'}</span>
                （.tbss {tls?.tbss?.size ?? 0} B 清零）。
              </li>
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                DT_INIT {fmt(initSym?.value ?? 0)} (_init) 后，.init_array 正序：
                {runtime.initArray.map((entry) => entry.displayName).join(' → ')}；frame_dummy 无输出，
                before_main 打印 [ctor] before main。
              </li>
            </ul>
            {tlsAccess && (
              <p className="mt-1.5 break-words font-mono text-[9px] leading-4 text-muted">
                main fs: 指令核对：{fmt(tlsAccess.va)} · {tlsAccess.bytesHex}
              </p>
            )}
          </article>

          <FlowArrow
            title="② main → exit"
            detail="return 0 → exit(0) → atexit → .fini_array → _exit(0)"
            tone="text-rodata"
          />

          <article
            data-testid="flow-exit"
            className="min-w-0 rounded-xl border border-line/70 bg-ink/50 p-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-rodata">
                <Cpu className="h-3.5 w-3.5" aria-hidden="true" />
                main 与退出
              </p>
              <span className="rounded border border-rodata/35 bg-rodata/10 px-1.5 py-0.5 font-mono text-[9px] text-rodata">
                真实输出
              </span>
            </div>
            <p className="mt-1.5 break-words font-mono text-[10px] leading-4 text-paper/85">
              main {fmt(main?.value ?? 0)} → exit(0) → _exit(0)
            </p>
            <ul className="mt-2 space-y-1.5 text-[10px] leading-4 text-paper/80">
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                main 调用 atexit({runtime.handlers[0]?.name ?? 'handler'})，用 fs 偏移读 TLS（
                {counter ? `${counter.name}=${formatTp(counter.tpOffset)}` : 'TLS'} → 0x1234 / 0），写回
                0x1235 / 7，再 call GOT {fmt(mainGot?.slot ?? 0)}（{mainGot?.symbol ?? 'printf'}）。
              </li>
              <li className="break-words rounded border border-line/45 px-1.5 py-1">
                return 0 后 exit 按 LIFO 跑 atexit 处理器；.fini_array 倒序（
                {[...runtime.finiArray].reverse().map((entry) => entry.displayName).join(' → ')}）→
                DT_FINI {fmt(finiSym?.value ?? 0)} → _exit(0)。
              </li>
            </ul>
            <div className="mt-2 rounded border border-line/45 bg-ink/60 px-1.5 py-1 font-mono text-[9px] leading-4 text-rodata">
              {runtimeLines.map((line) => (
                <p key={line} className="break-words">
                  {line}
                </p>
              ))}
              <p className="mt-0.5 text-muted">
                exit {data.artifacts.runtime.run?.exitCode ?? 0} · {runtimeLines.length} 行 stdout
              </p>
            </div>
          </article>
        </div>
      </div>

      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        <article
          className="rounded-xl border border-line/80 bg-ink/50 p-3.5"
          data-testid="overview-read"
        >
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-code">
            <FileCode2 className="h-3.5 w-3.5" aria-hidden="true" />
            读：从 ELF 收集真实证据
          </p>
          <ul className="mt-2 space-y-1.5 text-[11.5px] leading-5 text-muted">
            <li>
              <span className="text-paper/85">调用链：</span>ELF 头 e_entry、符号表 _start / main / _init /
              _fini / atexit，以及 .text / .init / .fini 的真实指令字节。
            </li>
            <li>
              <span className="text-paper/85">数组与重定位：</span>.init_array / .fini_array 的{' '}
              {runtime.initArray.length + runtime.finiArray.length} 个数组项，各由 R_X86_64_RELATIVE
              addend 指向真实函数地址。
            </li>
            <li>
              <span className="text-paper/85">动态槽与 TLS：</span>GOT __libc_start_main @{' '}
              {fmt(libcGot?.slot ?? 0)}、printf @ {fmt(mainGot?.slot ?? 0)}；PT_TLS / .tdata / .tbss 与
              STT_TLS 符号偏移，再用 main 的 fs: 字节核对。
            </li>
            <li>
              <span className="text-paper/85">运行记录：</span>manifest 的真实 stdout 共{' '}
              {runtimeLines.length} / {orderLines.length} / {gd.runStdout.length} 行，在调用堆栈时间线与 TLS 证据中逐项核对。
            </li>
          </ul>
        </article>

        <article
          className="rounded-xl border border-line/80 bg-ink/50 p-3.5"
          data-testid="overview-samples"
        >
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold tracking-wider text-data">
            <Layers className="h-3.5 w-3.5" aria-hidden="true" />
            样本分工与边界
          </p>
          <ul className="mt-2 space-y-1.5 text-[11.5px] leading-5 text-muted">
            <li>
              <span className="font-mono text-paper/85">runtime</span> · 调用堆栈：initial-exec
              TLS、.init_array / .fini_array 与 atexit；真实 PIE。
            </li>
            <li>
              <span className="font-mono text-paper/85">runtime_order</span> · 顺序对照：优先级 ctor /
              dtor 与两个 atexit 的 LIFO 顺序；没有 PT_TLS。
            </li>
            <li>
              <span className="font-mono text-paper/85">libtls.so.1</span> +{' '}
              <span className="font-mono text-paper/85">runtime_tls</span>：global-dynamic TLS，真实
              DTPMOD64 / DTPOFF64 GOT 槽与 __tls_get_addr@plt 调用。
            </li>
            <li>
              <span className="text-paper/85">边界：</span>__libc_start_main、exit、__run_exit_handlers、_dl_fini
              与 TLS 建立顺序是参考实现；双线程 TLS 副本与 %fs 基址是教学模拟，详见 03。
            </li>
          </ul>
        </article>
      </div>
    </section>
  );
}
