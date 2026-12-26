// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import type { SamplesManifest } from '../../data/samples';
import { buildCallTimeline } from './callTimelineModel';
import {
  buildRuntimeTimeline,
  extractGdTlsFacts,
  extractRuntimeFacts,
  type RuntimeElfInput,
} from './runtimeModel';
import {
  applyTlsWrite,
  buildTlsBlock,
  buildTlsThreadSteps,
  formatTlsDisplay,
  initialTlsValues,
  threadBytesFor,
  valueToBytes,
} from './tlsThreadModel';

const manifest = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'public/samples/manifest.json'), 'utf8'),
) as SamplesManifest;
const runtimeSample = manifest.samples.find((sample) => sample.id === 'runtime')!;

function loadInput(id: string): RuntimeElfInput {
  const artifact = runtimeSample.artifacts.find((candidate) => candidate.id === id);
  if (!artifact) throw new Error(`artifact not found: ${id}`);
  const bytes = new Uint8Array(
    readFileSync(path.resolve(process.cwd(), 'public/samples', artifact.path)),
  );
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return { id, path: artifact.path, elf: parsed.value, bytes };
}

function runStdout(id: string): string {
  const artifact = runtimeSample.artifacts.find((candidate) => candidate.id === id);
  if (!artifact?.run) throw new Error(`run output not found: ${id}`);
  return artifact.run.stdout;
}

const runtimeInput = loadInput('runtime');
const orderInput = loadInput('runtime_order');
const tlsInput = loadInput('runtime_tls');
const libTlsInput = loadInput('libtls.so.1');

const runtimeFacts = extractRuntimeFacts(runtimeInput);
const orderFacts = extractRuntimeFacts(orderInput);

