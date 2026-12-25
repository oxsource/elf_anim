// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import type { SamplesManifest } from '../../data/samples';
import {
  findEntrySymbol,
  parseEntryInstructions,
  readInterpString,
  type LoaderArtifact,
} from './loaderModel';
import {
  buildRealSpecFacts,
  findRealSection,
  loadByIndex,
  runSummary,
  type RealSpecLike,
} from './loadFacts';

const manifest = JSON.parse(
  readFileSync(path.resolve(process.cwd(), 'public/samples/manifest.json'), 'utf8'),
) as SamplesManifest;

function loadSpec(id: string): RealSpecLike {
  for (const sample of manifest.samples) {
    const artifact = sample.artifacts.find((candidate) => candidate.id === id);
    if (!artifact) continue;
    const bytes = new Uint8Array(readFileSync(path.resolve(process.cwd(), 'public/samples', artifact.path)));
    const parsed = parseElf(bytes);
    if (!parsed.ok) throw new Error(parsed.error.message);
    const elf = parsed.value;
    const interp = readInterpString(elf, bytes);
    const entrySymbol = findEntrySymbol(elf);
    const { first, next } = parseEntryInstructions(artifact.objdump?.disassembly, elf.header.entry);
    const loader: LoaderArtifact = {
      id: artifact.id,
      path: artifact.path,
      elf,
      bytes,
      ...(interp ? { interp } : {}),
      ...(entrySymbol ? { entrySymbol } : {}),
      ...(first ? { entryInstr: first } : {}),
      ...(next ? { nextInstr: next } : {}),
    };
    return { id: artifact.id, path: artifact.path, elf, loader, artifact };
  }
  throw new Error(`artifact not found: ${id}`);
}

describe('loadFacts · real loader facts for chapter 6 samples', () => {
  it('summarizes tiny_flat and tiny_merge from real program headers and entry bytes', () => {
    const flatSpec = loadSpec('tiny_flat');
    const flat = buildRealSpecFacts(flatSpec);
    expect(flat.typeName).toBe('ET_EXEC');
    expect(flat.isDynamic).toBe(false);
    expect(flat.isPie).toBe(false);
    expect(flat.entry).toBe(0x400000n);
    expect(flat.entrySymbol).toBe('_start');
    expect(flat.phnum).toBe(3);
    expect(flat.phentsize).toBe(56);
    expect(flat.phoff).toBe(0x40n);
    expect(flat.loads).toHaveLength(3);
    expect(flat.loads.map((load) => [load.index, load.vaddr, load.perms, load.filesz, load.memsz])).toEqual([
      [0, 0x400000n, 'r-xp', 0x2an, 0x2an],
      [1, 0x401000n, 'r--p', 0x10n, 0x10n],
      [2, 0x402000n, 'rw-p', 0x8n, 0x50n],
    ]);
    expect(loadByIndex(flat, 2)?.zeroFill).toBe(0x48n);
    expect(flat.entryBytes).toBe('48 c7 c0 01 00 00 00');
    expect(flat.entryMnemonic).toContain('mov');
    expect(flat.entryInstrSize).toBe(7);
    expect(flat.runExitCode).toBe(0);
    expect(flat.runStdout).toBe('hello from tiny\n');
    expect(runSummary(flat)).toBe('退出码 0 · hello from tiny');
    expect(findRealSection(flatSpec.elf, '.bss')).toMatchObject({
      addr: 0x402010n,
      offset: 0x3008n,
      size: 0x40n,
      type: 8,
    });
    expect((findRealSection(flatSpec.elf, '.symtab')?.flags ?? 0n) & 0x2n).toBe(0n);

    const merge = buildRealSpecFacts(loadSpec('tiny_merge'));
    expect(merge.loads).toHaveLength(1);
    expect(merge.loads[0]).toMatchObject({ index: 0, flags: 7, perms: 'rwxp', filesz: 0x48n, memsz: 0x90n });
    expect(merge.linkWarning).toContain('has a LOAD segment with RWX permissions');
    expect(merge.runStdout).toBe('hello from tiny\n');
  });

  it('summarizes hello_pie, hello_nopie and greet with real PIE and interpreter facts', () => {
    const pie = buildRealSpecFacts(loadSpec('hello_pie'));
    expect(pie.typeName).toBe('ET_DYN');
    expect(pie.isPie).toBe(true);
    expect(pie.isDynamic).toBe(true);
    expect(pie.interp).toBe('/lib64/ld-linux-x86-64.so.2');
    expect(pie.entry).toBe(0x1060n);
    expect(pie.entryBytes).toBe('f3 0f 1e fa');
    expect(pie.entryMnemonic).toContain('endbr64');
    expect(pie.loads).toHaveLength(4);
    expect(pie.loads[3]).toMatchObject({
      index: 5,
      vaddr: 0x3db8n,
      offset: 0x2db8n,
      filesz: 600n,
      memsz: 608n,
      zeroFill: 8n,
      perms: 'rw-p',
    });
    expect(pie.otherHeaders).toEqual(
      expect.arrayContaining(['PT_PHDR', 'PT_INTERP', 'PT_DYNAMIC', 'PT_GNU_STACK', 'PT_GNU_RELRO']),
    );
    expect(pie.runStdout).toBe('Hello from ELF!\n');
    expect(findRealSection(loadSpec('hello_pie').elf, '.text')).toMatchObject({
      addr: 0x1060n,
      offset: 0x1060n,
      size: 0x107n,
    });

    const nopie = buildRealSpecFacts(loadSpec('hello_nopie'));
    expect(nopie.typeName).toBe('ET_EXEC');
    expect(nopie.isPie).toBe(false);
    expect(nopie.isDynamic).toBe(true);
    expect(nopie.interp).toBe('/lib64/ld-linux-x86-64.so.2');
    expect(nopie.entry).toBe(0x401050n);
    expect(nopie.entryBytes).toBe('f3 0f 1e fa');
    expect(nopie.loads[0].vaddr).toBe(0x400000n);
    expect(nopie.runStdout).toBe('Hello from ELF!\n');

    const greet = buildRealSpecFacts(loadSpec('greet'));
    expect(greet.typeName).toBe('ET_DYN');
    expect(greet.isPie).toBe(true);
    expect(greet.interp).toBe('/lib64/ld-linux-x86-64.so.2');
    expect(greet.entry).toBe(0x10a0n);
    expect(greet.entryBytes).toBe('f3 0f 1e fa');
    expect(greet.runStdout).toContain('Hello, ELF! (from libgreet.so.1)');
    expect(runSummary(greet)).toContain('退出码 0');
    expect(runSummary(greet)).toContain('参数 ELF');
  });
});
