// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf, type ParsedElf } from '../../core/elf';
import {
  buildLinkWalkthrough,
  buildLoadWalkthrough,
  linkTargetOptions,
} from './walkthroughModel';

function loadElf(relativePath: string): { elf: ParsedElf; bytes: Uint8Array } {
  const bytes = new Uint8Array(
    readFileSync(path.resolve(process.cwd(), 'public/samples', relativePath)),
  );
  const result = parseElf(bytes);
  if (!result.ok) throw new Error(`${relativePath}: ${result.error.message}`);
  return { elf: result.value, bytes };
}

const helloPie = loadElf('hello/hello_pie');
const helloObj = loadElf('hello/hello.o');
const calcMain = loadElf('calc/main.o');
const tinyFlat = loadElf('tiny/tiny_flat');
const libgreet = loadElf('greet/libgreet.so.1');
const runtimeDebug = loadElf('runtime/runtime.debug');

describe('chapter 2 link-view walkthrough model', () => {
  it('walks hello_pie .text from e_shoff to the name string and related symbols', () => {
    const walk = buildLinkWalkthrough(helloPie.elf, helloPie.bytes, '.text');
    expect(walk).toBeDefined();
    if (!walk) return;

    // ELF header → section header table → target entry.
    expect(walk.sectionCount).toBe(37);
    expect(walk.sectionHeaderTableSize).toBe(37 * 64);
    expect(walk.target.index).toBe(16);
    expect(walk.tableEntryOffset).toBe(0x39c8 + 16 * 64);
    expect(walk.tableEntryOffset).toBe(0x3dc8);

    // sh_name is an offset into .shstrtab, not the string itself.
    expect(walk.shstrtab?.index).toBe(36);
    expect(walk.shstrtab?.offset).toBe(0x385bn);
    expect(walk.target.nameOffset).toBe(0xb9);
    expect(walk.nameFileOffset).toBe(0x3914);
    expect(walk.nameBytesHex).toBe('2e 74 65 78 74 00');
    expect(walk.nameByteLength).toBe(5);

    // Content and address.
    expect(walk.fileStart).toBe(0x1060);
    expect(walk.fileEnd).toBe(0x1167);
    expect(walk.target.addr).toBe(0x1060n);
    expect(walk.target.size).toBe(0x107n);
    expect(walk.flags).toEqual(['SHF_ALLOC', 'SHF_EXECINSTR']);
    expect(walk.isNobits).toBe(false);
    expect(walk.isEtRel).toBe(false);
    expect(walk.addressEqualsOffset).toBe(true);

    // .data in the same file shows sh_addr ≠ sh_offset.
    expect(walk.contrastData).toMatchObject({ addr: 0x4000n, offset: 0x3000n, different: true });

    // Already linked: static .rela.text is gone; symbols remain in .symtab.
    expect(walk.relocationSections).toHaveLength(0);
    expect(walk.dynamicHits).toHaveLength(0);
    expect(walk.definedSymbols.map((symbol) => symbol.name)).toEqual(
      expect.arrayContaining(['_start', 'main']),
    );
    expect(walk.definedSymbols.every((symbol) => symbol.tableName === '.symtab')).toBe(true);
  });

  it('finds dynamic relocations that land inside hello_pie .data', () => {
    const walk = buildLinkWalkthrough(helloPie.elf, helloPie.bytes, '.data');
    expect(walk).toBeDefined();
    if (!walk) return;
    expect(walk.target.index).toBe(25);
    expect(walk.fileStart).toBe(0x3000);
    expect(walk.fileEnd).toBe(0x3010);
    expect(walk.target.addr).toBe(0x4000n);
    expect(walk.addressEqualsOffset).toBe(false);
    expect(walk.contrastData).toBeUndefined();
    expect(walk.nameBytesHex).toBe('2e 64 61 74 61 00');
    expect(walk.dynamicHits).toHaveLength(1);
    expect(walk.dynamicHits[0]).toMatchObject({
      sectionName: '.rela.dyn',
      count: 1,
      sampleType: 'R_X86_64_RELATIVE',
      sampleOffset: 0x4008n,
    });
  });

  it('walks ET_REL hello.o .text through .rela.text and .symtab', () => {
    const walk = buildLinkWalkthrough(helloObj.elf, helloObj.bytes, '.text');
    expect(walk).toBeDefined();
    if (!walk) return;

    expect(walk.isEtRel).toBe(true);
    expect(walk.target.index).toBe(1);
    expect(walk.tableEntryOffset).toBe(0x8b8 + 64);
    expect(walk.target.addr).toBe(0n);
    expect(walk.nameFileOffset).toBe(0x7e0 + 0x20);
    expect(walk.nameBytesHex).toBe('2e 74 65 78 74 00');
    expect(walk.fileStart).toBe(0x40);
    expect(walk.fileEnd).toBe(0x5e);
    expect(walk.contrastData).toBeUndefined();

    // .rela.text sh_info=1 → .text, sh_link=20 → .symtab.
    expect(walk.relocationSections).toHaveLength(1);
    expect(walk.relocationSections[0].section.name).toBe('.rela.text');
    expect(walk.relocationSections[0].entryCount).toBe(2);
    expect(walk.relocationEntryTotal).toBe(2);
    expect(walk.relocationSamples).toEqual([
      'R_X86_64_PC32 .rodata',
      'R_X86_64_PLT32 puts',
    ]);
    expect(walk.definedSymbols.map((symbol) => symbol.name)).toEqual(['main']);

    // Switching target to .data shows an empty section in this object file.
    const dataWalk = buildLinkWalkthrough(helloObj.elf, helloObj.bytes, '.data');
    expect(dataWalk?.target.size).toBe(0n);
    expect(dataWalk?.fileStart).toBe(0x5e);
    expect(dataWalk?.fileEnd).toBe(0x5e);
    expect(dataWalk?.isEtRel).toBe(true);
  });

  it('finds calc/main.o .rela.data targeting .data', () => {
    const walk = buildLinkWalkthrough(calcMain.elf, calcMain.bytes, '.data');
    expect(walk).toBeDefined();
    if (!walk) return;
    expect(walk.target.index).toBe(3);
    expect(walk.fileStart).toBe(0xa0);
    expect(walk.fileEnd).toBe(0xb8);
    expect(walk.relocationSections.map((item) => item.section.name)).toEqual(['.rela.data']);
    expect(walk.relocationEntryTotal).toBe(3);
    expect(walk.relocationSamples.every((sample) => sample.startsWith('R_X86_64_64'))).toBe(true);
  });

  it('reads a NOBITS debug-only .text name without claiming file bytes', () => {
    const walk = buildLinkWalkthrough(runtimeDebug.elf, runtimeDebug.bytes, '.text');
    expect(walk).toBeDefined();
    if (!walk) return;
    expect(walk.isNobits).toBe(true);
    expect(walk.typeLabel).toBe('SHT_NOBITS');
    expect(walk.target.size).toBe(466n);
    expect(walk.target.addr).toBe(0x10a0n);
    // The section name still comes from the real .shstrtab.
    expect(walk.nameFileOffset).toBe(0xeef + 0xb9);
    expect(walk.nameBytesHex).toBe('2e 74 65 78 74 00');
  });

  it('offers .text first and only listed targets present in the artifact', () => {
    expect(linkTargetOptions(helloPie.elf).map((option) => option.name)).toEqual(['.text', '.data']);
    expect(linkTargetOptions(helloObj.elf).map((option) => option.name)).toEqual(['.text', '.data']);
  });
});

