// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import type { SampleArtifact, SampleReadelfContexts, SamplesManifest } from '../../data/samples';
import {
  analyzeHardening,
  buildFamilyCards,
  buildStripLab,
  crc32,
  formatCrc32,
  type FamilyInput,
  type HardeningReport,
  type SecElf,
  type StripLabInput,
} from './secModel';

const manifest = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'public/samples/manifest.json'), 'utf8'),
) as SamplesManifest;

type Loaded = { input: SecElf; artifact: SampleArtifact; readelf?: SampleReadelfContexts };

function load(sampleId: string, artifactId: string): Loaded {
  const sample = manifest.samples.find((candidate) => candidate.id === sampleId)!;
  const artifact = sample.artifacts.find((candidate) => candidate.id === artifactId)!;
  const bytes = new Uint8Array(
    readFileSync(path.resolve(process.cwd(), 'public/samples', artifact.path)),
  );
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return {
    input: { id: artifactId, path: artifact.path, label: artifactId, elf: parsed.value, bytes },
    artifact,
    readelf: artifact.readelf,
  };
}

function report(sampleId: string, artifactId: string): HardeningReport {
  const { input, readelf } = load(sampleId, artifactId);
  return analyzeHardening(input, readelf);
}

function check(rep: HardeningReport, id: string) {
  const found = rep.checks.find((candidate) => candidate.id === id);
  if (!found) throw new Error(`missing check: ${id}`);
  return found;
}

