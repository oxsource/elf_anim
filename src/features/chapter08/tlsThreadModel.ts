import type { RuntimeTlsSymbol } from './runtimeModel';

/**
 * Thread-local storage memory model for Chapter 08.
 *
 * Layout facts (PT_TLS geometry, .tdata bytes, .tbss size, STT_TLS offsets)
 * are read from the real ELF via `RuntimeTlsInfo`. The simulated part is the
 * per-thread state: two threads, each holding its own copy of the TLS block
 * plus a %fs base that points at its own TCB.
 */

export type TlsThreadId = 'a' | 'b';

export type TlsThreadState = {
  /** Current per-thread values keyed by STT_TLS symbol name. */
  values: Record<string, number>;
};

export type TlsBlockRow =
  | {
      kind: 'tcb';
      key: string;
      /** %fs-relative offset, e.g. fs+0. */
      tpLabel: string;
      title: string;
      detail: string;
    }
  | {
      kind: 'gap';
      key: string;
      tpLabel: string;
      bytes: number;
    }
  | {
      kind: 'tls';
      key: string;
      tpLabel: string;
      symbol: RuntimeTlsSymbol;
      section: string;
      initialBytes: string[];
    };

/** Format a signed %fs-relative offset the way glibc / objdump show it. */
export function formatTp(offset: number): string {
  if (offset < 0) return `fs-${(-offset).toString(16)}`;
  if (offset === 0) return 'fs+0';
  return `fs+${offset.toString(16)}`;
}

/** Initial per-thread values come straight from the real ELF initials. */
export function initialTlsValues(symbols: RuntimeTlsSymbol[]): Record<string, number> {
  const values: Record<string, number> = {};
  for (const symbol of symbols) values[symbol.name] = symbol.initialValue;
  return values;
}

/**
 * Lay out the per-thread TLS block from the top of the block downwards:
 * TCB (%fs:0) first, then the highest-offset symbol (lowest %fs address),
 * down to the lowest-offset symbol. This matches the x86-64 variant II layout
 * where the TLS block sits at negative %fs offsets and the TCB sits at %fs:0.
 */
export function buildTlsBlock(symbols: RuntimeTlsSymbol[], ptTlsMemsz: number): TlsBlockRow[] {
  const rows: TlsBlockRow[] = [
    {
      kind: 'tcb',
      key: 'tcb',
      tpLabel: 'fs+0',
      title: 'TCB（线程控制块）',
      detail: 'FS 基址指向这里；地址随 ASLR 变化，仅示意',
    },
  ];

  const sorted = [...symbols].sort((a, b) => b.offset - a.offset);
  for (const symbol of sorted) {
    const initialBytes = symbol.initialHex.split(' ').filter(Boolean);
    rows.push({
      kind: 'tls',
      key: `tls-${symbol.name}`,
      tpLabel: formatTp(symbol.tpOffset),
      symbol,
      section: symbol.section,
      initialBytes:
        initialBytes.length > 0
          ? initialBytes
          : Array.from({ length: symbol.size }, () => '00'),
    });
  }

  // If PT_TLS memsz leaves room that no symbol covers, show the hole so the
  // reader can see the distance between the addresses on the %fs axis.
  const memsz = ptTlsMemsz > 0 ? ptTlsMemsz : Math.max(0, ...sorted.map((s) => s.offset + s.size));
  const covered = new Set<number>();
  for (const symbol of sorted) {
    for (let i = 0; i < symbol.size; i += 1) covered.add(symbol.offset + i);
  }
  const uncovered = Array.from({ length: memsz }, (_, i) => i).filter((offset) => !covered.has(offset));
  if (uncovered.length > 0) {
    const first = uncovered[0]!;
    rows.push({
      kind: 'gap',
      key: 'gap-unused',
      tpLabel: formatTp(-(memsz - first)),
      bytes: uncovered.length,
    });
  }
  return rows;
}

/** Encode a 32-bit little-endian value as 4 hex bytes (low byte first). */
export function valueToBytes(value: number): string[] {
  const out: string[] = [];
  let v = value >>> 0;
  for (let i = 0; i < 4; i += 1) {
    out.push((v & 0xff).toString(16).padStart(2, '0'));
    v >>>= 8;
  }
  return out;
}

/** Byte-level interpretation of the current per-thread value for a TLS symbol. */
export function threadBytesFor(symbol: RuntimeTlsSymbol, value: number): string[] {
  if (symbol.size === 4) return valueToBytes(value);
  const raw = symbol.initialHex.split(' ').filter(Boolean);
  return raw.length > 0 ? raw : ['00'];
}

export function formatTlsValue(value: number): string {
  return `0x${value.toString(16)}`;
}

/**
 * How the sample prints each variable: `tls_counter` uses printf "0x%x",
 * while `tls_zero` is printed with "%d" (see src/runtime/runtime.c). Keep the
 * two in the same notation as the real run output so the numbers can be
 * cross-checked against `run.stdout`.
 */
export function formatTlsDisplay(symbolName: string, value: number): string {
  return symbolName === 'tls_counter' ? formatTlsValue(value) : value.toString();
}

/** Shift the simulated per-thread write one step forward. */
export function applyTlsWrite(state: TlsThreadState): TlsThreadState {
  return {
    values: {
      ...state.values,
      tls_counter: (state.values.tls_counter ?? 0) + 1,
      tls_zero: 7,
    },
  };
}

export type TlsStep = {
  id: 'thread-a' | 'thread-b' | 'isolation' | 'gd';
  label: string;
  detail: string;
};

/** Four static beats of the chapter-08 TLS walk, driven by real offsets + live state. */
export function buildTlsThreadSteps(
  symbols: RuntimeTlsSymbol[],
  stateA: TlsThreadState,
  stateB: TlsThreadState,
): TlsStep[] {
  const counter = symbols.find((symbol) => symbol.name === 'tls_counter');
  const zero = symbols.find((symbol) => symbol.name === 'tls_zero');
  const counterOffset = counter ? formatTp(counter.tpOffset) : 'fs-8';
  const zeroOffset = zero ? formatTp(zero.tpOffset) : 'fs-4';
  const aCounter = stateA.values.tls_counter ?? 0;
  const aZero = stateA.values.tls_zero ?? 0;
  const bCounter = stateB.values.tls_counter ?? 0;
  const bZero = stateB.values.tls_zero ?? 0;
  return [
    {
      id: 'thread-a',
      label: '线程 A 的副本',
      detail: `fs 指向 A 的 TCB；${counterOffset} = tls_counter = ${formatTlsDisplay('tls_counter', aCounter)}，${zeroOffset} = tls_zero = ${formatTlsDisplay('tls_zero', aZero)}`,
    },
    {
      id: 'thread-b',
      label: '线程 B 的副本',
      detail: `fs 指向 B 的 TCB；${counterOffset} = tls_counter = ${formatTlsDisplay('tls_counter', bCounter)}，${zeroOffset} = tls_zero = ${formatTlsDisplay('tls_zero', bZero)}`,
    },
    {
      id: 'isolation',
      label: '同一个偏移，两份字节',
      detail: `代码里的 fs 偏移写死不变（IE 指令都用 ${counterOffset} / ${zeroOffset}）；换线程只是换 %fs 基址，所以两份副本可以各写各的`,
    },
    {
      id: 'gd',
      label: 'GD 换一种寻址',
      detail:
        '共享库不能在编译期写死 fs 偏移：GOT 里放 DTPMOD64 / DTPOFF64 索引对，运行时经 __tls_get_addr 算出当前线程的地址',
    },
  ];
}
