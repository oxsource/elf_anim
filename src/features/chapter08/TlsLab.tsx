import { useMemo, useRef, useState } from 'react';
import { DemoBadge, RealBadge, SectionHeading } from '../../components/Feedback';
import { hexPad } from '../../lib/format';
import { formatTp } from './runtimeModel';
import {
  applyTlsWrite,
  buildTlsBlock,
  buildTlsThreadSteps,
  formatTlsDisplay,
  formatTlsValue,
  initialTlsValues,
  threadBytesFor,
  type TlsBlockRow,
  type TlsThreadId,
  type TlsThreadState,
} from './tlsThreadModel';
import type { RuntimeData } from './useRuntimeData';

function MemoryRow({
  row,
  threadId,
  value,
  highlighted,
  onSelect,
}: {
  row: TlsBlockRow;
  threadId: TlsThreadId;
  value?: number;
  highlighted: boolean;
  onSelect: (symbol: string) => void;
}) {
  if (row.kind === 'tcb') {
    return (
      <div
        className="flex items-center justify-between gap-2 rounded-md border border-line/70 bg-surface/60 px-2 py-1.5"
        data-testid={`tls-tcb-${threadId}`}
      >
        <div className="min-w-0">
          <p className="font-mono text-[10px] text-paper/90">{row.title}</p>
          <p className="mt-0.5 truncate font-mono text-[9px] text-muted" title={row.detail}>
            {row.detail}
          </p>
        </div>
        <span className="shrink-0 rounded border border-line/70 px-1.5 py-0.5 font-mono text-[9px] text-paper/85">
          {row.tpLabel}
        </span>
      </div>
    );
  }
  if (row.kind === 'gap') {
    return (
      <div className="flex items-center justify-between gap-2 rounded-md border border-dashed border-line/60 bg-ink/40 px-2 py-1.5">
        <span className="font-mono text-[9.5px] text-muted">未覆盖区间（{row.bytes} B，清零）</span>
        <span className="font-mono text-[9.5px] text-muted">{row.tpLabel}</span>
      </div>
    );
  }
  const bytes = threadBytesFor(row.symbol, value ?? 0);
  const isTbss = row.section === '.tbss';
  return (
    <button
      type="button"
      data-testid={`tls-slot-${threadId}-${row.symbol.name}`}
      data-active={highlighted ? 'true' : undefined}
      onClick={() => onSelect(row.symbol.name)}
      className={`w-full rounded-md border px-2 py-1.5 text-left transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-code ${
        highlighted
          ? 'border-bss/60 bg-bss/10'
          : 'border-bss/30 bg-bss/5 hover:border-bss/50 hover:bg-bss/10'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5">
        <span className="min-w-0 break-all font-mono text-[10px] font-semibold text-bss">
          {row.tpLabel} · {row.symbol.name}
        </span>
        <span
          data-testid={`tls-${threadId}-${row.symbol.name === 'tls_counter' ? 'counter' : row.symbol.name === 'tls_zero' ? 'zero' : row.symbol.name}`}
          className="shrink-0 font-mono text-[11px] font-semibold text-paper"
        >
          {formatTlsDisplay(row.symbol.name, value ?? 0)}
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-1 font-mono text-[9px] leading-4">
        <span className="text-muted">字节</span>
        {bytes.map((byte, index) => (
          <span
            key={`${byte}-${index}`}
            className="rounded border border-line/70 bg-ink/60 px-1 py-px text-paper/85"
          >
            {byte}
          </span>
        ))}
        <span className="text-muted">
          {row.section} · offset {row.symbol.offset} · {row.symbol.size} B
        </span>
      </div>
      {isTbss && (
        <p className="mt-1 font-mono text-[9px] text-muted">.tbss 零初始化：只占内存，不占文件字节</p>
      )}
    </button>
  );
}

function ThreadColumn({
  id,
  title,
  fsCaption,
  block,
  state,
  activeSymbol,
  onSelectSymbol,
}: {
  id: TlsThreadId;
  title: string;
  fsCaption: string;
  block: TlsBlockRow[];
  state: TlsThreadState;
  activeSymbol: string | null;
  onSelectSymbol: (symbol: string) => void;
}) {
  const tlsRows = block.filter((row) => row.kind === 'tls');
  return (
    <div
      className="flex min-w-0 flex-col rounded-xl border border-line/80 bg-ink/45 p-3"
      data-testid={`tls-thread-${id}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-[11.5px] font-semibold text-paper">{title}</span>
        <span className="rounded-full border border-dyn/35 bg-dyn/10 px-2 py-0.5 font-mono text-[9.5px] text-dyn">
          %fs → {fsCaption}（示意）
        </span>
      </div>
      <p className="mt-1.5 font-mono text-[9.5px] leading-4 text-muted">
        同一份 .tdata/.tbss 镜像；线程只拥有自己的副本与 %fs 基址
      </p>
      <div className="mt-2 flex flex-col gap-1" aria-label={`线程 ${id.toUpperCase()} 的 TLS 内存块`}>
        {block.map((row) => (
          <MemoryRow
            key={row.key}
            row={row}
            threadId={id}
            value={row.kind === 'tls' ? (state.values[row.symbol.name] ?? 0) : undefined}
            highlighted={row.kind === 'tls' && activeSymbol === row.symbol.name}
            onSelect={onSelectSymbol}
          />
        ))}
      </div>
      <ul className="mt-2 space-y-0.5 font-mono text-[9px] leading-4 text-muted">
        {tlsRows.map((row) => {
          if (row.kind !== 'tls') return null;
          const value = state.values[row.symbol.name] ?? 0;
          return (
            <li key={row.key} className="flex flex-wrap items-center justify-between gap-x-2">
              <span>
                {row.symbol.name}
                {row.section === '.tdata' ? ' ← .tdata 初值' : ' ← .tbss 清零'}
              </span>
              <span className="text-paper/80">
                {formatTlsDisplay(row.symbol.name, value)} . 初值 {row.symbol.initialHex}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function TlsLab({ data }: { data: RuntimeData }) {
  const tls = data.facts.runtime.tls;
  const counterSymbol = tls?.symbols.find((symbol) => symbol.name === 'tls_counter');
  const zeroSymbol = tls?.symbols.find((symbol) => symbol.name === 'tls_zero');

  const block = useMemo(
    () => (tls ? buildTlsBlock(tls.symbols, tls.ptTls?.memsz ?? 0) : []),
    [tls],
  );
  const initial = useMemo<TlsThreadState>(
    () => ({ values: tls ? initialTlsValues(tls.symbols) : {} }),
    [tls],
  );

  const [threadA, setThreadA] = useState<TlsThreadState>(initial);
  const [threadB, setThreadB] = useState<TlsThreadState>(initial);
  const [activeSymbol, setActiveSymbol] = useState<string | null>(null);
  const [log, setLog] = useState<string[]>([
    `初始：线程 A / B 各有一份真实 .tdata/.tbss 副本（tls_counter=${formatTlsValue(initial.values.tls_counter ?? 0)}，tls_zero=${initial.values.tls_zero ?? 0}）`,
  ]);
  const logRef = useRef<HTMLUListElement>(null);
  if (!tls || !counterSymbol || !zeroSymbol) {
    return null;
  }

  const counterTp = formatTp(counterSymbol.tpOffset);
  const zeroTp = formatTp(zeroSymbol.tpOffset);
  const ptTls = tls.ptTls;
  const steps = buildTlsThreadSteps(tls.symbols, threadA, threadB);

  const scrollLog = () => {
    const node = logRef.current;
    if (node) node.scrollTop = node.scrollHeight;
  };

  const writeThread = (target: TlsThreadId) => {
    const current = target === 'a' ? threadA : threadB;
    const next = applyTlsWrite(current);
    if (target === 'a') setThreadA(next);
    else setThreadB(next);
    const other = target === 'a' ? threadB : threadA;
    const label = target.toUpperCase();
    const otherLabel = target === 'a' ? 'B' : 'A';
    setLog((previous) => [
      ...previous,
      `线程 ${label}：tls_counter ${formatTlsValue(current.values.tls_counter ?? 0)} → ${formatTlsValue(next.values.tls_counter ?? 0)}；tls_zero ${current.values.tls_zero ?? 0} → ${next.values.tls_zero ?? 0}；线程 ${otherLabel} 仍是 ${formatTlsValue(other.values.tls_counter ?? 0)} / ${other.values.tls_zero ?? 0}`,
    ]);
    requestAnimationFrame(scrollLog);
  };

  const resetThreads = () => {
    setThreadA(initial);
    setThreadB(initial);
    setLog([
      `重置：两个线程恢复真实初值（tls_counter=${formatTlsValue(initial.values.tls_counter ?? 0)}，tls_zero=${initial.values.tls_zero ?? 0}）`,
    ]);
  };

  const gd = data.gd;
  const consumerTls = data.inputs.runtime_tls;

  return (
    <section className="panel overflow-hidden p-5 sm:p-6" data-testid="tls-lab" aria-label="TLS 实验室">
      <SectionHeading
        eyebrow="03 · TLS"
        title="TLS 与线程副本"
        description="真实读取 runtime 的 PT_TLS、.tdata 初值、.tbss 大小与 STT_TLS 符号偏移，再把每个线程画成一块自己的内存结构：%fs 指向 TCB，TLS 变量按负向 %fs 偏移依次排开。用两个教学线程观察同一个偏移为什么互不影响，最后用 libtls.so.1 + runtime_tls 对照 global-dynamic TLS 的真实 GOT 重定位。"
        right={
          <>
            <RealBadge>真实 ELF · PT_TLS / .tdata / .tbss / STT_TLS / GD 重定位</RealBadge>
            <DemoBadge>教学模拟 · 双线程副本与 %fs 基址</DemoBadge>
          </>
        }
      />

      <div className="mt-4 rounded-xl border border-line/80 bg-ink/45 p-3" data-testid="tls-layout">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
            真实 TLS 模板（runtime · initial-exec）· 内存结构
          </p>
          <span className="font-mono text-[9.5px] text-muted">
            PT_TLS index {ptTls?.index ?? '—'} · vaddr {ptTls ? hexPad(ptTls.vaddr) : '—'} · filesz {ptTls?.filesz ?? '—'} / memsz {ptTls?.memsz ?? '—'} / align {ptTls?.align ?? '—'}
          </span>
        </div>
        <div className="mt-2 grid gap-1.5 font-mono text-[10.5px] leading-4 md:grid-cols-2">
          <p className="break-words rounded-lg border border-line/70 bg-surface/55 px-2.5 py-1.5 text-paper/85">
            <span className="text-muted">.tdata（{tls.tdata?.size ?? 0} B，有初值）</span>{' '}
            {tls.tdata?.bytesHex ?? '—'}
          </p>
          <p className="break-words rounded-lg border border-bss/25 bg-bss/5 px-2.5 py-1.5 text-paper/85">
            <span className="text-muted">.tbss（{tls.tbss?.size ?? 0} B，NOBITS 清零）</span> · 只占内存
          </p>
        </div>
        <div
          className="mt-3 rounded-xl border border-line/70 bg-ink/55 p-3"
          data-testid="tls-threads"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-mono text-[10px] uppercase tracking-wider text-code">
              两个线程实例 · 每列 = 一份独立的 TLS 内存块
            </p>
            <span className="rounded-full border border-dyn/35 bg-dyn/10 px-2 py-0.5 font-mono text-[9.5px] text-dyn">
              偏移来自真实 ELF · 地址示意
            </span>
          </div>
          <div className="mt-2.5 grid min-w-0 gap-2.5 md:grid-cols-2">
            <ThreadColumn
              id="a"
              title="线程 A · 主线程示意"
              fsCaption="FS_A"
              block={block}
              state={threadA}
              activeSymbol={activeSymbol}
              onSelectSymbol={setActiveSymbol}
            />
            <ThreadColumn
              id="b"
              title="线程 B · 新线程示意"
              fsCaption="FS_B"
              block={block}
              state={threadB}
              activeSymbol={activeSymbol}
              onSelectSymbol={setActiveSymbol}
            />
          </div>

          <div className="mt-3 flex flex-wrap items-center gap-1.5">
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
        </div>
      </div>

      <div
        className="mt-3 rounded-xl border border-code/25 bg-code/5 p-3"
        data-testid="tls-isolation"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[10px] uppercase tracking-wider text-code">同一个偏移，两份字节</p>
          <span className="font-mono text-[9.5px] text-muted">对照下面两列的实时值</span>
        </div>
        <p className="mt-1.5 max-w-4xl text-[11.5px] leading-5 text-muted">
          教学模拟：真实 runtime 只在主线程运行；两个线程各自拥有同一份 .tdata/.tbss 镜像与独立的 %fs
          基址。main 里写死的两条 fs 访问——{counterTp}（tls_counter）与 {zeroTp}（tls_zero）——对两个线程完全一样，但
          %fs 指向各自的 TCB，所以线程 A 写入后线程 B 的值不变。初始值与 fs 偏移来自真实 ELF；具体地址随 ASLR 变化，只写示意。
        </p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[380px] border-collapse text-left font-mono text-[10px]" data-testid="tls-isolation-table">
            <thead>
              <tr className="text-[9.5px] text-muted">
                <th scope="col" className="border-b border-line/70 px-2 py-1 font-medium">fs 偏移</th>
                <th scope="col" className="border-b border-line/70 px-2 py-1 font-medium">符号 · 初始字节</th>
                <th scope="col" className="border-b border-line/70 px-2 py-1 font-medium">线程 A</th>
                <th scope="col" className="border-b border-line/70 px-2 py-1 font-medium">线程 B</th>
              </tr>
            </thead>
            <tbody>
              {tls.symbols.map((symbol) => (
                <tr key={symbol.name} className="align-top text-paper/85">
                  <td className="border-b border-line/50 px-2 py-1 text-bss">{formatTp(symbol.tpOffset)}</td>
                  <td className="border-b border-line/50 px-2 py-1">
                    <span className="block">{symbol.name}</span>
                    <span className="block text-muted">{symbol.initialHex} · {symbol.section}</span>
                  </td>
                  <td className="border-b border-line/50 px-2 py-1">
                    <span className="block text-paper">
                      {formatTlsDisplay(symbol.name, threadA.values[symbol.name] ?? 0)}
                    </span>
                    <span className="block text-muted">
                      {threadBytesFor(symbol, threadA.values[symbol.name] ?? 0).join(' ')}
                    </span>
                  </td>
                  <td className="border-b border-line/50 px-2 py-1">
                    <span className="block text-paper">
                      {formatTlsDisplay(symbol.name, threadB.values[symbol.name] ?? 0)}
                    </span>
                    <span className="block text-muted">
                      {threadBytesFor(symbol, threadB.values[symbol.name] ?? 0).join(' ')}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ol className="mt-2 grid gap-1.5 sm:grid-cols-2 xl:grid-cols-4">
          {steps.map((item, index) => (
            <li
              key={item.id}
              className="flex min-w-0 items-start gap-1.5 rounded-lg border border-line/70 bg-ink/55 px-2.5 py-1.5"
            >
              <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border border-code/45 font-mono text-[8.5px] text-code">
                {index + 1}
              </span>
              <span className="min-w-0">
                <span className="block font-mono text-[10px] font-semibold text-paper">{item.label}</span>
                <span className="mt-0.5 block text-[10px] leading-4 text-muted">{item.detail}</span>
              </span>
            </li>
          ))}
        </ol>
      </div>

      <div className="mt-3 rounded-xl border border-line/80 bg-ink/45 p-3" data-testid="tls-ie-code">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[10px] uppercase tracking-wider text-muted">
            main 里的真实 fs: 指令（字节扫描核对）
          </p>
          <span className="font-mono text-[9.5px] text-muted">
            initial-exec：偏移在编译期确定，直接写进指令
          </span>
        </div>
        <ul className="mt-1.5 grid gap-x-3 gap-y-1 font-mono text-[10.5px] sm:grid-cols-2">
          {tls.accesses.slice(0, 6).map((access) => (
            <li key={`${access.va}-${access.symbol}`} className="flex flex-wrap gap-x-2 text-paper/85">
              <span className="text-rodata">{hexPad(access.va)}</span>
              <span>{access.kind === 'read' ? '读' : '写'} {access.symbol}</span>
              <span className="text-muted">{access.bytesHex}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-2.5">
        <ul
          ref={logRef}
          className="max-h-28 space-y-1 overflow-y-auto rounded-lg border border-line/70 bg-ink/70 p-2 font-mono text-[10.5px] leading-5"
          data-testid="tls-log"
          aria-label="线程写入记录"
        >
          {log.map((entry, index) => (
            <li key={`${entry}-${index}`} className={index === log.length - 1 ? 'text-paper/90' : 'text-muted'}>
              <span className="mr-1 text-bss">$</span>
              {entry}
            </li>
          ))}
        </ul>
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
            <p className="mt-1 break-words font-mono text-[10.5px] leading-5 text-muted">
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