describe('runtime facts extracted from the real runtime ELF', () => {
  it('locates _start, main, the __libc_start_main GOT slot and the hlt after the call', () => {
    expect(runtimeFacts.entry).toBe(0x10a0);
    expect(runtimeFacts.isPie).toBe(true);
    expect(runtimeFacts.interp).toBe('/lib64/ld-linux-x86-64.so.2');
    expect(runtimeFacts.symbols.start).toMatchObject({ name: '_start', value: 0x10a0, size: 38 });
    expect(runtimeFacts.symbols.main).toMatchObject({ name: 'main', value: 0x11d7, size: 137 });
    expect(runtimeFacts.startCheck).toEqual({
      leaMain: 0x11d7,
      callGotSlot: 0x3fd8,
      hltAt: 0x10c5,
    });
    expect(runtimeFacts.got.libcStartMain).toMatchObject({
      slot: 0x3fd8,
      symbol: '__libc_start_main@GLIBC_2.34',
    });
    expect(runtimeFacts.startBytesHex.startsWith('f3 0f 1e fa 31 ed 49 89 d1 5e 48 89 e2')).toBe(true);
  });

  it('reads .init_array / .fini_array through their R_X86_64_RELATIVE addends', () => {
    expect(runtimeFacts.initArraySection).toEqual({ addr: 0x3d98, size: 16 });
    expect(runtimeFacts.finiArraySection).toEqual({ addr: 0x3da8, size: 16 });
    expect(runtimeFacts.initArray).toMatchObject([
      { index: 0, slot: 0x3d98, addend: 0x1180, displayName: 'frame_dummy', role: 'crt' },
      { index: 1, slot: 0x3da0, addend: 0x1189, displayName: 'before_main', role: 'user' },
    ]);
    expect(runtimeFacts.finiArray).toMatchObject([
      { index: 0, slot: 0x3da8, addend: 0x1140, displayName: '__do_global_dtors_aux', role: 'crt' },
      { index: 1, slot: 0x3db0, addend: 0x11a3, displayName: 'after_main', role: 'user' },
    ]);
    for (const entry of [...runtimeFacts.initArray, ...runtimeFacts.finiArray]) {
      expect(entry.relocationType).toBe('R_X86_64_RELATIVE');
      expect(entry.fileValue).toBe(entry.addend);
    }
    expect(runtimeFacts.symbols.init?.value).toBe(0x1000);
    expect(runtimeFacts.symbols.fini?.value).toBe(0x1274);
    expect(runtimeFacts.initBytesHex?.startsWith('f3 0f 1e fa 48 83 ec 08')).toBe(true);
    expect(runtimeFacts.finiBytesHex).toBe('f3 0f 1e fa 48 83 ec 08 48 83 c4 08 c3');
  });

  it('finds real atexit registration calls, handlers and printf call sites', () => {
    expect(runtimeFacts.symbols.atexit?.value).toBe(0x1260);
    expect(runtimeFacts.atexitCallSites).toEqual([
      { va: 0x11e9, target: 0x1260, bytesHex: 'e8 72 00 00 00' },
    ]);
    expect(runtimeFacts.handlers).toEqual([{ name: 'on_exit_handler', va: 0x11bd }]);
    expect(runtimeFacts.printfCallSites.map((site) => site.va)).toEqual([0x120f, 0x1254]);
    expect(runtimeFacts.putsCallSites).toEqual([]);
    expect(runtimeFacts.got.printf).toMatchObject({ slot: 0x3fc8, symbol: 'printf@GLIBC_2.2.5', stub: 0x1080 });
    expect(runtimeFacts.got.puts).toMatchObject({ slot: 0x3fc0, symbol: 'puts@GLIBC_2.2.5', stub: 0x1070 });
    expect(runtimeFacts.got.cxaFinalize?.slot).toBe(0x3ff8);
    expect(runtimeFacts.got.cxaAtexit?.slot).toBe(0x3fd0);
    expect(runtimeFacts.completedSymbol).toEqual({ name: 'completed.0', va: 0x4010 });
  });

  it('extracts PT_TLS, .tdata/.tbss, STT_TLS offsets and verifies the fs: instructions', () => {
    const tls = runtimeFacts.tls!;
    expect(tls.ptTls).toEqual({ index: 9, vaddr: 0x3d94, filesz: 4, memsz: 8, align: 4 });
    expect(tls.tdata).toMatchObject({ addr: 0x3d94, size: 4, bytesHex: '34 12 00 00' });
    expect(tls.tbss).toEqual({ addr: 0x3d98, size: 4 });
    expect(tls.symbols).toMatchObject([
      {
        name: 'tls_counter',
        offset: 0,
        size: 4,
        section: '.tdata',
        initialHex: '34 12 00 00',
        initialValue: 0x1234,
        tpOffset: -8,
      },
      {
        name: 'tls_zero',
        offset: 4,
        size: 4,
        section: '.tbss',
        initialHex: '00 00 00 00',
        initialValue: 0,
        tpOffset: -4,
      },
    ]);
    const byVa = new Map(tls.accesses.map((access) => [access.va, access]));
    expect(byVa.get(0x11ee)).toMatchObject({
      symbol: 'tls_zero',
      bytesHex: '64 8b 14 25 fc ff ff ff',
      kind: 'read',
    });
    expect(byVa.get(0x11f6)).toMatchObject({
      symbol: 'tls_counter',
      bytesHex: '64 8b 04 25 f8 ff ff ff',
      kind: 'read',
    });
    expect(byVa.get(0x121f)).toMatchObject({
      symbol: 'tls_counter',
      bytesHex: '64 89 04 25 f8 ff ff ff',
      kind: 'write',
    });
    expect(byVa.get(0x1227)).toMatchObject({
      symbol: 'tls_zero',
      bytesHex: '64 c7 04 25 fc ff ff ff 07 00 00 00',
      kind: 'write',
    });
  });

  it('orders multiple constructors/destructors by priority in runtime_order and reads its two atexit handlers', () => {
    expect(orderFacts.entry).toBe(0x1080);
    expect(orderFacts.symbols.main?.value).toBe(0x1239);
    expect(orderFacts.tls).toBeUndefined();
    expect(orderFacts.initArray.map((entry) => [entry.displayName, entry.role, entry.addend])).toEqual([
      ['ctor_first', 'user', 0x1169],
      ['ctor_second', 'user', 0x1183],
      ['frame_dummy', 'crt', 0x1160],
      ['ctor_default', 'user', 0x11d1],
    ]);
    expect(orderFacts.finiArray.map((entry) => [entry.displayName, entry.role, entry.addend])).toEqual([
      ['dtor_first', 'user', 0x119d],
      ['dtor_second', 'user', 0x11b7],
      ['__do_global_dtors_aux', 'crt', 0x1120],
      ['dtor_default', 'user', 0x11eb],
    ]);
    expect(orderFacts.handlers).toEqual([
      { name: 'on_exit_first', va: 0x1205 },
      { name: 'on_exit_second', va: 0x121f },
    ]);
    expect(orderFacts.atexitCallSites.map((site) => site.va)).toHaveLength(2);
    expect(orderFacts.putsCallSites).toHaveLength(1);
    expect(orderFacts.printfCallSites).toEqual([]);
  });
});

