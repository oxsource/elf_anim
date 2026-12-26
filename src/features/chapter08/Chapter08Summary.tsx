import { Link } from 'react-router-dom';
import { ArrowRight, Info, Terminal } from 'lucide-react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { formatTp } from './runtimeModel';
import type { RuntimeData } from './useRuntimeData';

const fmt = (value: number | bigint) => hexPad(value);

export function Chapter08Summary({ data }: { data: RuntimeData }) {
  const runtime = data.facts.runtime;
  const order = data.facts.runtime_order;
  const tls = runtime.tls;
  const ptTls = tls?.ptTls;
  const counter = tls?.symbols.find((symbol) => symbol.name === 'tls_counter');
  const zero = tls?.symbols.find((symbol) => symbol.name === 'tls_zero');
  const start = runtime.symbols.start;
  const initSym = runtime.symbols.init;
  const finiSym = runtime.symbols.fini;
  const libcGot = runtime.got.libcStartMain;
  const gd = data.gd;
  const runtimeLines = data.timelines.runtime.lines;
  const orderLines = data.timelines.runtime_order.lines;
  const buildCommands = data.sample.build.commands.filter((command) =>
    ['runtime/runtime.c', 'runtime/runtime_order.c', 'runtime/libtls.c', 'runtime/runtime_tls.c'].some(
      (source) => command.includes(source),
    ),
  );

  const chain = [
    {
      tag: 'START & TLS · 入口与初始化',
      tone: 'text-code',
      title: '_start 把 main 交给 __libc_start_main，libc 建好 TLS',
      facts: [
        `${runtime.isPie ? 'PIE · ET_DYN' : 'ET_EXEC'} · e_entry ${fmt(runtime.entry)} = _start（${start?.size ?? '—'} B）`,
        `lea main ${fmt(runtime.startCheck.leaMain ?? 0)} · call GOT ${fmt(runtime.startCheck.callGotSlot ?? 0)} → ${libcGot?.symbol ?? '__libc_start_main'}`,
        `PT_TLS ${fmt(ptTls?.vaddr ?? 0)} · filesz ${ptTls?.filesz ?? '—'} / memsz ${ptTls?.memsz ?? '—'} · .tdata ${tls?.tdata?.bytesHex ?? '—'} → ${counter ? `${counter.name} @ ${formatTp(counter.tpOffset)}` : '—'} / ${zero ? formatTp(zero.tpOffset) : '—'}`,
      ],
    },
    {
      tag: 'INIT / FINI · 构造与退出顺序',
      tone: 'text-data',
      title: '构造按 .init_array 正序，析构倒序，atexit 后进先出',
      facts: [
        `runtime .init_array ${fmt(runtime.initArraySection?.addr ?? 0)}：${runtime.initArray.map((entry) => entry.displayName).join(' → ') || '—'}`,
        `.fini_array ${fmt(runtime.finiArraySection?.addr ?? 0)} 倒序：${[...runtime.finiArray].reverse().map((entry) => entry.displayName).join(' → ') || '—'} · DT_INIT ${fmt(initSym?.value ?? 0)} / DT_FINI ${fmt(finiSym?.value ?? 0)}`,
        `runtime_order：ctor ${order.initArray.filter((entry) => entry.role === 'user').map((entry) => entry.displayName).join(' → ') || '—'}；atexit 注册 ${order.handlers.map((handler) => handler.name).join(' → ') || '—'}（执行反向）；真实输出 ${runtimeLines.length} / ${orderLines.length} 行`,
      ],
    },
    {
      tag: 'TLS · initial-exec vs global-dynamic',
      tone: 'text-bss',
      title: '可执行文件用 fs 偏移，共享库经 __tls_get_addr',
      facts: [
        `runtime：initial-exec，main 的 ${tls?.accesses.length ?? 0} 处 fs: 访问；tls_counter 0x1234 → 0x1235、tls_zero 0 → 7`,
        `libtls.so.1：__tls_get_addr@plt ${gd.lib.pltStub !== undefined ? fmt(gd.lib.pltStub) : '—'}；DTPMOD64 / DTPOFF64 ${gd.lib.gdRelocations.map((rel) => `${fmt(rel.moduleSlot)} / ${fmt(rel.offsetSlot)}`).join('，') || '—'}`,
        `runtime_tls：R_X86_64_TPOFF64 @ ${gd.consumer.tpoffSlots.map((slot) => fmt(slot.slot)).join(' / ') || '—'} · ${gd.runStdout.at(-1) ?? '—'}`,
      ],
    },
  ];

  return (
    <section
      className="panel p-5 sm:p-6"
      aria-label="小结：真实 ELF 驱动从 _start 到 _exit 的运行时接力"
      data-testid="chapter-summary"
    >
      <SectionHeading
        eyebrow="04 · Wrap-up"
        title="小结"
        description="入口与控制流来自真实 ELF 与运行记录：_start 调 __libc_start_main，libc 建 TLS、跑构造函数、进入 main，最后按 atexit / .fini_array 的既定顺序退出；TLS 的两种模型分别用可执行文件与共享库的真实 GOT 证据核对。"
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
            <RealBadge>真实 ELF · e_entry / 符号 / 数组 / 字节 / GOT / TLS / stdout</RealBadge>
            <DemoBadge>参考实现 · glibc 内部流程</DemoBadge>
            <span className="mono-chip">教学模拟 · 双线程 TLS 副本</span>
          </div>
          <ul className="mt-2 space-y-1.5 text-[11.5px] leading-5 text-muted">
            <li>
              <span className="text-paper/85">真实数据：</span>ELF 头、_start / main / _init / _fini 与
              atexit 处理器字节、.init_array / .fini_array 与 R_X86_64_RELATIVE addend、GOT
              DTPMOD64 / DTPOFF64 / TPOFF64 槽、PT_TLS / .tdata / .tbss 与全部 stdout。
            </li>
            <li>
              <span className="text-paper/85">参考实现：</span>__libc_start_main、call_init、exit、
              __run_exit_handlers、_dl_fini 以及 ld.so 计算 module id / 分配 TLS 块的内部调用顺序；只解释流程，不写死 libc 地址。
            </li>
            <li>
              <span className="text-paper/85">教学模拟与停点：</span>双线程各持 .tdata/.tbss 副本与 %fs
              基址是页内示意；浏览器不执行 ELF，寄存器中的栈指针只写含义。本章停在进程退出，下一章转向 ELF 文件本身的加固与调试信息。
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
            <p>readelf -lW runtime/runtime</p>
            <p>readelf -x .tdata runtime/runtime</p>
            <p>objdump -d -M intel runtime/runtime | sed -n &apos;/&lt;_start&gt;:/,+8p&apos;</p>
            <p>./runtime/runtime</p>
            <p>./runtime/runtime_order</p>
            <p>./runtime/runtime_tls</p>
          </div>
          <div className="mt-2 space-y-1 font-mono text-[10px] leading-5 text-muted">
            <p>
              runtime：exit {data.artifacts.runtime.run?.exitCode ?? 0} · {runtimeLines.length} 行 stdout
            </p>
            <p>
              runtime_order：exit {data.artifacts.runtime_order.run?.exitCode ?? 0} ·{' '}
              {orderLines.length} 行 stdout
            </p>
            <p>runtime_tls：{gd.runStdout.length} 行 stdout · libtls.so.1 为 GD 共享库</p>
          </div>
          <details
            className="mt-2 rounded-lg border border-line/70 bg-ink/60 px-3 py-2"
            data-testid="build-commands"
          >
            <summary className="cursor-pointer text-[11px] font-medium text-paper/90">
              查看真实构建命令（{buildCommands.length} 条，来自 runtime 样本）
            </summary>
            <ol className="mt-2 space-y-1.5">
              {buildCommands.map((command, index) => (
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
          到这里，真实调用链已经从 <span className="font-mono">_start</span> 走到{' '}
          <span className="font-mono">_exit</span>；下一章回到 ELF 文件本身，看 RELRO / NX / PIE
          如何从字段与重定位看出来，并用 strip 与独立调试信息验证。
        </p>
        <Link
          to="/ch/09"
          data-testid="summary-to-ch09"
          className="inline-flex items-center gap-1.5 rounded-xl bg-code px-3.5 py-2 text-[12.5px] font-semibold text-ink transition-colors hover:bg-[#6ad4f5]"
        >
          下一章：安全、调试与 ELF 家族
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