describe('hardening heuristics with real evidence chains', () => {
  it('greet_lazy: PIE + NX + partial RELRO + W^X + CET, without BIND_NOW', () => {
    const rep = report('greet', 'greet_lazy');
    expect(check(rep, 'pie')).toMatchObject({ status: 'pass' });
    expect(check(rep, 'pie').summary).toContain('PIE');
    expect(check(rep, 'pie').summary).toContain('DF_1_PIE');
    expect(check(rep, 'pie').evidence[0]).toMatchObject({ label: expect.stringContaining('e_type'), bytes: '03 00' });
    expect(check(rep, 'pie').readelf.join('\n')).toContain('DYN (Position-Independent Executable file)');
    expect(check(rep, 'nx')).toMatchObject({ status: 'pass' });
    expect(check(rep, 'nx').summary).toContain('NX 栈');
    expect(check(rep, 'nx').evidence[0].bytes?.split(' ')).toHaveLength(56);
    expect(check(rep, 'relro')).toMatchObject({ status: 'warn' });
    expect(check(rep, 'relro').summary).toContain('partial RELRO');
    expect(check(rep, 'relro').detail).toContain('0x3db0');
    expect(check(rep, 'relro').evidence.map((item) => item.label).join('\n')).toContain('PT_GNU_RELRO');
    expect(check(rep, 'relro').evidence.some((item) => item.label.includes('DT_FLAGS') || item.label.includes('DT_BIND_NOW'))).toBe(false);
    expect(check(rep, 'relro').readelf.join('\n')).not.toContain('BIND_NOW');
    expect(check(rep, 'wx')).toMatchObject({ status: 'pass' });
    expect(check(rep, 'canary')).toMatchObject({ status: 'warn' });
    expect(check(rep, 'canary').summary).toContain('未检测到');
    expect(check(rep, 'fortify')).toMatchObject({ status: 'warn' });
    expect(check(rep, 'cet')).toMatchObject({ status: 'pass' });
    expect(check(rep, 'cet').summary).toContain('IBT');
    expect(check(rep, 'cet').summary).toContain('SHSTK');
    expect(check(rep, 'cet').evidence[0].bytes).toContain('02 00 00 c0');
    expect(check(rep, 'cet').evidence[0].bytes?.split(' ')).toHaveLength(48);
    expect(check(rep, 'buildId')).toMatchObject({ status: 'info' });
    expect(check(rep, 'buildId').summary).toContain('834d11e3fba683fd');
    expect(rep.counts).toEqual({ pass: 4, warn: 3, info: 1 });
  });

  it('greet: full RELRO with BIND_NOW; greet_norelro: no PT_GNU_RELRO; greet_nopie: ET_EXEC no-PIE', () => {
    const greet = report('greet', 'greet');
    expect(check(greet, 'relro')).toMatchObject({ status: 'pass' });
    expect(check(greet, 'relro').summary).toContain('full RELRO + BIND_NOW');
    expect(check(greet, 'relro').detail).toContain('DT_FLAGS: BIND_NOW');
    expect(check(greet, 'relro').detail).toContain('DT_FLAGS_1: NOW');
    expect(check(greet, 'pie')).toMatchObject({ status: 'pass' });

    const noRelro = report('greet', 'greet_norelro');
    expect(check(noRelro, 'relro')).toMatchObject({ status: 'warn' });
    expect(check(noRelro, 'relro').summary).toContain('无 RELRO');
    expect(check(noRelro, 'relro').evidence.some((item) => item.label.includes('PT_GNU_RELRO'))).toBe(false);
    expect(check(noRelro, 'pie')).toMatchObject({ status: 'pass' });

    const noPie = report('greet', 'greet_nopie');
    expect(check(noPie, 'pie')).toMatchObject({ status: 'warn' });
    expect(check(noPie, 'pie').summary).toContain('no-PIE');
    expect(check(noPie, 'pie').detail).toContain('0x401090');
    expect(check(noPie, 'pie').evidence[0].bytes).toBe('02 00');
    expect(check(noPie, 'pie').readelf.join('\n')).toContain('EXEC (Executable file)');
    expect(check(noPie, 'relro')).toMatchObject({ status: 'pass' });
  });

  it('greet_hardened: real __stack_chk_fail and __printf_chk references with relocation/GOT evidence', () => {
    const rep = report('greet', 'greet_hardened');
    const canary = check(rep, 'canary');
    expect(canary).toMatchObject({ status: 'pass' });
    expect(canary.summary).toContain('__stack_chk_fail');
    expect(canary.evidence.map((item) => item.label).join('\n')).toContain('__stack_chk_fail@GLIBC_2.4');
    expect(canary.evidence.some((item) => item.label.includes('R_X86_64_JUMP_SLOT') && item.value.includes('0x3fc0'))).toBe(true);
    expect(canary.evidence[0].bytes?.split(' ')).toHaveLength(24);
    expect(canary.readelf.join('\n')).toContain('__stack_chk_fail@GLIBC_2.4');

    const fortify = check(rep, 'fortify');
    expect(fortify).toMatchObject({ status: 'pass' });
    expect(fortify.summary).toContain('__printf_chk');
    expect(fortify.evidence.map((item) => item.label).join('\n')).toContain('__printf_chk@GLIBC_2.3.4');
    expect(fortify.evidence.some((item) => item.label.includes('R_X86_64_JUMP_SLOT') && item.value.includes('0x3fd0'))).toBe(true);
    expect(fortify.readelf.join('\n')).toContain('__printf_chk');

    expect(check(rep, 'pie')).toMatchObject({ status: 'pass' });
    expect(check(rep, 'relro')).toMatchObject({ status: 'pass' });
    expect(check(rep, 'buildId').summary).toContain('e71b515ed1d8edda');
    expect(rep.counts).toEqual({ pass: 7, warn: 0, info: 1 });
  });

  it('libgreet.so.1 is reported as a shared library, tiny_merge exposes RWX, tiny_flat lacks PT_GNU_STACK', () => {
    const lib = report('greet', 'libgreet.so.1');
    expect(check(lib, 'pie')).toMatchObject({ status: 'info' });
    expect(check(lib, 'pie').summary).toContain('共享库');
    expect(check(lib, 'relro')).toMatchObject({ status: 'pass' });

    const merge = report('tiny', 'tiny_merge');
    expect(check(merge, 'wx')).toMatchObject({ status: 'warn' });
    expect(check(merge, 'wx').summary).toContain('RWX PT_LOAD');
    expect(check(merge, 'wx').detail).toContain('PT_LOAD[0]');
    expect(check(merge, 'wx').detail).toContain('0x7');
    expect(check(merge, 'pie')).toMatchObject({ status: 'warn' });
    expect(check(merge, 'relro')).toMatchObject({ status: 'warn' });
    expect(check(merge, 'nx')).toMatchObject({ status: 'pass' });
    expect(check(merge, 'buildId')).toMatchObject({ status: 'info' });
    expect(check(merge, 'buildId').summary).toContain('未找到 Build ID');

    const flat = report('tiny', 'tiny_flat');
    expect(check(flat, 'nx')).toMatchObject({ status: 'warn' });
    expect(check(flat, 'nx').summary).toContain('未声明 PT_GNU_STACK');
    expect(check(flat, 'wx')).toMatchObject({ status: 'pass' });
    expect(check(flat, 'relro')).toMatchObject({ status: 'warn' });
    expect(check(flat, 'pie')).toMatchObject({ status: 'warn' });
  });

  it('ifunc_demo keeps the same hardening profile as greet (PIE / full RELRO / CET)', () => {
    const rep = report('greet', 'ifunc_demo');
    expect(check(rep, 'pie')).toMatchObject({ status: 'pass' });
    expect(check(rep, 'relro')).toMatchObject({ status: 'pass' });
    expect(check(rep, 'cet')).toMatchObject({ status: 'pass' });
    expect(check(rep, 'canary')).toMatchObject({ status: 'warn' });
    expect(check(rep, 'fortify')).toMatchObject({ status: 'warn' });
  });
});