describe('runtime relay timeline matches the real recorded stdout', () => {
  it('walks runtime from _start through TLS init, ctors, main, atexit, dtors and _exit', () => {
    const timeline = buildRuntimeTimeline(runtimeFacts, runStdout('runtime'));
    expect(timeline.steps.map((step) => step.id)).toEqual([
      'entry',
      'start-args',
      'start-call',
      'libc-start',
      'tls-init',
      'call-init',
      'init-0',
      'init-1',
      'main-atexit',
      'main-output-0',
      'main-output-1',
      'main-return',
      'exit',
      'atexit-0',
      'fini-1',
      'fini-0',
      'call-fini',
      'exit-kernel',
    ]);

    // Every recorded stdout line is emitted exactly once, in the real order.
    expect(timeline.steps.flatMap((step) => step.newOutput ?? [])).toEqual(timeline.lines);
    expect(timeline.lines).toEqual([
      '[ctor] before main',
      '[main] tls_counter=0x1234 tls_zero=0',
      '[main] updated tls_counter=0x1235 tls_zero=7',
      '[atexit] handler',
      '[dtor] after main',
    ]);
    expect(timeline.steps.at(-1)?.stdout).toEqual(timeline.lines);

    const byId = new Map(timeline.steps.map((step) => [step.id, step]));
    expect(byId.get('entry')?.caption).toContain('e_entry = 0x10a0');
    expect(byId.get('entry')?.caption).toContain('_start');
    expect(byId.get('start-args')?.layer).toBe('real');
    expect(byId.get('start-call')?.caption).toContain('0x3fd8');
    expect(byId.get('start-call')?.caption).toContain('0x11d7');
    expect(byId.get('libc-start')?.layer).toBe('reference');
    expect(byId.get('tls-init')?.caption).toContain('fs-8');
    expect(byId.get('tls-init')?.caption).toContain('fs-4');
    expect(byId.get('tls-init')?.caption).toContain('0x1234');
    expect(byId.get('tls-init')?.tls).toMatchObject({ counter: '0x1234', zero: '0x0' });
    expect(byId.get('call-init')?.caption).toContain('DT_INIT = 0x1000');
    expect(byId.get('init-0')?.title).toContain('frame_dummy');
    expect(byId.get('init-0')?.newOutput).toBeUndefined();
    expect(byId.get('init-1')?.title).toContain('before_main');
    expect(byId.get('init-1')?.newOutput).toEqual(['[ctor] before main']);
    expect(byId.get('main-atexit')?.caption).toContain('on_exit_handler');
    expect(byId.get('main-atexit')?.caption).toContain('0x11e9');
    expect(byId.get('main-output-0')?.title).toContain('initial-exec');
    expect(byId.get('main-output-0')?.newOutput).toEqual([
      '[main] tls_counter=0x1234 tls_zero=0',
    ]);
    expect(byId.get('main-output-1')?.title).toContain('更新 TLS');
    expect(byId.get('main-output-1')?.tls).toMatchObject({ counter: '0x1235', zero: '0x7' });
    expect(byId.get('main-output-1')?.newOutput).toEqual([
      '[main] updated tls_counter=0x1235 tls_zero=7',
    ]);
    expect(byId.get('main-return')?.layer).toBe('real');
    expect(byId.get('main-return')?.registers.rax).toContain('0');
    expect(byId.get('exit')?.layer).toBe('reference');
    expect(byId.get('atexit-0')?.title).toContain('on_exit_handler');
    expect(byId.get('atexit-0')?.newOutput).toEqual(['[atexit] handler']);
    expect(byId.get('fini-1')?.title).toContain('after_main');
    expect(byId.get('fini-1')?.newOutput).toEqual(['[dtor] after main']);
    expect(byId.get('fini-0')?.title).toContain('__do_global_dtors_aux');
    expect(byId.get('fini-0')?.newOutput).toBeUndefined();
    expect(byId.get('call-fini')?.caption).toContain('DT_FINI = 0x1274');
    expect(byId.get('exit-kernel')?.layer).toBe('reference');
    expect(byId.get('exit-kernel')?.caption).toContain('共 5 行');
  });

  it('walks runtime_order and reproduces the real ctor → main → atexit LIFO → dtor order', () => {
    const timeline = buildRuntimeTimeline(orderFacts, runStdout('runtime_order'));
    const outputs = timeline.steps.flatMap((step) => step.newOutput ?? []);
    expect(outputs).toEqual([
      '[ctor 101] first priority',
      '[ctor 102] second priority',
      '[ctor default] after priority ctors',
      '[main] registered two atexit handlers',
      '[atexit 2] second registered',
      '[atexit 1] first registered',
      '[dtor default] before priority dtors',
      '[dtor 102] second priority',
      '[dtor 101] first priority',
    ]);
    expect(timeline.steps.some((step) => step.id === 'tls-init')).toBe(false);
    expect(timeline.steps.at(-1)?.stdout).toEqual(outputs);

    const byId = new Map(timeline.steps.map((step) => [step.id, step]));
    expect(byId.get('init-0')?.title).toContain('ctor_first');
    expect(byId.get('init-1')?.title).toContain('ctor_second');
    expect(byId.get('init-2')?.title).toContain('frame_dummy');
    expect(byId.get('init-3')?.title).toContain('ctor_default');
    expect(byId.get('main-output-0')?.title).toContain('puts');
    expect(byId.get('main-output-0')?.newOutput).toEqual([
      '[main] registered two atexit handlers',
    ]);
    expect(byId.get('atexit-0')?.title).toContain('on_exit_second');
    expect(byId.get('atexit-0')?.newOutput).toEqual(['[atexit 2] second registered']);
    expect(byId.get('atexit-1')?.title).toContain('on_exit_first');
    expect(byId.get('atexit-1')?.newOutput).toEqual(['[atexit 1] first registered']);
    expect(byId.get('fini-3')?.title).toContain('dtor_default');
    expect(byId.get('fini-2')?.title).toContain('__do_global_dtors_aux');
    expect(byId.get('fini-1')?.title).toContain('dtor_second');
    expect(byId.get('fini-0')?.title).toContain('dtor_first');
    expect(byId.get('fini-3')?.newOutput).toEqual(['[dtor default] before priority dtors']);
    expect(byId.get('fini-1')?.newOutput).toEqual(['[dtor 102] second priority']);
    expect(byId.get('fini-0')?.newOutput).toEqual(['[dtor 101] first priority']);
  });
});

