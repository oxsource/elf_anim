import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseElf } from '../../core/elf';
import {
  MAX_UPLOAD_BYTES,
  WORKER_THRESHOLD_BYTES,
  buildUploadAnalysis,
  preflightElfUpload,
  shouldAnalyzeInWorker,
} from './uploadModel';
import { analyzeElfOnMainThread, analyzeElfUpload } from './workerClient';

const SAMPLES = path.resolve(process.cwd(), 'public/samples');

function readBytes(relative: string): Uint8Array {
  return new Uint8Array(readFileSync(path.join(SAMPLES, relative)));
}

function analyze(relative: string, fileName = relative) {
  const bytes = readBytes(relative);
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(`parse ${relative}: ${parsed.error.message}`);
  return { bytes, analysis: buildUploadAnalysis({ fileName, bytes, elf: parsed.value }) };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('chapter 10 upload preflight', () => {
  it('accepts real x86-64 ELF64 and flags >1 MB files for the Worker', () => {
    const bytes = readBytes('hello/hello_pie');
    expect(preflightElfUpload(bytes)).toEqual({ ok: true, size: 17160, requiresWorker: false });
    expect(preflightElfUpload(bytes.subarray(0, 64), WORKER_THRESHOLD_BYTES + 1)).toEqual({
      ok: true,
      size: WORKER_THRESHOLD_BYTES + 1,
      requiresWorker: true,
    });
    expect(shouldAnalyzeInWorker(WORKER_THRESHOLD_BYTES)).toBe(false);
    expect(shouldAnalyzeInWorker(WORKER_THRESHOLD_BYTES + 1)).toBe(true);
  });

  it('returns clear, recoverable errors for oversize, empty, truncated and non-ELF files', () => {
    const bytes = readBytes('hello/hello_pie');

    const large = preflightElfUpload(bytes, MAX_UPLOAD_BYTES + 1);
    expect(large.ok).toBe(false);
    if (!large.ok) {
      expect(large.code).toBe('too-large');
      expect(large.message).toContain('64 MB');
    }

    const empty = preflightElfUpload(new Uint8Array(0));
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.code).toBe('empty');

    const short = preflightElfUpload(new Uint8Array([0x7f, 0x45]));
    expect(short.ok).toBe(false);
    if (!short.ok) expect(short.code).toBe('too-short');

    const notElf = preflightElfUpload(new TextEncoder().encode('#!/bin/sh\necho hi\n'));
    expect(notElf.ok).toBe(false);
    if (!notElf.ok) {
      expect(notElf.code).toBe('not-elf');
      expect(notElf.bytesHex).toBe('23 21 2f 62 69 6e 2f 73 68 0a 65 63 68 6f 20 68');
    }

    const truncated = preflightElfUpload(bytes.subarray(0, 40));
    expect(truncated.ok).toBe(false);
    if (!truncated.ok) expect(truncated.code).toBe('too-short');
  });

  it('explains the supported scope for ELF32, big-endian and other architectures', () => {
    const valid = readBytes('hello/hello_pie');

    const elf32 = valid.slice();
    elf32[4] = 1;
    const elf32Result = preflightElfUpload(elf32);
    expect(elf32Result.ok).toBe(false);
    if (!elf32Result.ok) {
      expect(elf32Result.code).toBe('elf32');
      expect(elf32Result.title).toContain('ELF32');
      expect(elf32Result.message).toContain('e_ident[EI_CLASS]=1');
      expect(elf32Result.hint).toContain('readelf -h');
    }

    const bigEndian = valid.slice();
    bigEndian[5] = 2;
    const beResult = preflightElfUpload(bigEndian);
    expect(beResult.ok).toBe(false);
    if (!beResult.ok) {
      expect(beResult.code).toBe('big-endian');
      expect(beResult.message).toContain('ELFDATA2MSB');
    }

    const aarch64 = valid.slice();
    aarch64[18] = 0xb7;
    aarch64[19] = 0x00;
    const aarch64Result = preflightElfUpload(aarch64);
    expect(aarch64Result.ok).toBe(false);
    if (!aarch64Result.ok) {
      expect(aarch64Result.code).toBe('other-arch');
      expect(aarch64Result.title).toContain('EM_AARCH64');
      expect(aarch64Result.message).toContain('EM_X86_64=62');
    }
  });
});

