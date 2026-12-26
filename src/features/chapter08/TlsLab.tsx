import { useMemo, useState } from 'react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { formatTp } from './runtimeModel';
import type { RuntimeData } from './useRuntimeData';

type ThreadState = { counter: number; zero: number };

function ThreadCard({
  label,
  fsLabel,
  state,
  counterTp,
  zeroTp,
  testId,
  counterTestId,
  zeroTestId,
  active,
}: {
  label: string;
  fsLabel: string;
  state: ThreadState;
  counterTp: string;
  zeroTp: string;
  testId: string;
  counterTestId: string;
  zeroTestId: string;
  active: boolean;
}) {
  return (
    <div
      data-testid={testId}
      className={`min-w-0 rounded-xl border p-3 transition-colors ${
        active ? 'border-bss/50 bg-bss/10' : 'border-line bg-ink/45'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[12px] font-semibold text-paper">{label}</span>
        <span className="font-mono text-[10px] text-muted">%fs → {fsLabel}</span>
      </div>
      <ol className="mt-2.5 space-y-1.5 font-mono text-[11px]">
        <li className="rounded-lg border border-line/70 bg-surface/60 px-2.5 py-1.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
            <span className="min-w-0 break-words text-muted">tp + 0x0（%fs）</span>
            <span className="min-w-0 break-words text-paper/85">TCB（线程控制块）</span>
          </div>
          <p className="mt-0.5 text-[10px] text-muted">FS 基址指向这里；地址随 ASLR 变化，仅示意</p>
        </li>
        <li className="rounded-lg border border-bss/35 bg-bss/5 px-2.5 py-1.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
            <span className="min-w-0 break-words text-bss">{zeroTp} · tls_zero</span>
            <span
              data-testid={zeroTestId}
              className="shrink-0 text-[13px] font-semibold text-paper"
            >
              {state.zero}
            </span>
          </div>
          <p className="mt-0.5 text-[10px] text-muted">offset 4 in .tbss（零初始化）</p>
        </li>
        <li className="rounded-lg border border-bss/35 bg-bss/5 px-2.5 py-1.5">
          <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
            <span className="min-w-0 break-words text-bss">{counterTp} · tls_counter</span>
            <span
              data-testid={counterTestId}
              className="shrink-0 text-[13px] font-semibold text-paper"
            >
              0x{state.counter.toString(16)}
            </span>
          </div>
          <p className="mt-0.5 text-[10px] text-muted">offset 0 in .tdata（初值 0x1234）</p>
        </li>
      </ol>
    </div>
  );
}

export function TlsLab({ data }: { data: RuntimeData }) {
  const tls = data.facts.runtime.tls;
  const counterSymbol = tls?.symbols.find((symbol) => symbol.name === 'tls_counter');
  const zeroSymbol = tls?.symbols.find((symbol) => symbol.name === 'tls_zero');
  const initial = useMemo<ThreadState>(
    () => ({ counter: counterSymbol?.initialValue ?? 0, zero: zeroSymbol?.initialValue ?? 0 }),
    [counterSymbol, zeroSymbol],
  );

  const [threadA, setThreadA] = useState<ThreadState>(initial);
  const [threadB, setThreadB] = useState<ThreadState>(initial);
  const [lastThread, setLastThread] = useState<'a' | 'b' | null>(null);
  const [log, setLog] = useState<string[]>([
    `初始：线程 A / B 各有一份真实 .tdata/.tbss 副本（tls_counter=0x${initial.counter.toString(16)}，tls_zero=${initial.zero}）`,
  ]);

  if (!tls || !counterSymbol || !zeroSymbol) {
    return null;
  }

  const counterTp = formatTp(counterSymbol.tpOffset);
  const zeroTp = formatTp(zeroSymbol.tpOffset);
  const writeThread = (target: 'a' | 'b') => {
    const current = target === 'a' ? threadA : threadB;
    const next = { counter: current.counter + 1, zero: 7 };
    if (target === 'a') setThreadA(next);
    else setThreadB(next);
    setLastThread(target);
    const other = target === 'a' ? threadB : threadA;
    setLog((previous) => [
      ...previous,
      `线程 ${target.toUpperCase()}：tls_counter 0x${current.counter.toString(16)} → 0x${next.counter.toString(16)}；tls_zero ${current.zero} → ${next.zero}（线程 ${target === 'a' ? 'B' : 'A'} 仍是 0x${other.counter.toString(16)} / ${other.zero}）`,
    ]);
  };
  const resetThreads = () => {
    setThreadA(initial);
    setThreadB(initial);
    setLastThread(null);
    setLog([
      `重置：两个线程恢复真实初值（tls_counter=0x${initial.counter.toString(16)}，tls_zero=${initial.zero}）`,
    ]);
  };

  const gd = data.gd;
  const consumerTls = data.inputs.runtime_tls;

  return (
    <section className="panel overflow-hidden p-5 sm:p-6" data-testid="tls-lab" aria-label="TLS 实验室">
      <SectionHeading
        eyebrow="03 · TLS"
        title="TLS 与线程副本"
        description="真实读取 runtime 的 PT_TLS、.tdata 初值、.tbss 大小与 STT_TLS 符号偏移，并核对 main 里的 fs: 指令字节；再用两个教学线程观察为什么一个线程的修改不会影响另一个线程。最后用 libtls.so.1 + runtime_tls 对照 global-dynamic TLS 的真实 GOT 重定位。"
        right={
          <>
            <RealBadge>真实 ELF · PT_TLS / .tdata / .tbss / STT_TLS / GD 重定位</RealBadge>
            <DemoBadge>教学模拟 · 双线程副本与 %fs 基址</DemoBadge>
          </>
        }
      />

      <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]">
        <div
          className="min-w-0 rounded-xl border border-line/80 bg-ink/45 p-3"
          data-testid="tls-layout"
        >
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted">真实 TLS 模板（runtime · initial-exec）</p>
          <dl className="mt-2 grid grid-cols-2 gap-1.5 font-mono text-[11px]">
            <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
              <dt className="text-[10px] text-muted">PT_TLS</dt>
              <dd className="text-paper/90">index {tls.ptTls?.index} · {tls.ptTls ? hexPad(tls.ptTls.vaddr) : '—'}</dd>
            </div>
            <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
              <dt className="text-[10px] text-muted">filesz / memsz / align</dt>
              <dd className="text-paper/90">
                {tls.ptTls?.filesz} / {tls.ptTls?.memsz} / {tls.ptTls?.align}
              </dd>
            </div>
            <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
              <dt className="text-[10px] text-muted">.tdata（{tls.tdata?.size} B）</dt>
              <dd className="text-paper/90">{tls.tdata?.bytesHex}</dd>
            </div>
            <div className="rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5">
              <dt className="text-[10px] text-muted">.tbss（NOBITS）</dt>
              <dd className="text-paper/90">{tls.tbss?.size} B · 清零</dd>
            </div>
          </dl>
          <ul className="mt-2.5 space-y-1.5">
            {tls.symbols.map((symbol) => (
              <li
                key={symbol.name}
                className="rounded-lg border border-bss/30 bg-bss/5 px-2.5 py-1.5 font-mono text-[11px]"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-bss">{symbol.name}</span>
                  <span className="text-paper/90">
                    offset {symbol.offset} · {symbol.size} B · {formatTp(symbol.tpOffset)}
                  </span>
                </div>
                <p className="mt-0.5 text-[10px] text-muted">
                  {symbol.section} · 初值 {symbol.initialHex} · 由 PT_TLS.memsz ({tls.ptTls?.memsz}) 与符号偏移推导
                </p>
              </li>
            ))}
          </ul>
          <div className="mt-2.5 rounded-lg border border-line/70 bg-ink/70 p-2.5" data-testid="tls-ie-code">
            <p className="font-mono text-[10px] text-muted">main 里的真实 fs: 指令（字节扫描核对）</p>
            <ul className="mt-1.5 space-y-1 font-mono text-[10.5px]">
              {tls.accesses.slice(0, 6).map((access) => (
                <li key={`${access.va}-${access.symbol}`} className="flex flex-wrap gap-x-2 text-paper/85">
                  <span className="text-rodata">{hexPad(access.va)}</span>
                  <span>{access.kind === 'read' ? '读' : '写'} {access.symbol}</span>
                  <span className="text-muted">{access.bytesHex}</span>
                </li>
              ))}
            </ul>
          </div>
        </div>

        <div
          className="min-w-0 rounded-xl border border-line/80 bg-ink/45 p-3"
          data-testid="tls-threads"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-wider text-muted">双线程模型（教学模拟）</p>
            <span className="rounded-full border border-dyn/35 bg-dyn/10 px-2 py-0.5 font-mono text-[10px] text-dyn">
              %fs 基址为示意，不写死地址
            </span>
          </div>
          <div className="mt-2.5 grid min-w-0 gap-2.5 sm:grid-cols-2">
            <ThreadCard
              label="线程 A · 主线程示意"
              fsLabel="FS_A（示意）"
              state={threadA}
              counterTp={counterTp}
              zeroTp={zeroTp}
              testId="tls-thread-a"
              counterTestId="tls-a-counter"
              zeroTestId="tls-a-zero"
              active={lastThread === 'a'}
            />
            <ThreadCard
              label="线程 B · 新线程示意"
              fsLabel="FS_B（示意）"
              state={threadB}
              counterTp={counterTp}
              zeroTp={zeroTp}
              testId="tls-thread-b"
              counterTestId="tls-b-counter"
              zeroTestId="tls-b-zero"
              active={lastThread === 'b'}
            />
          </div>
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            <button
              type="button"
              data-testid="tls-write-a"
              onClick={() => writeThread('a')}
              className="rounded-lg border border-bss/45 bg-bss/10 px-2.5 py-1.5 font-mono text-[11px] text-bss transition-colors hover:bg-bss/15"
            >
              线程 A：tls_counter += 1；tls_zero = 7
            </button>
            <button
              type="button"
              data-testid="tls-write-b"
              onClick={() => writeThread('b')}
              className="rounded-lg border border-bss/45 bg-bss/10 px-2.5 py-1.5 font-mono text-[11px] text-bss transition-colors hover:bg-bss/15"
            >
              线程 B：tls_counter += 1；tls_zero = 7
            </button>
            <button
              type="button"
              data-testid="tls-reset"
              onClick={resetThreads}
              className="rounded-lg border border-line bg-surface/70 px-2.5 py-1.5 font-mono text-[11px] text-muted transition-colors hover:border-code/40 hover:text-paper"
            >
              重置
            </button>
          </div>
          <ul className="mt-2.5 max-h-28 space-y-1 overflow-y-auto rounded-lg border border-line/70 bg-ink/70 p-2 font-mono text-[10.5px] leading-5" data-testid="tls-log">
            {log.map((entry, index) => (
              <li key={`${entry}-${index}`} className={index === log.length - 1 ? 'text-paper/90' : 'text-muted'}>
                <span className="mr-1 text-bss">$</span>
                {entry}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-[11px] leading-5 text-muted">
            教学模拟：真实 runtime 只在主线程运行；两个线程各自拥有同一份 .tdata/.tbss 镜像与独立的 %fs 基址，因此线程 A 写入后线程 B 的值不变。初始值与 fs 偏移（{counterTp} / {zeroTp}）来自真实 ELF。
          </p>
        </div>
      </div>

      <div className="mt-4 rounded-2xl border border-line bg-surface/55 p-4" data-testid="tls-gd-card">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="font-mono text-[10px] font-semibold uppercase tracking-wider text-code">
              IE vs GD · real evidence
            </p>
            <h3 className="mt-1.5 text-[16px] font-semibold leading-snug text-paper">
              initial-exec vs global-dynamic
            </h3>
            <p className="mt-1.5 max-w-4xl text-[12.5px] leading-5 text-muted">
              runtime 的 main 用固定 fs 偏移（initial-exec / static TLS）；而共享库 libtls.so.1 编译为
              -fPIC -ftls-model=global-dynamic，函数里真实调用 __tls_get_addr@plt，GOT 槽由
              R_X86_64_DTPMOD64 / DTPOFF64 重定位。注意：在 PIE 可执行文件里直接加
              -ftls-model=global-dynamic 会被 GNU ld 松弛成本地访问，所以 GD 的正例放在共享库。
            </p>
          </div>
          <RealBadge>真实 ELF · libtls.so.1 + runtime_tls</RealBadge>
        </div>
        <div className="mt-4 grid min-w-0 gap-3 lg:grid-cols-2">
          <div
            className="min-w-0 rounded-xl border border-line/80 bg-ink/45 p-3"
            data-testid="tls-gd-info"
          >
            <p className="font-mono text-[11px] font-semibold text-rodata">libtls.so.1 · 共享库（global-dynamic）</p>
            <p className="mt-1 font-mono text-[10.5px] leading-5 text-muted">
              PT_TLS {gd.lib.ptTls ? `${hexPad(gd.lib.ptTls.vaddr)} · filesz ${gd.lib.ptTls.filesz} · memsz ${gd.lib.ptTls.memsz} · align ${gd.lib.ptTls.align}` : '—'} · .tdata {gd.lib.tdata?.bytesHex ?? '—'} ·
              symbols {gd.lib.symbols.map((symbol) => `${symbol.name}@${symbol.offset}`).join('、')}
            </p>
            <div className="mt-2 rounded-lg border border-line/70 bg-ink/70 p-2.5" data-testid="tls-gd-relocs">
              <p className="font-mono text-[10px] text-muted">GOT 中的 TLS 索引对（.rela.dyn）</p>
              <ul className="mt-1.5 space-y-1 font-mono text-[10.5px]">
                {gd.lib.gdRelocations.map((rel) => (
                  <li key={rel.symbol} className="flex flex-wrap items-center gap-x-2">
                    <span className="text-dyn">{rel.symbol}</span>
                    <span className="text-paper/85">DTPMOD64 @ {hexPad(rel.moduleSlot)}</span>
                    <span className="text-muted">+</span>
                    <span className="text-paper/85">DTPOFF64 @ {hexPad(rel.offsetSlot)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="mt-2 rounded-lg border border-line/70 bg-ink/70 p-2.5" data-testid="tls-gd-calls">
              <p className="font-mono text-[10px] text-muted">__tls_get_addr@plt 调用与 TLS 索引参数</p>
              {gd.lib.jumpSlot && (
                <p className="mt-1.5 font-mono text-[10.5px] text-paper/85">
                  JUMP_SLOT {hexPad(gd.lib.jumpSlot.slot)} → {gd.lib.jumpSlot.symbol}
                  {gd.lib.pltStub !== undefined ? ` · .plt.sec 桩 ${hexPad(gd.lib.pltStub)}` : ''}
                </p>
              )}
              <ul className="mt-1.5 space-y-1 font-mono text-[10.5px]">
                {gd.lib.gdCalls.map((call) => (
                  <li key={`${call.functionName}-${call.va}`} className="flex flex-wrap gap-x-2">
                    <span className="text-code">{call.functionName}</span>
                    <span className="text-paper/85">call @ {hexPad(call.va)}</span>
                    <span className="text-muted">{call.bytesHex}</span>
                    <span className="text-rodata">→ {hexPad(call.target)}</span>
                  </li>
                ))}
                {gd.lib.indexLea && (
                  <li className="flex flex-wrap gap-x-2">
                    <span className="text-code">{gd.lib.indexLea.functionName}</span>
                    <span className="text-paper/85">lea rdi @ {hexPad(gd.lib.indexLea.va)}</span>
                    <span className="text-muted">{gd.lib.indexLea.bytesHex}</span>
                    <span className="text-dyn">→ {hexPad(gd.lib.indexLea.target)}（tls_counter 索引对）</span>
                  </li>
                )}
              </ul>
            </div>
          </div>

          <div
            className="min-w-0 rounded-xl border border-line/80 bg-ink/45 p-3"
            data-testid="tls-gd-consumer"
          >
            <p className="font-mono text-[11px] font-semibold text-data">runtime_tls · 消费者（{consumerTls.path}）</p>
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-muted">
              DT_NEEDED {gd.consumer.needed.join('、')} · RUNPATH {gd.consumer.runpath ?? '—'}
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-line/70 bg-ink/70 p-2.5">
                <p className="font-mono text-[10px] text-muted">直接读 extern __thread（.rela.dyn）</p>
                <ul className="mt-1.5 space-y-1 font-mono text-[10.5px]">
                  {gd.consumer.tpoffSlots.map((slot) => (
                    <li key={slot.symbol} className="text-paper/85">
                      <span className="text-dyn">{slot.symbol.split('@')[0]}</span> · R_X86_64_TPOFF64 @ {hexPad(slot.slot)}
                    </li>
                  ))}
                </ul>
              </div>
              <div className="rounded-lg border border-line/70 bg-ink/70 p-2.5">
                <p className="font-mono text-[10px] text-muted">外部函数（.rela.plt JUMP_SLOT）</p>
                <ul className="mt-1.5 space-y-1 font-mono text-[10.5px]">
                  {gd.consumer.pltSymbols.map((slot) => (
                    <li key={`${slot.symbol}-${slot.slot}`} className="text-paper/85">
                      <span className="text-code">{slot.symbol.split('@')[0]}</span> @ {hexPad(slot.slot)}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div className="mt-2 rounded-lg border border-rodata/25 bg-rodata/5 p-2.5" data-testid="tls-gd-run">
              <p className="font-mono text-[10px] text-muted">真实运行输出（runtime/runtime_tls）</p>
              <pre className="mt-1.5 whitespace-pre-wrap break-words font-mono text-[10.5px] leading-5 text-paper/85">
                {gd.runStdout.join('\n')}
              </pre>
            </div>
            <p className="mt-2 text-[11px] leading-5 text-muted">
              边界：GOT 槽、重定位类型、调用点字节与运行输出都是真实的；ld.so 如何计算 module id、分配 TLS 块并在 TPOFF64 / DTPMOD64 中回填，属于参考实现，不在此展开。
            </p>
          </div>
        </div>
      </div>
    </section>
  );
}