describe('call timeline chart data', () => {
  it('merges consecutive frames into depth-aligned intervals for runtime', () => {
    const timeline = buildRuntimeTimeline(runtimeFacts, runStdout('runtime'));
    const chart = buildCallTimeline(timeline.steps);
    expect(chart.total).toBe(18);
    expect(chart.rows).toBe(5);
    expect(chart.phases).toEqual([
      { phase: 'entry', start: 0, span: 3 },
      { phase: 'libc', start: 3, span: 2 },
      { phase: 'init', start: 5, span: 3 },
      { phase: 'main', start: 8, span: 4 },
      { phase: 'exit', start: 12, span: 1 },
      { phase: 'atexit', start: 13, span: 1 },
      { phase: 'fini', start: 14, span: 3 },
      { phase: 'kernel', start: 17, span: 1 },
    ]);
    expect(chart.bars.find((bar) => bar.row === 0 && bar.fn === '_start')).toMatchObject({
      start: 0,
      span: 17,
      kind: 'binary',
    });
    expect(chart.bars.find((bar) => bar.fn === '__libc_start_main')).toMatchObject({
      row: 1,
      start: 3,
      span: 14,
      kind: 'libc',
    });
    expect(chart.bars.find((bar) => bar.fn === 'call_init')).toMatchObject({
      row: 2,
      start: 5,
      span: 3,
    });
    expect(chart.bars.find((bar) => bar.fn === 'before_main')).toMatchObject({
      row: 3,
      start: 7,
      span: 1,
    });
    expect(chart.bars.find((bar) => bar.fn === '__run_exit_handlers')).toMatchObject({
      row: 2,
      start: 13,
      span: 4,
    });
    expect(chart.bars.find((bar) => bar.fn === 'after_main')).toMatchObject({
      row: 4,
      start: 14,
      span: 1,
    });
    expect(chart.bars.find((bar) => bar.fn === '_exit(0)')).toMatchObject({
      row: 0,
      start: 17,
      span: 1,
      kind: 'kernel',
    });
  });

  it('preserves runtime_order ctor / atexit / dtor call order in the timeline', () => {
    const timeline = buildRuntimeTimeline(orderFacts, runStdout('runtime_order'));
    const chart = buildCallTimeline(timeline.steps);
    expect(chart.total).toBe(21);
    expect(chart.rows).toBe(5);
    expect(chart.bars.filter((bar) => bar.row === 3).map((bar) => [bar.fn, bar.start])).toEqual([
      ['_init', 4],
      ['ctor_first', 5],
      ['ctor_second', 6],
      ['frame_dummy', 7],
      ['ctor_default', 8],
      ['on_exit_second', 13],
      ['on_exit_first', 14],
      ['_dl_fini', 15],
    ]);
    expect(chart.bars.filter((bar) => bar.row === 4).map((bar) => [bar.fn, bar.start])).toEqual([
      ['dtor_default', 15],
      ['__do_global_dtors_aux', 16],
      ['dtor_second', 17],
      ['dtor_first', 18],
      ['_fini', 19],
    ]);
    expect(chart.bars.find((bar) => bar.fn === '_start')).toMatchObject({ row: 0, start: 0, span: 20 });
    expect(chart.bars.find((bar) => bar.fn === '_exit(0)')).toMatchObject({ row: 0, start: 20, span: 1 });
  });
});