describe('chapter 10 local ELF analysis view', () => {
  it('extracts header, sections, segments, symbols, relocations, dynamic tags, versions, notes and hardening from hello_pie', () => {
    const { bytes, analysis } = analyze('hello/hello_pie');

    expect(analysis.size).toBe(bytes.length);
    expect(analysis.family.category).toBe('ET_DYN_PIE');
    expect(analysis.family.label).toBe('ET_DYN · PIE 可执行');
    expect(analysis.summary).toMatchObject({
      classLabel: 'ELF64',
      byteOrder: 'little-endian',
      entry: '0x0000000000001060',
      phoff: '0x40',
      shoff: '0x39c8',
      phnum: 13,
      sectionCount: 37,
      segmentCount: 13,
      interp: '/lib64/ld-linux-x86-64.so.2',
      needed: ['libc.so.6'],
      symtabCount: 36,
      dynsymCount: 7,
      debugCount: 6,
      relocCount: 9,
      hasSectionTable: true,
    });
    expect(analysis.summary.buildId).toMatch(/^11058ccc39e993f2/);
    expect(analysis.headerBytesHex[0]).toBe('7f 45 4c 46 02 01 01 00 00 00 00 00 00 00 00 00');

    const entryFact = analysis.headerFacts.find((fact) => fact.label === 'e_entry');
    expect(entryFact?.value).toBe('0x0000000000001060');
    expect(entryFact?.bytes).toBe('60 10 00 00 00 00 00 00');
    const typeFact = analysis.headerFacts.find((fact) => fact.label === 'e_type');
    expect(typeFact?.value).toContain('ET_DYN');
    expect(typeFact?.bytes).toBe('03 00');

    const text = analysis.sections.find((section) => section.name === '.text');
    expect(text).toMatchObject({ typeName: 'SHT_PROGBITS', addr: '0x1060', offset: '0x1060', size: '263 B' });
    const bss = analysis.sections.find((section) => section.name === '.bss');
    expect(bss).toMatchObject({ typeName: 'SHT_NOBITS', addr: '0x4010', offset: '—', size: '8 B' });
    expect(bss?.note).toContain('SHT_NOBITS');

    const loads = analysis.programs.filter((program) => program.typeName.startsWith('PT_LOAD'));
    expect(loads).toHaveLength(4);
    expect(loads.map((program) => program.perms)).toEqual(['r--', 'r-x', 'r--', 'rw-']);
    expect(loads[3]).toMatchObject({ vaddr: '0x3db8', filesz: '600 B', memsz: '608 B' });
    expect(loads[3].note).toContain('memsz − filesz = 8 B');
    expect(analysis.programs.some((program) => program.typeName.startsWith('PT_INTERP'))).toBe(true);
    expect(analysis.programs.some((program) => program.typeName.startsWith('PT_GNU_RELRO'))).toBe(true);

    const dynsym = analysis.symbols.filter((symbol) => symbol.table === 'dynsym');
    expect(dynsym.some((symbol) => symbol.name === 'puts@GLIBC_2.2.5' && symbol.section === 'UND')).toBe(true);
    expect(dynsym.some((symbol) => symbol.name === '__libc_start_main@GLIBC_2.34')).toBe(true);
    const mainSymbol = analysis.symbols.find((symbol) => symbol.table === 'symtab' && symbol.name === 'main');
    expect(mainSymbol).toMatchObject({ value: '0x1149', size: '30', type: 'FUNC', section: '.text' });

    expect(analysis.relocations).toContainEqual({
      section: '.rela.plt',
      offset: '0x3fd0',
      typeName: 'R_X86_64_JUMP_SLOT',
      symbol: 'puts@GLIBC_2.2.5',
      addend: '0',
    });
    expect(analysis.relocations).toContainEqual({
      section: '.rela.dyn',
      offset: '0x3db8',
      typeName: 'R_X86_64_RELATIVE',
      symbol: '—',
      addend: '0x1140',
    });

    expect(analysis.dynamic?.needed).toEqual(['libc.so.6']);
    expect(analysis.dynamic?.bindNow).toBe(true);
    expect(analysis.dynamic?.bindNowReasons).toEqual(['DT_FLAGS: BIND_NOW', 'DT_FLAGS_1: NOW']);
    expect(analysis.dynamic?.entries.some((entry) => entry.tag === 'DT_PLTGOT' && entry.value === '0x3fb8')).toBe(true);
    expect(analysis.dynamic?.soname).toBeUndefined();
    expect(analysis.versions.needs).toEqual([{ file: 'libc.so.6', versions: ['GLIBC_2.2.5', 'GLIBC_2.34'] }]);
    expect(analysis.versions.defs).toEqual([]);
    expect(analysis.versions.rowCount).toBe(7);

    expect(analysis.notes.map((note) => note.section)).toEqual([
      '.note.gnu.property',
      '.note.gnu.build-id',
      '.note.ABI-tag',
    ]);
    expect(analysis.notes[0].properties?.join(' ')).toContain('GNU_PROPERTY_X86_FEATURE_1_AND: IBT | SHSTK');
    expect(analysis.notes[1].buildId).toMatch(/^11058ccc39e993f2/);
    expect(analysis.notes[2].abi).toContain('Linux');

    const status = Object.fromEntries(analysis.hardening.checks.map((check) => [check.id, check.status]));
    expect(status).toEqual({
      pie: 'pass',
      nx: 'pass',
      relro: 'pass',
      wx: 'pass',
      canary: 'warn',
      fortify: 'warn',
      cet: 'pass',
      buildId: 'info',
    });
    expect(analysis.warnings).toEqual([]);
  });

  it('handles ET_REL, hardened consumers, shared libraries and stripped/debug variants robustly', () => {
    const object = analyze('hello/hello.o').analysis;
    expect(object.family.category).toBe('ET_REL');
    expect(object.programs).toEqual([]);
    expect(object.dynamic).toBeUndefined();
    expect(object.summary.symtabCount).toBe(11);
    expect(object.warnings.join(' ')).toContain('ET_REL 目标文件');
    expect(object.relocations.some((rel) => rel.typeName === 'R_X86_64_PLT32' && rel.symbol.includes('puts'))).toBe(true);
    expect(object.sections.some((section) => section.name === '.rela.text' && section.typeName === 'SHT_RELA')).toBe(true);

    const hardened = analyze('greet/greet_hardened').analysis;
    expect(hardened.summary.needed).toEqual(['libgreet.so.1', 'libc.so.6']);
    expect(hardened.summary.interp).toBe('/lib64/ld-linux-x86-64.so.2');
    expect(hardened.summary.runpath).toBe('$ORIGIN');
    expect(hardened.summary.soname).toBeUndefined();
    expect(hardened.hardening.counts).toEqual({ pass: 7, warn: 0, info: 1 });
    const hardenedStatus = Object.fromEntries(hardened.hardening.checks.map((check) => [check.id, check.status]));
    expect(hardenedStatus.canary).toBe('pass');
    expect(hardenedStatus.fortify).toBe('pass');
    expect(JSON.stringify(hardened.hardening.checks.find((check) => check.id === 'fortify'))).toContain('__printf_chk@GLIBC_2.3.4');
    expect(JSON.stringify(hardened.hardening.checks.find((check) => check.id === 'canary'))).toContain('__stack_chk_fail@GLIBC_2.4');

    const libtls = analyze('runtime/libtls.so.1').analysis;
    expect(libtls.family.category).toBe('ET_DYN_SO');
    expect(libtls.summary.soname).toBe('libtls.so.1');
    expect(libtls.summary.needed).toEqual(['ld-linux-x86-64.so.2']);
    expect(libtls.warnings.join(' ')).toContain('共享库');
    expect(libtls.versions.defs).toEqual([]);
    expect(libtls.versions.needs).toEqual([{ file: 'ld-linux-x86-64.so.2', versions: ['GLIBC_2.3'] }]);

    const stripped = analyze('runtime/runtime_stripped').analysis;
    expect(stripped.summary.symtabCount).toBe(0);
    expect(stripped.summary.dynsymCount).toBe(9);
    expect(stripped.sections.some((section) => section.name === '.symtab')).toBe(false);

    const debug = analyze('runtime/runtime.debug', 'runtime/runtime.debug').analysis;
    expect(debug.family.category).toBe('ET_DYN_DEBUG');
    expect(debug.summary.symtabCount).toBe(44);
    expect(debug.summary.dynsymCount).toBe(0);
    expect(debug.summary.debugCount).toBe(6);
    expect(debug.sections.some((section) => section.name === '.debug_info')).toBe(true);
    expect(
      debug.programs.filter((program) => program.typeName.startsWith('PT_LOAD')).map((program) => program.perms),
    ).toEqual(['r--', 'r-x', 'r--', 'rw-']);
  });
});

