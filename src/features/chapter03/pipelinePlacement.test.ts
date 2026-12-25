// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import { buildPlacementFacts, findPlacedSymbol } from './pipelinePlacement';

const ROOT = path.resolve(process.cwd(), 'public/samples');

function loadPlacement(opt: 'O0' | 'O2') {
  const bytes = new Uint8Array(readFileSync(path.join(ROOT, `pipeline/pipeline_${opt}.o`)));
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return buildPlacementFacts(parsed.value, bytes);
}

describe('pipelinePlacement · where code and data land in pipeline_*.o', () => {
  it('maps -O0 code, data, symbols and relocations to real sections', () => {
    const facts = loadPlacement('O0');
    expect(facts.isEtRel).toBe(true);
    expect(facts.entry).toBe(0n);
    expect(facts.phoff).toBe(0n);
    expect(facts.phnum).toBe(0);
    expect(facts.sectionCount).toBe(22);

    // Code: .text #1 at file offset 0x40, 148 B; helper/compute/main are section-relative symbols.
    expect(facts.textSections).toHaveLength(1);
    const [text] = facts.textSections;
    expect(text.section).toMatchObject({ index: 1, name: '.text', offset: 0x40, size: 148, addr: 0n });
    expect(text.functions.map((fn) => [fn.name, fn.value, fn.size])).toEqual([
      ['helper', 0, 25],
      ['compute', 25, 61],
      ['main', 86, 62],
    ]);
    expect(findPlacedSymbol(facts, 'compute')).toMatchObject({ sectionName: '.text', value: 25 });

    // Data: banner -> .rodata #5 (14 B), global_seed -> .data #3 (4 B), .bss #4 is 0 B (NOBITS).
    expect(facts.rodata).toMatchObject({ index: 5, name: '.rodata', offset: 0xd8, size: 14 });
    expect(facts.rodata?.bytesHex).toBe('70 69 70 65 6c 69 6e 65 20 64 65 6d 6f 00');
    expect(facts.rodataSymbols.map((symbol) => [symbol.name, symbol.value, symbol.size])).toEqual([
      ['banner', 0, 14],
    ]);
    expect(facts.data).toMatchObject({ index: 3, name: '.data', offset: 0xd4, size: 4 });
    expect(facts.data?.bytesHex).toBe('07 00 00 00');
    expect(facts.dataSymbols.map((symbol) => [symbol.name, symbol.value, symbol.size])).toEqual([
      ['global_seed', 0, 4],
    ]);
    expect(facts.bss).toMatchObject({ index: 4, name: '.bss', size: 0 });
    expect(facts.bssSymbols).toEqual([]);

    // Names and tables: .symtab #20 / .strtab #21.
    expect(facts.symtab).toMatchObject({ index: 20, name: '.symtab', size: 360 });
    expect(facts.strtab).toMatchObject({ index: 21, name: '.strtab', size: 51 });
    expect(facts.symbolCount).toBeGreaterThan(5);

    // Relocations: .rela.text #2 patches .text with PC32 global_seed and PLT32 compute.
    expect(facts.textRelocations).toHaveLength(1);
    const [rela] = facts.textRelocations;
    expect(rela.section).toMatchObject({ index: 2, name: '.rela.text', size: 48 });
    expect(rela.targetSectionName).toBe('.text');
    expect(rela.entries.map((entry) => [entry.offset, entry.typeName, entry.symbolName, entry.addend])).toEqual([
      [71, 'R_X86_64_PC32', 'global_seed', -4],
      [120, 'R_X86_64_PLT32', 'compute', -4],
    ]);

    // Debug info from -g is present but is not an allocated runtime section.
    expect(facts.debugSections.length).toBeGreaterThan(5);
    expect(facts.debugSections.some((section) => section.name === '.debug_info')).toBe(true);
  });

  it('maps -O2 into .text + .text.startup with two global_seed PC32 relocations', () => {
    const facts = loadPlacement('O2');
    expect(facts.textSections.map((item) => [item.section.name, item.section.size])).toEqual([
      ['.text', 28],
      ['.text.startup', 14],
    ]);
    expect(
      facts.textSections.flatMap((item) =>
        item.functions.map((fn) => [fn.name, fn.sectionName, fn.value, fn.size]),
      ),
    ).toEqual([
      ['compute', '.text', 0, 28],
      ['main', '.text.startup', 0, 14],
    ]);
    expect(facts.textRelocations.map((group) => [group.section.name, group.targetSectionName])).toEqual([
      ['.rela.text', '.text'],
      ['.rela.text.startup', '.text.startup'],
    ]);
    expect(
      facts.textRelocations.flatMap((group) =>
        group.entries.map((entry) => [entry.typeName, entry.symbolName, entry.addend]),
      ),
    ).toEqual([
      ['R_X86_64_PC32', 'global_seed', -4],
      ['R_X86_64_PC32', 'global_seed', -4],
    ]);
  });
});
