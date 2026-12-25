// @vitest-environment node
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseElf } from '../../core/elf';
import {
  buildCalcOutputFacts,
  compareLayoutSections,
  compareLayoutSymbols,
  findFinalSymbol,
} from './linkFacts';
import {
  computeTeachingLayout,
  linkObjectFromElf,
  type LayoutInputItem,
} from './linkerModel';

const ROOT = path.resolve(process.cwd(), 'public/samples');

function loadItem(relative: string, id: string): LayoutInputItem {
  const bytes = new Uint8Array(readFileSync(path.join(ROOT, relative)));
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return {
    object: linkObjectFromElf(parsed.value, id, relative),
    elf: parsed.value,
    bytes,
  };
}

function loadCalcElf() {
  const bytes = new Uint8Array(readFileSync(path.join(ROOT, 'calc/calc')));
  const parsed = parseElf(bytes);
  if (!parsed.ok) throw new Error(parsed.error.message);
  return parsed.value;
}

describe('linkFacts · real calc output and teaching layout comparison', () => {
  it('reads output sections, entry, symbols and PT_LOAD facts from real calc', () => {
    const facts = buildCalcOutputFacts(loadCalcElf());
    expect(facts.isEtExec).toBe(true);
    expect(facts.entry).toBe(0x401000n);
    expect(facts.entrySymbol?.name).toBe('_start');
    expect(facts.sections.text).toMatchObject({ addr: 0x401000n, size: 0xafn });
    expect(facts.sections.rodata).toMatchObject({ addr: 0x402000n, size: 0xdn });
    expect(facts.sections.data).toMatchObject({ addr: 0x403010n, size: 0x18n });
    expect(facts.sections.bss).toMatchObject({ addr: 0x403028n, size: 0x8n, type: 8 });
    expect(facts.sections.symtab?.size).toBe(0x138n);
    expect(facts.symbols.main).toMatchObject({ value: 0x40100fn, sectionName: '.text' });
    expect(facts.symbols.names).toMatchObject({ value: 0x403010n, sectionName: '.data' });
    expect(facts.symbols.calc_accumulator).toMatchObject({ value: 0x403028n, sectionName: '.bss' });
    expect(facts.loadSegments).toHaveLength(4);
    expect(facts.loadSegments.find((segment) => (segment.flags & 2) !== 0)).toMatchObject({
      vaddr: 0x403010n,
      filesz: 0x18n,
      memsz: 0x20n,
    });
    expect(findFinalSymbol(loadCalcElf(), 'calc_mul')?.value).toBe(0x40107an);
  });

  it('compares teaching layout with real calc: .data/.bss shift +0x10, four text symbols match', () => {
    const items = ['start.o', 'main.o', 'add.o', 'mul.o'].map((id) => loadItem(`calc/${id}`, id));
    const layout = computeTeachingLayout(items);
    const calcElf = loadCalcElf();
    const sections = compareLayoutSections(layout, calcElf);
    expect(sections.map((row) => [row.name, row.delta])).toEqual([
      ['.text', 0n],
      ['.rodata', 0n],
      ['.data', 0x10n],
      ['.bss', 0x10n],
    ]);

    const symbols = compareLayoutSymbols(layout, calcElf);
    const matched = symbols.filter((row) => row.delta === 0n).map((row) => row.name);
    const shifted = symbols.filter((row) => row.delta !== 0n).map((row) => row.name);
    expect(matched.sort()).toEqual(['_start', 'calc_add', 'calc_mul', 'main']);
    expect(shifted.sort()).toEqual(['calc_accumulator', 'names']);
    expect(symbols.find((row) => row.name === 'calc_accumulator')?.delta).toBe(0x10n);
  });
});