describe('chapter 10 worker client', () => {
  it('runs small files on the main thread and returns structured parse errors', () => {
    const bytes = readBytes('hello/hello_pie');
    const FakeWorker = vi.fn();
    vi.stubGlobal('Worker', FakeWorker);
    return analyzeElfUpload('hello.elf', bytes).then((outcome) => {
      expect(FakeWorker).not.toHaveBeenCalled();
      expect(outcome.ok).toBe(true);
      if (outcome.ok) {
        expect(outcome.via).toBe('main');
        expect(outcome.analysis.summary.entry).toBe('0x0000000000001060');
      }
      const bad = analyzeElfOnMainThread('broken.elf', bytes.subarray(0, 64));
      expect(bad.ok).toBe(false);
      if (!bad.ok) {
        expect(bad.stage).toBe('parse');
        expect(bad.message).toContain('TRUNCATED');
      }
    });
  });

  it('uses a Web Worker for files larger than 1 MB and terminates it afterwards', async () => {
    const hello = readBytes('hello/hello_pie');
    const large = new Uint8Array(WORKER_THRESHOLD_BYTES + 4096);
    large.set(hello);

    const instances: FakeWorkerInstance[] = [];
    class FakeWorkerInstance {
      onmessage: ((event: MessageEvent) => void) | null = null;
      onerror: ((event: Event) => void) | null = null;
      onmessageerror: ((event: MessageEvent) => void) | null = null;
      terminated = false;
      url: string;
      options: WorkerOptions | undefined;
      posted: { fileName: string; buffer: ArrayBuffer } | null = null;

      constructor(url: URL | string, options?: WorkerOptions) {
        this.url = String(url);
        this.options = options;
        instances.push(this);
      }

      postMessage(message: { fileName: string; buffer: ArrayBuffer }) {
        this.posted = message;
        const outcome = analyzeElfOnMainThread(message.fileName, new Uint8Array(message.buffer));
        this.onmessage?.({
          data: outcome.ok
            ? { ok: true, analysis: outcome.analysis }
            : { ok: false, message: outcome.message },
        } as MessageEvent);
      }

      terminate() {
        this.terminated = true;
      }
    }
    vi.stubGlobal('Worker', FakeWorkerInstance);

    const outcome = await analyzeElfUpload('large-hello.elf', large);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.via).toBe('worker');
      expect(outcome.analysis.fileName).toBe('large-hello.elf');
      expect(outcome.analysis.size).toBe(large.length);
      expect(outcome.analysis.summary.entry).toBe('0x0000000000001060');
    }
    expect(instances).toHaveLength(1);
    expect(instances[0].url).toContain('elfParse.worker');
    expect(instances[0].options).toEqual({ type: 'module' });
    expect(instances[0].posted?.fileName).toBe('large-hello.elf');
    expect(instances[0].terminated).toBe(true);
  });

  it('falls back to the main thread when the Worker constructor throws', async () => {
    const hello = readBytes('hello/hello_pie');
    const large = new Uint8Array(WORKER_THRESHOLD_BYTES + 4096);
    large.set(hello);
    vi.stubGlobal(
      'Worker',
      class {
        constructor() {
          throw new Error('Worker disabled');
        }
      },
    );
    const outcome = await analyzeElfUpload('large.elf', large);
    expect(outcome.ok).toBe(true);
    if (outcome.ok) {
      expect(outcome.via).toBe('main');
      expect(outcome.analysis.family.category).toBe('ET_DYN_PIE');
    }
  });
});