describe('global-dynamic TLS facts from libtls.so.1 and runtime_tls', () => {
  it('reads DTPMOD64/DTPOFF64 GOT slots, the __tls_get_addr PLT call and the consumer TPOFF64 slots', () => {
    const gd = extractGdTlsFacts(libTlsInput, tlsInput, runStdout('runtime_tls'));
    expect(gd.lib.ptTls).toEqual({ index: 7, vaddr: 0x3d9c, filesz: 4, memsz: 8, align: 4 });
    expect(gd.lib.tdata).toMatchObject({ addr: 0x3d9c, size: 4, bytesHex: '34 12 00 00' });
    expect(gd.lib.symbols).toMatchObject([
      { name: 'tls_counter', offset: 0, size: 4, tpOffset: -8 },
      { name: 'tls_zero', offset: 4, size: 4, tpOffset: -4 },
    ]);
    expect(gd.lib.gdRelocations).toEqual([
      { symbol: 'tls_counter', moduleSlot: 0x3fc0, offsetSlot: 0x3fc8 },
      { symbol: 'tls_zero', moduleSlot: 0x3fe8, offsetSlot: 0x3ff0 },
    ]);
    expect(gd.lib.jumpSlot).toMatchObject({ slot: 0x3fb8, symbol: '__tls_get_addr@GLIBC_2.3' });
    expect(gd.lib.pltStub).toBe(0x1050);
    expect(gd.lib.gdCalls[0]).toMatchObject({
      functionName: 'tls_read',
      va: 0x1131,
      target: 0x1050,
    });
    expect(gd.lib.gdCalls[0].bytesHex.startsWith('66 66 48 e8')).toBe(true);
    expect(gd.lib.gdCalls.some((call) => call.functionName === 'tls_bump')).toBe(true);
    // The data16 lea loads the address of tls_counter's TLS index GOT pair (DTPMOD64 slot 0x3fc0).
    expect(gd.lib.indexLea).toMatchObject({ functionName: 'tls_read', target: 0x3fc0 });

    expect(gd.consumer.needed).toEqual(['libtls.so.1', 'libc.so.6', 'ld-linux-x86-64.so.2']);
    expect(gd.consumer.runpath).toBe('$ORIGIN');
    expect(gd.consumer.tpoffSlots).toEqual([
      { symbol: 'tls_counter', slot: 0x3fe0 },
      { symbol: 'tls_zero', slot: 0x3ff0 },
    ]);
    expect(gd.consumer.pltSymbols.map((item) => [item.symbol.split('@')[0], item.slot])).toEqual([
      ['printf', 0x3fa8],
      ['tls_read', 0x3fb0],
      ['__tls_get_addr', 0x3fb8],
      ['tls_bump', 0x3fc0],
    ]);
    expect(gd.runStdout).toEqual([
      '[tls] before tls_counter=0x1234 tls_zero=0 tls_read=4660',
      '[tls] after  tls_counter=0x1235 tls_zero=7 tls_read=4668',
    ]);
  });
});