describe('strip lab and .gnu_debuglink from real runtime variants', () => {
  const ids = ['runtime', 'runtime_stripped', 'runtime_debuglink', 'runtime.debug'] as const;
  const loaded = ids.map((id) => load('runtime', id));
  const lab = buildStripLab(
    loaded.map(({ input, artifact }) => ({
      id: input.id,
      path: input.path,
      label: input.id,
      description: artifact.description ?? '',
      elf: input.elf,
      bytes: input.bytes,
    })) satisfies StripLabInput[],
  );

  it('compares .symtab, .dynsym and .debug_* across the four variants', () => {
    const [runtime, stripped, debuglink, debug] = lab.variants;
    expect(runtime).toMatchObject({
      symtabEntries: 44,
      dynsymEntries: 9,
      dynsymFileBacked: true,
      hasDebuglinkSection: false,
    });
    expect(runtime.debugSections).toHaveLength(6);
    expect(stripped).toMatchObject({
      symtabEntries: null,
      dynsymEntries: 9,
      dynsymFileBacked: true,
      hasDebuglinkSection: false,
      debugSections: [],
    });
    expect(stripped.size).toBeLessThan(runtime.size);
    expect(stripped.preservedDynsym).toEqual(
      expect.arrayContaining([
        'puts@GLIBC_2.2.5',
        'printf@GLIBC_2.2.5',
        '__libc_start_main@GLIBC_2.34',
        '__cxa_atexit@GLIBC_2.2.5',
      ]),
    );
    expect(debuglink).toMatchObject({
      symtabEntries: 39,
      dynsymEntries: 9,
      dynsymFileBacked: true,
      hasDebuglinkSection: true,
      debugSections: [],
    });
    expect(debug).toMatchObject({
      symtabEntries: 44,
      dynsymEntries: 9,
      dynsymFileBacked: false,
      hasDebuglinkSection: false,
    });
    expect(debug.debugSections).toHaveLength(6);
    expect(debug.preservedDynsym).toEqual([]);
    expect(stripped.preservedDynsym).toHaveLength(8);
    expect(stripped.preservedDynsym).not.toContain('');
    expect(lab.debugFile.symtabEntries).toBe(44);
    expect(lab.debugFile.debugSections).toHaveLength(6);
  });

  it('parses .gnu_debuglink (basename + zero padding + CRC32) and checks it against runtime.debug bytes', () => {
    const debuglink = lab.variants[2].debuglink!;
    expect(debuglink.fileName).toBe('runtime.debug');
    expect(debuglink.paddingBytes).toBe(2);
    expect(debuglink.sectionSize).toBe(20);
    expect(debuglink.rawBytes.startsWith('72 75 6e 74 69 6d 65 2e 64 65 62 75 67 00 00 00')).toBe(true);
    expect(debuglink.rawBytes).toHaveLength(20 * 3 - 1);
    expect(debuglink.debugFileName).toBe('runtime.debug');
    expect(debuglink.debugFileSize).toBe(loaded[3].input.bytes.length);
    expect(debuglink.computedCrc).toBe(crc32(loaded[3].input.bytes));
    expect(debuglink.storedCrc).toBe(debuglink.computedCrc);
    expect(debuglink.crcMatches).toBe(true);
    expect(debuglink.storedCrcText).toBe(formatCrc32(debuglink.storedCrc));
    expect(debuglink.rawBytes.endsWith(debuglink.storedCrcBytesHex)).toBe(true);
    expect(debuglink.storedCrcBytesHex).toHaveLength(11);
    // Standard CRC-32 check value.
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
});

describe('ELF family gallery from real artifacts', () => {
  const entries: Array<[string, string, string]> = [
    ['hello', 'hello.o', 'object'],
    ['tiny', 'tiny_flat', 'static exec'],
    ['hello', 'hello_nopie', 'no-pie exec'],
    ['greet', 'greet_nopie', 'no-pie consumer'],
    ['hello', 'hello_pie', 'pie'],
    ['greet', 'greet', 'pie consumer'],
    ['runtime', 'runtime', 'pie tls'],
    ['greet', 'libgreet.so.1', 'shared'],
    ['runtime', 'runtime.debug', 'objcopy --only-keep-debug：装入节变 NOBITS，仅保留调试信息'],
  ];
  const inputs: FamilyInput[] = entries.map(([sampleId, artifactId, caption]) => {
    const { input } = load(sampleId, artifactId);
    return { id: artifactId, path: input.path, caption, elf: input.elf, bytes: input.bytes };
  });
  const cards = new Map(buildFamilyCards(inputs).map((card) => [card.id, card]));

  it('classifies ET_REL, ET_EXEC, ET_DYN PIE, shared objects and the debug file', () => {
    expect(cards.get('hello.o')).toMatchObject({
      category: 'ET_REL',
      typeValue: 1,
      entry: '0x0000000000000000',
      phnum: 0,
    });
    expect(cards.get('hello.o')?.typeName).toContain('ET_REL');
    expect(cards.get('hello.o')?.machineName).toContain('EM_X86_64');
    expect(cards.get('hello.o')?.first16Hex).toBe('7f 45 4c 46 02 01 01 00 00 00 00 00 00 00 00 00');

    expect(cards.get('tiny_flat')).toMatchObject({ category: 'ET_EXEC', typeValue: 2, entry: '0x0000000000400000' });
    expect(cards.get('hello_nopie')).toMatchObject({ category: 'ET_EXEC', typeValue: 2 });
    expect(cards.get('hello_nopie')?.interp).toBe('/lib64/ld-linux-x86-64.so.2');
    expect(cards.get('hello_nopie')?.hasDynamic).toBe(true);
    expect(cards.get('greet_nopie')?.category).toBe('ET_EXEC');
    expect(cards.get('greet_nopie')?.needed).toEqual(['libgreet.so.1', 'libc.so.6']);

    expect(cards.get('hello_pie')).toMatchObject({ category: 'ET_DYN_PIE', typeValue: 3 });
    expect(cards.get('hello_pie')?.interp).toBe('/lib64/ld-linux-x86-64.so.2');
    expect(cards.get('greet')?.category).toBe('ET_DYN_PIE');
    expect(cards.get('greet')?.needed).toContain('libgreet.so.1');
    expect(cards.get('runtime')?.category).toBe('ET_DYN_PIE');
    expect(cards.get('runtime')?.hasDynamic).toBe(true);

    expect(cards.get('libgreet.so.1')).toMatchObject({
      category: 'ET_DYN_SO',
      typeValue: 3,
      soname: 'libgreet.so.1',
      entry: '0x0000000000000000',
    });
    expect(cards.get('libgreet.so.1')?.interp).toBeUndefined();
    expect(cards.get('runtime.debug')).toMatchObject({ category: 'ET_DYN_DEBUG', typeValue: 3 });
    expect(cards.get('runtime.debug')?.caption).toContain('NOBITS');
  });
});
