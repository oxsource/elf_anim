// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import type { RealTinyFacts } from './sandboxModel';
import {
  buildDefaultScriptSnippet,
  findRealSection,
  findTinyTextRelocation,
  packedFootprintBytes,
  realLoadForSection,
  realLoadSegments,
  realNonLoadHeaders,
  tinyRelocationExpression,
  tinyTextPatchHex,
} from './tinyFacts';

const ROOT = path.resolve(process.cwd(), 'public/samples');
const readBytes = (relative: string) => new Uint8Array(readFileSync(path.join(ROOT, relative)));
const manifest = JSON.parse(readFileSync(path.join(ROOT, 'manifest.json'), 'utf8')) as {
  samples: Array<{
    id: string;
    artifacts: Array<{ id: string; facts?: RealTinyFacts }>;
  }>;
};

const tinySample = manifest.samples.find((sample) => sample.id === 'tiny')!;

function factsOf(id: string): RealTinyFacts {
  const artifact = tinySample.artifacts.find((candidate) => candidate.id === id);
  if (!artifact?.facts) throw new Error(`missing ${id}`);
  return artifact.facts;
}

function realOf(id: string) {
  return { facts: factsOf(id), bytes: readBytes(`tiny/${id}`) };
}

describe('tinyFacts · real tiny layout facts', () => {
  it('reads the single .rela.text relocation from the real tiny.o', () => {
    const parsed = parseElf(readBytes('tiny/tiny.o'));
    if (!parsed.ok) throw new Error(parsed.error.message);
    const relocation = findTinyTextRelocation(parsed.value);
    expect(relocation).toBeDefined();
    expect(relocation).toMatchObject({
      relocationSectionName: '.rela.text',
      typeName: 'R_X86_64_PC32',
      symbolDisplayName: '.rodata',
      offset: 17n,
      addend: -4n,
    });
    expect(tinyRelocationExpression(relocation!)).toBe('R_X86_64_PC32 .rodata − 0x4');
  });

  it('builds the default-script excerpt from real tiny_default facts', () => {
    const facts = factsOf('tiny_default');
    const snippet = buildDefaultScriptSnippet(facts);
    expect(snippet).toContain('0x400000 + SIZEOF_HEADERS');
    expect(snippet).toContain('0x158 B');
    expect(snippet).toContain('0x401000 页 → LOAD[1] R-E');
    expect(snippet).toContain('0x402000 页 → LOAD[2] R--');
    expect(snippet).toContain('0x403010（文件偏移 0x2010，低 12 位同余）→ LOAD[3] RW-');
    expect(snippet).toContain('0x403020，NOBITS，并入 LOAD[3] 的 memsz');
    expect(snippet).not.toContain('0x403000');
    expect(realNonLoadHeaders(facts).map((header) => header.type)).toEqual([0x6474e551]);
    expect(realLoadSegments(facts)).toHaveLength(4);
  });

  it('looks up real PT_LOAD membership, VMA/LMA and packed footprint', () => {
    const flat = factsOf('tiny_flat');
    expect(realLoadForSection(flat, '.text')).toMatchObject({ index: 0, flags: 5, offset: 0x1000 });
    expect(realLoadForSection(flat, '.rodata')).toMatchObject({ index: 1, flags: 4, offset: 0x2000 });
    expect(realLoadForSection(flat, '.data')).toMatchObject({
      index: 2,
      flags: 6,
      offset: 0x3000,
      filesz: 8,
      memsz: 0x50,
    });
    expect(realLoadForSection(flat, '.bss')?.index).toBe(2);
    expect(findRealSection(flat, '.bss')).toMatchObject({ addr: 0x402010, size: 0x40 });

    const lma = factsOf('tiny_lma');
    expect(realLoadForSection(lma, '.data')).toMatchObject({
      index: 2,
      vaddr: 0x410000,
      paddr: 0x401010,
      filesz: 8,
      memsz: 8,
    });
    expect(realLoadForSection(lma, '.bss')).toMatchObject({
      index: 3,
      vaddr: 0x410010,
      paddr: 0x401018,
      offset: 0x10,
      filesz: 0,
      memsz: 0x40,
    });

    const merge = factsOf('tiny_merge');
    expect(realLoadForSection(merge, '.rodata')).toMatchObject({ index: 0, flags: 7 });
    expect(realLoadSegments(merge)[0]).toMatchObject({ filesz: 0x48, memsz: 0x90 });
    expect(packedFootprintBytes(merge)).toBe(0x90n);
  });

  it('reads the real relocation bytes written by GNU ld for tiny_flat and tiny_merge', () => {
    const relocationOffset = 0x11;
    expect(tinyTextPatchHex(realOf('tiny_flat'), relocationOffset)).toBe('eb 0f 00 00');
    expect(tinyTextPatchHex(realOf('tiny_default'), relocationOffset)).toBe('eb 0f 00 00');
    expect(tinyTextPatchHex(realOf('tiny_merge'), relocationOffset)).toBe('15 00 00 00');
  });
});