describe('TLS per-thread memory model', () => {
  const tls = runtimeFacts.tls!;

  it('lays out TCB then the highest-offset TLS symbol down the %fs axis', () => {
    const block = buildTlsBlock(tls.symbols, tls.ptTls?.memsz ?? 0);
    expect(block.map((row) => row.tpLabel)).toEqual(['fs+0', 'fs-4', 'fs-8']);
    expect(block[0]).toMatchObject({ kind: 'tcb', title: 'TCB（线程控制块）' });
    expect(block[1]).toMatchObject({ kind: 'tls', section: '.tbss', symbol: { name: 'tls_zero', offset: 4 } });
    expect(block[2]).toMatchObject({ kind: 'tls', section: '.tdata', symbol: { name: 'tls_counter', offset: 0 } });
  });

  it('starts each thread from the real .tdata/.tbss initial values and writes only its own copy', () => {
    const initial = { values: initialTlsValues(tls.symbols) };
    expect(initial.values).toEqual({ tls_counter: 0x1234, tls_zero: 0 });

    const nextA = applyTlsWrite(initial);
    expect(nextA.values).toEqual({ tls_counter: 0x1235, tls_zero: 7 });
    // Thread B's copy is untouched.
    expect(initial.values).toEqual({ tls_counter: 0x1234, tls_zero: 0 });

    const steps = buildTlsThreadSteps(tls.symbols, nextA, initial);
    expect(steps[0].detail).toContain('tls_counter = 0x1235');
    expect(steps[0].detail).toContain('tls_zero = 7');
    expect(steps[1].detail).toContain('tls_counter = 0x1234');
    expect(steps[1].detail).toContain('tls_zero = 0');
  });

  it('renders the current value as little-endian bytes and keeps the printf notation of the sample', () => {
    expect(valueToBytes(0x1234)).toEqual(['34', '12', '00', '00']);
    expect(threadBytesFor(tls.symbols[0], 0x1234)).toEqual(['34', '12', '00', '00']);
    expect(threadBytesFor(tls.symbols[1], 7)).toEqual(['07', '00', '00', '00']);
    // runtime.c prints tls_counter with "0x%x" and tls_zero with "%d".
    expect(formatTlsDisplay('tls_counter', 0x1234)).toBe('0x1234');
    expect(formatTlsDisplay('tls_zero', 0)).toBe('0');
  });
});