describe('chapter 2 load-view walkthrough model', () => {
  it('walks hello_pie from e_phoff to PT_LOAD[3] and back to file offset 0x1060', () => {
    const walk = buildLoadWalkthrough(helloPie.elf, helloPie.bytes);
    expect(walk).not.toBeNull();
    if (!walk) return;

    expect(walk.target).toMatchObject({ kind: 'entry', label: 'e_entry', address: 0x1060n });
    expect(walk.target.section?.name).toBe('.text');
    expect(walk.segment.index).toBe(3);
    expect(walk.segmentTableEntryOffset).toBe(0x40 + 3 * 56);
    expect(walk.segmentTableEntryOffset).toBe(0xe8);
    expect(walk.programHeaderTableSize).toBe(13 * 56);
    expect(walk.loadPrograms.map((program) => program.index)).toEqual([2, 3, 4, 5]);

    // PT_LOAD[3]: p_offset 0x1000, p_vaddr 0x1000, p_filesz 373, flags R E.
    expect(walk.segment.offset).toBe(0x1000n);
    expect(walk.segment.vaddr).toBe(0x1000n);
    expect(walk.segment.filesz).toBe(373n);
    expect(walk.segment.memsz).toBe(373n);
    expect(walk.segment.flags).toBe(5);
    expect(walk.targetDelta).toBe(0x60n);
    expect(walk.fileOffset).toBe(0x1060);
    expect(walk.targetInsideFile).toBe(true);
    expect(walk.targetBytesHex).toBe('f3 0f 1e fa 31 ed 49 89');
    expect(walk.zeroTail).toBe(0n);
    expect(walk.align).toBe(0x1000n);
    expect(walk.alignOk).toBe(true);
    expect(walk.vaddrMod).toBe(0n);
    expect(walk.offsetMod).toBe(0n);
    expect(walk.isPie).toBe(true);
    expect(walk.isExec).toBe(false);

    // Other program headers.
    expect(walk.interp?.program.index).toBe(1);
    expect(walk.interp?.path).toBe('/lib64/ld-linux-x86-64.so.2');
    expect(walk.dynamic?.program.index).toBe(6);
    expect(walk.dynamic?.section?.name).toBe('.dynamic');

    // .bss lives in the zero-fill tail of PT_LOAD[5].
    expect(walk.bss?.addr).toBe(0x4010n);
    expect(walk.bss?.size).toBe(8n);
    expect(walk.bssProgram?.index).toBe(5);
    expect(walk.bssTail).toBe(8n);
    expect(walk.bssZeroStart).toBe(0x4010n);
    expect(walk.bssZeroEnd).toBe(0x4018n);
    expect(walk.bssInTail).toBe(true);
  });

  it('returns null for ET_REL target files without program headers', () => {
    expect(buildLoadWalkthrough(helloObj.elf, helloObj.bytes)).toBeNull();
    expect(buildLoadWalkthrough(calcMain.elf, calcMain.bytes)).toBeNull();
  });

  it('falls back to .text when a shared library has e_entry = 0', () => {
    const walk = buildLoadWalkthrough(libgreet.elf, libgreet.bytes);
    expect(walk).not.toBeNull();
    if (!walk) return;
    expect(walk.target).toMatchObject({ kind: 'section', label: '.text 起始地址' });
    expect(walk.target.address).toBe(0x1060n);
    expect(walk.target.section?.name).toBe('.text');
    expect(walk.segment.offset).toBe(0x1000n);
    expect(walk.segment.vaddr).toBe(0x1000n);
    expect(walk.fileOffset).toBe(0x1060);
    expect(walk.targetBytesHex).toBe('48 8d 3d a1 2f 00 00 48');
    expect(walk.isPie).toBe(true);
  });

  it('handles a fixed-address static executable with a large zero-fill tail', () => {
    const walk = buildLoadWalkthrough(tinyFlat.elf, tinyFlat.bytes);
    expect(walk).not.toBeNull();
    if (!walk) return;
    expect(walk.target.kind).toBe('entry');
    expect(walk.target.address).toBe(0x400000n);
    expect(walk.segment.index).toBe(0);
    expect(walk.fileOffset).toBe(0x1000);
    expect(walk.targetInsideFile).toBe(true);
    expect(walk.isExec).toBe(true);
    expect(walk.isPie).toBe(false);
    expect(walk.interp).toBeUndefined();
    expect(walk.dynamic).toBeUndefined();
    expect(walk.bssProgram?.index).toBe(2);
    expect(walk.bssTail).toBe(72n);
    expect(walk.bssInTail).toBe(true);
  });

  it('handles runtime.debug where the entry PT_LOAD has filesz = 0', () => {
    const walk = buildLoadWalkthrough(runtimeDebug.elf, runtimeDebug.bytes);
    expect(walk).not.toBeNull();
    if (!walk) return;
    expect(walk.target.kind).toBe('entry');
    expect(walk.segment.index).toBe(3);
    expect(walk.segment.filesz).toBe(0n);
    expect(walk.segment.memsz).toBe(641n);
    expect(walk.targetInsideFile).toBe(false);
    expect(walk.targetBytesHex).toBeUndefined();
    expect(walk.zeroTail).toBe(641n);
    expect(walk.isPie).toBe(true);
    expect(walk.interp?.path).toBeUndefined();
  });
});
